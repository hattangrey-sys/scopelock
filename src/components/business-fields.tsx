"use client";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import type { RateSettings, TaxLine } from "@/lib/settings";
import { Choice, cx, MoneyField, TextField } from "./ui";

/** Shared by onboarding and settings. */
export function TaxEditor({ value, onChange }: { value: TaxLine[]; onChange: (t: TaxLine[]) => void }) {
  const [text, setText] = useState<Record<number, string>>({});
  return (
    <div className="grid gap-2.5">
      {value.map((t, i) => <div key={i} className="flex items-end gap-2"><TextField label="Name" className="flex-1" value={t.name} onChange={(name) => onChange(value.map((x, j) => (j === i ? { ...x, name } : x)))} />
        <TextField label="Rate %" className="w-28" inputMode="decimal" value={text[i] ?? String(t.rate / 1000)} onChange={(v) => { setText({ ...text, [i]: v }); onChange(value.map((x, j) => (j === i ? { ...x, rate: Math.round((Number(v) || 0) * 1000) } : x))); }} />
        <button type="button" aria-label={`Remove ${t.name}`} className="grid size-11 place-items-center rounded-lg text-muted hover:text-red-text" onClick={() => { setText({}); onChange(value.filter((_, j) => j !== i)); }}><Trash2 size={17} /></button></div>)}
      {!value.length ? <p className="text-muted">You&apos;re not charging tax. Many small businesses don&apos;t until they register.</p> : null}
      {value.length < 4 ? <button type="button" className="btn btn-quiet btn-sm -ml-2 justify-self-start" onClick={() => onChange([...value, { name: value.length ? "PST" : "GST", rate: 5000 }])}><Plus size={16} aria-hidden />Add a tax</button> : null}
    </div>
  );
}
export function RateFields({ value, onChange, metric, short }: { value: RateSettings; onChange: (r: RateSettings) => void; metric: boolean; short?: boolean }) {
  const set = (p: Partial<RateSettings>) => onChange({ ...value, ...p });
  const k = metric ? 0.092903 : 1, ft = metric ? 0.3048 : 1, gal = metric ? 3.78541 : 1;
  const num = (label: string, key: keyof RateSettings, factor = 1, hint?: string) => <Num key={key} label={label} hint={hint} value={value[key] * factor} onChange={(v) => set({ [key]: v / factor })} />;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <MoneyField label="You charge, per hour" cents={value.labourRateCents} onChange={(c) => set({ labourRateCents: Math.max(0, c) })} hint="What your customer pays." /><MoneyField label="An hour costs you" cents={value.labourCostCents} onChange={(c) => set({ labourCostCents: Math.max(0, c) })} hint="Wages and payroll costs, or what you pay yourself. Customers never see this." />
      {num("Markup on materials, %", "materialMarkupPct")}
      <MoneyField label={metric ? "Paint costs you, per litre" : "Paint costs you, per gallon"} cents={Math.round(value.paintPerGallonCents / gal)} onChange={(c) => set({ paintPerGallonCents: Math.max(0, Math.round(c * gal)) })} />
      {short ? null : <>{num(metric ? "Walls, m² an hour" : "Walls, sq ft an hour", "wallSqftPerHour", k, "For one coat.")}{num(metric ? "Ceilings, m² an hour" : "Ceilings, sq ft an hour", "ceilingSqftPerHour", k, "For one coat.")}{num(metric ? "Trim, metres an hour" : "Trim, feet an hour", "trimFtPerHour", ft)}{num("Hours per door", "hoursPerDoor")}{num("Prep time added, %", "prepPct")}{num("Markup on equipment, %", "equipmentMarkupPct")}{num("Markup on subcontractors, %", "subcontractorMarkupPct")}{num("Profit margin you aim for, %", "targetMarginPct", 1, "Quotes warn you when they fall short. 0 turns it off.")}{num(metric ? "One litre covers, m²" : "One gallon covers, sq ft", "sqftPerGallon", k / gal)}</>}
    </div>
  );
}
function Num({ label, hint, value, onChange }: { label: string; hint?: string; value: number; onChange: (v: number) => void }) {
  const [t, setT] = useState(String(Math.round(value * 100) / 100));
  return <TextField label={label} hint={hint} inputMode="decimal" value={t} onChange={(x) => { setT(x); const n = Number(x); if (x.trim() && Number.isFinite(n) && n >= 0) onChange(n); }} />;
}
const COLOURS = ["#2F6B3A", "#1F4E79", "#8A2F2F", "#B8621B", "#4B3B78", "#1B1E1C"];
export function ColourPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return <fieldset><legend className="mb-1.5 text-sm font-medium text-soft">Colour on your documents</legend><div className="flex flex-wrap items-center gap-2">{COLOURS.map((c) => <button key={c} type="button" aria-label={`Use ${c}`} aria-pressed={value.toLowerCase() === c.toLowerCase()} onClick={() => onChange(c)} className={cx("size-10 rounded-lg border-2", value.toLowerCase() === c.toLowerCase() ? "border-ink" : "border-transparent")} style={{ background: c, backgroundClip: "content-box", padding: 3, boxShadow: "inset 0 0 0 3px var(--bg), inset 0 0 0 4px var(--line-strong)" }} />)}
    <label className="ml-1 flex items-center gap-2 text-sm text-soft">Other<input type="color" className="h-10 w-12 cursor-pointer rounded-lg border border-line-strong bg-well p-1" value={value} onChange={(e) => onChange(e.target.value)} /></label></div></fieldset>;
}
export { Choice };
