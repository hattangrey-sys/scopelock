import { eq, gt, sql } from "drizzle-orm";
import { changeAskedOn, whatCustomersSaid } from "./messages";
import { schema } from "@/db";
import { day, daysBetween, docNumber, money, plural, today } from "@/lib/format";
import { COST_KINDS, invoiceState, jobProfit, type ByKind, type InvoiceState, type JobProfit } from "@/lib/money";
import type { Ctx, Customer, Job } from "./core";
import { itemValue } from "./requests";

type Quote = typeof schema.quotes.$inferSelect;
type ChangeOrder = typeof schema.changeOrders.$inferSelect;
type RequestItem = typeof schema.requestItems.$inferSelect;
export type InvoiceFigures = typeof schema.invoices.$inferSelect & { state: InvoiceState; paidCents: number; dueCents: number; refundedCents: number };

export type JobFigures = {
  job: Job; customer: Customer; quote: Quote; changeOrders: ChangeOrder[]; items: RequestItem[]; invoices: InvoiceFigures[]; profit: JobProfit;
  /** Tax included. */
  contractCents: number; receivedCents: number; owingCents: number; depositPaidCents: number;
  /** Extra work by outcome, before tax. */
  protectedCents: number; atRiskCents: number; givenAwayCents: number;
  /** Costs by kind, planned and recorded. Hours are null when any labour was priced or recorded without them. */
  estimated: ByKind; actual: ByKind; hours: { planned: number | null; actual: number | null };
  photos: { before: number; during: number; after: number }; toInvoice: boolean;
};

/**
 * One consistent set of figures for the whole business. The dashboard, job pages, reports, reminders and assistant all
 * read from here, so they can't disagree. It loads every job at once, which is fine for the thousands of rows a small
 * contractor has; a much larger account would need these totals kept in tables.
 */
export async function loadBook(ctx: Ctx, onlyJob?: string): Promise<JobFigures[]> {
  const { tx, business: b } = ctx;
  const s = schema;
  const of = <T extends { jobId: any }>(t: T) => (onlyJob ? eq(t.jobId, onlyJob) : undefined);
  const jobs = await tx.select({ job: s.jobs, customer: s.customers, quote: s.quotes }).from(s.jobs)
    .innerJoin(s.customers, eq(s.customers.id, s.jobs.customerId)).innerJoin(s.quotes, eq(s.quotes.jobId, s.jobs.id))
    .where(onlyJob ? eq(s.jobs.id, onlyJob) : undefined).orderBy(sql`${s.jobs.createdAt} desc`);
  const cos = await tx.select().from(s.changeOrders).where(of(s.changeOrders)).orderBy(s.changeOrders.number);
  const items = await tx.select().from(s.requestItems).where(of(s.requestItems)).orderBy(s.requestItems.createdAt);
  const invoices = await tx.select().from(s.invoices).where(of(s.invoices)).orderBy(s.invoices.number);
  const sources = await tx.select().from(s.invoiceSources);
  const payments = await tx.select().from(s.payments).where(of(s.payments));
  const estimates = await tx.select({
    quoteId: s.lineItems.quoteId, changeOrderId: s.lineItems.changeOrderId, kind: s.lineItems.kind, cost: sql<number>`sum(${s.lineItems.costCents})::int`,
    hours: sql<number>`coalesce(sum(${s.lineItems.quantity}) filter (where ${s.lineItems.unit} = 'hr'), 0)::float`, timed: sql<boolean>`bool_and(${s.lineItems.unit} = 'hr' or ${s.lineItems.costCents} = 0)`,
  }).from(s.lineItems).where(sql`(not ${s.lineItems.optional} or ${s.lineItems.selected}) ${onlyJob ? sql`and ${s.lineItems.jobId} = ${onlyJob}` : sql``}`)
    .groupBy(s.lineItems.quoteId, s.lineItems.changeOrderId, s.lineItems.kind);
  const actuals = await tx.select({ jobId: s.costs.jobId, kind: s.costs.kind, cost: sql<number>`sum(${s.costs.amountCents})::int`, hours: sql<number>`coalesce(sum(${s.costs.hours}), 0)::float`, timed: sql<boolean>`bool_and(${s.costs.hours} is not null)` })
    .from(s.costs).where(of(s.costs)).groupBy(s.costs.jobId, s.costs.kind);
  const photos = await tx.select({ jobId: s.files.jobId, category: s.files.category, n: sql<number>`count(*)::int` }).from(s.files)
    .where(sql`${s.files.removedAt} is null ${onlyJob ? sql`and ${s.files.jobId} = ${onlyJob}` : sql``}`).groupBy(s.files.jobId, s.files.category);
  const billed = new Set(sources.flatMap((x) => [x.quoteId, x.changeOrderId]));
  const now = today(b.timezone);
  const group = <T extends { jobId: string }>(rows: T[]) => {
    const m = new Map<string, T[]>();
    for (const r of rows) m.set(r.jobId, [...(m.get(r.jobId) ?? []), r]);
    return (id: string) => m.get(id) ?? [];
  };
  const cosBy = group(cos), itemsBy = group(items), invBy = group(invoices), payBy = group(payments), actBy = group(actuals);

  return jobs.map(({ job, customer, quote }) => {
    const changeOrders = cosBy(job.id);
    const approvedCos = changeOrders.filter((c) => c.status === "approved");
    const pays = payBy(job.id);
    const counted = new Set([...(["approved", "sent", "draft"].includes(quote.status) ? [quote.id] : []), ...approvedCos.map((c) => c.id)]);
    const zero = () => Object.fromEntries(COST_KINDS.map((k) => [k, 0])) as Record<(typeof COST_KINDS)[number], number>;
    const est = zero(), act = zero(), plans = estimates.filter((e) => counted.has((e.quoteId ?? e.changeOrderId)!));
    for (const e of plans) est[e.kind === "fee" ? "other" : e.kind] += e.cost;
    for (const a of actBy(job.id)) act[a.kind] += a.cost;
    const time = (rows: { kind: string; hours: number; timed: boolean }[]) => { const x = rows.filter((r) => r.kind === "labour"); return x.length && x.every((r) => r.timed) ? x.reduce((t, r) => t + r.hours, 0) || null : null; };
    const inv = invBy(job.id).map((i) => ({ ...i, ...invoiceState(i, pays.filter((p) => p.invoiceId === i.id), now) }));
    const quoteOk = quote.status === "approved";
    const contractCents = (quoteOk ? quote.totalCents : 0) + approvedCos.reduce((t, c) => t + c.totalCents, 0);
    const receivedCents = pays.reduce((t, p) => t + (p.kind === "refund" ? -p.amountCents : p.amountCents), 0);
    const list = itemsBy(job.id);
    const photo = (c: string) => photos.find((p) => p.jobId === job.id && p.category === c)?.n ?? 0;
    const openWork = job.status !== "cancelled";
    return {
      job, customer, quote, changeOrders, items: list, invoices: inv, contractCents, receivedCents,
      owingCents: inv.filter((i) => i.status === "sent").reduce((t, i) => t + i.dueCents, 0),
      depositPaidCents: pays.filter((p) => p.kind === "deposit").reduce((t, p) => t + p.amountCents, 0),
      profit: jobProfit({
        quotedCents: quote.subtotalCents, extrasCents: approvedCos.reduce((t, c) => t + c.subtotalCents, 0), estimated: est, actual: act, complete: job.status === "completed",
      }),
      protectedCents: approvedCos.reduce((t, c) => t + Math.max(0, c.subtotalCents), 0),
      atRiskCents: openWork
        ? changeOrders.filter((c) => c.status === "sent" || c.status === "draft").reduce((t, c) => t + Math.max(0, c.subtotalCents), 0) +
          list.filter((i) => (i.decision === "pending" || i.decision === "clarify") && i.classification !== "included").reduce((t, i) => t + (itemValue(i, b.rates) ?? 0), 0)
        : 0,
      givenAwayCents: list.filter((i) => i.decision === "goodwill").reduce((t, i) => t + i.goodwillCents, 0),
      estimated: est, actual: act, hours: { planned: time(plans), actual: time(actBy(job.id)) },
      photos: { before: photo("before"), during: photo("during"), after: photo("after") },
      toInvoice: (quoteOk && !billed.has(quote.id)) || approvedCos.some((c) => !billed.has(c.id)),
    };
  });
}

const dayCount = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

export type Alert = {
  key: string; level: "money" | "decision" | "tidy"; title: string; detail: string; href: string; action: string; valueCents: number;
  /** A message the contractor can copy or send themselves. ScopeLock never sends it. */
  reminder?: { jobId: string; customer: string; phone: string | null; email: string | null; subject: string; body: string };
};

/** What needs attention, worked out from current records each time, so nothing goes stale waiting for a background job. */
export async function alertsFor(ctx: Ctx, book: JobFigures[]): Promise<Alert[]> {
  const b = ctx.business, a = b.automation, out: Alert[] = [];
  const m = (c: number) => money(c, b);
  const now = today(b.timezone);
  const checked = new Set((await ctx.tx.select({ job: schema.requests.jobId, text: schema.requests.rawText }).from(schema.requests).where(eq(schema.requests.channel, "portal"))).map((r) => `${r.job}:${r.text}`));
  const messages = await whatCustomersSaid(ctx);
  for (const f of book) {
    if (f.job.status === "cancelled") continue;
    const { job, customer, quote } = f;
    const href = `/app/jobs/${job.id}`;
    const first = customer.name.split(" ")[0];
    const remind = (subject: string, body: string) => ({ jobId: job.id, customer: customer.name, phone: customer.phone, email: customer.email, subject, body: `Hi ${first}, ${body}\n\nThanks,\n${b.name}` });
    const open = f.items.filter((i) => i.decision === "pending" && i.classification !== "included");
    if (a.requestAlerts && open.length) {
      const value = open.reduce((t, i) => t + (itemValue(i, b.rates) ?? 0), 0);
      out.push({ key: `requests:${job.id}:${open.at(-1)!.id}`, level: "decision", title: `${plural(open.length, "request")} may be extra work`, href: `${href}?tab=requests`, action: "Review", valueCents: value,
        detail: `${job.name}: ${open.slice(0, 2).map((i) => `“${i.text}”`).join(", ")}${open.length > 2 ? " and more" : ""}` });
    }
    const said = messages.filter((x) => x.jobId === job.id), quoted = (t: string) => `“${t.slice(0, 120)}${t.length > 120 ? "..." : ""}”`;
    const asked = (doc: { id: string; status: string; version: number }, number: string, to: string, valueCents: number) => {
      const x = changeAskedOn(said, doc);
      if (x && !x.answered) out.push({ key: `change:${x.id}`, level: "decision", title: `${x.name ?? customer.name} wants a change to ${number}`, detail: `${quoted(x.text)} Send a new version, or reply.`, href: to, action: "Open it", valueCents });
      return !!x;
    };
    const expired = quote.status === "sent" && !!quote.validUntil && quote.validUntil < now;
    const wantsChange = asked(quote, docNumber("quote", quote.number), `${href}/quote`, quote.totalCents);
    if (a.quoteFollowUpDays && expired)
      out.push({ key: `expired:${quote.id}:${quote.version}`, level: "decision", title: `${docNumber("quote", quote.number)} has expired`, detail: `${customer.name} can't approve it any more. Send a new version if you'd still like the job.`, href: `${href}/quote`, action: "Renew it", valueCents: quote.totalCents });
    else if (a.quoteFollowUpDays && !wantsChange && quote.status === "sent" && quote.sentAt && daysBetween(quote.sentAt) >= a.quoteFollowUpDays)
      out.push({ key: `quote:${quote.id}:${quote.version}`, level: "decision", title: `No answer on ${docNumber("quote", quote.number)}`, detail: `${customer.name} has had it for ${plural(daysBetween(quote.sentAt), "day")}. ${m(quote.totalCents)}.`,
        href: `${href}/quote`, action: "Follow up", valueCents: quote.totalCents, reminder: remind(`Your quote for ${job.name}`, `just checking in on the quote for ${job.name}. Happy to answer any questions. You can read and approve it here:\n{link}`) });
    for (const c of f.changeOrders) {
      const n = docNumber("change_order", c.number);
      const wants = asked(c, n, `${href}/change/${c.id}`, c.subtotalCents);
      if (a.approvalReminderDays && !wants && c.status === "sent" && c.sentAt && daysBetween(c.sentAt) >= a.approvalReminderDays)
        out.push({ key: `co:${c.id}:${c.version}`, level: "money", title: `${n} still isn't approved`, detail: `${job.name}: ${c.title}. Don't start this work yet.`, href: `${href}/change/${c.id}`, action: "Remind", valueCents: c.subtotalCents,
          reminder: remind(`Change order for ${job.name}`, `the change order for “${c.title}” is waiting for your OK. I'll start on it once it's approved:\n{link}`) });
      if (c.status === "draft") out.push({ key: `codraft:${c.id}`, level: "decision", title: `${n} hasn't been sent`, detail: `${job.name}: ${c.title}.`, href: `${href}/change/${c.id}`, action: "Finish", valueCents: c.subtotalCents });
    }
    for (const i of f.invoices) if (a.overdueReminders && i.state === "overdue")
      out.push({ key: `overdue:${i.id}`, level: "money", title: `${docNumber("invoice", i.number)} is overdue`, detail: `${customer.name} owes ${m(i.dueCents)}, due ${plural(daysBetween(new Date(i.dueDate), new Date(now)), "day")} ago.`, href: `/app/invoices/${i.id}`, action: "Remind", valueCents: i.dueCents,
        reminder: remind(`Invoice ${docNumber("invoice", i.number)}`, `a quick reminder that invoice ${docNumber("invoice", i.number)} for ${job.name} was due and has ${m(i.dueCents)} left to pay. The details are here:\n{link}\n\nIf you've already sent it, please ignore this.`) });
    if (quote.status === "approved" && quote.depositCents > 0 && !f.depositPaidCents && !f.invoices.some((i) => i.status !== "void") && job.status !== "completed")
      out.push({ key: `deposit:${quote.id}`, level: "decision", title: "Deposit not recorded yet", detail: `${job.name}: ${m(quote.depositCents)} was agreed with ${customer.name}.`, href: `${href}?tab=money`, action: "Record it", valueCents: quote.depositCents,
        reminder: remind(`Deposit for ${job.name}`, `thanks for approving the quote. The deposit is ${m(quote.depositCents)}. Once it's in, your dates are confirmed. The details are here:\n{link}`) });
    if (job.status === "completed" && f.toInvoice) out.push({ key: `bill:${job.id}`, level: "money", title: "Finished, but not fully invoiced", detail: `${job.name} for ${customer.name}.`, href: `${href}?tab=money`, action: "Invoice", valueCents: f.contractCents });
    const p = f.profit;
    if (a.costWarnPct && ["approved", "in_progress"].includes(job.status) && p.estimatedCostCents > 0 && p.actualCostCents >= (p.estimatedCostCents * a.costWarnPct) / 100)
      out.push({ key: `cost:${job.id}:${Math.floor((p.actualCostCents / p.estimatedCostCents) * 10)}`, level: "money", title: p.actualCostCents > p.estimatedCostCents ? "Costs are over the estimate" : "Costs are close to the estimate",
        detail: `${job.name}: ${m(p.actualCostCents)} spent of ${m(p.estimatedCostCents)} planned.`, href: `${href}?tab=money`, action: "Check costs", valueCents: Math.max(0, p.actualCostCents - p.estimatedCostCents) });
    const until = job.startDate ? dayCount(now, job.startDate) : null;
    if (a.startReminderDays && job.status === "approved" && until !== null && until <= a.startReminderDays) {
      const when = until === 0 ? "today" : until === 1 ? "tomorrow" : `on ${day(job.startDate!, b, { weekday: "long", month: "long", day: "numeric" })}`;
      out.push(until < 0
        ? { key: `late:${job.id}:${job.startDate}`, level: "decision", title: "Was due to start", detail: `${job.name} was planned for ${day(job.startDate!, b)}. Start it, or set a new date.`, href, action: "Open", valueCents: 0 }
        : { key: `start:${job.id}:${job.startDate}`, level: "decision", title: `${job.name} starts ${when}`, detail: `For ${customer.name}. Let them know what to have ready.`, href, action: "Remind", valueCents: 0,
          reminder: remind(`We start ${when}`, `just confirming we start on ${job.name} ${when}. The agreed work and anything to have ready is on your page:\n{link}`) });
    }
    if (a.looseEnds) {
      if (job.status === "approved" && !job.startDate) out.push({ key: `nodate:${job.id}`, level: "tidy", title: "Approved, with no start date", detail: `${job.name} for ${customer.name}.`, href, action: "Set a date", valueCents: 0 });
      if (job.status === "in_progress" && job.endDate && job.endDate < now) out.push({ key: `end:${job.id}:${job.endDate}`, level: "tidy", title: "Past its end date", detail: `${job.name} was planned to finish ${day(job.endDate, b)}. Mark it complete, or move the date.`, href, action: "Open", valueCents: 0 });
      if (job.status === "completed" && !f.profit.actualCostCents) out.push({ key: `nocosts:${job.id}`, level: "tidy", title: "No costs recorded", detail: `${job.name} is finished, but its real profit is unknown until you enter hours and materials.`, href: `${href}?tab=money`, action: "Add costs", valueCents: 0 });
      for (const i of f.invoices) if (i.status === "draft") out.push({ key: `invdraft:${i.id}`, level: "money", title: `${docNumber("invoice", i.number)} hasn't been sent`, detail: `${m(i.totalCents)} for ${job.name}.`, href: `/app/invoices/${i.id}`, action: "Check and send", valueCents: i.totalCents });
    }
    if (a.missingPhotos && job.status === "in_progress" && !f.photos.before) out.push({ key: `before:${job.id}`, level: "tidy", title: "No “before” photos", detail: `${job.name} has started without a record of how it looked.`, href: `${href}?tab=proof`, action: "Add photos", valueCents: 0 });
    if (a.missingPhotos && job.status === "completed" && !f.photos.after) out.push({ key: `after:${job.id}`, level: "tidy", title: "No photos of the finished work", detail: `${job.name} is complete.`, href: `${href}?tab=proof`, action: "Add photos", valueCents: 0 });
    const c = said.find((x) => !x.change);
    if (c && !c.answered && daysBetween(c.at) < 14 && !checked.has(`${job.id}:${c.text}`)) out.push(quote.status === "approved"
      ? { key: `comment:${c.id}`, level: "decision", title: `${c.name ?? customer.name} wrote to you`, detail: `${quoted(c.text)} Check whether it asks for anything extra.`, href: `/app/check?job=${job.id}&comment=${c.id}`, action: "Check it", valueCents: 0 }
      : { key: `comment:${c.id}`, level: "decision", title: `${c.name ?? customer.name} asked something`, detail: quoted(c.text), href: `${href}?tab=timeline`, action: "Reply", valueCents: 0 });
  }
  const snoozed = new Set((await ctx.tx.select().from(schema.alertSnoozes).where(gt(schema.alertSnoozes.until, new Date()))).map((x) => x.alertKey));
  const rank = { money: 0, decision: 1, tidy: 2 };
  return out.filter((x) => !snoozed.has(x.key)).sort((x, y) => rank[x.level] - rank[y.level] || y.valueCents - x.valueCents);
}

export type Month = { month: string; invoicedCents: number; costCents: number; collectedCents: number; profitCents: number };

/** Invoiced before tax, minus costs recorded in the same month. Work not yet invoiced isn't counted. */
export async function monthly(ctx: Ctx, months = 6): Promise<Month[]> {
  const t = today(ctx.business.timezone);
  const keys = Array.from({ length: months }, (_, i) => {
    const d = new Date(Date.UTC(+t.slice(0, 4), +t.slice(5, 7) - 1 - (months - 1 - i), 1));
    return d.toISOString().slice(0, 7);
  });
  const since = `${keys[0]}-01`;
  const q = async (query: ReturnType<typeof sql>) => new Map((await ctx.tx.execute<{ m: string; c: number }>(query)).rows.map((r) => [r.m, Number(r.c)]));
  const inv = await q(sql`select to_char(issue_date,'YYYY-MM') m, sum(subtotal_cents) c from invoices where status='sent' and issue_date >= ${since} group by 1`);
  const cost = await q(sql`select to_char(incurred_on,'YYYY-MM') m, sum(amount_cents) c from costs where incurred_on >= ${since} group by 1`);
  const paid = await q(sql`select to_char(received_on,'YYYY-MM') m, sum(case when kind='refund' then -amount_cents else amount_cents end) c from payments where received_on >= ${since} group by 1`);
  return keys.map((month) => {
    const invoicedCents = inv.get(month) ?? 0, costCents = cost.get(month) ?? 0;
    return { month, invoicedCents, costCents, collectedCents: paid.get(month) ?? 0, profitCents: invoicedCents - costCents };
  });
}

export function sumBook(book: JobFigures[]) {
  const t = (pick: (f: JobFigures) => number) => book.reduce((s, f) => s + pick(f), 0);
  return {
    protectedCents: t((f) => f.protectedCents), atRiskCents: t((f) => f.atRiskCents), givenAwayCents: t((f) => f.givenAwayCents), owingCents: t((f) => f.owingCents),
    overdueCents: t((f) => f.invoices.filter((i) => i.state === "overdue").reduce((s, i) => s + i.dueCents, 0)),
    pendingQuotes: book.filter((f) => f.quote.status === "sent" && f.job.status !== "cancelled"),
    pendingChangeOrders: book.flatMap((f) => (f.job.status === "cancelled" ? [] : f.changeOrders.filter((c) => c.status === "sent").map((c) => ({ ...c, f })))),
    active: book.filter((f) => ["approved", "in_progress"].includes(f.job.status)),
  };
}
