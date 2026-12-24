"use client";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { money } from "@/lib/format";
import { computeTotals, lineAmount, roundCents, type PricedLine } from "@/lib/money";
import type { RateSettings, TaxLine } from "@/lib/settings";
import type { ScopeKind } from "@/db/schema";
import { cx, useMoneyText } from "./ui";

export type Fmt = { locale: string; currency: string; timezone: string };
export type ELine = PricedLine & { key: string };
export type EScope = { key: string; kind: ScopeKind; text: string };
let n = 0;
export const key = () => `k${Date.now().toString(36)}${n++}`;
export const withKeys = <T extends object>(xs: T[]) => xs.map((x) => ({ ...x, key: key() }));
export const bare = (l: ELine): PricedLine => ({ kind: l.kind, description: l.description, quantity: l.quantity, unit: l.unit, unitPriceCents: l.unitPriceCents, costCents: l.costCents, optional: l.optional, selected: l.selected });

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
const UNITS: [string, string][] = [["hr", "hours"], ["ea", "each"], ["gal", "gallons"], ["sqft", "sq ft"], ["ft", "feet"], ["m2", "m²"], ["m", "metres"], ["L", "litres"], ["day", "days"], ["job", "job"]];

function Row({ l, set, remove, fmt, allowOptional, allowCredit }: { l: ELine; set: (p: Partial<ELine>) => void; remove: () => void; fmt: Fmt; allowOptional?: boolean; allowCredit?: boolean }) {
  const price = useMoneyText(l.unitPriceCents, (c) => set({ unitPriceCents: allowCredit ? c : Math.max(0, c) }));
  const cost = useMoneyText(l.costCents, (c) => set({ costCents: Math.max(0, c) }));
  const [qty, setQty] = useState(String(l.quantity));
  const small = "mb-1 block text-[0.78rem] text-muted";
  return (
    <div className="grid grid-cols-6 items-end gap-x-2 gap-y-2.5 py-4 sm:block">
      <div className="contents sm:flex sm:items-start sm:gap-2">
        <select aria-label="Type" className="field order-2 col-span-2 px-2.5 sm:w-[7.4rem] sm:shrink-0" value={l.kind} onChange={(e) => set({ kind: e.target.value as PricedLine["kind"] })}><option value="labour">Labour</option><option value="material">Material</option><option value="fee">Fee</option></select>
        <textarea aria-label="Description" rows={1} className="field order-1 col-span-5 min-w-0 field-sizing-content resize-none" placeholder="What this line is for" value={l.description} onChange={(e) => set({ description: e.target.value.replace(/\n/g, " ") })} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
        <button type="button" aria-label={`Remove “${l.description || "empty line"}”`} className="order-1 grid size-11 shrink-0 place-items-center justify-self-end rounded-lg text-muted hover:bg-raised hover:text-red-text sm:order-2" onClick={remove}><Trash2 size={17} /></button>
      </div>
      <div className="contents sm:mt-2.5 sm:grid sm:grid-cols-[5.5rem_7rem_1fr_1fr_7rem] sm:items-end sm:gap-2">
        <label className="order-2 col-span-2 sm:order-none sm:col-span-1"><span className={small}>Quantity</span><input className="field" aria-invalid={l.quantity === 0} inputMode="decimal" value={qty} onChange={(e) => {
          setQty(e.target.value);
          const q = Math.max(0, Number(e.target.value) || 0);
          // Your cost moves with the quantity, so the margin stays honest when hours change.
          set({ quantity: q, ...(l.quantity > 0 && l.costCents ? { costCents: roundCents((l.costCents / l.quantity) * q) } : {}) });
        }} /></label>
        <label className="order-2 col-span-2 sm:order-none sm:col-span-1"><span className={small}>Unit</span><select className="field px-2.5" value={l.unit} onChange={(e) => set({ unit: e.target.value })}>{(UNITS.some(([u]) => u === l.unit) ? UNITS : [...UNITS, [l.unit, l.unit] as [string, string]]).map(([u, t]) => <option key={u} value={u}>{t}</option>)}</select></label>
        <label className="order-3 col-span-3 sm:order-none sm:col-span-1"><span className={small}>Price each</span><input className="field" inputMode="decimal" placeholder="0" value={price.value} onChange={(e) => price.onChange(e.target.value)} /></label>
        <label className="order-3 col-span-3 sm:order-none sm:col-span-1"><span className={small}>Your total cost (private)</span><input className="field border-dashed" inputMode="decimal" placeholder="0" value={cost.value} onChange={(e) => cost.onChange(e.target.value)} /></label>
        <div className="order-4 col-span-6 flex items-center justify-between gap-3 sm:order-none sm:col-span-1 sm:block sm:text-right"><span className="text-[0.78rem] text-muted">Line total</span><span className="block text-[1.02rem] font-semibold sm:py-2">{money(lineAmount(l.quantity, l.unitPriceCents), fmt)}</span></div>
      </div>
      {allowOptional ? <label className="order-5 col-span-6 inline-flex min-h-9 cursor-pointer items-center gap-2.5 text-sm text-soft sm:mt-2"><input type="checkbox" className="size-4 accent-[var(--lime-text)]" checked={l.optional ?? false} onChange={(e) => set({ optional: e.target.checked, selected: !e.target.checked })} />Optional extra, the customer decides</label> : null}
    </div>
  );
}

export function LinesEditor({ value, onChange, fmt, rates, allowOptional, allowCredit }: { value: ELine[]; onChange: (v: ELine[]) => void; fmt: Fmt; rates: RateSettings; allowOptional?: boolean; allowCredit?: boolean }) {
  const add = (kind: PricedLine["kind"]) => onChange([...value, { key: key(), kind, description: "", quantity: 1, unit: kind === "labour" ? "hr" : "ea", unitPriceCents: kind === "labour" ? rates.labourRateCents : 0, costCents: kind === "labour" ? rates.labourCostCents : 0, optional: false, selected: true }]);
  return (
    <div>
      <div className="rows">{value.map((l) => <Row key={l.key} l={l} fmt={fmt} allowOptional={allowOptional} allowCredit={allowCredit} set={(p) => onChange(value.map((v) => (v.key === l.key ? { ...v, ...p } : v)))} remove={() => onChange(value.filter((v) => v.key !== l.key))} />)}</div>
      {!value.length ? <p className="py-3 text-muted">No prices yet.</p> : null}
      <div className="-ml-2 flex flex-wrap gap-1 pt-1">{(["labour", "material", "fee"] as const).map((k) => <button key={k} type="button" className="btn btn-quiet btn-sm" onClick={() => add(k)}><Plus size={16} aria-hidden />{{ labour: "Labour", material: "Material", fee: "Fee" }[k]}</button>)}</div>
    </div>
  );
}

export function TaxPicker({ taxes, defaults, onChange }: { taxes: TaxLine[]; defaults: TaxLine[]; onChange: (t: TaxLine[]) => void }) {
  if (!defaults.length) return null;
  const on = taxes.length > 0;
  return <label className="inline-flex min-h-9 cursor-pointer items-center gap-2.5 text-sm text-soft"><input type="checkbox" className="size-4 accent-[var(--lime-text)]" checked={on} onChange={(e) => onChange(e.target.checked ? defaults : [])} />Charge {(on ? taxes : defaults).map((t) => `${t.name} ${t.rate / 1000}%`).join(" and ")}</label>;
}

/** The customer's total, and beside it the contractor's own margin, which never leaves this screen. */
export function Totals({ lines, discountCents, taxes, fmt, previous }: { lines: PricedLine[]; discountCents: number; taxes: TaxLine[]; fmt: Fmt; previous?: number }) {
  const t = computeTotals(lines, discountCents, taxes), m = (c: number) => money(c, fmt);
  const row = (label: string, v: string, strong?: boolean) => <div className={cx("flex justify-between gap-6", strong ? "wide border-t pt-2.5 text-[1.15rem]" : "text-soft")}><dt>{label}</dt><dd>{v}</dd></div>;
  const extras = lines.filter((l) => l.optional).reduce((s, l) => s + lineAmount(l.quantity, l.unitPriceCents), 0);
  return (
    <div>
      <dl className="grid gap-2">
        {t.labourCents ? row("Labour", m(t.labourCents)) : null}{t.materialCents ? row("Materials", m(t.materialCents)) : null}{t.feeCents ? row("Fees", m(t.feeCents)) : null}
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
      </div>
    </div>
  );
}
