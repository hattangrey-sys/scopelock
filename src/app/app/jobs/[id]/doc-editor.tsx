"use client";
import { Download, Plus, Trash2 } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { saveChangeOrder, saveQuote, voidChangeOrder } from "@/app/app/actions";
import { bare, HistoryHints, key, LinesEditor, scaleLines, ScopeEditor, TaxPicker, Totals, withKeys, type Fmt } from "@/components/editors";
import { SendMessage, type Recipient } from "@/components/share";
import { Area, Confirm, Copy, MoneyField, Sheet, TextField, Toggle, useAct } from "@/components/ui";
import type { ScopeKind } from "@/db/schema";
import { lineAmount, type PricedLine } from "@/lib/money";
import type { RateSettings, TaxLine } from "@/lib/settings";
import type { Suggestion } from "@/services/learning";

/** Set when a document has just been published, so the message to the customer opens by itself on the next screen. */
let publishedAt = 0;
export const justPublished = () => { publishedAt = Date.now(); };

export function DocumentTools({ pdf, link, to, subject, body }: { pdf: string | null; link: string | null; to: Recipient; subject: string; body: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!link || Date.now() - publishedAt > 15_000) return;
    publishedAt = 0;
    const t = setTimeout(() => setOpen(true), 50);
    return () => clearTimeout(t);
  }, [link]);
  if (!pdf && !link) return null;
  return (
    <>
      {link ? <><button className="btn btn-lime" onClick={() => setOpen(true)}>Send the link</button><Copy text={link} label="Copy link" className="btn btn-line" done="Link copied" /></> : null}
      {pdf ? <a className="btn btn-line" href={pdf}><Download size={17} aria-hidden />PDF</a> : null}
      <Sheet open={open} onClose={() => setOpen(false)} title={`Send to ${to.customer}`}>{link ? <SendMessage to={to} subject={subject} body={body} link={link} /> : null}</Sheet>
    </>
  );
}

const Split = ({ main, side }: { main: ReactNode; side: ReactNode }) => <div className="grid gap-10 lg:grid-cols-[1fr_19rem]"><div className="min-w-0">{main}</div><aside className="lg:sticky lg:top-8 lg:self-start">{side}</aside></div>;

export function QuoteEditor({ jobId, customer, fmt, rates, defaultTaxes, locked, status, initial, history, tools, children }: {
  history: Suggestion[];
  jobId: string; customer: string; fmt: Fmt; rates: RateSettings; defaultTaxes: TaxLine[]; locked: boolean; status: string; tools: ReactNode; children: ReactNode;
  initial: { scope: { kind: ScopeKind; text: string }[]; lines: PricedLine[]; discountCents: number; depositCents: number; taxes: TaxLine[]; notes: string; terms: string; validUntil: string };
}) {
  const { run, busy } = useAct();
  const [editing, setEditing] = useState(false);
  const [scope, setScope] = useState(() => withKeys(initial.scope)), [lines, setLines] = useState(() => withKeys(initial.lines.map((l) => ({ ...l }))));
  const [q, setQ] = useState(initial), set = (p: Partial<typeof q>) => setQ({ ...q, ...p });
  const save = async (send: boolean) => {
    const r = await run(() => saveQuote({ jobId, send, scope: scope.map(({ kind, text }) => ({ kind, text })).filter((s) => s.text.trim()), quote: { lines: lines.map(bare), discountCents: q.discountCents, taxes: q.taxes, depositCents: q.depositCents, notes: q.notes, terms: q.terms, validUntil: q.validUntil } }), { done: send ? undefined : "Saved" });
    if (r !== undefined) { if (send) justPublished(); setEditing(false); }
    return r;
  };
  const publish = <Confirm label="Send this quote" className="btn btn-lime w-full" disabled={busy} title="Send this quote?" confirm="Yes, continue" body={<p>{customer} will be able to read and approve this exact version on their private page. Next, you&apos;ll send them the link from your own phone or email.</p>} onConfirm={async () => (await save(true)) === undefined ? undefined : true} />;
  if (!editing) return (
    <div><div className="mb-6 flex flex-wrap gap-2">{status === "draft" ? <div>{publish}</div> : null}{tools}{locked ? null : <button className="btn btn-line" onClick={() => setEditing(true)}>{status === "draft" ? "Edit" : "Revise it"}</button>}</div>
      <div className="mx-auto max-w-3xl">{children}</div>
      {locked ? <p className="mx-auto mt-5 max-w-3xl text-sm text-muted">This is the approved agreement, so it&apos;s locked. Anything new goes in a change order.</p> : null}</div>);
  return <Split
    main={<div className="grid gap-10">
      {status === "sent" ? <p className="rounded-lg border border-amber/50 bg-amber-wash px-4 py-3 text-sm">Saving takes back the version {customer} has now. They can answer again once you send the new one.</p> : null}
      <section><h2 className="mb-4 text-[1.2rem]!">What you&apos;re agreeing to</h2><ScopeEditor value={scope} onChange={setScope} /></section>
      <section><h2 className="mb-1 text-[1.2rem]!">Prices</h2><HistoryHints suggestions={history} lines={lines} onChange={setLines} /><LinesEditor value={lines} onChange={setLines} fmt={fmt} rates={rates} allowOptional /></section>
      <section className="grid gap-4 sm:grid-cols-2"><MoneyField label="Discount" cents={q.discountCents} onChange={(discountCents) => set({ discountCents: Math.max(0, discountCents) })} /><MoneyField label="Deposit to book" cents={q.depositCents} onChange={(depositCents) => set({ depositCents: Math.max(0, depositCents) })} />
        <TextField label="Valid until" type="date" value={q.validUntil} onChange={(validUntil) => set({ validUntil })} /><div className="flex items-end"><TaxPicker taxes={q.taxes} defaults={defaultTaxes} onChange={(taxes) => set({ taxes })} /></div>
        <Area className="sm:col-span-2" label="Note to the customer" value={q.notes} onChange={(notes) => set({ notes })} /><Area className="sm:col-span-2" label="Terms" rows={4} value={q.terms} onChange={(terms) => set({ terms })} /></section>
    </div>}
    side={<div className="panel p-5"><Totals lines={lines} discountCents={q.discountCents} taxes={q.taxes} fmt={fmt} targetPct={rates.targetMarginPct} onScale={(k) => setLines(scaleLines(lines, k))} /><button className="btn btn-lime mt-5 w-full" disabled={busy} onClick={() => save(false)}>{busy ? "Saving..." : "Save and preview"}</button><button className="btn btn-quiet mt-1 w-full" onClick={() => { setEditing(false); setScope(withKeys(initial.scope)); setLines(withKeys(initial.lines)); setQ(initial); }}>Discard changes</button></div>} />;
}

export function ChangeOrderEditor({ jobId, id, status, sentBefore, customer, fmt, rates, defaultTaxes, previous, initial, initialFree, tools, children }: {
  jobId: string; id: string | null; initialFree: boolean; status: string; sentBefore: boolean; customer: string; fmt: Fmt; rates: RateSettings; defaultTaxes: TaxLine[]; previous: number; tools: ReactNode; children: ReactNode;
  initial: { title: string; reason: string; scope: string[]; lines: PricedLine[]; discountCents: number; taxes: TaxLine[]; daysImpact: number };
}) {
  const { run, busy } = useAct();
  const [editing, setEditing] = useState(id === null || (status === "draft" && !sentBefore));
  const [lines, setLines] = useState(() => withKeys(initial.lines.map((l) => ({ ...l })))), [scope, setScope] = useState(() => initial.scope.map((text) => ({ key: key(), text })));
  const [free, setFree] = useState(initialFree), [c, setC] = useState(initial), [days, setDays] = useState(String(initial.daysImpact)), set = (p: Partial<typeof c>) => setC({ ...c, ...p });
  const gross = lines.reduce((t, l) => t + lineAmount(l.quantity, l.unitPriceCents), 0), discount = free ? Math.max(0, gross) : c.discountCents;
  const save = async (send: boolean) => {
    const r = await run(() => saveChangeOrder({ id, jobId, send, changeOrder: { title: c.title, reason: c.reason, scope: scope.map((s) => s.text), lines: lines.map(bare), discountCents: discount, taxes: c.taxes, daysImpact: Number(days) || 0 } }), { done: send ? undefined : "Saved", to: (x) => `/app/jobs/${jobId}/change/${x}` });
    if (r !== undefined) { if (send) justPublished(); setEditing(false); }
    return r;
  };
  const publish = <Confirm label="Send this change order" className="btn btn-lime w-full" disabled={busy} title="Send this change order?" confirm="Yes, continue" body={<p>{customer} will be able to read and approve this exact version on their private page. The job total changes only if they approve it. Next, you&apos;ll send them the link.</p>} onConfirm={async () => (await save(true)) === undefined ? undefined : true} />;
  const open = status === "draft" || status === "sent" || status === "declined";
  const cancel = id && open ? <Confirm label="Cancel this change order" className="btn btn-quiet" tone="red" title="Cancel this change order?" confirm="Cancel it" body="Your customer won't be able to approve it any more. The requests on it go back to undecided." onConfirm={() => run(() => voidChangeOrder({ id }), { done: "Change order cancelled", to: `/app/jobs/${jobId}?tab=requests` })} /> : null;
  if (!editing) return <div><div className="mb-6 flex flex-wrap gap-2">{status === "draft" ? <div>{publish}</div> : null}{tools}{open ? <button className="btn btn-line" onClick={() => setEditing(true)}>{status === "draft" ? "Edit" : "Revise it"}</button> : null}{cancel}</div><div className="mx-auto max-w-3xl">{children}</div></div>;
  return <Split
    main={<div className="grid gap-9">
      {status === "sent" ? <p className="rounded-lg border border-amber/50 bg-amber-wash px-4 py-3 text-sm">Saving takes back the version {customer} has now. They can answer again once you send the new one.</p> : null}
      <section className="grid gap-4"><TextField label="Title" value={c.title} onChange={(title) => set({ title })} placeholder="Paint the hallway" /><Area label="Why it's a change" rows={2} value={c.reason} onChange={(reason) => set({ reason })} hint="Your customer sees this. Keep it friendly and factual." /></section>
      <section className="scope-out py-3"><h2>Work this adds</h2><p className="mt-1 mb-3 text-sm text-muted">Outside the agreement until it&apos;s approved.</p>
        <div className="grid gap-2">{scope.map((s, i) => <div key={s.key} className="flex gap-1.5"><input aria-label={`Work, line ${i + 1}`} className="field" value={s.text} placeholder="Paint hallway walls, two coats" onChange={(e) => setScope(scope.map((x) => (x.key === s.key ? { ...x, text: e.target.value } : x)))} /><button type="button" aria-label={`Remove “${s.text || "empty line"}”`} className="grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-raised hover:text-red-text" onClick={() => setScope(scope.filter((x) => x.key !== s.key))}><Trash2 size={17} /></button></div>)}
          <button type="button" className="btn btn-quiet btn-sm -ml-2 justify-self-start" onClick={() => setScope([...scope, { key: key(), text: "" }])}><Plus size={16} aria-hidden />Add a line</button></div></section>
      <section><h2 className="mb-1">Prices</h2><p className="text-sm text-muted">Use a negative price for a credit.</p><LinesEditor value={lines} onChange={setLines} fmt={fmt} rates={rates} allowCredit /></section>
      <section className="grid gap-4 sm:grid-cols-2"><div className="sm:col-span-2"><Toggle label="Do this for free" detail="The customer still sees what it's worth, and it's recorded as your choice." on={free} onChange={(v) => { setFree(v); if (!v) set({ discountCents: 0 }); }} /></div>{free ? null : <MoneyField label="Discount" cents={c.discountCents} onChange={(discountCents) => set({ discountCents: Math.max(0, discountCents) })} />}<TextField label="Extra working days" inputMode="decimal" value={days} onChange={setDays} /><TaxPicker taxes={c.taxes} defaults={defaultTaxes} onChange={(taxes) => set({ taxes })} /></section>
    </div>}
    side={<div className="panel p-5"><Totals lines={lines} discountCents={discount} taxes={c.taxes} fmt={fmt} previous={previous} targetPct={free ? 0 : rates.targetMarginPct} onScale={(k) => setLines(scaleLines(lines, k))} /><div className="mt-5">{publish}</div><button className="btn btn-line mt-2 w-full" disabled={busy} onClick={() => save(false)}>{busy ? "Saving..." : "Save as a draft"}</button><div className="mt-1 grid">{cancel}</div></div>} />;
}
