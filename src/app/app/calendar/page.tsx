import { ChevronLeft, ChevronRight, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHead } from "@/components/bits";
import { schema } from "@/db";
import { read } from "@/lib/ctx";
import { addDays, day, today, zonedToUtc } from "@/lib/format";
import { appointmentsBetween, findClashes, type Appointment } from "@/services/records";
import { Booking } from "./booking";

export const metadata: Metadata = { title: "Calendar" };
const monday = (d: string) => addDays(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7));
const ISO = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export default async function Calendar({ searchParams }: { searchParams: Promise<{ from?: string; view?: string }> }) {
  const p = await searchParams, month = p.view === "month";
  const d = await read(async (c) => {
    const b = c.business, now = today(b.timezone), at = p.from && ISO.test(p.from) ? p.from : now;
    const first = month ? `${at.slice(0, 7)}-01` : monday(at), start = monday(first);
    const nextMonth = addDays(`${at.slice(0, 7)}-28`, 5).slice(0, 7) + "-01";
    const end = month ? addDays(monday(addDays(nextMonth, -1)), 7) : addDays(start, 7);
    const rows = await appointmentsBetween(c, zonedToUtc(`${start}T00:00`, b.timezone), zonedToUtc(`${end}T00:00`, b.timezone));
    return {
      b, now, first, start, end, nextMonth, rows,
      workers: await c.tx.select().from(schema.workers).orderBy(schema.workers.name),
      jobs: await c.tx.select({ id: schema.jobs.id, name: schema.jobs.name, status: schema.jobs.status, startDate: schema.jobs.startDate, endDate: schema.jobs.endDate }).from(schema.jobs).orderBy(schema.jobs.name),
    };
  });
  const { b, now, rows, start, end, first } = d, bad = findClashes(rows.map((r) => r.a));
  const days: string[] = [];
  for (let x = start; x < end; x = addDays(x, 1)) days.push(x);
  const local = (t: Date) => { const o = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: b.timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(t).map((x) => [x.type, x.value])); return `${o.year}-${o.month}-${o.day}T${o.hour}:${o.minute}`; };
  const time = (t: Date) => new Intl.DateTimeFormat(b.locale, { timeZone: b.timezone, hour: "numeric", minute: "2-digit" }).format(t);
  const on = (x: string) => rows.filter((r) => local(r.a.startsAt).slice(0, 10) <= x && local(new Date(r.a.endsAt.getTime() - 1)).slice(0, 10) >= x);
  const people = new Map(d.workers.map((w) => [w.id, w.name]));
  const jobs = d.jobs.filter((j) => ["draft", "quoted", "approved", "in_progress"].includes(j.status)).map((j) => ({ id: j.id, name: j.name }));
  const crew = d.workers.map((w) => ({ id: w.id, name: w.name, active: w.active }));
  const form = (a: Appointment) => ({ id: a.id, jobId: a.jobId ?? "", title: a.title, kind: a.kind as "work", startsAt: local(a.startsAt), endsAt: local(a.endsAt), workerIds: a.workerIds, notes: a.notes ?? "" });
  const blank = (x: string) => ({ id: null, jobId: "", title: "", kind: "work" as const, startsAt: `${x}T08:00`, endsAt: `${x}T16:00`, workerIds: [], notes: "" });
  const go = (from: string, view = month) => `/app/calendar?from=${from}${view ? "&view=month" : ""}`;
  const back = month ? go(addDays(first, -1).slice(0, 7) + "-01") : go(addDays(start, -7)), on2 = month ? go(d.nextMonth) : go(end);
  const title = month ? day(first, b, { month: "long", year: "numeric" }) : `${day(start, b, { month: "short", day: "numeric" })} to ${day(addDays(end, -1), b, { month: "short", day: "numeric", year: "numeric" })}`;
  const unbooked = d.jobs.filter((j) => j.status === "approved" && !j.startDate);
  const pill = (r: (typeof rows)[number], small?: boolean) => {
    const a = r.a, clash = bad.has(a.id);
    return (
      <Booking key={a.id} initial={form(a)} jobs={a.jobId && r.jobName && !jobs.some((j) => j.id === a.jobId) ? [...jobs, { id: a.jobId, name: r.jobName }] : jobs} crew={crew}
        className={`block w-full min-w-0 rounded-md border-l-[3px] bg-raised px-2.5 text-left transition-colors hover:bg-line ${small ? "py-1 text-[0.78rem]" : "py-2 text-sm"} ${clash ? "border-amber" : a.kind === "work" ? "border-lime-text" : "border-series-2"}`}>
        {small ? <span className="block truncate"><span className="text-muted">{time(a.startsAt)}</span> {a.title}</span> : <>
          <span className="block font-medium break-words">{a.title}</span><span className="block text-muted">{time(a.startsAt)} to {time(a.endsAt)}</span>
          {r.jobName && r.jobName !== a.title ? <span className="block text-muted">{r.jobName}</span> : null}{a.workerIds.length ? <span className="block text-soft">{a.workerIds.map((w) => people.get(w) ?? "Removed").join(", ")}</span> : null}</>}
        {clash ? <span className="mt-0.5 flex items-center gap-1 text-[0.78rem] font-medium text-amber-text"><TriangleAlert size={13} aria-hidden />{small ? "Clash" : "Double-booked"}</span> : null}
      </Booking>);
  };
  return (
    <div>
      <PageHead title="Calendar"><Booking initial={blank(now)} jobs={jobs} crew={crew} className="btn btn-lime">New booking</Booking></PageHead>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1"><Link href={back} aria-label="Earlier" className="grid size-11 place-items-center rounded-lg text-soft hover:bg-raised"><ChevronLeft size={20} /></Link><h2 className="min-w-44 text-center">{title}</h2><Link href={on2} aria-label="Later" className="grid size-11 place-items-center rounded-lg text-soft hover:bg-raised"><ChevronRight size={20} /></Link>{days.includes(now) ? null : <Link href={go(now)} className="btn btn-quiet btn-sm">Today</Link>}</div>
        <div className="flex gap-1">{[["Week", false], ["Month", true]].map(([l, v]) => <Link key={String(l)} href={go(month && !v && first <= now && now < d.nextMonth ? now : month ? first : start < now && now < end ? now : start, v as boolean)} aria-current={month === v ? "true" : undefined} className={`btn btn-sm ${month === v ? "bg-raised text-ink" : "btn-quiet"}`}>{l}</Link>)}</div>
      </div>
      {month ? (
        <div className="overflow-hidden rounded-xl border"><div className="grid grid-cols-7 border-b bg-panel">{days.slice(0, 7).map((x) => <div key={x} className="px-1 py-2 text-center text-xs text-muted">{day(x, b, { weekday: "short" })}</div>)}</div>
          <div className="grid grid-cols-7">{days.map((x) => { const list = on(x), out = x.slice(0, 7) !== first.slice(0, 7); return (
            <div key={x} className={`min-h-16 min-w-0 border-r border-b p-1 sm:min-h-28 sm:p-1.5 [&:nth-child(7n)]:border-r-0 ${out ? "bg-well" : ""}`}>
              <Link href={go(x, false)} aria-label={`${day(x, b)}, ${list.length} booked`} className={`grid size-7 place-items-center rounded-full text-sm ${x === now ? "bg-lime font-semibold text-lime-ink" : out ? "text-muted hover:bg-raised" : "text-soft hover:bg-raised"}`}>{Number(x.slice(8))}</Link>
              <div className="mt-1 hidden gap-1 sm:grid">{list.slice(0, 3).map((r) => pill(r, true))}{list.length > 3 ? <Link href={go(x, false)} className="px-1 text-xs text-muted hover:text-ink">{list.length - 3} more</Link> : null}</div>
              <div className="mt-1 flex justify-center gap-1 sm:hidden" aria-hidden>{list.slice(0, 4).map((r) => <span key={r.a.id} className={`size-1.5 rounded-full ${bad.has(r.a.id) ? "bg-amber" : r.a.kind === "work" ? "bg-lime-text" : "bg-series-2"}`} />)}</div>
            </div>); })}</div></div>
      ) : (
        <div className="grid gap-px overflow-hidden rounded-xl border bg-line lg:grid-cols-7">{days.map((x) => { const list = on(x); return (
          <section key={x} aria-label={day(x, b)} className="group flex gap-3 bg-bg p-3 lg:min-h-80 lg:flex-col lg:gap-2.5">
            <div className="flex w-12 shrink-0 flex-col items-center gap-0.5 lg:w-auto lg:flex-row lg:justify-between"><span className="text-xs text-muted">{day(x, b, { weekday: "short" })}</span><span className={`grid size-8 place-items-center rounded-full font-semibold ${x === now ? "bg-lime text-lime-ink" : ""}`}>{Number(x.slice(8))}</span></div>
            <div className="grid min-w-0 flex-1 content-start gap-2">{list.map((r) => pill(r))}
              <Booking initial={blank(x)} jobs={jobs} crew={crew} label={`Add a booking on ${day(x, b)}`} className="min-h-9 rounded-md px-2 text-left text-sm text-muted hover:bg-raised hover:text-ink lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100">+ Add</Booking></div>
          </section>); })}</div>
      )}
      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">{[["bg-lime-text", "Work"], ["bg-series-2", "Visits and other"], ["bg-amber", "Double-booked"]].map(([c, l]) => <span key={l} className="flex items-center gap-2"><span className={`h-3 w-[3px] rounded ${c}`} aria-hidden />{l}</span>)}</div>
      {unbooked.length ? <section className="mt-9"><h2 className="mb-3">Approved, not scheduled</h2><div className="rows border-y">{unbooked.map((j) => <div key={j.id} className="flex items-center justify-between gap-4 py-3"><Link href={`/app/jobs/${j.id}`} className="font-medium hover:underline">{j.name}</Link><Booking initial={{ ...blank(now), jobId: j.id, title: j.name }} jobs={jobs} crew={crew} className="btn btn-line btn-sm">Book it</Booking></div>)}</div></section> : null}
    </div>
  );
}
