import type { Metadata } from "next";
import Link from "next/link";
import { Empty, PageHead, Section } from "@/components/bits";
import { read } from "@/lib/ctx";
import { day, money, plural, today } from "@/lib/format";
import { isOld } from "@/lib/price-basis";
import { chosenProducts, countPrices, searchPrices, suppliersOf } from "@/services/prices";
import { ImportList, Product, RemoveList } from "./price-forms";

export const metadata: Metadata = { title: "Price book" };
const USES = [["walls", "Walls"], ["ceiling", "Ceilings"], ["trim", "Trim and doors"], ["primer", "Primer"]] as const;
const SHOWN = 60;

export default async function Prices({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = String((await searchParams).q ?? "").slice(0, 100);
  const { b, items, n, chosen, suppliers } = await read(async (c) => ({ b: c.business, items: await searchPrices(c, q, SHOWN + 1), n: await countPrices(c), chosen: await chosenProducts(c), suppliers: await suppliersOf(c) }));
  const now = today(b.timezone), metric = b.units === "metric", fmt = { locale: b.locale, currency: b.currency, timezone: b.timezone }, m = (c: number) => money(c, b);
  const names = suppliers.map((s) => s.supplier).filter(Boolean), common = { today: now, metric, suppliers: names, fmt };
  return (
    <div>
      <PageHead title="Price book" sub="What your materials cost you, with where each price came from and when."><ImportList {...common} /><Product {...common} /></PageHead>
      <p className="mb-9 max-w-2xl text-sm text-muted">These are prices you typed or imported. There&apos;s no live link to any supplier, so check anything marked old before you rely on it.</p>
      <Section title="Used on new quotes">
        <p className="-mt-1 mb-4 max-w-2xl text-soft">Choose a product for each surface, and drafts work out how many to buy and charge your {b.rates.materialMarkupPct}% markup.</p>
        <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">{USES.map(([k, label]) => { const p = chosen[k]; return <div key={k} className={p ? "scope-in py-1.5" : "scope-out py-1.5"}><dt className="text-sm text-muted">{label}</dt><dd className="mt-0.5">{p ? <><span className="font-semibold break-words">{p.name}</span><span className="block text-sm text-soft">{m(p.costCents)}/{p.unit}, {p.supplier || "added by you"}</span></> : <span className="text-soft">Your usual paint price, {m(metric ? Math.round(b.rates.paintPerGallonCents / 3.78541) : b.rates.paintPerGallonCents)} a {metric ? "litre" : "gallon"}</span>}</dd></div>; })}</dl>
      </Section>
      <Section title={n ? plural(n, "product") : "Products"} className="mt-12">
        {n ? <form className="mb-4 flex max-w-xl gap-2" role="search"><input className="field" type="search" name="q" defaultValue={q} aria-label="Search the price book" placeholder="Search by name, code or supplier" /><button className="btn btn-line">Search</button></form> : null}
        {items.length ? <div className="rows border-y">{items.slice(0, SHOWN).map((p) => { const old = isOld(p.pricedOn, now), up = p.previousCents ? p.costCents - p.previousCents : 0; return (
          <Product key={p.id} {...common} item={p}><span className="grid grid-cols-[1fr_auto] items-center gap-x-5 gap-y-1 py-3.5 text-left hover:bg-raised/50">
            <span className="min-w-0"><span className="block font-medium break-words">{p.name}</span><span className="block text-sm text-muted">{[p.supplier || "Added by you", p.code ? `#${p.code}` : null, p.useFor ? `used for ${USES.find(([k]) => k === p.useFor)![1].toLowerCase()}` : null].filter(Boolean).join(", ")}</span></span>
            <span className="text-right"><span className="block font-semibold">{m(p.costCents)}<span className="text-sm font-normal text-muted">/{p.unit}</span></span><span className={`block text-sm ${old ? "text-amber-text" : "text-muted"}`}>{old ? "Old: " : ""}{day(p.pricedOn, b, { month: "short", day: "numeric", year: "numeric" })}{up && p.previousCents ? <span className={up > 0 ? "text-amber-text" : "text-lime-text"}>, {up > 0 ? "up" : "down"} {Math.max(1, Math.round((Math.abs(up) / p.previousCents) * 100))}%</span> : null}</span></span></span></Product>); })}</div>
          : q ? <p className="text-soft">Nothing matches “{q}”. <Link className="link" href="/app/prices">Show everything</Link></p>
          : <Empty title="No products yet">Add the paint you buy most, or import a price list. Most suppliers will email contractors one: save it as CSV from Excel or Google Sheets.</Empty>}
        {items.length > SHOWN ? <p className="mt-3 text-sm text-muted">Showing the first {SHOWN}. Search to find the rest.</p> : null}
      </Section>
      {suppliers.length ? <Section title="By supplier" className="mt-12"><div className="rows border-y">{suppliers.map((s) => <div key={s.supplier} className="flex items-center justify-between gap-4 py-3"><span><span className="block font-medium">{s.supplier || "No supplier given"}</span><span className={`text-sm ${isOld(s.newest, now) ? "text-amber-text" : "text-muted"}`}>{plural(s.n, "product")}, newest price {day(s.newest, b)}</span></span><RemoveList supplier={s.supplier} n={s.n} /></div>)}</div></Section> : null}
    </div>
  );
}
