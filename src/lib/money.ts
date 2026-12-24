import type { TaxLine } from "./settings";

/** Rounds halves away from zero, so credits round the same way as charges. */
export const roundCents = (n: number) => Math.sign(n) * Math.round(Math.abs(n) + 1e-9);

/** Works in hundredths of a unit so 2.35 x $65.00 has no floating-point drift. */
export const lineAmount = (quantity: number, unitPriceCents: number) =>
  roundCents((Math.round(quantity * 100) * unitPriceCents) / 100);

export type PricedLine = {
  kind: "labour" | "material" | "fee";
  description: string;
  quantity: number;
  unit: string;
  unitPriceCents: number;
  costCents: number;
  optional?: boolean;
  selected?: boolean;
};

/** Optional extras count only once the customer has picked them. */
export const isCounted = (l: { optional?: boolean; selected?: boolean }) => !l.optional || l.selected === true;

export type Totals = {
  labourCents: number;
  materialCents: number;
  feeCents: number;
  discountCents: number;
  subtotalCents: number;
  taxLines: { name: string; rate: number; amountCents: number }[];
  taxCents: number;
  totalCents: number;
  costCents: number;
  /** Before tax. */
  profitCents: number;
  marginPct: number | null;
};

export function computeTotals(lines: PricedLine[], discountCents: number, taxes: TaxLine[]): Totals {
  const counted = lines.filter(isCounted);
  const sum = (kind: PricedLine["kind"]) =>
    counted.filter((l) => l.kind === kind).reduce((t, l) => t + lineAmount(l.quantity, l.unitPriceCents), 0);
  const labourCents = sum("labour");
  const materialCents = sum("material");
  const feeCents = sum("fee");
  const gross = labourCents + materialCents + feeCents;
  const discount = Math.max(0, Math.min(discountCents, Math.max(0, gross)));
  const subtotalCents = gross - discount;
  const taxLines = taxes.map((t) => ({ ...t, amountCents: roundCents((subtotalCents * t.rate) / 100_000) }));
  const taxCents = taxLines.reduce((t, l) => t + l.amountCents, 0);
  const costCents = counted.reduce((t, l) => t + l.costCents, 0);
  const profitCents = subtotalCents - costCents;
  return {
    labourCents, materialCents, feeCents, discountCents: discount, subtotalCents, taxLines, taxCents,
    totalCents: subtotalCents + taxCents, costCents, profitCents,
    marginPct: subtotalCents > 0 ? Math.round((profitCents / subtotalCents) * 1000) / 10 : null,
  };
}

export type InvoiceState = "draft" | "void" | "unpaid" | "partial" | "paid" | "overdue" | "refunded";

/** Payment status is always derived from the payments themselves, so it can't drift from them. */
export function invoiceState(
  inv: { status: string; totalCents: number; dueDate: string },
  payments: { kind: string; amountCents: number }[],
  today: string,
): { state: InvoiceState; paidCents: number; dueCents: number; refundedCents: number } {
  const received = payments.filter((p) => p.kind !== "refund").reduce((t, p) => t + p.amountCents, 0);
  const refundedCents = payments.filter((p) => p.kind === "refund").reduce((t, p) => t + p.amountCents, 0);
  const paidCents = received - refundedCents;
  const dueCents = inv.totalCents - paidCents;
  let state: InvoiceState;
  if (inv.status === "void") state = "void";
  else if (inv.status === "draft") state = "draft";
  else if (refundedCents > 0 && paidCents <= 0) state = "refunded";
  else if (dueCents <= 0) state = "paid";
  else if (inv.dueDate < today) state = "overdue";
  else state = paidCents > 0 ? "partial" : "unpaid";
  return { state, paidCents, dueCents: Math.max(0, dueCents), refundedCents };
}

export type JobProfit = {
  quotedCents: number;
  extrasCents: number;
  revenueCents: number;
  estimatedCostCents: number;
  actualCostCents: number;
  forecastCostCents: number;
  estimatedProfitCents: number;
  forecastProfitCents: number;
  forecastMarginPct: number | null;
};

/**
 * All figures are before tax: tax collected isn't income. While a job is open the forecast takes the larger of
 * estimated and actual cost per category, so half-entered costs never make a job look better than planned.
 */
export function jobProfit(input: {
  quotedCents: number;
  extrasCents: number;
  estimated: { labour: number; material: number; other: number };
  actual: { labour: number; material: number; other: number };
  complete: boolean;
}): JobProfit {
  const { estimated: e, actual: a } = input;
  const revenueCents = input.quotedCents + input.extrasCents;
  const estimatedCostCents = e.labour + e.material + e.other;
  const actualCostCents = a.labour + a.material + a.other;
  const forecastCostCents =
    input.complete && actualCostCents > 0
      ? actualCostCents
      : Math.max(e.labour, a.labour) + Math.max(e.material, a.material) + Math.max(e.other, a.other);
  const forecastProfitCents = revenueCents - forecastCostCents;
  return {
    quotedCents: input.quotedCents, extrasCents: input.extrasCents, revenueCents, estimatedCostCents, actualCostCents,
    forecastCostCents, estimatedProfitCents: revenueCents - estimatedCostCents, forecastProfitCents,
    forecastMarginPct: revenueCents > 0 ? Math.round((forecastProfitCents / revenueCents) * 1000) / 10 : null,
  };
}
