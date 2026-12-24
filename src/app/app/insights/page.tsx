import type { Metadata } from "next";
import Link from "next/link";
import { Empty, Figure, PageHead, Section, Status } from "@/components/bits";
import { read } from "@/lib/ctx";
import { day, money, plural } from "@/lib/format";
import { loadBook, monthly, sumBook } from "@/services/book";
import { MonthChart } from "./chart";

export const metadata: Metadata = { title: "Insights" };
export default async function Insights({ searchParams }: { searchParams: Promise<{ months?: string }> }) {
  const n = (await searchParams).months === "12" ? 12 : 6;
  const { b, book, months } = await read(async (c) => ({ b: c.business, book: await loadBook(c), months: await monthly(c, n) }));
  const m = (c: number) => money(c, b), w = (c: number) => money(c, b, { whole: true }), sum = sumBook(book);
  const jobs = book.filter((f) => ["approved", "in_progress", "completed"].includes(f.job.status)).sort((x, y) => (x.profit.forecastMarginPct ?? 0) - (y.profit.forecastMarginPct ?? 0));
  const items = book.flatMap((f) => f.items).filter((i) => i.classification !== "included" || i.decision !== "pending");
  const quotes = book.filter((f) => ["approved", "declined"].includes(f.quote.status)), won = quotes.filter((f) => f.quote.status === "approved").length;
  const cos = book.flatMap((f) => f.changeOrders).filter((c) => c.sentAt && c.decidedAt && ["approved", "declined"].includes(c.status));
  const wait = cos.length ? cos.reduce((t, c) => t + (c.decidedAt!.getTime() - c.sentAt!.getTime()), 0) / cos.length / 3_600_000 : null;
  const t = (k: "invoicedCents" | "costCents" | "collectedCents" | "profitCents") => months.reduce((s, x) => s + x[k], 0);
  if (!book.length) return <div><PageHead title="Insights" /><Empty title="Nothing to show yet" action={<Link href="/app/jobs/new" className="btn btn-lime">New quote</Link>}>Once you have a job or two, you&apos;ll see what you earn on each, and what the extra work was worth.</Empty></div>;
  return (
    <div>
      <PageHead title="Insights"><div className="flex gap-1">{[6, 12].map((x) => <Link key={x} href={`/app/insights${x === 12 ? "?months=12" : ""}`} aria-current={x === n ? "true" : undefined} className={`btn btn-sm ${x === n ? "bg-raised text-ink" : "btn-quiet"}`}>{x} months</Link>)}</div></PageHead>
      <Section title="Invoiced and spent">
        <p className="mb-5 max-w-2xl text-soft">{t("profitCents") >= 0 ? <>You invoiced {w(t("invoicedCents"))} before tax and recorded {w(t("costCents"))} in costs, which leaves {w(t("profitCents"))}.</> : <>You recorded {w(-t("profitCents"))} more in costs than you invoiced before tax. That&apos;s normal while jobs are under way and not billed yet.</>}</p>
        <MonthChart locale={b.locale} currency={b.currency} data={months.map((x) => ({ ...x, label: day(`${x.month}-01`, b, { month: "short" }), long: day(`${x.month}-01`, b, { month: "long", year: "numeric" }) }))} />
      </Section>
      <Section title="What extra work came to" className="mt-12">
        <div className="grid grid-cols-2 gap-6 lg:grid-cols-4"><Figure label="Approved, and yours to bill" value={w(sum.protectedCents)} tone="lime" /><Figure label="Not agreed yet" value={w(sum.atRiskCents)} tone={sum.atRiskCents ? "amber" : undefined} /><Figure label="Done for free, by choice" value={w(sum.givenAwayCents)} /><Figure label="Requests checked" value={String(items.length)} note={wait === null ? undefined : `Customers answer in about ${wait < 48 ? plural(Math.max(1, Math.round(wait)), "hour") : plural(Math.round(wait / 24), "day")}`} /></div>
        {quotes.length ? <p className="mt-5 text-soft">Customers approved {won} of the {plural(quotes.length, "quote")} they answered.</p> : null}
      </Section>
      <Section title="Profit by job" className="mt-12">
        <p className="mb-4 max-w-2xl text-sm text-muted">Lowest margin first, before tax. Jobs under way show a forecast, using the higher of planned and recorded costs.</p>
        {jobs.length ? <div className="overflow-x-auto"><table className="w-full text-left sm:min-w-[34rem]"><thead><tr className="border-b text-sm text-muted">{["Job", "Income", "Costs", "Profit", "Margin"].map((h, i) => <th key={h} scope="col" className={`py-2 font-medium ${i ? "pl-4 text-right" : ""} ${i === 1 || i === 2 ? "hidden sm:table-cell" : ""}`}>{h}</th>)}</tr></thead><tbody className="rows">{jobs.map((f) => {
          const p = f.profit, bad = p.forecastProfitCents < 0;
          return <tr key={f.job.id} className="border-b"><td className="py-3"><Link href={`/app/jobs/${f.job.id}?tab=money`} className="font-medium hover:underline">{f.job.name}</Link><span className="mt-0.5 flex items-center gap-2 text-sm text-muted">{f.customer.name}<Status is={f.job.status} /></span></td><td className="hidden pl-4 text-right sm:table-cell">{m(p.revenueCents)}</td><td className="hidden pl-4 text-right sm:table-cell">{m(p.forecastCostCents)}</td><td className={`pl-4 text-right font-medium ${bad ? "text-red-text" : ""}`}>{m(p.forecastProfitCents)}</td><td className={`pl-4 text-right ${bad ? "text-red-text" : ""}`}>{p.forecastMarginPct === null ? "" : `${p.forecastMarginPct.toFixed(0)}%`}</td></tr>;
        })}</tbody></table></div> : <p className="text-muted">No approved jobs yet.</p>}
      </Section>
      <Section title="For your accountant" className="mt-12"><div className="flex flex-wrap items-center gap-4"><a className="btn btn-line" href="/api/export/invoices">Download invoices as a spreadsheet</a><p className="text-sm text-muted">A CSV file that opens in Excel. There&apos;s no live link to QuickBooks yet.</p></div></Section>
    </div>
  );
}
