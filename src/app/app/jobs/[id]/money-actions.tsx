"use client";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { addCost, createInvoice, recordPayment, removeCost } from "@/app/app/actions";
import type { Fmt } from "@/components/editors";
import { Choice, Confirm, MoneyField, Sheet, TextField, useAct } from "@/components/ui";
import { UploadButton, type Uploaded } from "@/components/upload";
import { money } from "@/lib/format";

export const METHODS: [string, string][] = [["e-transfer", "E-transfer"], ["cheque", "Cheque"], ["cash", "Cash"], ["card", "Card"], ["bank transfer", "Bank transfer"], ["other", "Other"]];

export function AddCost({ jobId, today, rate: usual, workers, fmt }: { jobId: string; today: string; rate: number; workers: { id: string; name: string; costRateCents: number }[]; fmt: Fmt }) {
  const blank = { kind: "labour", who: "", description: "", hours: "", amount: 0, on: today, file: null as Uploaded | null };
  const [open, setOpen] = useState(false), [c, setC] = useState(blank), { run, busy } = useAct(), hours = Number(c.hours) || 0;
  const who = workers.find((w) => w.id === c.who), rate = who?.costRateCents || usual;
  return (
    <>
      <button className="btn btn-line btn-sm" onClick={() => { setC(blank); setOpen(true); }}><Plus size={16} aria-hidden />Add a cost</button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Add a cost">
        <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if ((await run(() => addCost({ jobId, kind: c.kind as "labour", workerId: c.kind === "labour" ? who?.id ?? null : null, description: c.description, hours: c.kind === "labour" && hours ? hours : null, amountCents: c.amount || null, incurredOn: c.on, fileId: c.file?.id ?? null }), { done: "Cost recorded" })) !== undefined) setOpen(false); }}>
          <div className="grid grid-cols-2 gap-4"><Choice label="Kind" value={c.kind} onChange={(kind) => setC({ ...c, kind })} options={[["labour", "Labour"], ["material", "Materials"], ["equipment", "Equipment"], ["subcontractor", "Subcontractor"], ["other", "Other"]]} /><TextField label="Date" type="date" max={today} value={c.on} onChange={(on) => setC({ ...c, on })} /></div>
          <TextField label="What for" value={c.description} onChange={(description) => setC({ ...c, description })} placeholder={c.kind === "labour" ? "Prep and first coat" : c.kind === "equipment" ? "Lift rental, two days" : c.kind === "subcontractor" ? "Drywall repair" : "Paint and tape"} />
          {c.kind === "labour" && workers.length ? <Choice label="Who worked" value={c.who} onChange={(w) => setC({ ...c, who: w })} options={[["", "Me, or not listed"], ...workers.map((w) => [w.id, w.name] as [string, string])]} /> : null}
          {c.kind === "labour" ? <TextField label="Hours" inputMode="decimal" value={c.hours} onChange={(h) => setC({ ...c, hours: h })} hint={hours && !c.amount ? `${money(Math.round(hours * rate), fmt)} at ${who?.costRateCents ? `${who.name}'s cost` : "your cost"} of ${money(rate, fmt)} an hour` : undefined} /> : null}
          <MoneyField label={c.kind === "labour" ? "Amount, if it's not hours times your cost" : "Amount"} cents={c.amount} onChange={(amount) => setC({ ...c, amount })} />
          <div className="flex flex-wrap items-center gap-3"><UploadButton fields={{ jobId, category: "receipt" }} multiple={false} className="btn btn-line btn-sm" onDone={([file]) => setC({ ...c, file })}>Add the receipt</UploadButton>{c.file ? <span className="text-sm text-soft">{c.file.name}</span> : null}</div>
          <button className="btn btn-lime" disabled={busy}>Save the cost</button>
        </form>
      </Sheet>
    </>
  );
}
export function RemoveCost({ id, what }: { id: string; what: string }) {
  const { run } = useAct();
  return <Confirm label={<Trash2 size={16} aria-label={`Remove ${what}`} />} className="grid size-9 place-items-center rounded-lg text-muted hover:text-red-text" title="Remove this cost?" confirm="Remove it" tone="red" body={what} onConfirm={() => run(() => removeCost({ id }), { done: "Cost removed" })} />;
}

export function RecordPayment({ jobId, invoiceId = null, today, suggested, max, refundable, label }: { jobId: string; invoiceId?: string | null; today: string; suggested: number; max?: number; refundable?: number; label?: string }) {
  const [open, setOpen] = useState(false), [p, setP] = useState({ kind: invoiceId ? "payment" : "deposit", cents: suggested, method: "e-transfer", on: today, note: "" }), { run, busy } = useAct();
  return (
    <>
      <button className={invoiceId ? (max ? "btn btn-lime" : "btn btn-line") : "btn btn-line btn-sm"} onClick={() => { setP({ ...p, cents: suggested, kind: invoiceId ? (max ? "payment" : "refund") : "deposit" }); setOpen(true); }}>{label ?? (invoiceId ? "Record a payment" : "Record a deposit")}</button>
      <Sheet open={open} onClose={() => setOpen(false)} title={p.kind === "refund" ? "Record a refund" : invoiceId ? "Record a payment" : "Record a deposit"}>
        <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if ((await run(() => recordPayment({ jobId, invoiceId, kind: p.kind as "payment", amountCents: p.cents, method: p.method, receivedOn: p.on, note: p.note }), { done: p.kind === "refund" ? "Refund recorded" : "Payment recorded" })) !== undefined) setOpen(false); }}>
          <p className="text-sm text-muted">This notes money that has already changed hands. ScopeLock doesn&apos;t take or move payments.</p>
          {invoiceId && refundable ? <Choice label="Kind" value={p.kind} onChange={(kind) => setP({ ...p, kind, cents: kind === "refund" ? refundable : max ?? 0 })} options={[...(max ? [["payment", "Payment received"] as [string, string]] : []), ["refund", "Refund given"]]} /> : null}
          <MoneyField label="Amount" cents={p.cents} onChange={(cents) => setP({ ...p, cents })} />
          <div className="grid grid-cols-2 gap-4"><Choice label="How" value={p.method} onChange={(method) => setP({ ...p, method })} options={METHODS} /><TextField label="Date" type="date" max={today} value={p.on} onChange={(on) => setP({ ...p, on })} /></div>
          <TextField label="Note" value={p.note} onChange={(note) => setP({ ...p, note })} /><button className="btn btn-lime" disabled={busy}>Save</button>
        </form>
      </Sheet>
    </>
  );
}

export function NewInvoice({ jobId, quote, cos, left, fmt }: { jobId: string; quote: { label: string; cents: number } | null; cos: { id: string; label: string; cents: number }[]; left: string[]; fmt: Fmt }) {
  const [open, setOpen] = useState(false), [withQuote, setQuote] = useState(!!quote), [ids, setIds] = useState(cos.map((c) => c.id)), { run, busy } = useAct();
  const total = (withQuote && quote ? quote.cents : 0) + cos.filter((c) => ids.includes(c.id)).reduce((t, c) => t + c.cents, 0);
  const row = (label: string, cents: number, on: boolean, flip: () => void) => <label key={label} className="flex min-h-12 cursor-pointer items-center gap-3 py-2"><input type="checkbox" className="size-5 accent-[var(--lime-text)]" checked={on} onChange={flip} /><span className="min-w-0 flex-1">{label}</span><span>{money(cents, fmt)}</span></label>;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-lime-text/40 bg-lime-wash px-4 py-3"><span>{money((quote?.cents ?? 0) + cos.reduce((t, c) => t + c.cents, 0), fmt)} of approved work isn&apos;t invoiced yet.</span><button className="btn btn-lime btn-sm" onClick={() => { setQuote(!!quote); setIds(cos.map((c) => c.id)); setOpen(true); }}>Create an invoice</button></div>
      <Sheet open={open} onClose={() => setOpen(false)} title="What are you invoicing?">
        <div className="rows">{quote ? row(quote.label, quote.cents, withQuote, () => setQuote(!withQuote)) : null}{cos.map((c) => row(c.label, c.cents, ids.includes(c.id), () => setIds(ids.includes(c.id) ? ids.filter((x) => x !== c.id) : [...ids, c.id])))}</div>
        <div className="wide mt-3 flex justify-between border-t pt-3 text-[1.1rem]"><span>Total</span><span>{money(total, fmt)}</span></div>
        {left.length ? <p className="mt-3 text-sm text-amber-text">{left.join(" and ")} {left.length === 1 ? "isn't" : "aren't"} approved, so {left.length === 1 ? "it can't" : "they can't"} be invoiced.</p> : null}
        <button className="btn btn-lime mt-5 w-full" disabled={busy || (!withQuote && !ids.length)} onClick={() => run(() => createInvoice({ jobId, quote: withQuote, changeOrderIds: ids }), { to: (id) => `/app/invoices/${id}` })}>{busy ? "Creating..." : "Create a draft invoice"}</button>
      </Sheet>
    </>
  );
}
