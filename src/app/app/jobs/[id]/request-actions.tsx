"use client";
import { useState } from "react";
import { addRequestItem, decideRequest, priceRequests } from "@/app/app/actions";
import { Copy, Sheet, TextField, useAct } from "@/components/ui";

export function DecideItem({ id, decision, note, included, canPrice }: { id: string; decision: string; note: string | null; included: boolean; canPrice: boolean }) {
  const { run, busy } = useAct();
  const set = (d: "included" | "declined" | "clarify" | "pending", done: string) => run(() => decideRequest({ id, decision: d }), { done });
  const price = (free: boolean) => run(() => priceRequests({ ids: [id], free }), { to: (r) => `/app/jobs/${r.jobId}/change/${r.id}` });
  if (note) return <p className="text-sm text-soft">{note} <button className="link" disabled={busy} onClick={() => set("pending", "Undone")}>Undo</button></p>;
  if (included && decision === "pending") return <div className="flex flex-wrap gap-2"><button className="btn btn-line btn-sm" disabled={busy} onClick={() => set("included", "Marked as included")}>Yes, it&apos;s included</button>{canPrice ? <button className="btn btn-quiet btn-sm" disabled={busy} onClick={() => price(false)}>No, this is extra</button> : null}</div>;
  return (
    <div className="flex flex-wrap gap-2">
      {canPrice ? <><button className="btn btn-lime btn-sm" disabled={busy} onClick={() => price(false)}>Price it</button><button className="btn btn-line btn-sm" disabled={busy} onClick={() => price(true)}>Do it free, on record</button></> : null}
      <button className="btn btn-quiet btn-sm" disabled={busy} onClick={() => set("included", "Marked as included")}>It&apos;s included</button><button className="btn btn-quiet btn-sm" disabled={busy} onClick={() => set("clarify", "Waiting for details")}>Ask them first</button><button className="btn btn-quiet btn-sm" disabled={busy} onClick={() => set("declined", "Marked as not going ahead")}>Not doing it</button>
    </div>
  );
}
export function PriceAll({ ids }: { ids: string[] }) {
  const { run, busy } = useAct();
  return <button className="btn btn-lime" disabled={busy} onClick={() => run(() => priceRequests({ ids, free: false }), { to: (r) => `/app/jobs/${r.jobId}/change/${r.id}` })}>Price {ids.length === 2 ? "both" : `all ${ids.length}`} on one change order</button>;
}
export function ReplyBox({ text, customer, phone }: { text: string; customer: string; phone: string | null }) {
  const [open, setOpen] = useState(false), [body, setBody] = useState(text);
  return (
    <>
      <button className="btn btn-line" onClick={() => setOpen(true)}>See a suggested reply</button>
      <Sheet open={open} onClose={() => setOpen(false)} title={`Reply to ${customer}`}>
        <textarea aria-label="Reply" className="field" rows={11} value={body} onChange={(e) => setBody(e.target.value)} />
        <div className="mt-4 flex flex-wrap gap-2"><a className="btn btn-lime" href={`sms:${(phone ?? "").replace(/[^\d+]/g, "")}?&body=${encodeURIComponent(body)}`}>Text it</a><Copy text={body} label="Copy reply" className="btn btn-line" done="Reply copied" /></div>
        <p className="mt-3 text-sm text-muted">A draft for you to edit. ScopeLock hasn&apos;t sent anything.</p>
      </Sheet>
    </>
  );
}
export function AddItem({ requestId }: { requestId: string }) {
  const [open, setOpen] = useState(false), [text, setText] = useState(""), { run, busy } = useAct();
  return (
    <>
      <button className="btn btn-quiet" onClick={() => setOpen(true)}>Something&apos;s missing</button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Add what was missed"><form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if ((await run(() => addRequestItem({ requestId, text }), { done: "Added" })) !== undefined) { setOpen(false); setText(""); } }}><TextField label="The work they asked for" value={text} onChange={setText} /><button className="btn btn-lime" disabled={busy}>Add it</button></form></Sheet>
    </>
  );
}
