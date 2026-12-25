"use client";
import { useState } from "react";
import { setJobStatus, updateJob } from "@/app/app/actions";
import { Choice, Confirm, Sheet, TextField, useAct } from "@/components/ui";
import { JOB_TYPES, type JobType } from "@/lib/scope/job-type";

type J = { id: string; name: string; siteAddress: string; startDate: string; endDate: string; progress: number; status: string; type: JobType };
export function JobMenu({ job, approved }: { job: J; approved: boolean }) {
  const [open, setOpen] = useState(false), [j, setJ] = useState(job), { run, busy } = useAct();
  const to = (status: "in_progress" | "completed" | "cancelled", done: string) => run(() => setJobStatus({ id: job.id, status }), { done });
  return (
    <>
      <button className="btn btn-line" onClick={() => { setJ(job); setOpen(true); }}>Job details</button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Job details">
        <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); const { status: _s, ...d } = j; if ((await run(() => updateJob(d), { done: "Saved" })) !== undefined) setOpen(false); }}>
          <TextField label="Job name" value={j.name} onChange={(name) => setJ({ ...j, name })} /><TextField label="Job address" value={j.siteAddress} onChange={(siteAddress) => setJ({ ...j, siteAddress })} />
          <Choice label="Kind of work" value={j.type} onChange={(type) => setJ({ ...j, type: type as JobType })} options={Object.entries(JOB_TYPES)} hint="Finished jobs of the same kind are compared, to improve your next estimate." />
          <div className="grid grid-cols-2 gap-4"><TextField label="Start date" type="date" value={j.startDate} onChange={(startDate) => setJ({ ...j, startDate })} /><TextField label="End date" type="date" value={j.endDate} onChange={(endDate) => setJ({ ...j, endDate })} /></div>
          <label><span className="mb-1.5 flex justify-between text-sm font-medium text-soft">Progress <span>{j.progress}%</span></span><input type="range" min={0} max={100} step={5} className="h-8 w-full accent-[var(--lime-text)]" value={j.progress} onChange={(e) => setJ({ ...j, progress: Number(e.target.value) })} /></label>
          <button className="btn btn-lime" disabled={busy}>Save</button>
        </form>
        <div className="mt-5 flex flex-wrap gap-2 border-t pt-4">
          {approved && job.status === "completed" ? <button className="btn btn-quiet btn-sm" disabled={busy} onClick={() => to("in_progress", "Job reopened")}>Reopen the job</button> : null}
          {!["cancelled", "completed"].includes(job.status) ? <Confirm label="Cancel the job" className="btn btn-quiet btn-sm" title="Cancel this job?" confirm="Cancel the job" tone="red" body="It leaves your active jobs and stops raising alerts. The whole record is kept." onConfirm={() => to("cancelled", "Job cancelled")} /> : null}
          {approved && job.status === "cancelled" ? <button className="btn btn-quiet btn-sm" disabled={busy} onClick={() => to("in_progress", "Job reopened")}>Reopen the job</button> : null}
        </div>
      </Sheet>
    </>
  );
}
