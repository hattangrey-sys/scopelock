"use client";
import { useState } from "react";
import { removeAppointment, saveAppointment } from "@/app/app/actions";
import { Area, Choice, cx, Sheet, TextField, useAct, useToast } from "@/components/ui";

export type BookingValues = { id: string | null; jobId: string; title: string; kind: "work" | "visit" | "other"; startsAt: string; endsAt: string; workerIds: string[]; notes: string };
export function Booking({ initial, jobs, crew, className, label, children }: { initial: BookingValues; jobs: { id: string; name: string }[]; crew: { id: string; name: string; active: boolean }[]; className: string; label?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false), [v, setV] = useState(initial), { run, busy } = useAct(), toast = useToast();
  const set = (p: Partial<BookingValues>) => setV((x) => ({ ...x, ...p }));
  // Moving the start keeps the length of the booking.
  const start = (s: string) => { const len = Date.parse(`${v.endsAt}Z`) - Date.parse(`${v.startsAt}Z`), t = Date.parse(`${s}Z`); set({ startsAt: s, ...(Number.isFinite(t) && len > 0 ? { endsAt: new Date(t + len).toISOString().slice(0, 16) } : {}) }); };
  const save = async () => {
    const r = await run(() => saveAppointment({ ...v, jobId: v.jobId || null }));
    if (!r) return;
    setOpen(false);
    if (r.clashes.length) toast(`Saved, but ${r.clashes[0].who} ${r.clashes[0].who === "You" ? "are" : "is"} also booked for “${r.clashes[0].title}” then.`, true); else toast("Saved");
  };
  const listed = crew.filter((w) => w.active || v.workerIds.includes(w.id));
  return (
    <>
      <button type="button" aria-label={label} className={className} onClick={() => { setV(initial); setOpen(true); }}>{children}</button>
      <Sheet open={open} onClose={() => setOpen(false)} title={v.id ? "Edit booking" : "New booking"}>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <Choice label="Job" value={v.jobId} onChange={(jobId) => set({ jobId, ...(!v.title || jobs.some((j) => j.name === v.title) ? { title: jobs.find((j) => j.id === jobId)?.name ?? "" } : {}) })} options={[["", "Not for a job"], ...jobs.map((j) => [j.id, j.name] as [string, string])]} />
          <TextField label="What's happening" required value={v.title} onChange={(title) => set({ title })} placeholder="First coat" />
          <div className="grid gap-4 sm:grid-cols-2"><TextField label="Starts" type="datetime-local" required value={v.startsAt} onChange={start} /><TextField label="Ends" type="datetime-local" required value={v.endsAt} min={v.startsAt} onChange={(endsAt) => set({ endsAt })} /></div>
          <Choice label="Kind" value={v.kind} onChange={(k) => set({ kind: k as "work" })} options={[["work", "Work on site"], ["visit", "Quote or site visit"], ["other", "Something else"]]} />
          <fieldset><legend className="mb-1.5 text-sm font-medium text-soft">Who&apos;s going</legend>
            {listed.length ? <div className="flex flex-wrap gap-2">{listed.map((w) => { const on = v.workerIds.includes(w.id); return <button key={w.id} type="button" aria-pressed={on} onClick={() => set({ workerIds: on ? v.workerIds.filter((x) => x !== w.id) : [...v.workerIds, w.id] })} className={cx("btn btn-sm", on ? "btn-lime" : "btn-line")}>{w.name}</button>; })}</div> : <p className="text-sm text-muted">Just you. Add your crew in Settings to assign them.</p>}</fieldset>
          <Area label="Notes" rows={2} value={v.notes} onChange={(notes) => set({ notes })} hint="Only you see these." />
          <div className="flex justify-between gap-2">{v.id ? <button type="button" className="btn btn-quiet" disabled={busy} onClick={async () => { if (await run(() => removeAppointment({ id: v.id! }), { done: "Booking removed" })) setOpen(false); }}>Remove</button> : <span />}<button className="btn btn-lime" disabled={busy}>Save</button></div>
        </form>
      </Sheet>
    </>
  );
}
