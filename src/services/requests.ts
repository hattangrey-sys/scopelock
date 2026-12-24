import { eq, inArray } from "drizzle-orm";
import { schema } from "@/db";
import { NotFoundError, UserError } from "@/lib/errors";
import { lineAmount, roundCents, type PricedLine } from "@/lib/money";
import { plural } from "@/lib/format";
import type { RateSettings } from "@/lib/settings";
import { analyseRequest, type AnalyseResult } from "@/lib/scope/analyse";
import type { Agreement } from "@/lib/scope/types";
import { currentScope, getJob, log, quoteOf, type Ctx } from "./core";
import { createChangeOrder } from "./documents";

export type RequestItem = typeof schema.requestItems.$inferSelect;

export async function agreementOf(ctx: Ctx, jobId: string): Promise<Agreement> {
  const { job } = await getJob(ctx, jobId);
  const scope = await currentScope(ctx, jobId);
  return { jobName: job.name, lines: scope.map((s) => ({ id: s.id, kind: s.kind, text: s.text, changeOrder: s.changeOrder })) };
}

export async function recordAiRun(ctx: Ctx, feature: string, run: AnalyseResult["run"]) {
  await ctx.tx.insert(schema.aiRuns).values({
    businessId: ctx.business.id, feature, engine: run.engine, ok: run.ok, error: run.error, ms: run.ms, inputTokens: run.usage?.inputTokens, outputTokens: run.usage?.outputTokens,
  });
}

/** Saves the message and the engine's reading of it. The caller runs the engine first, outside any transaction. */
export async function saveRequest(ctx: Ctx, jobId: string, input: { channel: string; rawText: string }, result: AnalyseResult) {
  const [req] = await ctx.tx.insert(schema.requests).values({
    businessId: ctx.business.id, jobId, channel: input.channel, rawText: input.rawText, engine: result.engine, engineNote: result.note, draftReply: result.draftReply || null, receivedAt: ctx.at, createdAt: ctx.at,
  }).returning();
  if (result.findings.length) await ctx.tx.insert(schema.requestItems).values(result.findings.map((f, position) => ({
    businessId: ctx.business.id, jobId, requestId: req.id, text: f.text, classification: f.classification, confidence: f.confidence, reason: f.reason, evidence: f.evidence,
    action: f.action, suggestedHours: f.suggestedHours, suggestedMaterialsCents: f.suggestedMaterialsCents, basis: f.basis, position, createdAt: ctx.at,
  })));
  await recordAiRun(ctx, "request", result.run);
  await log(ctx, jobId, "request.logged", `Logged a customer request: “${input.rawText.length > 120 ? `${input.rawText.slice(0, 117)}...` : input.rawText}”`, { requestId: req.id });
  return req;
}

export async function analyseFor(ctx: Pick<Ctx, "business">, agreement: Agreement, customerName: string, message: string) {
  return analyseRequest({ message, agreement, trade: ctx.business.trade, rates: ctx.business.rates, customerName, businessName: ctx.business.name });
}

/** What an extra would sell for, from the suggestion and the contractor's rates. Null when there's nothing to go on. */
export function itemValue(i: Pick<RequestItem, "suggestedHours" | "suggestedMaterialsCents">, r: RateSettings): number | null {
  if (i.suggestedHours == null && i.suggestedMaterialsCents == null) return null;
  return lineAmount(i.suggestedHours ?? 0, r.labourRateCents) + roundCents((i.suggestedMaterialsCents ?? 0) * (1 + r.materialMarkupPct / 100));
}

export function linesForItems(items: RequestItem[], r: RateSettings): PricedLine[] {
  return items.flatMap((i) => {
    // Nothing to estimate from means zero hours, which can't be sent. A made-up hour would quietly underprice the work.
    const hours = i.suggestedHours ?? 0;
    const out: PricedLine[] = [{ kind: "labour", description: i.text, quantity: hours, unit: "hr", unitPriceCents: r.labourRateCents, costCents: roundCents(hours * r.labourCostCents) }];
    if (i.suggestedMaterialsCents) out.push({
      kind: "material", description: `Materials: ${i.text.charAt(0).toLowerCase()}${i.text.slice(1)}`, quantity: 1, unit: "ea",
      unitPriceCents: roundCents(i.suggestedMaterialsCents * (1 + r.materialMarkupPct / 100)), costCents: i.suggestedMaterialsCents,
    });
    return out;
  });
}

async function openItems(ctx: Ctx, ids: string[]) {
  const items = await ctx.tx.select().from(schema.requestItems).where(inArray(schema.requestItems.id, ids)).orderBy(schema.requestItems.position).for("update");
  if (!items.length || items.length !== new Set(ids).size) throw new NotFoundError("That request");
  if (new Set(items.map((i) => i.jobId)).size > 1) throw new UserError("Those requests belong to different jobs.");
  if (items.some((i) => i.changeOrderId)) throw new UserError("One of these is already on a change order.");
  return items;
}

/** Drafts a change order from requests the contractor has decided are extra. `free` keeps the price visible, then discounts it. */
export async function priceItems(ctx: Ctx, ids: string[], opts?: { free?: boolean }) {
  const items = await openItems(ctx, ids);
  const jobId = items[0].jobId;
  const lines = linesForItems(items, ctx.business.rates);
  const gross = lines.reduce((t, l) => t + lineAmount(l.quantity, l.unitPriceCents), 0);
  const quote = await quoteOf(ctx, jobId);
  const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
  const pair = items.length === 2 ? `${items[0].text}, and ${lower(items[1].text)}` : "";
  const title = items.length === 1 ? items[0].text : pair && pair.length <= 90 ? pair : `${items[0].text}, plus ${plural(items.length - 1, "more item")}`;
  const co = await createChangeOrder(ctx, jobId, {
    title: title.length > 90 ? `${title.slice(0, 87)}...` : title, reason: "Requested by the customer. Not part of the original agreement.", scope: items.map((i) => i.text),
    lines, discountCents: opts?.free ? gross : 0, taxes: quote.taxes, daysImpact: 0,
  });
  for (const i of items) await ctx.tx.update(schema.requestItems).set({
    decision: opts?.free ? "goodwill" : "billable", goodwillCents: opts?.free ? (itemValue(i, ctx.business.rates) ?? 0) : 0, changeOrderId: co.id, decidedAt: (ctx.at ?? new Date()),
  }).where(eq(schema.requestItems.id, i.id));
  return co;
}

export async function decideItem(ctx: Ctx, id: string, decision: "included" | "goodwill" | "declined" | "clarify" | "pending", goodwillCents = 0) {
  const [item] = await openItems(ctx, [id]);
  await ctx.tx.update(schema.requestItems).set({ decision, goodwillCents: decision === "goodwill" ? Math.max(0, goodwillCents) : 0, decidedAt: decision === "pending" ? null : (ctx.at ?? new Date()) })
    .where(eq(schema.requestItems.id, id));
  const word = { included: "already part of the agreement", goodwill: "free, as a goodwill gesture", declined: "not going ahead", clarify: "waiting on the customer to explain", pending: "undecided again" }[decision];
  await log(ctx, item.jobId, "request.decided", `Marked “${item.text}” as ${word}`);
  return item;
}

export async function addItem(ctx: Ctx, requestId: string, text: string) {
  const [req] = await ctx.tx.select().from(schema.requests).where(eq(schema.requests.id, requestId));
  if (!req) throw new NotFoundError("That request");
  await ctx.tx.insert(schema.requestItems).values({
    businessId: ctx.business.id, jobId: req.jobId, requestId, text, classification: "unclear", confidence: 0, reason: "You added this one by hand, so it hasn't been compared with the agreement.",
    evidence: [], action: "review", position: 99,
  });
}
