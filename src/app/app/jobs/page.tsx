import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Empty, PageHead, Status } from "@/components/bits";
import { Filters } from "@/components/filters";
import { read } from "@/lib/ctx";
import { day, docNumber, money } from "@/lib/format";
import { loadBook, type JobFigures } from "@/services/book";

export const metadata: Metadata = { title: "Jobs" };
const SHOW: [string, string, (f: JobFigures) => boolean][] = [
  ["open", "Open", (f) => !["completed", "cancelled"].includes(f.job.status)], ["quotes", "Quotes", (f) => ["draft", "quoted"].includes(f.job.status)],
  ["active", "Under way", (f) => ["approved", "in_progress"].includes(f.job.status)], ["done", "Complete", (f) => f.job.status === "completed"], ["cancelled", "Cancelled", (f) => f.job.status === "cancelled"],
];
export default async function Jobs({ searchParams }: { searchParams: Promise<{ show?: string; q?: string }> }) {
  const p = await searchParams, { book, b } = await read(async (c) => ({ book: await loadBook(c), b: c.business }));
  const [show, , test] = SHOW.find(([k]) => k === p.show) ?? SHOW[0], q = (p.q ?? "").toLowerCase();
  const list = book.filter((f) => (q ? `${f.job.name} ${f.customer.name} ${f.job.siteAddress ?? ""} ${docNumber("job", f.job.number)}`.toLowerCase().includes(q) : test(f)));
  return (
    <div>
      <PageHead title="Jobs"><Link href="/app/jobs/new" className="btn btn-lime"><Plus size={17} aria-hidden />New quote</Link></PageHead>
      {book.length ? <Filters options={SHOW.map(([k, l]) => [k, l])} value={q ? "" : show} q={p.q} placeholder="Search every job" /> : null}
      {list.length ? <div className="rows border-y">{list.map((f) => {
        const extra = f.atRiskCents;
        return <Link key={f.job.id} href={`/app/jobs/${f.job.id}`} className="grid grid-cols-[1fr_auto] items-center gap-x-5 gap-y-1 py-4 hover:bg-raised/50 lg:grid-cols-[1fr_9rem_12rem_7rem]">
          <span className="min-w-0"><span className="block truncate text-[1.03rem] font-semibold">{f.job.name}</span><span className="block truncate text-sm text-muted">{f.customer.name}, {docNumber("job", f.job.number)}{f.job.startDate ? `, ${day(f.job.startDate, b, { month: "short", day: "numeric" })}` : ""}</span></span>
          <span className="justify-self-end lg:justify-self-start"><Status is={f.job.status} /></span>
          <span className="text-sm">{extra ? <span className="text-amber-text">{money(extra, b, { whole: true })} not agreed</span> : f.protectedCents ? <span className="text-lime-text">{money(f.protectedCents, b, { whole: true })} extra approved</span> : null}</span>
          <span className="text-right font-medium">{money(f.contractCents || f.quote.totalCents, b, { whole: true })}</span></Link>;
      })}</div> : <Empty title={q ? `No job matches “${p.q}”` : book.length ? "Nothing here" : "No jobs yet"} action={book.length ? undefined : <Link href="/app/jobs/new" className="btn btn-lime">Start a quote</Link>}>{q ? "Try part of the job name, customer or address." : book.length ? "Jobs move here as their status changes." : "A job starts with a quote. Describe the work and ScopeLock drafts the rest."}</Empty>}
    </div>
  );
}
