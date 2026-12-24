"use client";
import { ArrowRight, SendHorizontal } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { askAssistant } from "@/app/app/actions";
import { useAct } from "@/components/ui";
import { Dictate } from "@/components/upload";
import type { Reply } from "@/services/assistant";

type Turn = { q: string; r: Reply | null; failed?: boolean };
export function Chat({ suggestions, locale, note }: { suggestions: string[]; locale: string; note: string }) {
  const [turns, setTurns] = useState<Turn[]>([]), [text, setText] = useState(""), { run } = useAct(), end = useRef<HTMLDivElement>(null);
  const waiting = turns.some((t) => !t.r && !t.failed);
  useEffect(() => { if (turns.length) end.current?.scrollIntoView({ block: "end", behavior: "smooth" }); }, [turns]);
  const ask = async (q: string) => {
    if (!q.trim() || waiting) return;
    setText("");
    const history = turns.filter((t) => t.r).slice(-6).map((t) => ({ q: t.q, a: t.r!.text.slice(0, 4000) }));
    setTurns((t) => [...t.filter((x) => !x.failed), { q, r: null }]);
    const r = await run(() => askAssistant({ question: q, history }), { stay: true });
    setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, r: r ?? null, failed: !r } : x)));
  };
  return (
    <div>
      <div aria-live="polite" className="grid gap-8">{turns.map((t, i) => (
        <div key={i}>
          <p className="ml-auto w-fit max-w-[85%] rounded-xl rounded-br-sm bg-raised px-4 py-2.5">{t.q}</p>
          {t.r ? <div className="mt-4"><p className="whitespace-pre-line text-[1.03rem]">{t.r.text}</p>
            {t.r.rows?.length ? <div className="rows mt-3 border-y">{t.r.rows.map((x, n) => <Link key={n} href={x.href} className="flex items-center justify-between gap-4 py-3 hover:bg-raised/50"><span className="min-w-0"><span className="block font-medium break-words">{x.label}</span><span className="block text-sm text-muted">{x.detail}</span></span>{x.value ? <span className="font-medium whitespace-nowrap">{x.value}</span> : null}</Link>)}</div> : null}
            {t.r.link ? <Link href={t.r.link.href} className="btn btn-line mt-3">{t.r.link.label}<ArrowRight size={16} aria-hidden /></Link> : null}
            <p className="mt-2 text-xs text-muted">{t.r.note ?? (t.r.engine === "claude" ? "Written by Claude from your records. Check anything important." : "From your records, by the built-in assistant.")}</p></div>
            : t.failed ? <button className="btn btn-line btn-sm mt-4" onClick={() => ask(t.q)}>Try again</button> : <div role="status" className="mt-4 grid gap-2"><span className="sr-only">Looking it up</span><span className="skeleton h-4 w-3/4" /><span className="skeleton h-4 w-1/2" /></div>}
        </div>))}</div>
      {turns.length ? null : <ul className="grid gap-2 sm:grid-cols-2">{[...suggestions, "Create a quote for a new customer"].map((s) => <li key={s}><button onClick={() => ask(s)} className="flex min-h-14 w-full items-center justify-between gap-3 rounded-lg border px-4 py-3 text-left hover:border-line-strong hover:bg-panel">{s}<ArrowRight size={16} className="shrink-0 text-muted" aria-hidden /></button></li>)}</ul>}
      <form className="sticky bottom-20 mt-8 bg-bg pt-2 pb-3 lg:bottom-0" onSubmit={(e) => { e.preventDefault(); void ask(text); }}>
        <div className="flex items-center gap-2"><input aria-label="Your question" className="field flex-1" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} placeholder="Summarize everything on the Smith job" /><Dictate locale={locale} onText={(t) => setText((x) => (x ? `${x} ${t}` : t))} /><button aria-label="Ask" className="btn btn-lime px-3.5" disabled={!text.trim() || waiting}><SendHorizontal size={18} /></button></div>
        <p className="mt-2 text-xs text-muted">{note}</p>
      </form>
      <div ref={end} />
    </div>
  );
}
