import { describe, expect, it } from "vitest";
import { addDays, today, zonedToUtc } from "@/lib/format";
import { computeTotals, invoiceState, jobProfit, lineAmount, type PricedLine } from "@/lib/money";
import { CA_REGIONS } from "@/lib/settings";

const line = (unitPriceCents: number, over: Partial<PricedLine> = {}): PricedLine => ({ kind: "labour", description: "x", quantity: 1, unit: "ea", unitPriceCents, costCents: 0, ...over });

describe("totals", () => {
  it("adds labour, materials, fees, discount and tax", () => {
    const t = computeTotals([line(80_000, { costCents: 40_000 }), line(40_000, { kind: "material", costCents: 30_000 }), line(5000, { kind: "fee" })], 10_000, CA_REGIONS.ON.taxes);
    expect(t).toMatchObject({ labourCents: 80_000, materialCents: 40_000, feeCents: 5000, subtotalCents: 115_000, taxCents: 14_950, totalCents: 129_950, costCents: 70_000, profitCents: 45_000, marginPct: 39.1 });
  });
  it("handles Quebec's two taxes to the cent, each on the pre-tax price", () => {
    expect(computeTotals([line(100_01)], 0, CA_REGIONS.QC.taxes).taxLines.map((x) => x.amountCents)).toEqual([500, 998]);
  });
  it("has no floating point drift", () => {
    expect(lineAmount(1.1, 110)).toBe(121);
    expect(lineAmount(0.07, 10_000)).toBe(700);
    expect(lineAmount(2.35, 6500)).toBe(15_275);
  });
  it("rounds credits the same way as charges", () => expect(lineAmount(0.5, -5)).toBe(-lineAmount(0.5, 5)));
  it("leaves unpicked optional extras out", () => {
    expect(computeTotals([line(1000), line(500, { optional: true }), line(200, { optional: true, selected: true })], 0, []).totalCents).toBe(1200);
  });
  it("never discounts below zero", () => expect(computeTotals([line(1000)], 99_999, CA_REGIONS.ON.taxes).totalCents).toBe(0));
});

describe("invoice status comes from payments", () => {
  const inv = { status: "sent", totalCents: 1000, dueDate: "2026-03-10" };
  const s = (pays: [string, number][], today = "2026-03-10", status = "sent") => invoiceState({ ...inv, status }, pays.map(([kind, amountCents]) => ({ kind, amountCents })), today);
  it("covers every state", () => {
    expect(s([]).state).toBe("unpaid");
    expect(s([], "2026-03-11").state).toBe("overdue");
    expect(s([["deposit", 400]])).toMatchObject({ state: "partial", dueCents: 600 });
    expect(s([["deposit", 400], ["payment", 600]], "2026-04-01")).toMatchObject({ state: "paid", dueCents: 0 });
    expect(s([["payment", 1000], ["refund", 1000]]).state).toBe("refunded");
    expect(s([], "2026-04-01", "draft").state).toBe("draft");
    expect(s([], "2026-04-01", "void").state).toBe("void");
  });
});

describe("profit", () => {
  const base = { quotedCents: 100_000, extrasCents: 20_000, estimated: { labour: 40_000, material: 20_000, other: 0 } };
  it("doesn't flatter an open job with half-entered costs", () => {
    const p = jobProfit({ ...base, actual: { labour: 10_000, material: 35_000, other: 5000 }, complete: false });
    expect(p).toMatchObject({ revenueCents: 120_000, forecastCostCents: 80_000, forecastProfitCents: 40_000, estimatedProfitCents: 60_000, forecastMarginPct: 33.3 });
  });
  it("uses real costs once the job is done, and shows a loss as a loss", () => {
    expect(jobProfit({ ...base, actual: { labour: 100_000, material: 30_000, other: 0 }, complete: true }).forecastProfitCents).toBe(-10_000);
    expect(jobProfit({ ...base, actual: { labour: 0, material: 0, other: 0 }, complete: true }).forecastProfitCents).toBe(60_000);
  });
});

describe("dates follow the business's own time zone", () => {
  it("knows it is still yesterday in Vancouver", () => {
    const t = new Date("2026-07-02T05:30:00Z");
    expect([today("America/Vancouver", t), today("America/Toronto", t)]).toEqual(["2026-07-01", "2026-07-02"]);
  });
  it("adds days across a clock change", () => expect(addDays("2026-03-07", 2)).toBe("2026-03-09"));
  it("reads appointment times in local time, summer and winter", () => {
    expect(zonedToUtc("2026-07-01T09:00", "America/Toronto").toISOString()).toBe("2026-07-01T13:00:00.000Z");
    expect(zonedToUtc("2026-12-01T09:00", "America/Toronto").toISOString()).toBe("2026-12-01T14:00:00.000Z");
  });
});
