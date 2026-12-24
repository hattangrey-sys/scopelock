import Link from "next/link";
import type { ReactNode } from "react";
import type { Classification } from "@/db/schema";

const c = (...x: (string | false | null | undefined)[]) => x.filter(Boolean).join(" ");

export function Mark({ size = 26 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="7" fill="#c6f135" /><path d="M12.5 8H8.6v16h3.9M19.5 8h3.9v16h-3.9" fill="none" stroke="#14180a" strokeWidth="3" /><rect x="13.6" y="13.6" width="4.8" height="4.8" fill="#14180a" /></svg>;
}
export const Wordmark = () => <span className="flex items-center gap-2.5"><Mark /><span className="wide text-[1.06rem]">ScopeLock</span></span>;

type Tone = "good" | "wait" | "bad" | "plain" | "off";
const TONE: Record<Tone, string> = {
  good: "text-lime-text border-lime-text/40", wait: "text-amber-text border-amber/45", bad: "text-red-text border-red/50", plain: "text-soft border-line-strong", off: "text-muted border-line",
};
const STATUS: Record<string, [string, Tone]> = {
  draft: ["Draft", "plain"], quoted: ["Quoted", "wait"], approved: ["Approved", "good"], in_progress: ["In progress", "good"], completed: ["Complete", "plain"], cancelled: ["Cancelled", "off"],
  sent: ["Awaiting answer", "wait"], declined: ["Declined", "bad"], void: ["Cancelled", "off"],
  unpaid: ["Unpaid", "wait"], partial: ["Part paid", "wait"], paid: ["Paid", "good"], overdue: ["Overdue", "bad"], refunded: ["Refunded", "off"],
};
export function Status({ is }: { is: string }) {
  const [label, tone] = STATUS[is] ?? [is, "plain"];
  return <span className={c("inline-flex items-center rounded-md border px-2 py-0.5 text-[0.78rem] font-medium whitespace-nowrap", TONE[tone])}>{label}</span>;
}
const CLASS: Record<Classification, [string, Tone]> = { included: ["Included", "good"], potential: ["Possibly extra", "wait"], additional: ["Extra work", "wait"], unclear: ["Unclear", "plain"] };
export const ClassTag = ({ is }: { is: Classification }) => <span className={c("inline-flex items-center rounded-md border px-2 py-0.5 text-[0.78rem] font-semibold whitespace-nowrap", TONE[CLASS[is][1]], is === "additional" && "border-transparent! bg-amber text-[#1d1200]!")}>{CLASS[is][0]}</span>;

export function PageHead({ title, sub, children, back }: { title: ReactNode; sub?: ReactNode; children?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <header className="mb-6">
      {back ? <Link href={back.href} className="mb-2 inline-flex min-h-9 items-center text-sm text-muted hover:text-ink">← {back.label}</Link> : null}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4"><div className="min-w-0"><h1 className="break-words">{title}</h1>{sub ? <div className="mt-1.5 text-soft">{sub}</div> : null}</div>{children ? <div className="flex flex-wrap gap-2">{children}</div> : null}</div>
    </header>
  );
}
export function Empty({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return <div className="rounded-xl border border-dashed border-line-strong px-6 py-10 text-center"><h2>{title}</h2><p className="mx-auto mt-2 max-w-md text-soft">{children}</p>{action ? <div className="mt-5 flex justify-center">{action}</div> : null}</div>;
}
export function Section({ title, action, children, className }: { title: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={className}><div className="mb-3 flex min-h-9 items-center justify-between gap-4"><h2>{title}</h2>{action}</div>{children}</section>;
}
export function Figure({ label, value, note, tone }: { label: string; value: string; note?: ReactNode; tone?: "lime" | "amber" | "red" }) {
  return <div className="min-w-0"><div className="text-sm text-muted">{label}</div><div className={c("wide mt-0.5 text-[1.3rem]", tone === "lime" && "text-lime-text", tone === "amber" && "text-amber-text", tone === "red" && "text-red-text")}>{value}</div>{note ? <div className="mt-0.5 text-[0.82rem] text-muted">{note}</div> : null}</div>;
}
