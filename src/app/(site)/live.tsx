"use client";
import { useMemo, useState } from "react";
import { ClassTag } from "@/components/bits";
import { cx } from "@/components/ui";
import { analyseWithRules } from "@/lib/scope/engine";
import { packFor } from "@/lib/scope/packs";
import type { Agreement, Finding } from "@/lib/scope/types";
import { DEFAULT_RATES } from "@/lib/settings";

const AGREED: Agreement = { jobName: "Living room repaint", lines: [
  { id: "1", kind: "included", text: "Paint living room walls, two coats" }, { id: "2", kind: "included", text: "Paint living room baseboards" }, { id: "3", kind: "included", text: "Repair three small holes" },
  { id: "4", kind: "excluded", text: "Ceiling painting" }, { id: "5", kind: "excluded", text: "Hallway painting" }, { id: "6", kind: "excluded", text: "Major drywall repairs" }] };
const TRY = ["Can you also paint the hallway and repair the large hole near the entrance?", "Could you do the front door while you're here?", "Are you doing the baseboards too?"];
const RATES = DEFAULT_RATES, value = (f: Finding) => Math.round((((f.suggestedHours ?? 0) * RATES.labourRateCents) + (f.suggestedMaterialsCents ?? 0) * (1 + RATES.materialMarkupPct / 100)) / 100);

/** The real checker, running in the visitor's browser on a sample agreement. Nothing typed here is sent anywhere. */
export function Live() {
  const [text, setText] = useState(TRY[0]);
  const found = useMemo(() => (text.trim() ? analyseWithRules(text, AGREED, packFor("painting"), RATES) : []), [text]);
  const cited = new Set(found.flatMap((f) => f.evidence.map((e) => e.scopeItemId))), outside = found.filter((f) => f.classification !== "included"), worth = outside.reduce((t, f) => t + value(f), 0);
  const line = (l: Agreement["lines"][number]) => <li key={l.id} className={cx("-mx-2 rounded px-2 py-0.5 transition-colors duration-300", cited.has(l.id) && (l.kind === "included" ? "bg-lime-wash text-ink" : "bg-amber-wash text-ink"))}>{l.text}</li>;
  return (
    <section aria-label="Try the request checker" className="panel overflow-hidden">
      <div className="grid gap-6 border-b p-5 sm:grid-cols-[1.25fr_1fr] sm:p-6">
        <div><h2 className="mb-3">What you agreed</h2><div className="scope-in py-1.5"><ul className="grid gap-1 pl-2 text-soft">{AGREED.lines.filter((l) => l.kind === "included").map(line)}</ul></div></div>
        <div><h2 className="mb-3">Not included</h2><ul className="grid gap-1 py-1.5 pl-2 text-muted">{AGREED.lines.filter((l) => l.kind === "excluded").map(line)}</ul></div>
      </div>
      <div className="p-5 sm:p-6">
        <label htmlFor="ask" className="mb-2 block font-semibold">Then the customer texts you</label>
        <textarea id="ask" rows={2} maxLength={400} className="field resize-none" value={text} onChange={(e) => setText(e.target.value)} />
        <div className="no-bar -mx-5 mt-2.5 flex gap-2 overflow-x-auto px-5 sm:mx-0 sm:flex-wrap sm:px-0">{TRY.map((t, i) => <button key={t} onClick={() => setText(t)} aria-pressed={text === t} className={cx("min-h-9 rounded-md border px-3 text-sm whitespace-nowrap", text === t ? "border-lime-text/50 text-ink" : "text-muted hover:text-ink")}>{["Hallway and a hole", "The front door", "The baseboards"][i]}</button>)}</div>
        <div aria-live="polite" className="mt-5 grid min-h-40 content-start gap-4">
          {found.map((f, i) => <div key={`${f.text}${i}`} className={f.classification === "included" ? "scope-in py-2" : "scope-out py-2"}><div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1"><h3>{f.text}</h3><ClassTag is={f.classification} /></div><p className="mt-1 text-sm text-soft">{f.reason}</p></div>)}
          {!found.length ? <p className="text-muted">{text.trim() ? "That doesn\u2019t sound like a request for work." : "Type a request to check it."}</p> : null}
        </div>
        {found.length ? <p className="mt-5 border-t pt-4">{outside.length ? worth ? <>Do it without asking, and you&apos;ve given away about <b className="text-amber-text">${worth}</b>.</> : "Ask or price it before you start." : "Already agreed. Nothing to charge."} <span className="text-sm text-muted">{worth ? "Based on $65 an hour and typical room sizes. " : ""}Runs in your browser, on a sample job.</span></p> : null}
      </div>
    </section>
  );
}
