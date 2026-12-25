import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { schema, withScope } from "@/db";
import { NotFoundError, UserError } from "@/lib/errors";
import { today } from "@/lib/format";
import { invoiceState } from "@/lib/money";
import { approvalOf, getJob, latestVersion, log, type Ctx } from "./core";
import type { PortalScope } from "./links";
import { changeAskedOn, conversation, whatCustomersSaid } from "./messages";

/** What a customer may see: sent documents, updates and files the contractor chose to share. Nothing internal. */
export async function portalView(ctx: Ctx, scope: PortalScope) {
  const s = schema;
  const { job, customer } = await getJob(ctx, scope.jobId);
  const quotes = await ctx.tx.select().from(s.quotes);
  const cos = await ctx.tx.select().from(s.changeOrders).orderBy(desc(s.changeOrders.number));
  const invoices = await ctx.tx.select().from(s.invoices).where(eq(s.invoices.status, "sent")).orderBy(desc(s.invoices.number));
  const payments = await ctx.tx.select().from(s.payments);
  const messages = await conversation(ctx, scope.jobId), said = await whatCustomersSaid(ctx, scope.jobId);
  const docs = [];
  for (const d of [...cos.map((x) => ({ x, type: "change_order" as const })), ...quotes.map((x) => ({ x, type: "quote" as const }))]) {
    if (d.x.version === 0 || d.x.status === "void") continue;
    const v = (await latestVersion(ctx, d.x.id))!;
    docs.push({ type: d.type, id: d.x.id, status: d.x.status, version: v, approval: await approvalOf(ctx, d.x.id), changeAsked: !!changeAskedOn(said, d.x) });
  }
  const inv = [];
  for (const i of invoices) inv.push({ id: i.id, version: (await latestVersion(ctx, i.id))!, ...invoiceState(i, payments.filter((p) => p.invoiceId === i.id), today(ctx.business.timezone)) });
  const updates = await ctx.tx.select().from(s.notes).where(eq(s.notes.kind, "update")).orderBy(desc(s.notes.createdAt)).limit(20);
  const files = await ctx.tx.select().from(s.files).where(and(eq(s.files.shared, true), isNull(s.files.removedAt))).orderBy(desc(s.files.createdAt));
  return { job: { name: job.name, siteAddress: job.siteAddress, status: job.status, startDate: job.startDate, endDate: job.endDate, progress: job.progress }, customerName: customer.name, docs, invoices: inv, updates, files, messages };
}

/** Records that a link was opened, at most once an hour per document. It is only ever a view, never an approval. */
export async function recordViews(ctx: Ctx, scope: PortalScope, versionIds: string[], ip: string, userAgent: string) {
  await ctx.tx.update(schema.shareLinks).set({ lastViewedAt: new Date() }).where(eq(schema.shareLinks.id, scope.linkId));
  if (!versionIds.length) return;
  const a = schema.approvals;
  const seen = new Set((await ctx.tx.select({ v: a.documentVersionId }).from(a)
    .where(and(eq(a.action, "viewed"), eq(a.linkId, scope.linkId), inArray(a.documentVersionId, versionIds), sql`${a.createdAt} > now() - interval '1 hour'`))).map((x) => x.v));
  const fresh = await ctx.tx.select().from(schema.documentVersions).where(inArray(schema.documentVersions.id, versionIds.filter((v) => !seen.has(v)).concat("00000000-0000-0000-0000-000000000000")));
  for (const v of fresh) {
    await ctx.tx.insert(a).values({ businessId: scope.businessId, jobId: scope.jobId, documentVersionId: v.id, docId: v.docId, action: "viewed", linkId: scope.linkId, ip, userAgent });
    await log(ctx, scope.jobId, "document.viewed", `Opened ${v.snapshot.number} version ${v.version}`);
  }
}

export async function comment(ctx: Ctx, scope: PortalScope, input: { versionId: string; name: string; text: string; /** They want the document changed before they answer it. */ change?: boolean; ip: string; userAgent: string }) {
  const [v] = await ctx.tx.select().from(schema.documentVersions).where(eq(schema.documentVersions.id, input.versionId));
  if (!v) throw new NotFoundError("That document");
  const n = await ctx.tx.$count(schema.approvals, inArray(schema.approvals.action, ["commented", "change_asked"]));
  if (n >= 200) throw new UserError("There are too many comments here. Please contact your contractor directly.");
  if (input.change) {
    const table = v.docType === "quote" ? schema.quotes : v.docType === "change_order" ? schema.changeOrders : null;
    const [doc] = table ? await ctx.tx.select({ status: table.status, version: table.version }).from(table).where(eq(table.id, v.docId)) : [];
    if (doc?.status !== "sent" || doc.version !== v.version) throw new UserError("This document isn't waiting for your answer any more. Refresh the page to see the latest.");
  }
  await ctx.tx.insert(schema.approvals).values({
    businessId: scope.businessId, jobId: scope.jobId, documentVersionId: v.id, docId: v.docId, action: input.change ? "change_asked" : "commented", signerName: input.name, comment: input.text, linkId: scope.linkId, ip: input.ip, userAgent: input.userAgent,
  });
  await log(ctx, scope.jobId, input.change ? "document.change_asked" : "document.commented", `${input.name} ${input.change ? "asked for a change to" : "commented on"} ${v.snapshot.number}: “${input.text.slice(0, 200)}”`);
}

/** A customer's connection only reaches files on their job, so the logo is read on its own, by the one id the business set. */
export const businessLogo = (businessId: string) => withScope({ businessId }, async (tx) => {
  const [b] = await tx.select({ id: schema.businesses.logoFileId }).from(schema.businesses);
  if (!b?.id) return null;
  const [r] = await tx.select({ data: schema.fileBlobs.data, mime: schema.files.mime }).from(schema.files).innerJoin(schema.fileBlobs, eq(schema.fileBlobs.fileId, schema.files.id)).where(and(eq(schema.files.id, b.id), eq(schema.files.category, "logo")));
  return r ?? null;
});
