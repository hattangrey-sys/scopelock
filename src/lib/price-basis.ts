import { z } from "zod";
import { addDays } from "./format";
import type { PricedLine } from "./money";

/** Where the cost on a line came from. It never appears on anything a customer sees. */
export const lineBasis = z.discriminatedUnion("from", [
  z.object({ from: z.literal("book"), item: z.uuid(), supplier: z.string().max(100), on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
  z.object({ from: z.literal("rates") }),
  z.object({ from: z.literal("typed") }),
  z.object({ from: z.literal("guess") }),
  z.object({ from: z.literal("history"), jobs: z.number().int().min(1).max(10_000), pct: z.number().min(-90).max(900) }),
]);
export type LineBasis = z.infer<typeof lineBasis>;

/** Paint and lumber prices move, so an old price is still shown but no longer counted as firm. */
export const OLD_AFTER_DAYS = 120;
export const isOld = (on: string, today: string) => addDays(on, OLD_AFTER_DAYS) < today;

export function basisText(b: LineBasis | null | undefined, kind: PricedLine["kind"], date: (d: string) => string, today: string): { text: string; check: boolean } | null {
  if (!b) return null;
  switch (b.from) {
    case "book": return { text: `${b.supplier || "Your price book"}, ${date(b.on)}${isOld(b.on, today) ? ". Check it's still right" : ""}`, check: isOld(b.on, today) };
    case "rates": return { text: kind === "labour" ? "Your hourly rate and working speed" : "Your usual rate, not a supplier's price", check: false };
    case "history": return { text: `Adjusted by ${b.pct > 0 ? "+" : ""}${b.pct}% from ${b.jobs} finished jobs`, check: false };
    case "typed": return { text: "You entered this", check: false };
    case "guess": return { text: "Placeholder. Set it yourself before you send this", check: true };
  }
}

export type Confidence = { level: "High" | "Medium" | "Low"; parts: { label: string; cents: number; tone: "firm" | "fair" | "weak" }[] };

/**
 * How much of a price rests on something solid. It is a sum anyone can redo: firm sources count in full, your own
 * general rates count for 70%, prices that are old or have no recorded source for half, and placeholders for nothing.
 */
export function confidence(lines: PricedLine[], today: string): Confidence | null {
  const t = { book: 0, typed: 0, history: 0, rates: 0, old: 0, none: 0, guess: 0 };
  for (const l of lines) {
    if (l.optional && !l.selected) continue;
    const cents = Math.max(0, Math.round(l.quantity * l.unitPriceCents)), b = l.basis;
    t[!b ? "none" : b.from === "book" ? (isOld(b.on, today) ? "old" : "book") : b.from] += cents;
  }
  const all = Object.values(t).reduce((a, b) => a + b, 0);
  if (!all) return null;
  const score = (t.book + t.typed + t.history + 0.7 * t.rates + 0.5 * (t.old + t.none)) / all;
  const parts: Confidence["parts"] = [
    { label: "Supplier prices", cents: t.book, tone: "firm" }, { label: "You entered", cents: t.typed, tone: "firm" }, { label: "Your finished jobs", cents: t.history, tone: "firm" },
    { label: "Your usual rates", cents: t.rates, tone: "fair" }, { label: "Old supplier prices", cents: t.old, tone: "weak" }, { label: "No source recorded", cents: t.none, tone: "weak" }, { label: "Placeholders", cents: t.guess, tone: "weak" },
  ];
  return { level: score >= 0.85 ? "High" : score >= 0.6 ? "Medium" : "Low", parts: parts.filter((p) => p.cents > 0) };
}
