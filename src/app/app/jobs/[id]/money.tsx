import Link from "next/link";
import { Figure, Section, Status } from "@/components/bits";
import { day, docNumber, money } from "@/lib/format";
import { KIND_NAME } from "@/lib/money";
import type { JobData } from "./page";
import { AddCost, NewInvoice, RecordPayment, RemoveCost } from "./money-actions";

export function MoneyTab({ d, today }: { d: JobData; today: string }) {
  const { f, b } = d, m = (c: number) => money(c, b), p = f.profit, fmt = { locale: b.locale, currency: b.currency, timezone: b.timezone };
  const max = Math.max(p.estimatedCostCents, p.actualCostCents, 1), over = p.actualCostCents > p.estimatedCostCents;
  const extras = f.changeOrders.filter((c) => c.status === "sent" || c.status === "draft");
  return (
    <div className="grid gap-10">
      <div className="grid gap-10 lg:grid-cols-2">
        <Section title="Profit on this job"><div className="panel p-5">
          <div className="grid grid-cols-2 gap-5"><Figure label={f.job.status === "completed" ? "Profit" : "Forecast profit"} value={m(p.forecastProfitCents)} tone={p.forecastProfitCents < 0 ? "red" : "lime"} note={p.forecastMarginPct !== null ? `${p.forecastMarginPct}% margin, before tax` : undefined} /><Figure label="Income before tax" value={m(p.revenueCents)} note={p.extrasCents ? `Includes ${m(p.extrasCents)} in change orders` : undefined} /></div>
          <div className="mt-6 grid gap-3" role="img" aria-label={`Costs planned ${m(p.estimatedCostCents)}, recorded so far ${m(p.actualCostCents)}`}>
            {([["Planned costs", p.estimatedCostCents, "bg-line-strong"], ["Recorded so far", p.actualCostCents, over ? "bg-red" : "bg-series-1"]] as const).map(([label, v, c]) => <div key={label}><div className="mb-1 flex justify-between text-sm"><span className="text-muted">{label}</span><span>{m(v)}</span></div><div className="h-2.5 rounded-r-[4px] bg-well"><div className={`h-full rounded-r-[4px] ${c}`} style={{ width: `${(v / max) * 100}%` }} /></div></div>)}</div>
          <p className="mt-4 text-sm text-muted">{f.job.status === "completed" ? "Uses the costs you recorded." : over ? "You've spent more than planned, so the forecast uses the real figure." : "Until the job is complete, the forecast uses whichever is higher for each kind of cost: planned or recorded."}</p></div></Section>
        <Section title="Invoices">
          {d.billable.quote || d.billable.changeOrders.length ? <NewInvoice jobId={f.job.id} fmt={fmt} quote={d.billable.quote ? { label: `Original agreement, ${docNumber("quote", d.billable.quote.number)}`, cents: d.billable.quote.totalCents } : null} cos={d.billable.changeOrders.map((c) => ({ id: c.id, label: `${docNumber("change_order", c.number)}: ${c.title}`, cents: c.totalCents }))} left={extras.map((c) => docNumber("change_order", c.number))} /> : null}
          {f.invoices.length ? <div className="rows mt-2 border-y">{f.invoices.map((i) => <Link key={i.id} href={`/app/invoices/${i.id}`} className="flex items-center justify-between gap-4 py-3 hover:bg-raised/50"><span><span className="block font-medium">{docNumber("invoice", i.number)}</span><span className="text-sm text-muted">Due {day(i.dueDate, b)}</span></span><span className="flex items-center gap-3"><Status is={i.state} /><span className="font-medium">{m(i.totalCents)}</span></span></Link>)}</div> : !d.billable.quote && !d.billable.changeOrders.length ? <p className="text-muted">Once the quote is approved, you can invoice it here.</p> : null}
        </Section>
      </div>
      <div className="grid gap-10 lg:grid-cols-2">
        <Section title="Costs" action={<AddCost jobId={f.job.id} today={today} rate={b.rates.labourCostCents} workers={d.workers.filter((w) => w.active)} fmt={fmt} />}>
          {d.costs.length ? <div className="rows border-y">{d.costs.map((c) => <div key={c.id} className="flex items-center justify-between gap-4 py-2.5"><span className="min-w-0"><span className="block truncate">{c.description}</span><span className="text-sm text-muted">{c.kind === "other" ? "Other" : KIND_NAME[c.kind]}{c.workerId ? `, ${d.workers.find((w) => w.id === c.workerId)?.name ?? "crew"}` : ""}{c.hours ? `, ${c.hours} hours` : ""}, {day(c.incurredOn, b)}{c.fileId ? <>, <a className="link" href={`/api/files/${c.fileId}`} target="_blank" rel="noreferrer">receipt</a></> : null}</span></span><span className="flex items-center gap-1">{m(c.amountCents)}<RemoveCost id={c.id} what={c.description} /></span></div>)}</div> : <p className="text-muted">Record hours and receipts as you go, and you&apos;ll see trouble before the job is over.</p>}
        </Section>
        <Section title="Payments" action={<RecordPayment jobId={f.job.id} today={today} suggested={f.quote.status === "approved" && !f.depositPaidCents ? f.quote.depositCents : 0} />}>
          {d.payments.length ? <div className="rows border-y">{d.payments.map((x) => <div key={x.id} className="flex items-center justify-between gap-4 py-2.5"><span><span className="block">{{ payment: "Payment", deposit: "Deposit", refund: "Refund" }[x.kind]} by {x.method}</span><span className="text-sm text-muted">{day(x.receivedOn, b)}{x.note ? `. ${x.note}` : ""}{x.kind !== "refund" && !x.invoiceId ? ". Will come off the next invoice" : ""}</span></span><span className="font-medium">{x.kind === "refund" ? "-" : ""}{m(x.amountCents)}</span></div>)}</div> : <p className="text-muted">Nothing received yet.</p>}
        </Section>
      </div>
    </div>
  );
}
