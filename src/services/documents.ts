import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { schema } from "@/db";
import { UserError, NotFoundError } from "@/lib/errors";
import { addDays, day, docNumber, today } from "@/lib/format";
import { computeTotals, lineAmount, type PricedLine } from "@/lib/money";
import { snapshotHash, type DocumentSnapshot } from "@/lib/snapshot";
import type { TaxLine } from "@/lib/settings";
import {
  changeOrdersOf, currentScope, getJob, latestVersion, linesOf, log, quoteOf, replaceLines, totalsColumns, type Ctx, type Customer, type Job, type LineItem,
} from "./core";

type Quote = typeof schema.quotes.$inferSelect;
type ChangeOrder = typeof schema.changeOrders.$inferSelect;
export type DocType = "quote" | "change_order" | "invoice";

/** A province on its own isn't an address, so it's left off until there's a street or a city. */
const place = (x: { address: string | null; city: string | null; region: string | null; postalCode: string | null }) => (x.address || x.city ? [x.address, x.city, x.region, x.postalCode].filter(Boolean).join(", ") : "");
const locked = "This was approved, so it can't be changed. Use a change order for anything new.";

export function snapshotBase(ctx: Ctx, job: Job, customer: Customer) {
  const b = ctx.business;
  return {
    issuedOn: today(b.timezone, ctx.at), currency: b.currency, locale: b.locale,
    business: {
      name: b.name, email: b.email, phone: b.phone, address: place(b), taxNumber: b.taxNumber,
      brandColor: b.brandColor, logoFileId: b.logoFileId,
    },
    customer: { name: customer.name, email: customer.email, phone: customer.phone, address: place(customer) },
    job: { number: docNumber("job", job.number), name: job.name, siteAddress: job.siteAddress },
  };
}

/** Copies named fields only, so a contractor's costs can't reach a customer document. */
export const snapshotLines = (lines: LineItem[], group?: string): DocumentSnapshot["lines"] =>
  lines.map((l) => ({
    id: l.id, kind: l.kind, description: l.description, quantity: l.quantity, unit: l.unit, unitPriceCents: l.unitPriceCents,
    amountCents: l.amountCents, optional: l.optional, selected: l.selected, ...(group ? { group } : {}),
  }));

export async function addVersion(ctx: Ctx, jobId: string, docId: string, snapshot: DocumentSnapshot) {
  const [v] = await ctx.tx.insert(schema.documentVersions).values({
    businessId: ctx.business.id, jobId, docType: snapshot.type, docId, version: snapshot.version, snapshot, sha256: snapshotHash(snapshot), createdAt: ctx.at,
  }).returning();
  return v;
}

// ---- Quotes ----------------------------------------------------------------------------------------------------

export type ScopeInput = { kind: "included" | "excluded" | "condition" | "assumption"; text: string }[];
export type QuoteInput = {
  lines: PricedLine[]; discountCents: number; taxes: TaxLine[]; depositCents: number; notes: string | null; terms: string | null; validUntil: string | null;
};

export async function replaceOriginalScope(ctx: Ctx, jobId: string, scope: ScopeInput) {
  await ctx.tx.delete(schema.scopeItems).where(and(eq(schema.scopeItems.jobId, jobId), isNull(schema.scopeItems.changeOrderId)));
  const rows = scope.filter((s) => s.text.trim());
  if (rows.length) await ctx.tx.insert(schema.scopeItems).values(rows.map((s, position) => ({ businessId: ctx.business.id, jobId, kind: s.kind, text: s.text.trim(), position })));
}

export async function saveQuote(ctx: Ctx, jobId: string, input: QuoteInput, scope: ScopeInput) {
  const q = await quoteOf(ctx, jobId);
  if (q.status === "approved") throw new UserError(locked);
  await replaceOriginalScope(ctx, jobId, scope);
  await replaceLines(ctx, jobId, { quoteId: q.id }, input.lines);
  const totals = totalsColumns(input.lines, input.discountCents, input.taxes);
  await ctx.tx.update(schema.quotes).set({
    ...totals, depositCents: Math.max(0, Math.min(input.depositCents, Math.max(0, totals.totalCents))), notes: input.notes, terms: input.terms, validUntil: input.validUntil,
    // Editing a sent quote takes it back until it is sent again. The version already sent stays on record.
    status: "draft",
  }).where(eq(schema.quotes.id, q.id));
  if (q.status === "sent") await log(ctx, jobId, "quote.revised", `Took back quote ${docNumber("quote", q.number)} version ${q.version} to revise it`);
}

async function quoteSnapshot(ctx: Ctx, job: Job, customer: Customer, q: Quote, version: number): Promise<DocumentSnapshot> {
  const lines = await linesOf(ctx, { quoteId: q.id });
  const t = computeTotals(lines, q.discountCents, q.taxes);
  const scope = (await currentScope(ctx, job.id)).filter((s) => !s.changeOrderId);
  return {
    ...snapshotBase(ctx, job, customer), type: "quote", number: docNumber("quote", q.number), version,
    scope: scope.map((s) => ({ kind: s.kind, text: s.text })), lines: snapshotLines(lines),
    discountCents: t.discountCents, subtotalCents: t.subtotalCents, taxLines: t.taxLines, taxCents: t.taxCents, totalCents: t.totalCents,
    notes: q.notes, terms: q.terms, approvalStatement: ctx.business.terms.approvalStatement, depositCents: q.depositCents, validUntil: q.validUntil,
  };
}

export async function sendQuote(ctx: Ctx, jobId: string) {
  const { job, customer } = await getJob(ctx, jobId);
  const q = await quoteOf(ctx, jobId);
  if (q.status === "approved") throw new UserError(locked);
  const lines = await linesOf(ctx, { quoteId: q.id });
  if (!lines.some((l) => !l.optional)) throw new UserError("Add at least one priced line before you send this quote.");
  if (!(await currentScope(ctx, jobId)).some((s) => s.kind === "included")) throw new UserError("Add at least one line under “Included” so there's an agreed scope to protect.");
  const t = today(ctx.business.timezone, ctx.at);
  const validUntil = q.validUntil && q.validUntil >= t ? q.validUntil : addDays(t, ctx.business.terms.quoteValidDays);
  const version = q.version + 1;
  const v = await addVersion(ctx, jobId, q.id, await quoteSnapshot(ctx, job, customer, { ...q, validUntil }, version));
  await ctx.tx.update(schema.quotes).set({ status: "sent", version, sentAt: (ctx.at ?? new Date()), decidedAt: null, validUntil }).where(eq(schema.quotes.id, q.id));
  if (job.status === "draft") await ctx.tx.update(schema.jobs).set({ status: "quoted" }).where(eq(schema.jobs.id, jobId));
  await log(ctx, jobId, "quote.sent", `Made quote ${docNumber("quote", q.number)} version ${version} available to ${customer.name}`);
  return v;
}

// ---- Change orders ---------------------------------------------------------------------------------------------

export type ChangeOrderInput = {
  title: string; reason: string | null; scope: string[]; lines: PricedLine[]; discountCents: number; taxes: TaxLine[]; daysImpact: number;
};

export async function getChangeOrder(ctx: Ctx, id: string): Promise<ChangeOrder> {
  const [co] = await ctx.tx.select().from(schema.changeOrders).where(eq(schema.changeOrders.id, id));
  if (!co) throw new NotFoundError("That change order");
  return co;
}

async function writeCoScope(ctx: Ctx, co: { id: string; jobId: string }, scope: string[]) {
  await ctx.tx.delete(schema.scopeItems).where(eq(schema.scopeItems.changeOrderId, co.id));
  const rows = scope.map((s) => s.trim()).filter(Boolean);
  if (rows.length) await ctx.tx.insert(schema.scopeItems).values(rows.map((text, i) => ({
    businessId: ctx.business.id, jobId: co.jobId, kind: "included" as const, text, position: 1000 + i, changeOrderId: co.id,
  })));
}

export async function createChangeOrder(ctx: Ctx, jobId: string, input: ChangeOrderInput) {
  const { job } = await getJob(ctx, jobId);
  const q = await quoteOf(ctx, jobId);
  if (q.status !== "approved") throw new UserError("The original quote isn't approved yet. Add this work to the quote instead.");
  if (job.status === "cancelled") throw new UserError("This job is cancelled.");
  const number = Math.max(0, ...(await changeOrdersOf(ctx, jobId)).map((c) => c.number)) + 1;
  const [co] = await ctx.tx.insert(schema.changeOrders).values({
    businessId: ctx.business.id, jobId, number, title: input.title, reason: input.reason, daysImpact: input.daysImpact, ...totalsColumns(input.lines, input.discountCents, input.taxes),
  }).returning();
  await replaceLines(ctx, jobId, { changeOrderId: co.id }, input.lines);
  await writeCoScope(ctx, co, input.scope);
  await log(ctx, jobId, "change_order.created", `Drafted change order ${docNumber("change_order", number)}: ${input.title}`);
  return co;
}

export async function saveChangeOrder(ctx: Ctx, id: string, input: ChangeOrderInput) {
  const co = await getChangeOrder(ctx, id);
  if (co.status === "approved") throw new UserError(locked);
  if (co.status === "void") throw new UserError("This change order was cancelled. Create a new one.");
  await replaceLines(ctx, co.jobId, { changeOrderId: id }, input.lines);
  await writeCoScope(ctx, co, input.scope);
  await ctx.tx.update(schema.changeOrders).set({
    title: input.title, reason: input.reason, daysImpact: input.daysImpact, ...totalsColumns(input.lines, input.discountCents, input.taxes), status: "draft",
  }).where(eq(schema.changeOrders.id, id));
  // A discount that covers the whole price is a gift, and is counted as one.
  const gross = input.lines.reduce((t, l) => t + lineAmount(l.quantity, l.unitPriceCents), 0), free = input.discountCents > 0 && input.discountCents >= gross;
  const linked = await ctx.tx.select().from(schema.requestItems).where(eq(schema.requestItems.changeOrderId, id)).orderBy(schema.requestItems.position);
  for (const [n, i] of linked.entries()) await ctx.tx.update(schema.requestItems).set({ decision: free ? "goodwill" : "billable", goodwillCents: free && n === 0 ? gross : 0 }).where(eq(schema.requestItems.id, i.id));
  if (co.status === "sent") await log(ctx, co.jobId, "change_order.revised", `Took back ${docNumber("change_order", co.number)} version ${co.version} to revise it`);
  return co;
}

/** Quote plus approved change orders, tax included: what the customer has agreed to pay. */
export async function approvedTotal(ctx: Ctx, jobId: string) {
  const q = await quoteOf(ctx, jobId);
  const cos = await changeOrdersOf(ctx, jobId);
  return (q.status === "approved" ? q.totalCents : 0) + cos.filter((c) => c.status === "approved").reduce((t, c) => t + c.totalCents, 0);
}

async function changeOrderSnapshot(ctx: Ctx, job: Job, customer: Customer, co: ChangeOrder, version: number): Promise<DocumentSnapshot> {
  const q = await quoteOf(ctx, job.id);
  const lines = await linesOf(ctx, { changeOrderId: co.id });
  const scope = await ctx.tx.select().from(schema.scopeItems).where(eq(schema.scopeItems.changeOrderId, co.id)).orderBy(schema.scopeItems.position);
  const t = computeTotals(lines, co.discountCents, co.taxes);
  const previousTotalCents = await approvedTotal(ctx, job.id);
  return {
    ...snapshotBase(ctx, job, customer), type: "change_order", number: docNumber("change_order", co.number), version, title: co.title, reason: co.reason,
    scope: scope.map((s) => ({ kind: s.kind, text: s.text })), lines: snapshotLines(lines),
    discountCents: t.discountCents, subtotalCents: t.subtotalCents, taxLines: t.taxLines, taxCents: t.taxCents, totalCents: t.totalCents,
    notes: null, terms: `This changes only what's listed here. Everything else in ${docNumber("quote", q.number)} stays as agreed.`, approvalStatement: ctx.business.terms.approvalStatement,
    original: { number: docNumber("quote", q.number), version: q.version, totalCents: q.totalCents, approvedOn: q.decidedAt ? today(ctx.business.timezone, q.decidedAt) : null },
    previousTotalCents, revisedTotalCents: previousTotalCents + t.totalCents, daysImpact: co.daysImpact,
  };
}

export async function sendChangeOrder(ctx: Ctx, id: string, opts?: { reissue?: boolean }) {
  const co = await getChangeOrder(ctx, id);
  if (co.status === "approved") throw new UserError(locked);
  if (co.status === "void") throw new UserError("This change order was cancelled. Create a new one.");
  const { job, customer } = await getJob(ctx, co.jobId);
  const lines = await linesOf(ctx, { changeOrderId: id });
  const blank = lines.find((l) => l.quantity === 0);
  if (blank) throw new UserError(`“${blank.description}” has no quantity yet, so it would go out at no charge. Enter the hours or amount first.`);
  if (!lines.length) throw new UserError("Add at least one priced line. For free work, price it and then discount it, so the customer sees what it's worth.");
  const version = co.version + 1;
  const v = await addVersion(ctx, co.jobId, co.id, await changeOrderSnapshot(ctx, job, customer, co, version));
  await ctx.tx.update(schema.changeOrders).set({ status: "sent", version, sentAt: opts?.reissue ? co.sentAt : (ctx.at ?? new Date()), decidedAt: null }).where(eq(schema.changeOrders.id, id));
  await log(ctx, co.jobId, "change_order.sent", opts?.reissue
    ? `Updated ${docNumber("change_order", co.number)} to version ${version}, because the project total changed`
    : `Made ${docNumber("change_order", co.number)} version ${version} available to ${customer.name}`);
  return v;
}

export async function voidChangeOrder(ctx: Ctx, id: string) {
  const co = await getChangeOrder(ctx, id);
  if (co.status === "approved") throw new UserError("The customer approved this. To undo it, send another change order with a credit.");
  await ctx.tx.update(schema.changeOrders).set({ status: "void", decidedAt: (ctx.at ?? new Date()) }).where(eq(schema.changeOrders.id, id));
  await ctx.tx.update(schema.requestItems).set({ decision: "pending", changeOrderId: null, goodwillCents: 0, decidedAt: null }).where(eq(schema.requestItems.changeOrderId, id));
  await log(ctx, co.jobId, "change_order.void", `Cancelled ${docNumber("change_order", co.number)}`);
}

/** What the customer would see if this were sent now. Nothing is stored. */
export async function previewQuote(ctx: Ctx, jobId: string) {
  const { job, customer } = await getJob(ctx, jobId);
  const q = await quoteOf(ctx, jobId);
  return quoteSnapshot(ctx, job, customer, q, q.version + 1);
}
export async function previewChangeOrder(ctx: Ctx, id: string) {
  const co = await getChangeOrder(ctx, id);
  const { job, customer } = await getJob(ctx, co.jobId);
  return changeOrderSnapshot(ctx, job, customer, co, co.version + 1);
}

// ---- The customer's decision ------------------------------------------------------------------------------------

export type Decision = {
  docType: "quote" | "change_order"; docId: string; versionId: string; action: "approved" | "declined"; signerName: string; comment: string | null;
  optionIds: string[]; linkId: string; ip: string; userAgent: string;
};

/**
 * Records what the customer decided about one exact version. Only this function can approve anything.
 * Runs on the customer's job-scoped connection, so it can't reach another job even if an id is guessed.
 */
export async function decide(ctx: Ctx, d: Decision) {
  const table = d.docType === "quote" ? schema.quotes : schema.changeOrders;
  // Lock the job, then the document: a double tap, or two approvals at once, wait in line instead of deadlocking.
  await ctx.tx.select({ id: schema.jobs.id }).from(schema.jobs).for("update");
  const [doc] = await ctx.tx.select().from(table).where(eq(table.id, d.docId)).for("update");
  if (!doc) throw new NotFoundError("That document");
  if (doc.status === "approved" || doc.status === "declined") throw new UserError("This has already been answered. Refresh the page to see the result.");
  if (doc.status !== "sent") throw new UserError("Your contractor is updating this. You'll be able to answer once it's sent again.");
  let version = await latestVersion(ctx, d.docId);
  if (!version || version.id !== d.versionId) throw new UserError("This was updated after you opened it. Refresh the page and check the new version.");

  const { job } = await getJob(ctx, doc.jobId);
  if (d.docType === "quote") {
    const q = doc as Quote;
    if (d.action === "approved" && q.validUntil && q.validUntil < today(ctx.business.timezone, ctx.at))
      throw new UserError(`This quote expired on ${day(q.validUntil, ctx.business)}. Ask for an updated one.`);
    const lines = await linesOf(ctx, { quoteId: q.id });
    const picked = lines.filter((l) => l.optional && d.optionIds.includes(l.id));
    if (d.action === "approved" && picked.length) {
      // Choosing extras changes the price, so the approval must attach to a version that shows that price.
      await ctx.tx.update(schema.lineItems).set({ selected: true }).where(inArray(schema.lineItems.id, picked.map((l) => l.id)));
      const totals = totalsColumns(lines.map((l) => ({ ...l, selected: !l.optional || picked.includes(l) })), q.discountCents, q.taxes);
      const n = q.version + 1;
      await ctx.tx.update(schema.quotes).set({ ...totals, version: n }).where(eq(schema.quotes.id, q.id));
      const { customer } = await getJob(ctx, q.jobId);
      version = await addVersion(ctx, q.jobId, q.id, await quoteSnapshot(ctx, job, customer, { ...q, ...totals, version: n }, n));
      if (picked.length) await ctx.tx.insert(schema.scopeItems).values(picked.map((l, i) => ({ businessId: ctx.business.id, jobId: q.jobId, kind: "included" as const, text: l.description, position: 500 + i })));
    }
  }

  await ctx.tx.insert(schema.approvals).values({
    businessId: ctx.business.id, jobId: doc.jobId, documentVersionId: version.id, docId: d.docId, action: d.action, signerName: d.signerName, comment: d.comment,
    statement: d.action === "approved" ? version.snapshot.approvalStatement : null, linkId: d.linkId, ip: d.ip, userAgent: d.userAgent, createdAt: ctx.at,
  });
  const now = (ctx.at ?? new Date());
  await ctx.tx.update(table).set({ status: d.action, decidedAt: now }).where(eq(table.id, d.docId));
  const label = `${d.docType === "quote" ? "quote " : ""}${version.snapshot.number} version ${version.version}`;
  await log(ctx, doc.jobId, `${d.docType}.${d.action}`, `${d.signerName} ${d.action} ${label}${d.comment ? `: “${d.comment}”` : ""}`, { sha256: version.sha256 });

  if (d.action === "approved") {
    if (d.docType === "quote") {
      await ctx.tx.update(schema.scopeItems).set({ lockedAt: now }).where(and(eq(schema.scopeItems.jobId, doc.jobId), isNull(schema.scopeItems.changeOrderId)));
      await ctx.tx.update(schema.jobs).set({ status: "approved" }).where(and(eq(schema.jobs.id, doc.jobId), inArray(schema.jobs.status, ["draft", "quoted"])));
    } else {
      await ctx.tx.update(schema.scopeItems).set({ lockedAt: now }).where(eq(schema.scopeItems.changeOrderId, d.docId));
      // Other open change orders quote a project total that is now out of date. Reissue them with the right one.
      const open = await ctx.tx.select().from(schema.changeOrders)
        .where(and(eq(schema.changeOrders.jobId, doc.jobId), eq(schema.changeOrders.status, "sent"), ne(schema.changeOrders.id, d.docId)));
      for (const co of open) await sendChangeOrder({ ...ctx, actor: "ScopeLock" }, co.id, { reissue: true });
    }
  }
  return version;
}
