import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { schema } from "@/db";
import { NotFoundError, UserError } from "@/lib/errors";
import { addDays, docNumber, money, today } from "@/lib/format";
import { computeTotals, invoiceState, isCounted, roundCents } from "@/lib/money";
import type { DocumentSnapshot } from "@/lib/snapshot";
import { changeOrdersOf, getJob, linesOf, log, nextNumber, quoteOf, type Ctx } from "./core";
import { addVersion, snapshotBase, snapshotLines } from "./documents";

export type Invoice = typeof schema.invoices.$inferSelect;

/** Approved documents this job hasn't invoiced yet. Drafts, unanswered and declined work can never appear here. */
export async function billable(ctx: Ctx, jobId: string) {
  const quote = await quoteOf(ctx, jobId);
  const cos = (await changeOrdersOf(ctx, jobId)).filter((c) => c.status === "approved");
  const ids = [quote.id, ...cos.map((c) => c.id)];
  const used = await ctx.tx.select().from(schema.invoiceSources).where(or(inArray(schema.invoiceSources.quoteId, ids), inArray(schema.invoiceSources.changeOrderId, ids)));
  const taken = new Set(used.flatMap((u) => [u.quoteId, u.changeOrderId]));
  return { quote: quote.status === "approved" && !taken.has(quote.id) ? quote : null, changeOrders: cos.filter((c) => !taken.has(c.id)) };
}

async function sourcesOf(ctx: Ctx, invoiceId: string) {
  const rows = await ctx.tx.select().from(schema.invoiceSources).where(eq(schema.invoiceSources.invoiceId, invoiceId));
  const quoteId = rows.find((r) => r.quoteId)?.quoteId;
  const coIds = rows.flatMap((r) => (r.changeOrderId ? [r.changeOrderId] : []));
  const quote = quoteId ? (await ctx.tx.select().from(schema.quotes).where(eq(schema.quotes.id, quoteId)))[0] : null;
  const cos = coIds.length ? await ctx.tx.select().from(schema.changeOrders).where(inArray(schema.changeOrders.id, coIds)).orderBy(schema.changeOrders.number) : [];
  return { quote, cos };
}

/**
 * Adds up the approved documents themselves, tax included, rather than taxing a combined subtotal. Rounding tax once
 * over everything could land a cent away from what the customer approved.
 */
export async function invoiceContent(ctx: Ctx, invoiceId: string, extraDiscountCents: number) {
  const { quote, cos } = await sourcesOf(ctx, invoiceId);
  const docs = [
    ...(quote ? [{ doc: quote, label: `Original agreement (${docNumber("quote", quote.number)})`, parent: { quoteId: quote.id } }] : []),
    ...cos.map((c) => ({ doc: c, label: `${docNumber("change_order", c.number)}: ${c.title}`, parent: { changeOrderId: c.id } })),
  ];
  const lines: DocumentSnapshot["lines"] = [];
  const taxes = new Map<string, { name: string; rate: number; amountCents: number }>();
  let gross = 0, discount = 0;
  for (const { doc, label, parent } of docs) {
    const own = await linesOf(ctx, parent);
    const t = computeTotals(own, doc.discountCents, doc.taxes);
    lines.push(...snapshotLines(own.filter(isCounted).map((l) => ({ ...l, optional: false })), label));
    gross += t.subtotalCents + t.discountCents;
    discount += t.discountCents;
    for (const x of t.taxLines) {
      const key = `${x.name}:${x.rate}`;
      taxes.set(key, { ...x, amountCents: (taxes.get(key)?.amountCents ?? 0) + x.amountCents });
    }
  }
  const extra = Math.max(0, Math.min(extraDiscountCents, Math.max(0, gross - discount)));
  const taxLines = [...taxes.values()].map((x) => ({ ...x, amountCents: x.amountCents - roundCents((extra * x.rate) / 100_000) }));
  const subtotalCents = gross - discount - extra;
  const taxCents = taxLines.reduce((s, x) => s + x.amountCents, 0);
  return { lines, discountCents: discount + extra, subtotalCents, taxLines, taxCents, totalCents: subtotalCents + taxCents, extra };
}

export async function createInvoice(ctx: Ctx, jobId: string, pick?: { quote: boolean; changeOrderIds: string[] }) {
  await getJob(ctx, jobId);
  await ctx.tx.select({ id: schema.jobs.id }).from(schema.jobs).where(eq(schema.jobs.id, jobId)).for("update");
  const open = await billable(ctx, jobId);
  const quote = pick && !pick.quote ? null : open.quote;
  const cos = pick ? open.changeOrders.filter((c) => pick.changeOrderIds.includes(c.id)) : open.changeOrders;
  if (!quote && !cos.length) throw new UserError("There's no approved work left to invoice on this job.");
  const b = ctx.business;
  const issueDate = today(b.timezone, ctx.at);
  const [inv] = await ctx.tx.insert(schema.invoices).values({
    businessId: b.id, jobId, number: await nextNumber(ctx, "invoice"), taxes: b.taxes, issueDate, dueDate: addDays(issueDate, b.terms.paymentDays), terms: b.terms.paymentTerms,
  }).returning();
  await ctx.tx.insert(schema.invoiceSources).values([
    ...(quote ? [{ businessId: b.id, invoiceId: inv.id, quoteId: quote.id }] : []), ...cos.map((c) => ({ businessId: b.id, invoiceId: inv.id, changeOrderId: c.id })),
  ]);
  const c = await invoiceContent(ctx, inv.id, 0);
  await ctx.tx.update(schema.invoices).set({ subtotalCents: c.subtotalCents, taxCents: c.taxCents, totalCents: c.totalCents }).where(eq(schema.invoices.id, inv.id));
  await applyHeldMoney(ctx, jobId, inv.id, c.totalCents);
  await log(ctx, jobId, "invoice.created", `Drafted invoice ${docNumber("invoice", inv.number)} for ${money(c.totalCents, b)}`);
  return inv;
}

/**
 * Puts money already received towards an invoice, but never more than it's for. When a deposit is larger, the rest stays
 * on the job as its own entry and comes off the next invoice.
 */
async function applyHeldMoney(ctx: Ctx, jobId: string, invoiceId: string, totalCents: number) {
  const p = schema.payments;
  const held = await ctx.tx.select().from(p).where(and(eq(p.jobId, jobId), isNull(p.invoiceId))).orderBy(p.receivedOn, p.createdAt).for("update");
  const attach = (id: string) => ctx.tx.update(p).set({ invoiceId }).where(eq(p.id, id));
  let room = Math.max(0, totalCents);
  for (const x of held.filter((h) => h.kind === "refund")) { await attach(x.id); room += x.amountCents; }
  for (const x of held.filter((h) => h.kind !== "refund")) {
    if (room <= 0) break;
    if (x.amountCents > room) {
      const { id: _id, ...rest } = x;
      await ctx.tx.insert(p).values({ ...rest, amountCents: x.amountCents - room });
      await ctx.tx.update(p).set({ amountCents: room }).where(eq(p.id, x.id));
    }
    await attach(x.id);
    room -= Math.min(room, x.amountCents);
  }
}

export async function getInvoice(ctx: Ctx, id: string) {
  const [inv] = await ctx.tx.select().from(schema.invoices).where(eq(schema.invoices.id, id));
  if (!inv) throw new NotFoundError("That invoice");
  const payments = await ctx.tx.select().from(schema.payments).where(eq(schema.payments.invoiceId, id)).orderBy(schema.payments.receivedOn);
  return { inv, payments, ...invoiceState(inv, payments, today(ctx.business.timezone, ctx.at)) };
}

export async function updateInvoice(ctx: Ctx, id: string, input: { discountCents: number; issueDate: string; dueDate: string; notes: string | null; terms: string | null }) {
  const { inv } = await getInvoice(ctx, id);
  if (inv.status !== "draft") throw new UserError("This invoice was already sent. Cancel it and make a new one to change it.");
  if (input.dueDate < input.issueDate) throw new UserError("The due date is before the invoice date.");
  const c = await invoiceContent(ctx, id, input.discountCents);
  await ctx.tx.update(schema.invoices).set({
    ...input, discountCents: c.extra, subtotalCents: c.subtotalCents, taxCents: c.taxCents, totalCents: c.totalCents,
  }).where(eq(schema.invoices.id, id));
  // A discount can leave a deposit larger than the invoice, so share it out again.
  await ctx.tx.update(schema.payments).set({ invoiceId: null }).where(eq(schema.payments.invoiceId, id));
  await applyHeldMoney(ctx, inv.jobId, id, c.totalCents);
}

export async function invoiceSnapshot(ctx: Ctx, inv: Invoice, version: number): Promise<DocumentSnapshot> {
  const { job, customer } = await getJob(ctx, inv.jobId);
  const c = await invoiceContent(ctx, inv.id, inv.discountCents);
  return {
    ...snapshotBase(ctx, job, customer), issuedOn: inv.issueDate, type: "invoice", number: docNumber("invoice", inv.number), version, scope: [], lines: c.lines,
    discountCents: c.discountCents, subtotalCents: c.subtotalCents, taxLines: c.taxLines, taxCents: c.taxCents, totalCents: c.totalCents,
    notes: inv.notes, terms: inv.terms, dueDate: inv.dueDate,
  };
}

export async function sendInvoice(ctx: Ctx, id: string) {
  const { inv } = await getInvoice(ctx, id);
  if (inv.status !== "draft") throw new UserError("This invoice was already sent.");
  await addVersion(ctx, inv.jobId, inv.id, await invoiceSnapshot(ctx, inv, 1));
  await ctx.tx.update(schema.invoices).set({ status: "sent", version: 1, sentAt: (ctx.at ?? new Date()) }).where(eq(schema.invoices.id, id));
  await log(ctx, inv.jobId, "invoice.sent", `Made invoice ${docNumber("invoice", inv.number)} available to the customer`);
}

export async function voidInvoice(ctx: Ctx, id: string) {
  const { inv } = await getInvoice(ctx, id);
  if (inv.status === "void") return;
  // The work becomes billable again, and money received stays on the job for the next invoice.
  await ctx.tx.delete(schema.invoiceSources).where(eq(schema.invoiceSources.invoiceId, id));
  await ctx.tx.update(schema.payments).set({ invoiceId: null }).where(eq(schema.payments.invoiceId, id));
  await ctx.tx.update(schema.invoices).set({ status: "void" }).where(eq(schema.invoices.id, id));
  await log(ctx, inv.jobId, "invoice.void", `Cancelled invoice ${docNumber("invoice", inv.number)}`);
}

export async function recordPayment(ctx: Ctx, input: {
  jobId: string; invoiceId: string | null; kind: "payment" | "deposit" | "refund"; amountCents: number; method: string; receivedOn: string; note: string | null;
}) {
  await getJob(ctx, input.jobId);
  if (input.amountCents <= 0) throw new UserError("Enter an amount above zero.");
  if (input.receivedOn > today(ctx.business.timezone, ctx.at)) throw new UserError("That date is in the future.");
  if (input.invoiceId) {
    const x = await getInvoice(ctx, input.invoiceId);
    if (x.inv.jobId !== input.jobId) throw new NotFoundError("That invoice");
    if (x.inv.status === "void") throw new UserError("This invoice is cancelled.");
    if (input.kind === "refund" && input.amountCents > x.paidCents) throw new UserError(`You can refund up to ${money(x.paidCents, ctx.business)}, the amount received.`);
    if (input.kind !== "refund" && input.amountCents > x.dueCents) throw new UserError(`Only ${money(x.dueCents, ctx.business)} is owing on this invoice.`);
  } else if (input.kind !== "deposit") throw new UserError("Choose the invoice this belongs to.");
  await ctx.tx.insert(schema.payments).values({ businessId: ctx.business.id, ...input });
  const word = { payment: "Recorded a payment of", deposit: "Recorded a deposit of", refund: "Recorded a refund of" }[input.kind];
  await log(ctx, input.jobId, `payment.${input.kind}`, `${word} ${money(input.amountCents, ctx.business)} by ${input.method}`);
}
