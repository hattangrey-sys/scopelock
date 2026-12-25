"use client";
import Link from "next/link";
import { useState } from "react";
import { completeJob, setJobStatus } from "@/app/app/actions";
import { Confirm, Toggle, useAct } from "@/components/ui";

export type Loose = { text: string; href: string; warn?: boolean };

export function StartButton({ id, label }: { id: string; label: string }) {
  const { run, busy } = useAct();
  return <button className="btn btn-lime" disabled={busy} onClick={() => run(() => setJobStatus({ id, status: "in_progress" }), { done: "Job started" })}>{label}</button>;
}

/** Finishing is the last good moment to catch what's missing, so it lists that first. None of it blocks the contractor. */
export function CompleteButton({ id, loose, canInvoice, plain }: { id: string; loose: Loose[]; canInvoice: boolean; plain?: boolean }) {
  const { run } = useAct(), [invoice, setInvoice] = useState(true);
  return (
    <Confirm label="Mark complete" className={plain ? "btn btn-line" : "btn btn-lime"} title="Is everything done?" confirm="Yes, it's complete"
      onConfirm={() => run(() => completeJob({ id, invoice: invoice && canInvoice }), { done: "Job complete", to: (r) => (r.invoiceId ? `/app/invoices/${r.invoiceId}` : `/app/jobs/${id}?tab=money`) })}
      body={loose.length ? <><p>Before you finish:</p><ul className="mt-2 grid gap-2">{loose.map((l) => <li key={l.text} className="flex gap-2.5"><span aria-hidden className={`mt-2 size-2 shrink-0 rounded-full ${l.warn ? "bg-amber" : "bg-line-strong"}`} /><span>{l.text} <Link className="link" href={l.href}>Go there</Link></span></li>)}</ul></> : <p>Photos, costs and requests are all in order.</p>}>
      {canInvoice ? <div className="mt-4 border-t pt-2"><Toggle label="Prepare the invoice" detail="Makes a draft from the approved work. You check it before it's sent." on={invoice} onChange={setInvoice} /></div> : null}
      <p className="mt-3 text-sm text-muted">You can still add photos and costs afterwards, and reopen the job.</p>
    </Confirm>);
}
