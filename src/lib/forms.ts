import { z } from "zod";
import { LINE_KINDS } from "./money";
import { lineBasis } from "./price-basis";
import { taxLineSchema } from "./settings";

const blank = (v: unknown) => (typeof v === "string" && !v.trim() ? null : v);
export const text = (label: string, max = 200) => z.string({ error: `Enter ${label}.` }).trim().min(1, `Enter ${label}.`).max(max, `That's too long: ${max} characters at most.`);
export const maybe = (max = 300) => z.preprocess(blank, z.string().trim().max(max, `That's too long: ${max} characters at most.`).nullable());
export const maybeEmail = z.preprocess(blank, z.email("That email address doesn't look right.").max(200).toLowerCase().nullable());
export const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date.").refine((d) => !Number.isNaN(Date.parse(d)), "Choose a date.");
export const maybeDate = z.preprocess(blank, date.nullable());
export const id = z.uuid("That record wasn't found.");
export const cents = z.number("Enter an amount.").int().min(0, "Amounts can't be negative.").max(100_000_000, "That amount is too large.");
export const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.").max(200));
export const password = z.string().min(10, "Use at least 10 characters.").max(200);
export const localTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Choose a date and time.");

export const line = z.object({
  kind: z.enum(LINE_KINDS), description: text("a description for every line", 300),
  quantity: z.number("Enter a quantity.").min(0, "Quantities can't be negative.").max(1_000_000), unit: z.string().trim().max(12).transform((u) => u || "ea"),
  /** Negative prices are credits, which only make sense on change orders. */
  unitPriceCents: z.number("Enter a price.").int().min(-100_000_000).max(100_000_000), costCents: z.number().int().min(0).max(100_000_000),
  optional: z.boolean().optional(), selected: z.boolean().optional(), basis: lineBasis.nullish(),
});
export const lines = z.array(line).max(200, "That's more lines than a document can hold.");
export const scopeLines = z.array(z.object({ kind: z.enum(["included", "excluded", "condition", "assumption"]), text: z.string().trim().max(500, "Keep each scope line under 500 characters.") })).max(200);
export const taxes = z.array(taxLineSchema).max(4);
export const customer = z.object({ name: text("the customer's name", 120), email: maybeEmail, phone: maybe(40), address: maybe(), city: maybe(100), region: maybe(100), postalCode: maybe(20), notes: maybe(2000) });
