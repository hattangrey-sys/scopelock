"use client";
import { setJobStatus } from "@/app/app/actions";
import { Confirm, useAct } from "@/components/ui";

export function StatusButton({ id, status, label }: { id: string; status: "in_progress" | "completed"; label: string }) {
  const { run, busy } = useAct();
  const go = () => run(() => setJobStatus({ id, status }), { done: status === "completed" ? "Job complete. Next, the invoice." : "Job started", to: status === "completed" ? `/app/jobs/${id}?tab=money` : undefined });
  if (status === "in_progress") return <button className="btn btn-lime" disabled={busy} onClick={go}>{label}</button>;
  return <Confirm label={label} className="btn btn-lime" title="Is everything done?" confirm="Yes, it's complete" onConfirm={go} body="You can still add photos, costs and invoices afterwards, and reopen the job if you need to." />;
}
