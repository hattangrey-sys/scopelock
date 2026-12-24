"use client";
import { useState } from "react";
import { cx } from "@/components/ui";
import { money } from "@/lib/format";

type M = { month: string; label: string; long: string; invoicedCents: number; costCents: number; collectedCents: number; profitCents: number };
const nice = (max: number) => { const p = 10 ** Math.floor(Math.log10(Math.max(max, 100))); const f = max / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 4 ? 4 : f <= 5 ? 5 : 10) * p; };
/** Two bars a month on one scale. Every number is also in the table underneath. */
export function MonthChart({ data, locale, currency }: { data: M[]; locale: string; currency: string }) {
  const [on, setOn] = useState<number | null>(null), r = { locale, currency };
  const top = nice(Math.max(...data.flatMap((d) => [d.invoicedCents, d.costCents]))), ticks = [1, 0.5, 0];
  const w = (c: number) => money(c, r, { whole: true }), bar = (c: number) => `${(Math.max(0, c) / top) * 100}%`;
  return (
    <div>
      <div className="mb-4 flex gap-5 text-sm text-soft">{[["bg-series-1", "Invoiced"], ["bg-series-2", "Costs"]].map(([c, l]) => <span key={l} className="flex items-center gap-2"><span aria-hidden className={`size-3 rounded-[3px] ${c}`} />{l}</span>)}</div>
      <div className="relative ml-14 h-60" role="group" aria-label="Invoiced and costs by month">
        {ticks.map((t) => <div key={t} className={cx("absolute inset-x-0 border-t", t ? "border-line" : "border-line-strong")} style={{ bottom: `${t * 100}%` }}><span className="absolute -left-14 w-12 -translate-y-1/2 text-right text-xs text-muted">{w(top * t)}</span></div>)}
        <div className="absolute inset-0 flex">{data.map((d, i) => (
          <button key={d.month} type="button" aria-label={`${d.long}: invoiced ${money(d.invoicedCents, r)}, costs ${money(d.costCents, r)}, left over ${money(d.profitCents, r)}`} onMouseEnter={() => setOn(i)} onMouseLeave={() => setOn(null)} onFocus={() => setOn(i)} onBlur={() => setOn(null)} onClick={() => setOn(i)}
            className={cx("relative flex h-full flex-1 cursor-default items-end justify-center gap-[2px] rounded-t-md", on === i && "bg-raised/70")}>
            <span className="w-[min(1.4rem,34%)] rounded-t-[4px] bg-series-1" style={{ height: bar(d.invoicedCents) }} /><span className="w-[min(1.4rem,34%)] rounded-t-[4px] bg-series-2" style={{ height: bar(d.costCents) }} />
            {on === i ? <span className={cx("pointer-events-none absolute bottom-[calc(100%-3.5rem)] z-10 w-48 rounded-lg border border-line-strong bg-panel p-3 text-left text-sm shadow-panel", i < data.length / 2 ? "left-1/2" : "right-1/2")}><b className="mb-1.5 block">{d.long}</b>{[["Invoiced", d.invoicedCents, "bg-series-1"], ["Costs", d.costCents, "bg-series-2"], ["Left over", d.profitCents, ""], ["Received, with tax", d.collectedCents, ""]].map(([l, c, k]) => <span key={l as string} className="flex justify-between gap-3"><span className="flex items-center gap-2 text-muted">{k ? <span className={`size-2 rounded-sm ${k}`} /> : null}{l}</span><span>{w(c as number)}</span></span>)}</span> : null}
          </button>))}</div>
      </div>
      <div className="mt-2 ml-14 flex" aria-hidden>{data.map((d) => <span key={d.month} className="flex-1 text-center text-xs text-muted">{d.label}</span>)}</div>
      <details className="mt-5"><summary className="w-fit text-sm font-medium text-soft hover:text-ink">See the numbers</summary>
        <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[32rem] text-left text-sm"><thead><tr className="border-b text-muted">{["Month", "Invoiced", "Costs", "Left over", "Received, with tax"].map((h, i) => <th key={h} scope="col" className={cx("py-2 font-medium", i > 0 && "text-right")}>{h}</th>)}</tr></thead><tbody>{data.map((d) => <tr key={d.month} className="border-b"><th scope="row" className="py-2 font-normal">{d.long}</th>{[d.invoicedCents, d.costCents, d.profitCents, d.collectedCents].map((c, i) => <td key={i} className="text-right">{money(c, r)}</td>)}</tr>)}</tbody></table></div></details>
    </div>
  );
}
