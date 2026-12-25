import { desc } from "drizzle-orm";
import { ArrowRight, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Empty, Figure, PageHead, Section, Status } from "@/components/bits";
import { Remind } from "@/components/share";
import { schema } from "@/db";
import { read } from "@/lib/ctx";
import { ago, day, money, plural, today } from "@/lib/format";
import { alertsFor, loadBook, monthly, sumBook } from "@/services/book";
import { appointmentsBetween } from "@/services/records";
import { Snooze } from "./snooze";

export const metadata: Metadata = { title: "Today" };
export default async function Today() {
  const d = await read(async (c, s) => {
    const book = await loadBook(c);
    return {
      b: c.business, user: s.user.name, book, sum: sumBook(book), alerts: await alertsFor(c, book), months: await monthly(c, 1),
      activity: await c.tx.select().from(schema.activity).orderBy(desc(schema.activity.createdAt)).limit(8),
      next: await appointmentsBetween(c, new Date(), new Date(Date.now() + 7 * 86_400_000)),
    };
  });
  const { b, sum, book, alerts } = d, m = (c: number) => money(c, b), whole = (c: number) => money(c, b, { whole: true });
  const names = new Map(book.map((f) => [f.job.id, f.job.name]));
  const upcoming = sum.active.filter((f) => f.job.status === "approved" && f.job.startDate && f.job.startDate >= today(b.timezone));
  const total = sum.protectedCents + sum.atRiskCents + sum.givenAwayCents;
  const share = (c: number) => `${total ? (c / total) * 100 : 0}%`;

  if (!book.length) return (
    <div className="mx-auto max-w-3xl">
      <PageHead title={`Welcome, ${d.user.split(" ")[0]}`} sub="Describe a job in a sentence or two, and you'll have a quote to check in seconds." />
      <Link href="/app/jobs/new" className="btn btn-lime mb-9">Start your first quote<ArrowRight size={17} aria-hidden /></Link>
      <h2 className="mb-4 text-[1.2rem]!">How it protects you</h2>
      <ol className="grid gap-5">
        {[["Write down what you're agreeing to", "Describe a job in a sentence or two. ScopeLock drafts the scope and a price at your rates, and you edit both."], ["Get it approved", "Your customer opens a private link and approves it by name. No account needed."], ["Check anything new they ask for", "Paste their text. You'll see whether it was agreed, the line that says so, and a change order ready to price."]].map(([t, x], i) => (
          <li key={t} className={`${i < 2 ? "scope-in" : "scope-out"} py-2`}><h3>{t}</h3><p className="mt-1 text-soft">{x}</p></li>))}
      </ol>
    </div>);

  return (
    <div>
      <PageHead title={day(new Date(), b, { weekday: "long", month: "long", day: "numeric" })}><Link href="/app/jobs/new" className="btn btn-line"><Plus size={17} aria-hidden />New quote</Link></PageHead>

      <section aria-label="Extra work" className="panel p-5 sm:p-7">
        <div className="grid gap-6 sm:grid-cols-[1.35fr_1fr_1fr]">
          <div className="scope-in py-1"><div className="text-soft">Extra work you&apos;re getting paid for</div><div className="wide mt-1 text-[2.3rem] text-lime-text sm:text-[2.7rem]">{whole(sum.protectedCents)}</div><div className="text-sm text-muted">Approved in writing</div></div>
          <div className="scope-out py-1"><div className="text-soft">Not agreed yet</div><div className="wide mt-1 text-[1.7rem] text-amber-text">{whole(sum.atRiskCents)}</div><div className="text-sm text-muted">Requests and change orders without an approval</div></div>
          <div className="py-1"><div className="text-soft">Done for free</div><div className="wide mt-1 text-[1.7rem]">{whole(sum.givenAwayCents)}</div><div className="text-sm text-muted">Your choice, on record</div></div>
        </div>
        {total ? <div className="mt-6 flex h-2.5 gap-[2px] overflow-hidden rounded-[4px]" role="img" aria-label={`Of ${whole(total)} in extra work, ${whole(sum.protectedCents)} is approved, ${whole(sum.atRiskCents)} isn't agreed and ${whole(sum.givenAwayCents)} was free`}>
          <span className="bg-lime-text" style={{ width: share(sum.protectedCents) }} /><span className="bg-amber" style={{ width: share(sum.atRiskCents) }} /><span className="bg-line-strong" style={{ width: share(sum.givenAwayCents) }} /></div> : null}
      </section>

      <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_20rem]">
        <div className="grid min-w-0 content-start gap-10">
          <Section title="Needs you">
            {alerts.length ? <div className="rows border-y">{alerts.slice(0, 8).map((a) => (
              <div key={a.key} className="flex flex-wrap items-center gap-x-5 gap-y-3 py-3.5">
                <span aria-hidden className={`size-2 shrink-0 rounded-full ${a.level === "money" ? "bg-red" : a.level === "decision" ? "bg-amber" : "bg-line-strong"}`} />
                <div className="min-w-0 flex-1 basis-56"><Link href={a.href} className="font-semibold hover:underline">{a.title}</Link><p className="text-sm text-soft">{a.detail}</p></div>
                <div className="flex items-center gap-1.5 pl-6 sm:pl-0">{a.reminder ? <Remind to={a.reminder} subject={a.reminder.subject} body={a.reminder.body} alertKey={a.key} /> : <Link href={a.href} className="btn btn-line btn-sm">{a.action}</Link>}<Snooze k={a.key} /></div>
              </div>))}</div> : <p className="text-soft">Nothing is waiting on you. Nice.</p>}
            {alerts.length > 8 ? <p className="mt-3 text-sm text-muted">And {alerts.length - 8} more once these are cleared.</p> : null}
          </Section>
          <Section title="Jobs under way" action={<Link className="link text-sm" href="/app/jobs">All jobs</Link>}>
            {sum.active.length ? <div className="rows border-y">{sum.active.slice(0, 6).map((f) => (
              <Link key={f.job.id} href={`/app/jobs/${f.job.id}`} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 py-3 hover:bg-raised/50 sm:grid-cols-[1fr_8rem_7rem]">
                <span className="min-w-0"><span className="block truncate font-semibold">{f.job.name}</span><span className="block truncate text-sm text-muted">{f.customer.name}{f.job.status === "approved" ? `, ${f.job.startDate ? `starts ${day(f.job.startDate, b, { month: "short", day: "numeric" })}` : "not scheduled"}` : ""}</span></span>
                <span className="order-3 col-span-2 sm:order-none sm:col-span-1">{f.job.status === "in_progress" ? <span className="flex items-center gap-2 text-sm text-muted"><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised"><span className="block h-full bg-lime-text" style={{ width: `${f.job.progress}%` }} /></span>{f.job.progress}%</span> : <Status is="approved" />}</span>
                <span className="text-right font-medium">{whole(f.contractCents)}</span></Link>))}</div> : <Empty title="No jobs under way" action={<Link href="/app/jobs/new" className="btn btn-lime">New quote</Link>}>Approved jobs show up here.</Empty>}
          </Section>
          {sum.pendingQuotes.length || sum.pendingChangeOrders.length ? <Section title="Waiting for customers"><div className="rows border-y">
            {sum.pendingChangeOrders.map((c) => <Link key={c.id} href={`/app/jobs/${c.jobId}/change/${c.id}`} className="flex items-center justify-between gap-4 py-3 hover:bg-raised/50"><span className="min-w-0"><span className="block truncate font-medium">Change order: {c.title}</span><span className="block truncate text-sm text-muted">{c.f.customer.name}, {ago(c.sentAt!)}</span></span><span>{m(c.totalCents)}</span></Link>)}
            {sum.pendingQuotes.map((f) => <Link key={f.quote.id} href={`/app/jobs/${f.job.id}/quote`} className="flex items-center justify-between gap-4 py-3 hover:bg-raised/50"><span className="min-w-0"><span className="block truncate font-medium">Quote: {f.job.name}</span><span className="block truncate text-sm text-muted">{f.customer.name}, {ago(f.quote.sentAt!)}</span></span><span>{m(f.quote.totalCents)}</span></Link>)}</div></Section> : null}
        </div>
        <aside className="grid content-start gap-10">
          <Section title="Money"><div className="grid grid-cols-2 gap-x-4 gap-y-5"><Figure label="Owed to you" value={whole(sum.owingCents)} /><Figure label="Overdue" value={whole(sum.overdueCents)} tone={sum.overdueCents ? "red" : undefined} /><Figure label="Received this month" value={whole(d.months[0].collectedCents)} /><Figure label="Invoiced this month" value={whole(d.months[0].invoicedCents)} note="Before tax" /><Figure label="Costs this month" value={whole(d.months[0].costCents)} /><Figure label="Forecast profit" value={whole(sum.active.reduce((t, f) => t + f.profit.forecastProfitCents, 0))} note={`On ${plural(sum.active.length, "active job")}`} /></div>
            <p className="mt-4 text-sm text-soft">{d.months[0].profitCents >= 0 ? `This month you've invoiced ${whole(d.months[0].profitCents)} more than you spent.` : `This month you've spent ${whole(-d.months[0].profitCents)} more than you invoiced, which is normal while work isn't billed yet.`}</p>
            <div className="mt-4 flex gap-4 text-sm"><Link className="link" href="/app/invoices">Invoices</Link><Link className="link" href="/app/insights">Insights</Link></div></Section>
          <Section title="Next 7 days" action={<Link className="link text-sm" href="/app/calendar">Calendar</Link>}>
            {d.next.length || upcoming.length ? <ul className="grid gap-3">{d.next.slice(0, 5).map(({ a, jobName }) => <li key={a.id}><div className="font-medium">{a.title}</div><div className="text-sm text-muted">{day(a.startsAt, b, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}{jobName ? `, ${jobName}` : ""}</div></li>)}{!d.next.length ? upcoming.slice(0, 3).map((f) => <li key={f.job.id}><div className="font-medium">{f.job.name} starts</div><div className="text-sm text-muted">{day(f.job.startDate!, b, { weekday: "short", month: "short", day: "numeric" })}</div></li>) : null}</ul> : <p className="text-muted">Nothing booked.</p>}</Section>
          <Section title="Latest"><ul className="grid gap-3">{d.activity.map((a) => <li key={a.id} className="text-sm"><p className="line-clamp-2 break-words">{a.jobId ? <Link href={`/app/jobs/${a.jobId}?tab=timeline`} className="hover:underline">{a.summary}</Link> : a.summary}</p><p className="text-muted">{a.jobId ? `${names.get(a.jobId) ?? ""}, ` : ""}{ago(a.createdAt)}</p></li>)}</ul></Section>
        </aside>
      </div>
    </div>
  );
}
