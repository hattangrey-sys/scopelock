"use client";
import { FileSpreadsheet, Plus } from "lucide-react";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { importPrices, removePrice, removeSupplier, savePrice } from "@/app/app/actions";
import type { Fmt } from "@/components/editors";
import { Choice, Confirm, MoneyField, Sheet, TextField, useAct, useToast } from "@/components/ui";
import type { PriceUse } from "@/db/schema";
import { money, plural } from "@/lib/format";
import { guessColumns, MAX_ROWS, parseCsv, readRows, type Field, type Mapping } from "@/lib/price-list";
import type { PriceItem } from "@/services/prices";

type Common = { today: string; metric: boolean; suppliers: string[]; fmt: Fmt };
const UNITS: [string, string][] = [["gal", "Gallon"], ["pail", "5-gallon pail"], ["L", "Litre"], ["qt", "Quart"], ["ea", "Each"], ["sqft", "Square foot"], ["ft", "Foot"], ["day", "Day"], ["hr", "Hour"]];
const SQM = 10.7639;
const Suppliers = ({ names }: { names: string[] }) => <datalist id="suppliers">{names.map((n) => <option key={n} value={n} />)}</datalist>;

export function Product({ item, children, today, metric, suppliers }: Common & { item?: PriceItem; children?: ReactNode }) {
  const k = metric ? SQM : 1, start = () => ({ supplier: item?.supplier ?? "", code: item?.code ?? "", name: item?.name ?? "", unit: item?.unit ?? (metric ? "L" : "gal"), costCents: item?.costCents ?? 0, cover: item?.coverageSqft ? String(Math.round((item.coverageSqft / k) * 10) / 10) : "", useFor: item?.useFor ?? "", pricedOn: item?.pricedOn ?? today });
  const [open, setOpen] = useState(false), [p, setP] = useState(start), set = (x: Partial<ReturnType<typeof start>>) => setP({ ...p, ...x }), { run, busy } = useAct();
  const save = () => run(() => savePrice({ id: item?.id ?? null, supplier: p.supplier, code: p.code, name: p.name, unit: p.unit, costCents: p.costCents, coverageSqft: Number(p.cover) > 0 ? Number(p.cover) * k : null, useFor: (p.useFor || null) as PriceUse | null, pricedOn: p.pricedOn }), { done: "Saved" });
  return (
    <>
      <button className={item ? "block w-full" : "btn btn-lime"} onClick={() => { setP(start()); setOpen(true); }}>{children ?? <><Plus size={17} aria-hidden />Add a product</>}</button>
      <Sheet open={open} onClose={() => setOpen(false)} title={item ? "Edit product" : "Add a product"}>
        <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if ((await save()) !== undefined) setOpen(false); }}>
          <TextField label="Product" required value={p.name} onChange={(name) => set({ name })} placeholder="Interior eggshell, white base" />
          <div className="grid grid-cols-2 gap-4"><TextField label="Supplier" list="suppliers" value={p.supplier} onChange={(supplier) => set({ supplier })} /><TextField label="Product code" value={p.code} onChange={(code) => set({ code })} /></div><Suppliers names={suppliers} />
          <div className="grid grid-cols-2 gap-4"><MoneyField label="Costs you, before tax" cents={p.costCents} onChange={(costCents) => set({ costCents })} /><Choice label="For one" value={p.unit} onChange={(unit) => set({ unit })} options={UNITS.some(([u]) => u === p.unit) ? UNITS : [...UNITS, [p.unit, p.unit]]} /></div>
          <div className="grid grid-cols-2 gap-4"><TextField label={metric ? "One covers, m²" : "One covers, sq ft"} inputMode="decimal" value={p.cover} onChange={(cover) => set({ cover })} hint="One coat. Leave empty to use your usual coverage." /><TextField label="Price as of" type="date" required max={today} value={p.pricedOn} onChange={(pricedOn) => set({ pricedOn })} /></div>
          <Choice label="Use on new quotes for" value={p.useFor} onChange={(useFor) => set({ useFor: useFor as PriceUse })} options={[["", "Nothing automatic"], ["walls", "Walls"], ["ceiling", "Ceilings"], ["trim", "Trim and doors"], ["primer", "Primer"]]} />
          <button className="btn btn-lime" disabled={busy}>Save</button>
        </form>
        {item ? <div className="mt-3"><Confirm label="Remove it" className="btn btn-quiet btn-sm" title="Remove this product?" confirm="Remove it" tone="red" body="Quotes that already use it keep their prices." onConfirm={async () => { const r = await run(() => removePrice({ id: item.id }), { done: "Removed" }); if (r !== undefined) setOpen(false); return r; }} /></div> : null}
      </Sheet>
    </>
  );
}

export function RemoveList({ supplier, n }: { supplier: string; n: number }) {
  const { run } = useAct();
  return <Confirm label="Remove" className="btn btn-quiet btn-sm" title={`Remove ${supplier || "these prices"}?`} confirm={`Remove ${plural(n, "product")}`} tone="red" body="Quotes that already use these prices keep them." onConfirm={() => run(() => removeSupplier({ supplier }), { done: "Removed" })} />;
}

const LABEL: Record<Field, string> = { name: "Product name", cost: "Price you pay", code: "Product code", unit: "Unit", coverage: "Coverage, sq ft" };

export function ImportList({ today, suppliers, fmt }: Common) {
  const [open, setOpen] = useState(false), [file, setFile] = useState<{ name: string; csv: string } | null>(null), [supplier, setSupplier] = useState(""), [on, setOn] = useState(today), [map, setMap] = useState<Mapping>({}), [header, setHeader] = useState(0);
  const pick = useRef<HTMLInputElement>(null), toast = useToast(), { run, busy } = useAct();
  const table = useMemo(() => (file ? parseCsv(file.csv) : []), [file]);
  const read = useMemo(() => (map.name !== undefined && map.cost !== undefined ? readRows(table, header, map) : null), [table, header, map]);
  const choose = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 800_000) return toast("That file is over 800 KB. Split it into smaller ones.", true);
    const bytes = new Uint8Array(await f.arrayBuffer());
    if ((bytes[0] === 0x50 && bytes[1] === 0x4b) || (bytes[0] === 0xd0 && bytes[1] === 0xcf)) return toast("That's an Excel file. Open it, choose Save as, pick CSV, then import that.", true);
    if (bytes[0] === 0x25 && bytes[1] === 0x50) return toast("That's a PDF. Ask your supplier for the list as a spreadsheet.", true);
    // Excel on Windows often saves CSV in its older encoding.
    let csv = new TextDecoder("utf-8").decode(bytes);
    if (csv.includes("\uFFFD")) csv = new TextDecoder("windows-1252").decode(bytes);
    const rows = parseCsv(csv), g = guessColumns(rows);
    if (rows.length < 2) return toast("There's nothing to read in that file.", true);
    setFile({ name: f.name, csv }); setHeader(g.header); setMap(g.map);
  };
  const cols = (table[header] ?? []).map((h, i) => [String(i), h || `Column ${i + 1}`] as [string, string]).slice(0, 200);
  const go = async () => {
    const r = await run(() => importPrices({ supplier, pricedOn: on, fileName: file!.name, csv: file!.csv, header, map }));
    if (!r) return;
    toast([r.added ? `${r.added} added` : "", r.changed ? `${r.changed} updated (${r.up} up, ${r.down} down)` : "", r.same ? `${r.same} unchanged` : "", r.older ? `${r.older} kept, because yours are newer` : ""].filter(Boolean).join(", ") + ".");
    setOpen(false); setFile(null);
  };
  return (
    <>
      <button className="btn btn-line" onClick={() => { setFile(null); setOn(today); setOpen(true); }}><FileSpreadsheet size={17} aria-hidden />Import a price list</button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Import a price list" wide>
        <input ref={pick} type="file" hidden accept=".csv,.txt,.tsv,text/csv" aria-label="Price list file" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
        {!file ? <div><p className="text-soft">Use a spreadsheet saved as CSV, with one product on each row. You&apos;ll check what was read before anything is saved. Importing a newer list later updates the prices and keeps the old ones beside them.</p><button className="btn btn-lime mt-5" onClick={() => pick.current?.click()}>Choose the file</button></div>
          : <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); void go(); }}>
            <div className="grid gap-4 sm:grid-cols-2"><TextField label="Supplier" required list="suppliers" value={supplier} onChange={setSupplier} /><TextField label="Prices are from" type="date" required max={today} value={on} onChange={setOn} hint="The date on the list, not today's date." /></div><Suppliers names={suppliers} />
            <fieldset><legend className="mb-2 font-medium">Which column is which?</legend><div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{(Object.keys(LABEL) as Field[]).map((f) => <Choice key={f} label={LABEL[f]} value={map[f] === undefined ? "" : String(map[f])} onChange={(v) => setMap({ ...map, [f]: v === "" ? undefined : Number(v) })} options={[["", "Not in the file"], ...cols]} />)}</div></fieldset>
            {read ? <div><h3>{read.rows.length ? `${plural(read.rows.length, "price")} found` : "No prices found in those columns"}</h3>
              {read.rows.length ? <div className="mt-2 overflow-x-auto" role="region" aria-label="First few prices" tabIndex={0}><table className="w-full text-left text-sm"><tbody className="rows border-y">{read.rows.slice(0, 5).map((r, i) => <tr key={i}><td className="py-2 pr-3">{r.name}{r.code ? <span className="text-muted"> #{r.code}</span> : null}</td><td className="py-2 text-right whitespace-nowrap">{money(r.costCents, fmt)}/{r.unit}</td></tr>)}</tbody></table></div> : null}
              {read.skipped.length ? <details className="mt-3 text-sm text-soft"><summary className="cursor-pointer">{plural(read.skipped.length, "row")} will be left out</summary><ul className="mt-1.5 grid gap-1 text-muted">{read.skipped.slice(0, 12).map((s) => <li key={s.line}>Row {s.line}: {s.why}.</li>)}{read.skipped.length > 12 ? <li>And {read.skipped.length - 12} more.</li> : null}</ul></details> : null}
              {read.rows.length > MAX_ROWS ? <p className="mt-2 text-sm text-red-text">Import up to {MAX_ROWS.toLocaleString("en-CA")} products at a time.</p> : null}</div> : <p className="text-sm text-amber-text">Choose the columns with the product name and the price.</p>}
            <div className="flex flex-wrap gap-2"><button className="btn btn-lime" disabled={busy || !read?.rows.length || read.rows.length > MAX_ROWS}>{busy ? "Importing..." : read?.rows.length ? `Import ${plural(read.rows.length, "price")}` : "Import"}</button><button type="button" className="btn btn-quiet" onClick={() => pick.current?.click()}>Choose another file</button></div>
          </form>}
      </Sheet>
    </>
  );
}
