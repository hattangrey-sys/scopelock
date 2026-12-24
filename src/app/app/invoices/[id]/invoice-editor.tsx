"use client";
import { useState, type ReactNode } from "react";
import { updateInvoice, voidInvoice } from "@/app/app/actions";
import { justPublished } from "@/app/app/jobs/[id]/doc-editor";
import { Area, Confirm, MoneyField, TextField, useAct } from "@/components/ui";

export function CancelInvoice({ id, jobId, n }: { id: string; jobId: string; n: string }) {
  const { run } = useAct();
  return <Confirm label="Cancel the invoice" className="btn btn-quiet" title={`Cancel ${n}?`} confirm="Cancel the invoice" tone="red" body="The work goes back to not invoiced, and any payments stay on the job and count towards the next invoice. The number isn't used again." onConfirm={() => run(() => voidInvoice({ id }), { done: `${n} cancelled`, to: `/app/jobs/${jobId}?tab=money` })} />;
}
export function InvoiceEditor({ id, customer, initial, waiting, children }: { id: string; customer: string; waiting: string[]; children: ReactNode; initial: { discountCents: number; issueDate: string; dueDate: string; notes: string; terms: string } }) {
  const [v, setV] = useState(initial), { run, busy } = useAct(), dirty = JSON.stringify(v) !== JSON.stringify(initial);
  const save = async (send: boolean) => { const r = await run(() => updateInvoice({ id, ...v, send }), { done: send ? undefined : "Saved" }); if (send && r !== undefined) justPublished(); return r; };
  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_19rem]">
      <div className="order-2 min-w-0 lg:order-1">{children}</div>
      <aside className="order-1 lg:sticky lg:top-8 lg:order-2 lg:self-start"><div className="panel grid gap-4 p-5">
        <div className="grid grid-cols-2 gap-3"><TextField label="Date" type="date" value={v.issueDate} onChange={(issueDate) => setV({ ...v, issueDate })} /><TextField label="Due" type="date" value={v.dueDate} onChange={(dueDate) => setV({ ...v, dueDate })} /></div>
        <MoneyField label="Extra discount" cents={v.discountCents} onChange={(c) => setV({ ...v, discountCents: Math.max(0, c) })} /><Area label="Note" rows={2} value={v.notes} onChange={(notes) => setV({ ...v, notes })} /><Area label="Payment terms" rows={3} value={v.terms} onChange={(terms) => setV({ ...v, terms })} />
        {waiting.length ? <p className="rounded-lg border border-amber/50 bg-amber-wash px-3 py-2.5 text-sm">{waiting.join(", ")} {waiting.length === 1 ? "isn't approved, so it's" : "aren't approved, so they're"} left out.</p> : null}
        <Confirm label="Send this invoice" className="btn btn-lime w-full" title="Send this invoice?" confirm="Yes, continue" disabled={busy} body={`${customer} will see it on their private page, and it can't be edited after this. Next, you'll send them the link.`} onConfirm={() => save(true)} />
        <button className="btn btn-line w-full" disabled={busy || !dirty} onClick={() => save(false)}>{busy ? "Saving..." : "Update the preview"}</button>
      </div></aside>
    </div>
  );
}
