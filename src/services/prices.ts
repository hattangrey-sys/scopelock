import { and, asc, count, eq, ilike, inArray, isNotNull, or, sql } from "drizzle-orm";
import { schema } from "@/db";
import type { PriceUse } from "@/db/schema";
import { NotFoundError, UserError } from "@/lib/errors";
import { money, plural, today } from "@/lib/format";
import { coverageOf, keyOf, MAX_ROWS, parseCsv, readRows, type Mapping } from "@/lib/price-list";
import { log, type Ctx } from "./core";

export type PriceItem = typeof schema.priceItems.$inferSelect;
const t = schema.priceItems;
const MAX_ITEMS = 20_000;

export async function searchPrices(ctx: Ctx, q: string, limit = 25): Promise<PriceItem[]> {
  const words = q.trim().split(/\s+/).filter(Boolean).slice(0, 6).map((w) => `%${w.replace(/[\\%_]/g, "\\$&")}%`);
  return ctx.tx.select().from(t).where(words.length ? and(...words.map((w) => or(ilike(t.name, w), ilike(t.supplier, w), ilike(t.code, w)))) : undefined)
    .orderBy(sql`${t.useFor} is null`, asc(t.name)).limit(limit);
}

export const countPrices = async (ctx: Ctx) => (await ctx.tx.select({ n: count() }).from(t))[0].n;

/** The products new quotes use, by surface. */
export async function chosenProducts(ctx: Ctx): Promise<Partial<Record<PriceUse, PriceItem>>> {
  const rows = await ctx.tx.select().from(t).where(isNotNull(t.useFor));
  return Object.fromEntries(rows.map((r) => [r.useFor!, r]));
}

export type PriceInput = { supplier: string; code: string | null; name: string; unit: string; costCents: number; coverageSqft: number | null; useFor: PriceUse | null; pricedOn: string };

export async function savePrice(ctx: Ctx, id: string | null, p: PriceInput) {
  if (p.costCents <= 0) throw new UserError("Enter a price above zero.");
  if (p.pricedOn > today(ctx.business.timezone, ctx.at)) throw new UserError("That date is in the future.");
  if (p.useFor && !coverageOf(p, ctx.business.rates.sqftPerGallon)) throw new UserError("Say how many square feet one covers, so quotes can work out how many to buy.");
  const matchKey = keyOf(p.supplier, p);
  const [same] = await ctx.tx.select().from(t).where(eq(t.matchKey, matchKey));
  if (same && same.id !== id) throw new UserError(`${same.name}${same.supplier ? ` from ${same.supplier}` : ""} is already in your price book. Edit that one instead.`);
  if (p.useFor) await ctx.tx.update(t).set({ useFor: null }).where(eq(t.useFor, p.useFor));
  if (!id) {
    if ((await countPrices(ctx)) >= MAX_ITEMS) throw new UserError("Your price book is full. Remove some products first.");
    const [row] = await ctx.tx.insert(t).values({ businessId: ctx.business.id, ...p, matchKey, createdAt: ctx.at }).returning();
    return row;
  }
  const [old] = await ctx.tx.select().from(t).where(eq(t.id, id));
  if (!old) throw new NotFoundError("That product");
  const moved = old.costCents !== p.costCents;
  const [row] = await ctx.tx.update(t).set({ ...p, matchKey, ...(moved ? { previousCents: old.costCents, previousOn: old.pricedOn, source: "typed" as const, fileName: null } : {}) }).where(eq(t.id, id)).returning();
  return row;
}

export async function removePrice(ctx: Ctx, id: string) {
  const [row] = await ctx.tx.delete(t).where(eq(t.id, id)).returning();
  if (!row) throw new NotFoundError("That product");
}

export type ImportResult = { added: number; changed: number; same: number; older: number; skipped: number; up: number; down: number };

/** Reads the file again on the server with the columns the contractor chose. A newer price keeps the one it replaced beside it. */
export async function importPrices(ctx: Ctx, input: { supplier: string; pricedOn: string; fileName: string; csv: string; header: number; map: Mapping }): Promise<ImportResult> {
  const supplier = input.supplier.trim();
  if (input.pricedOn > today(ctx.business.timezone, ctx.at)) throw new UserError("That date is in the future.");
  if (input.map.name === undefined || input.map.cost === undefined) throw new UserError("Choose which columns hold the product name and the price.");
  const { rows, skipped } = readRows(parseCsv(input.csv), input.header, input.map);
  if (!rows.length) throw new UserError("No products with prices were found in that file. Check the columns you chose.");
  if (rows.length > MAX_ROWS) throw new UserError(`That list has ${rows.length.toLocaleString("en-CA")} products. Import up to ${MAX_ROWS.toLocaleString("en-CA")} at a time.`);
  const out: ImportResult = { added: 0, changed: 0, same: 0, older: 0, skipped: skipped.length, up: 0, down: 0 };
  const keyed = rows.map((r) => ({ ...r, matchKey: keyOf(supplier, r) }));
  const old = new Map<string, PriceItem>();
  for (let i = 0; i < keyed.length; i += 1000) for (const r of await ctx.tx.select().from(t).where(inArray(t.matchKey, keyed.slice(i, i + 1000).map((k) => k.matchKey)))) old.set(r.matchKey, r);
  const values = keyed.flatMap((r) => {
    const was = old.get(r.matchKey);
    if (was && was.pricedOn > input.pricedOn) { out.older++; return []; }
    const moved = was && was.costCents !== r.costCents;
    if (!was) out.added++; else if (!moved) out.same++; else { out.changed++; if (r.costCents > was.costCents) out.up++; else out.down++; }
    return [{
      businessId: ctx.business.id, supplier, code: r.code, name: r.name, unit: r.unit, costCents: r.costCents, coverageSqft: r.coverageSqft ?? was?.coverageSqft ?? null, matchKey: r.matchKey,
      source: "file" as const, fileName: input.fileName.slice(0, 200), pricedOn: input.pricedOn, previousCents: moved ? was.costCents : (was?.previousCents ?? null), previousOn: moved ? was.pricedOn : (was?.previousOn ?? null), createdAt: ctx.at,
    }];
  });
  if ((await countPrices(ctx)) + out.added > MAX_ITEMS) throw new UserError(`That would take your price book past ${MAX_ITEMS.toLocaleString("en-CA")} products. Remove some first.`);
  const x = (c: string) => sql.raw(`excluded.${c}`);
  for (let i = 0; i < values.length; i += 500) await ctx.tx.insert(t).values(values.slice(i, i + 500)).onConflictDoUpdate({
    target: [t.businessId, t.matchKey],
    set: { code: x("code"), name: x("name"), unit: x("unit"), costCents: x("cost_cents"), coverageSqft: x("coverage_sqft"), source: x("source"), fileName: x("file_name"), pricedOn: x("priced_on"), previousCents: x("previous_cents"), previousOn: x("previous_on") },
  });
  await log(ctx, null, "prices.imported", `Imported ${plural(rows.length, "price")}${supplier ? ` from ${supplier}` : ""}`);
  return out;
}

export async function removeSupplier(ctx: Ctx, supplier: string) {
  const gone = await ctx.tx.delete(t).where(eq(t.supplier, supplier)).returning({ id: t.id });
  await log(ctx, null, "prices.removed", `Removed ${plural(gone.length, "product")}${supplier ? ` from ${supplier}` : ""} from the price book`);
  return gone.length;
}

export const suppliersOf = async (ctx: Ctx) => (await ctx.tx.execute<{ supplier: string; n: number; newest: string; oldest: string }>(
  sql`select supplier, count(*)::int n, max(priced_on)::text newest, min(priced_on)::text oldest from price_items group by supplier order by supplier`)).rows;

/** One answer for the assistant: what the contractor's own book says, never a market price. */
export const describePrice = (p: PriceItem, b: Ctx["business"]) => `${p.name}: ${money(p.costCents, b)}${p.unit === "ea" ? "" : ` per ${p.unit}`}`;
