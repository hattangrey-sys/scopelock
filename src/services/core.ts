import { and, asc, eq, sql } from "drizzle-orm";
import { schema, type Tx } from "@/db";
import { docNumber } from "@/lib/format";
import { computeTotals, lineAmount, type PricedLine } from "@/lib/money";
import type { TaxLine } from "@/lib/settings";
import { NotFoundError } from "@/lib/errors";

export type Business = typeof schema.businesses.$inferSelect;
export type Job = typeof schema.jobs.$inferSelect;
export type Customer = typeof schema.customers.$inferSelect;
export type ScopeItem = typeof schema.scopeItems.$inferSelect;
export type LineItem = typeof schema.lineItems.$inferSelect;

/**
 * Everything a service needs: a tenant-scoped transaction, the business, and who is acting. `at` backdates records and
 * is set in exactly one place, the sample data of a demo workspace, so its history doesn't all say "just now".
 */
export type Ctx = { tx: Tx; business: Business; actor: string; at?: Date };

export async function nextNumber(ctx: Ctx, kind: string): Promise<number> {
  const [row] = await ctx.tx.insert(schema.counters).values({ businessId: ctx.business.id, kind, value: 1 })
    .onConflictDoUpdate({ target: [schema.counters.businessId, schema.counters.kind], set: { value: sql`${schema.counters.value} + 1` } })
    .returning();
  return row.value;
}

export async function log(ctx: Ctx, jobId: string | null, type: string, summary: string, data?: Record<string, unknown>) {
  await ctx.tx.insert(schema.activity).values({ businessId: ctx.business.id, jobId, actor: ctx.actor, type, summary, data, createdAt: ctx.at });
}

export async function getJob(ctx: Ctx, jobId: string): Promise<{ job: Job; customer: Customer }> {
  const [row] = await ctx.tx.select({ job: schema.jobs, customer: schema.customers }).from(schema.jobs)
    .innerJoin(schema.customers, eq(schema.customers.id, schema.jobs.customerId)).where(eq(schema.jobs.id, jobId));
  if (!row) throw new NotFoundError("That job");
  return row;
}

export type LineParent = { quoteId: string } | { changeOrderId: string } | { invoiceId: string };

export const linesOf = (ctx: Ctx, parent: LineParent) => {
  const t = schema.lineItems;
  const where = "quoteId" in parent ? eq(t.quoteId, parent.quoteId) : "changeOrderId" in parent ? eq(t.changeOrderId, parent.changeOrderId) : eq(t.invoiceId, parent.invoiceId);
  return ctx.tx.select().from(t).where(where).orderBy(asc(t.position));
};

export async function replaceLines(ctx: Ctx, jobId: string, parent: LineParent, lines: PricedLine[]) {
  const t = schema.lineItems;
  const where = "quoteId" in parent ? eq(t.quoteId, parent.quoteId) : "changeOrderId" in parent ? eq(t.changeOrderId, parent.changeOrderId) : eq(t.invoiceId, parent.invoiceId);
  await ctx.tx.delete(t).where(where);
  if (lines.length)
    await ctx.tx.insert(t).values(lines.map((l, position) => ({
      businessId: ctx.business.id, jobId, ...parent, kind: l.kind, description: l.description, quantity: l.quantity, unit: l.unit,
      unitPriceCents: l.unitPriceCents, amountCents: lineAmount(l.quantity, l.unitPriceCents), costCents: l.costCents,
      optional: l.optional ?? false, selected: l.optional ? (l.selected ?? false) : true, basis: l.basis ?? null, position,
    })));
}

export function totalsColumns(lines: PricedLine[], discountCents: number, taxes: TaxLine[]) {
  const t = computeTotals(lines, discountCents, taxes);
  return { taxes, discountCents: t.discountCents, subtotalCents: t.subtotalCents, taxCents: t.taxCents, totalCents: t.totalCents };
}

/** Original lines plus those from approved change orders. This is what "the agreement" means everywhere. */
export async function currentScope(ctx: Ctx, jobId: string) {
  const rows = await ctx.tx.select({ item: schema.scopeItems, coNumber: schema.changeOrders.number, coStatus: schema.changeOrders.status })
    .from(schema.scopeItems).leftJoin(schema.changeOrders, eq(schema.changeOrders.id, schema.scopeItems.changeOrderId))
    .where(eq(schema.scopeItems.jobId, jobId)).orderBy(asc(schema.scopeItems.position), asc(schema.scopeItems.createdAt));
  return rows.filter((r) => !r.item.changeOrderId || r.coStatus === "approved")
    .map((r) => ({ ...r.item, changeOrder: r.coNumber ? docNumber("change_order", r.coNumber) : undefined }));
}

export async function quoteOf(ctx: Ctx, jobId: string) {
  const [q] = await ctx.tx.select().from(schema.quotes).where(eq(schema.quotes.jobId, jobId));
  if (!q) throw new NotFoundError("That quote");
  return q;
}

export const changeOrdersOf = (ctx: Ctx, jobId: string) =>
  ctx.tx.select().from(schema.changeOrders).where(eq(schema.changeOrders.jobId, jobId)).orderBy(asc(schema.changeOrders.number));

export const latestVersion = async (ctx: Ctx, docId: string) => {
  const [v] = await ctx.tx.select().from(schema.documentVersions).where(eq(schema.documentVersions.docId, docId))
    .orderBy(sql`${schema.documentVersions.version} desc`).limit(1);
  return v ?? null;
};

export const approvalOf = async (ctx: Ctx, docId: string) => {
  const [a] = await ctx.tx.select().from(schema.approvals)
    .where(and(eq(schema.approvals.docId, docId), sql`${schema.approvals.action} in ('approved','declined')`))
    .orderBy(sql`${schema.approvals.createdAt} desc`).limit(1);
  return a ?? null;
};
