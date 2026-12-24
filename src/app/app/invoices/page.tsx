import type { Metadata } from "next";
import Link from "next/link";
import { Empty, Figure, PageHead, Status } from "@/components/bits";
import { Filters } from "@/components/filters";
import { read } from "@/lib/ctx";
import { day, docNumber, money, plural } from "@/lib/format";
import { loadBook, sumBook } from "@/services/book";

export const metadata: Metadata = { title: "Invoices" };
const SHOW: [string, string, string[]][] = [["all", "All", []], ["owing", "Owing", ["unpaid", "partial", "overdue"]], ["overdue", "Overdue", ["overdue"]], ["draft", "Drafts", ["draft"]], ["paid", "Paid", ["paid", "refunded"]]];
export default async function Invoices({ searchParams }: { searchParams: Promise<{ show?: string; q?: string }> }) {
  const p = await searchParams, { book, b } = await read(async (c) => ({ book: await loadBook(c), b: c.business })), sum = sumBook(book), m = (n: number) => money(n, b);
  const [show, , states] = SHOW.find(([k]) => k === p.show) ?? SHOW[0], q = (p.q ?? "").toLowerCase();
  const all = book.flatMap((f) => f.invoices.map((i) => ({ i, f }))).sort((a, z) => z.i.number - a.i.number);
  const list = all.filter(({ i, f }) => (!states.length || states.includes(i.state)) && `${docNumber("invoice", i.number)} ${f.customer.name} ${f.job.name}`.toLowerCase().includes(q));
  const ready = book.filter((f) => f.toInvoice && f.job.status !== "cancelled");
  return (
    <div>
      <PageHead title="Invoices">{all.length ? <a className="btn btn-line" href="/api/export/invoices">Export for your accountant</a> : null}</PageHead>
      <div className="mb-8 grid grid-cols-2 gap-6 border-y py-5 sm:grid-cols-4"><Figure label="Owed to you" value={m(sum.owingCents)} /><Figure label="Overdue" value={m(sum.overdueCents)} tone={sum.overdueCents ? "red" : undefined} /><Figure label="Received, all time" value={m(book.reduce((t, f) => t + f.receivedCents, 0))} /><Figure label="Approved, not invoiced" value={plural(ready.length, "job")} /></div>
      {ready.length ? <section className="mb-8"><h2 className="mb-2">Ready to invoice</h2><div className="rows border-y">{ready.map((f) => <Link key={f.job.id} href={`/app/jobs/${f.job.id}?tab=money`} className="flex items-center justify-between gap-4 py-3 hover:bg-raised/50"><span className="min-w-0"><span className="block truncate font-medium">{f.job.name}</span><span className="text-sm text-muted">{f.customer.name}</span></span><span className="flex items-center gap-3"><Status is={f.job.status} /><span className="link text-sm">Invoice</span></span></Link>)}</div></section> : null}
      {all.length ? <Filters options={SHOW.map(([k, l]) => [k, l])} value={show} q={p.q} placeholder="Search invoices" /> : null}
      {list.length ? <div className="rows border-y">{list.map(({ i, f }) => <Link key={i.id} href={`/app/invoices/${i.id}`} className="grid grid-cols-[1fr_auto] items-center gap-x-5 gap-y-1 py-3.5 hover:bg-raised/50 sm:grid-cols-[1fr_8rem_9rem_8rem]">
        <span className="min-w-0"><span className="block font-semibold">{docNumber("invoice", i.number)}</span><span className="block truncate text-sm text-muted">{f.customer.name}, {f.job.name}</span></span><span className="justify-self-end sm:justify-self-start"><Status is={i.state} /></span>
        <span className="text-sm text-muted">Due {day(i.dueDate, b)}</span><span className="text-right"><span className="block font-medium">{m(i.totalCents)}</span>{i.state === "partial" || i.state === "overdue" ? <span className="block text-sm text-muted">{m(i.dueCents)} left</span> : null}</span></Link>)}</div>
        : <Empty title={all.length ? "Nothing here" : "No invoices yet"}>{all.length ? "Try another filter." : "Once a customer approves a quote, you can invoice it from the job. Approved change orders are added for you."}</Empty>}
    </div>
  );
}
