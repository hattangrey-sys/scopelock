"use client";
import { BookOpen, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { searchPrices } from "@/app/app/actions";
import { day, money, plural, today } from "@/lib/format";
import { computeTotals, KIND_NAME, LINE_KINDS, lineAmount, markupFor, priceForMargin, roundCents, withMarkup, type PricedLine } from "@/lib/money";
import { basisText, confidence, isOld } from "@/lib/price-basis";
import type { PriceItem } from "@/services/prices";
import type { Suggestion } from "@/services/learning";
import type { RateSettings, TaxLine } from "@/lib/settings";
import type { ScopeKind } from "@/db/schema";
import { cx, Sheet, useMoneyText } from "./ui";

export type Fmt = { locale: string; currency: string; timezone: string };
export type ELine = PricedLine & { key: string };
export type EScope = { key: string; kind: ScopeKind; text: string };
let n = 0;
export const key = () => `k${Date.now().toString(36)}${n++}`;
export const withKeys = <T extends object>(xs: T[]) => xs.map((x) => ({ ...x, key: key() }));
export const bare = (l: ELine): PricedLine => ({ kind: l.kind, description: l.description, quantity: l.quantity, unit: l.unit, unitPriceCents: l.unitPriceCents, costCents: l.costCents, optional: l.optional, selected: l.selected, basis: l.basis ?? null });

// ---- Scope ----------------------------------------------------------------------------------------------------------
const GROUPS: { kind: ScopeKind; title: string; add: string; hint: string; placeholder: string }[] = [
  { kind: "included", title: "Included", add: "Add included work", hint: "Name the rooms, surfaces and number of coats.", placeholder: "Paint living room walls, two coats" },
  { kind: "excluded", title: "Not included", add: "Add an exclusion", hint: "Exclusions are what make extra work easy to spot later.", placeholder: "Ceilings" },
  { kind: "condition", title: "Conditions", add: "Add a condition", hint: "Anything the price depends on.", placeholder: "Rooms are cleared before we arrive" },
  { kind: "assumption", title: "Assumptions", add: "Add an assumption", hint: "What the price is based on. Your customer sees these.", placeholder: "Wall area is about 900 sq ft" },
];

export function ScopeEditor({ value, onChange }: { value: EScope[]; onChange: (v: EScope[]) => void }) {
  const [fresh, setFresh] = useState<string | null>(null);
  const add = (kind: ScopeKind) => { const k = key(); setFresh(k); onChange([...value, { key: k, kind, text: "" }]); };
  return (
    <div className="grid gap-7">
      {GROUPS.map((g) => {
        const rows = value.filter((v) => v.kind === g.kind);
        return (
          <fieldset key={g.kind} className={cx(g.kind === "included" && rows.length > 0 && "scope-in py-3")}>
            <legend className={cx("mb-1 flex items-baseline gap-2.5", g.kind === "included" && rows.length > 0 && "float-left")}><h3>{g.title}</h3></legend>
            <p className="clear-both mb-2.5 text-sm text-muted">{g.hint}</p>
            <div className="grid gap-2">
              {rows.map((r, i) => (
                <div key={r.key} className="flex items-start gap-1.5">
                  <textarea aria-label={`${g.title}, line ${i + 1}`} rows={1} autoFocus={fresh === r.key} className="field field-sizing-content resize-none" placeholder={g.placeholder} value={r.text}
                    onChange={(e) => onChange(value.map((v) => (v.key === r.key ? { ...v, text: e.target.value.replace(/\n/g, " ") } : v)))} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(g.kind); } }} />
                  <button type="button" aria-label={`Remove “${r.text || "empty line"}”`} className="grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-raised hover:text-red-text" onClick={() => onChange(value.filter((v) => v.key !== r.key))}><Trash2 size={17} /></button>
                </div>))}
              <button type="button" className="btn btn-quiet btn-sm -ml-2 justify-self-start" onClick={() => add(g.kind)}><Plus size={16} aria-hidden />{g.add}</button>
            </div>
          </fieldset>);
      })}
    </div>
  );
}

// ---- Priced lines -----------------------------------------------------------------------------------------------------
const UNITS: [string, string][] = [["hr", "hours"], ["ea", "each"], ["gal", "gallons"], ["pail", "pails"], ["qt", "quarts"], ["sqft", "sq ft"], ["ft", "feet"], ["m2", "m²"], ["m", "metres"], ["L", "litres"], ["day", "days"], ["job", "job"]];

const typed = { basis: { from: "typed" as const } };
function Row({ l, set, remove, fmt, rates, allowOptional, allowCredit }: { rates: RateSettings; l: ELine; set: (p: Partial<ELine>) => void; remove: () => void; fmt: Fmt; allowOptional?: boolean; allowCredit?: boolean }) {
  const price = useMoneyText(l.unitPriceCents, (c) => set({ unitPriceCents: allowCredit ? c : Math.max(0, c), ...(l.basis?.from === "book" ? {} : typed) }));
  const markup = markupFor(l.kind, rates);
  const cost = useMoneyText(l.costCents, (c) => {
    const costCents = Math.max(0, c), each = (total: number) => (l.quantity > 0 && markup !== null ? withMarkup(total / l.quantity, markup) : 0);
    // The price keeps following your cost at your markup until you set a price of your own.
    set({ costCents, ...typed, ...(markup !== null && l.quantity > 0 && l.unitPriceCents === each(l.costCents) ? { unitPriceCents: each(costCents) } : {}) });
  });
  const from = basisText(l.basis, l.kind, (d) => day(d, fmt, { month: "short", day: "numeric", year: "numeric" }), today(fmt.timezone));
  const [qty, setQty] = useState(String(l.quantity));
  const small = "mb-1 block text-[0.78rem] text-muted";
  return (
    <div className="grid grid-cols-6 items-end gap-x-2 gap-y-2.5 py-4 sm:block">
      <div className="contents sm:flex sm:items-start sm:gap-2">
        <select aria-label="Type" className="field order-2 col-span-2 px-2.5 sm:w-[8.6rem] sm:shrink-0" value={l.kind} onChange={(e) => set({ kind: e.target.value as PricedLine["kind"] })}>{LINE_KINDS.map((k) => <option key={k} value={k}>{KIND_NAME[k]}</option>)}</select>
        <textarea aria-label="Description" rows={1} className="field order-1 col-span-5 min-w-0 field-sizing-content resize-none" placeholder="What this line is for" value={l.description} onChange={(e) => set({ description: e.target.value.replace(/\n/g, " ") })} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
        <button type="button" aria-label={`Remove “${l.description || "empty line"}”`} className="order-1 grid size-11 shrink-0 place-items-center justify-self-end rounded-lg text-muted hover:bg-raised hover:text-red-text sm:order-2" onClick={remove}><Trash2 size={17} /></button>
      </div>
      <div className="contents sm:mt-2.5 sm:grid sm:grid-cols-[5.5rem_7rem_1fr_1fr_7rem] sm:items-end sm:gap-2">
        <label className="order-2 col-span-2 sm:order-none sm:col-span-1"><span className={small}>Quantity</span><input className="field" aria-invalid={l.quantity === 0} inputMode="decimal" value={qty} onChange={(e) => {
          setQty(e.target.value);
          const q = Math.max(0, Number(e.target.value) || 0);
          // Your cost moves with the quantity, so the margin stays honest when hours change.
          set({ quantity: q, ...(l.kind === "labour" ? typed : {}), ...(l.quantity > 0 && l.costCents ? { costCents: roundCents((l.costCents / l.quantity) * q) } : {}) });
        }} /></label>
        <label className="order-2 col-span-2 sm:order-none sm:col-span-1"><span className={small}>Unit</span><select className="field px-2.5" value={l.unit} onChange={(e) => set({ unit: e.target.value })}>{(UNITS.some(([u]) => u === l.unit) ? UNITS : [...UNITS, [l.unit, l.unit] as [string, string]]).map(([u, t]) => <option key={u} value={u}>{t}</option>)}</select></label>
        <label className="order-3 col-span-3 sm:order-none sm:col-span-1"><span className={small}>Price each</span><input className="field" inputMode="decimal" placeholder="0" value={price.value} onChange={(e) => price.onChange(e.target.value)} /></label>
        <label className="order-3 col-span-3 sm:order-none sm:col-span-1"><span className={small}>Your total cost (private)</span><input className="field border-dashed" inputMode="decimal" placeholder="0" value={cost.value} onChange={(e) => cost.onChange(e.target.value)} /></label>
        <div className="order-4 col-span-6 flex items-center justify-between gap-3 sm:order-none sm:col-span-1 sm:block sm:text-right"><span className="text-[0.78rem] text-muted">Line total</span><span className="block text-[1.02rem] font-semibold sm:py-2">{money(lineAmount(l.quantity, l.unitPriceCents), fmt)}</span></div>
      </div>
      {from ? <p className={cx("order-5 col-span-6 text-[0.82rem] sm:mt-2", from.check ? "text-amber-text" : "text-muted")}>{from.text}{markup !== null && l.costCents && l.quantity > 0 && l.unitPriceCents === withMarkup(l.costCents / l.quantity, markup) ? `, plus your ${markup}% markup` : ""}</p> : null}
      {allowOptional ? <label className="order-5 col-span-6 inline-flex min-h-9 cursor-pointer items-center gap-2.5 text-sm text-soft sm:mt-2"><input type="checkbox" className="size-4 accent-[var(--lime-text)]" checked={l.optional ?? false} onChange={(e) => set({ optional: e.target.checked, selected: !e.target.checked })} />Optional extra, the customer decides</label> : null}
    </div>
  );
}

export function LinesEditor({ value, onChange, fmt, rates, allowOptional, allowCredit }: { value: ELine[]; onChange: (v: ELine[]) => void; fmt: Fmt; rates: RateSettings; allowOptional?: boolean; allowCredit?: boolean }) {
  const [picking, setPicking] = useState(false);
  const add = (kind: PricedLine["kind"]) => onChange([...value, { key: key(), kind, description: "", quantity: 1, unit: kind === "labour" ? "hr" : "ea", unitPriceCents: kind === "labour" ? rates.labourRateCents : 0, costCents: kind === "labour" ? rates.labourCostCents : 0, optional: false, selected: true, basis: kind === "labour" ? { from: "typed" } : null }]);
  return (
    <div>
      <div className="rows">{value.map((l) => <Row key={l.key} l={l} fmt={fmt} rates={rates} allowOptional={allowOptional} allowCredit={allowCredit} set={(p) => onChange(value.map((v) => (v.key === l.key ? { ...v, ...p } : v)))} remove={() => onChange(value.filter((v) => v.key !== l.key))} />)}</div>
      {!value.length ? <p className="py-3 text-muted">No prices yet.</p> : null}
      <div className="-ml-2 flex flex-wrap gap-1 pt-1">{LINE_KINDS.map((k) => <button key={k} type="button" className="btn btn-quiet btn-sm" onClick={() => add(k)}><Plus size={16} aria-hidden />{KIND_NAME[k]}</button>)}<button type="button" className="btn btn-quiet btn-sm" onClick={() => setPicking(true)}><BookOpen size={16} aria-hidden />From your price book</button></div>
      <Sheet open={picking} onClose={() => setPicking(false)} title="Your price book"><PickPrice fmt={fmt} onPick={(p) => {
        setPicking(false);
        onChange([...value, { key: key(), kind: "material", description: p.name, quantity: 1, unit: p.unit, unitPriceCents: withMarkup(p.costCents, rates.materialMarkupPct), costCents: p.costCents, optional: false, selected: true, basis: { from: "book", item: p.id, supplier: p.supplier, on: p.pricedOn } }]);
      }} /></Sheet>
    </div>
  );
}

function PickPrice({ fmt, onPick }: { fmt: Fmt; onPick: (p: PriceItem) => void }) {
  const [q, setQ] = useState(""), [found, setFound] = useState<PriceItem[] | null>(null), [failed, setFailed] = useState(false), now = today(fmt.timezone);
  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => { try { const r = await searchPrices({ q }); if (live) { setFailed(!r.ok); if (r.ok) setFound(r.data); } } catch { if (live) setFailed(true); } }, q ? 220 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [q]);
  return (
    <div>
      <input className="field" autoFocus type="search" aria-label="Search your price book" placeholder="Search by name, code or supplier" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="mt-3 min-h-40" aria-live="polite">
        {failed ? <p className="py-3 text-red-text">Couldn&apos;t load your prices. Check your connection and try again.</p> : !found ? <p className="py-3 text-muted">Loading...</p>
          : !found.length ? <p className="py-3 text-soft">{q ? "Nothing matches that." : <>Your price book is empty. <a className="link" href="/app/prices" target="_blank" rel="noreferrer">Add products or import a supplier&apos;s list</a>.</>}</p>
          : <div className="rows border-y">{found.map((p) => <button key={p.id} type="button" className="flex w-full items-center justify-between gap-4 py-3 text-left hover:bg-raised/50" onClick={() => onPick(p)}><span className="min-w-0"><span className="block font-medium break-words">{p.name}</span><span className={cx("block text-sm", isOld(p.pricedOn, now) ? "text-amber-text" : "text-muted")}>{p.supplier || "Added by you"}, {day(p.pricedOn, fmt)}{isOld(p.pricedOn, now) ? ". Check it's still right" : ""}</span></span><span className="shrink-0 font-medium">{money(p.costCents, fmt)}<span className="text-sm text-muted">/{p.unit}</span></span></button>)}</div>}
      </div>
    </div>);
}

const WHAT = { labour: "labour", material: "materials", equipment: "equipment", subcontractor: "subcontractors" } as const;
/** What finished jobs of this kind suggest. It changes nothing until the contractor asks it to. */
export function HistoryHints({ suggestions, lines, onChange }: { suggestions: Suggestion[]; lines: ELine[]; onChange: (l: ELine[]) => void }) {
  const open = suggestions.filter((s) => lines.some((l) => l.kind === s.kind && l.costCents > 0) && !lines.some((l) => l.kind === s.kind && l.basis?.from === "history"));
  if (!open.length) return null;
  const apply = (s: Suggestion) => onChange(lines.map((l) => {
    if (l.kind !== s.kind || !l.costCents) return l;
    const k = 1 + s.pct / 100, basis = { from: "history" as const, jobs: s.jobs, pct: s.pct };
    if (l.unit === "hr" && l.quantity > 0) { const quantity = Math.round(l.quantity * k * 4) / 4; return { ...l, key: key(), quantity, costCents: roundCents((l.costCents / l.quantity) * quantity), basis }; }
    return { ...l, unitPriceCents: roundCents(l.unitPriceCents * k), costCents: roundCents(l.costCents * k), basis };
  }));
  return <div className="mt-3 mb-3 grid gap-2">{open.map((s) => <div key={s.kind} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber/50 bg-amber-wash px-4 py-3 text-sm">
    <p className="min-w-0 flex-1 basis-64">{s.over} of your last {plural(s.jobs, "finished job")} like this ({s.typeName.toLowerCase()}) cost more in {WHAT[s.kind]} than planned, typically by {s.pct}%.</p><button type="button" className="btn btn-line btn-sm" onClick={() => apply(s)}>Add {s.pct}% to {WHAT[s.kind]}</button></div>)}</div>;
}

export function TaxPicker({ taxes, defaults, onChange }: { taxes: TaxLine[]; defaults: TaxLine[]; onChange: (t: TaxLine[]) => void }) {
  if (!defaults.length) return null;
  const on = taxes.length > 0;
  return <label className="inline-flex min-h-9 cursor-pointer items-center gap-2.5 text-sm text-soft"><input type="checkbox" className="size-4 accent-[var(--lime-text)]" checked={on} onChange={(e) => onChange(e.target.checked ? defaults : [])} />Charge {(on ? taxes : defaults).map((t) => `${t.name} ${t.rate / 1000}%`).join(" and ")}</label>;
}

/** The customer's total, and beside it the contractor's own margin, which never leaves this screen. */
export function Totals({ lines, discountCents, taxes, fmt, previous, targetPct = 0, onScale }: { lines: PricedLine[]; discountCents: number; taxes: TaxLine[]; fmt: Fmt; previous?: number; targetPct?: number; onScale?: (factor: number) => void }) {
  const t = computeTotals(lines, discountCents, taxes), m = (c: number) => money(c, fmt);
  const row = (label: string, v: string, strong?: boolean) => <div className={cx("flex justify-between gap-6", strong ? "wide border-t pt-2.5 text-[1.15rem]" : "text-soft")}><dt>{label}</dt><dd>{v}</dd></div>;
  const sure = confidence(lines, today(fmt.timezone)), want = priceForMargin(t.costCents, targetPct), gross = t.subtotalCents + t.discountCents;
  const short = want !== null && t.subtotalCents > 0 && t.subtotalCents < want - 100 ? want : null;
  const extras = lines.filter((l) => l.optional).reduce((s, l) => s + lineAmount(l.quantity, l.unitPriceCents), 0);
  return (
    <div>
      <dl className="grid gap-2">
        {t.labourCents ? row("Labour", m(t.labourCents)) : null}{t.materialCents ? row("Materials", m(t.materialCents)) : null}{t.equipmentCents ? row("Equipment", m(t.equipmentCents)) : null}{t.subcontractorCents ? row("Subcontractors", m(t.subcontractorCents)) : null}{t.feeCents ? row("Fees", m(t.feeCents)) : null}
        {t.discountCents ? row("Discount", `-${m(t.discountCents)}`) : null}{t.taxLines.map((x) => <div key={x.name} className="contents">{row(`${x.name} ${x.rate / 1000}%`, m(x.amountCents))}</div>)}
        {row("Total", m(t.totalCents), true)}
        {previous !== undefined ? row("New project total", m(previous + t.totalCents)) : null}
        {extras ? row("Optional extras, before tax", m(extras)) : null}
      </dl>
      <div className="mt-4 rounded-lg border border-dashed border-line-strong px-4 py-3 text-sm">
        <div className="mb-1 flex justify-between gap-4 text-muted"><span>Only you see this</span></div>
        <div className="flex justify-between gap-4"><span className="text-soft">Your cost</span><span>{m(t.costCents)}</span></div>
        <div className="flex justify-between gap-4 font-semibold"><span>Profit</span><span className={t.profitCents < 0 ? "text-red-text" : undefined}>{m(t.profitCents)}{t.marginPct !== null ? ` (${t.marginPct}%)` : ""}</span></div>
        {t.profitCents < 0 && t.discountCents === 0 ? <p className="mt-1.5 text-red-text">This would lose money at your costs.</p> : null}
        {!t.costCents && t.subtotalCents ? <p className="mt-1.5 text-muted">Enter your costs to see your real margin.</p> : null}
        {short ? <div className="mt-2 border-t border-dashed pt-2"><p className="text-amber-text">Your {targetPct}% target needs {m(short)} before tax, {m(short - t.subtotalCents)} more.</p>{onScale && gross > 0 ? <button type="button" className="link mt-1" onClick={() => onScale((short + t.discountCents) / gross)}>Raise every price to reach it</button> : null}</div> : null}
        {sure ? <details className="mt-2 border-t border-dashed pt-2"><summary className="flex cursor-pointer justify-between gap-4"><span className="text-soft">How firm these prices are</span><span className="font-semibold">{sure.level}</span></summary><dl className="mt-2 grid gap-1 text-muted">{sure.parts.map((p) => <div key={p.label} className="flex justify-between gap-4"><dt className={p.tone === "weak" ? "text-amber-text" : undefined}>{p.label}</dt><dd>{m(p.cents)}</dd></div>)}</dl></details> : null}
      </div>
    </div>
  );
}

/** Lifts every counted price by the same share, so the quote reaches the contractor's own target margin. */
export const scaleLines = (lines: ELine[], factor: number) => lines.map((l) => (l.optional && !l.selected ? l : { ...l, unitPriceCents: Math.ceil(l.unitPriceCents * factor) }));
