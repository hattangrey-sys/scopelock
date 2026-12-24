import { and, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHead, Section, Status } from "@/components/bits";
import { Paper } from "@/components/paper";
import { schema } from "@/db";
import { read } from "@/lib/ctx";
import { NotFoundError } from "@/lib/errors";
import { dateTime, day, docNumber, money, today } from "@/lib/format";
import { getJob, latestVersion } from "@/services/core";
import { getInvoice, invoiceSnapshot } from "@/services/invoices";
import { activeLink } from "@/services/links";
import { DocumentTools } from "../../jobs/[id]/doc-editor";
import { RecordPayment } from "../../jobs/[id]/money-actions";
import { CancelInvoice, InvoiceEditor } from "./invoice-editor";

export const metadata: Metadata = { title: "Invoice" };
export default async function Invoice({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const d = await read(async (c) => {
    const x = await getInvoice(c, id), j = await getJob(c, x.inv.jobId), v = await latestVersion(c, id);
    const waiting = await c.tx.select().from(schema.changeOrders).where(and(eq(schema.changeOrders.jobId, x.inv.jobId), eq(schema.changeOrders.status, "sent")));
    return { b: c.business, ...x, ...j, v, waiting, link: await activeLink(c, x.inv.jobId), snap: v?.snapshot ?? (await invoiceSnapshot(c, x.inv, 1)) };
  }).catch((e) => { if (e instanceof NotFoundError) notFound(); throw e; });
  const { b, inv, job, customer, snap } = d, m = (n: number) => money(n, b), n = docNumber("invoice", inv.number), now = today(b.timezone);
  const paper = <Paper d={snap} logoUrl={b.logoFileId ? `/api/files/${b.logoFileId}` : null} paid={{ paidCents: d.paidCents, dueCents: d.dueCents }} />;
  return (
    <div>
      <PageHead back={{ href: "/app/invoices", label: "Invoices" }} title={<span className="flex flex-wrap items-center gap-3">{n} <Status is={d.state} /></span>}
        sub={<><a className="link" href={`/app/jobs/${job.id}?tab=money`}>{job.name}</a>, {customer.name}. {inv.status === "draft" ? "Check it, then send it." : inv.status === "void" ? "This invoice is cancelled." : d.dueCents > 0 ? `${m(d.dueCents)} left to pay, due ${day(inv.dueDate, b)}.` : `Paid in full.`}</>} />
      {inv.status === "draft" ? <InvoiceEditor id={id} customer={customer.name} initial={{ discountCents: inv.discountCents, issueDate: inv.issueDate, dueDate: inv.dueDate, notes: inv.notes ?? "", terms: inv.terms ?? "" }} waiting={d.waiting.map((c) => `${docNumber("change_order", c.number)}: ${c.title}`)}>{paper}</InvoiceEditor>
        : <div className="grid gap-10 lg:grid-cols-[1fr_19rem]"><div className="order-2 min-w-0 lg:order-1">{paper}</div>
          <aside className="order-1 grid content-start gap-8 lg:order-2">
            <div className="flex flex-wrap gap-2">
              {inv.status === "sent" && d.dueCents > 0 ? <RecordPayment jobId={job.id} invoiceId={id} today={now} suggested={d.dueCents} max={d.dueCents} refundable={d.paidCents} /> : null}
              <DocumentTools pdf={d.v ? `/api/pdf/${d.v.id}` : null} link={inv.status === "sent" ? d.link?.url ?? null : null} to={{ jobId: job.id, customer: customer.name, phone: customer.phone, email: customer.email }} subject={`Invoice ${n} for ${job.name}`} body={`Hi ${customer.name.split(" ")[0]}, here's invoice ${n} for ${job.name}: ${m(d.dueCents)}, due ${day(inv.dueDate, b)}.\n{link}\n\nThanks,\n${b.name}`} />
              {inv.status === "sent" && d.dueCents <= 0 && d.paidCents > 0 ? <RecordPayment jobId={job.id} invoiceId={id} today={now} suggested={0} refundable={d.paidCents} label="Record a refund" /> : null}
              {inv.status === "sent" ? <CancelInvoice id={id} jobId={job.id} n={n} /> : null}
            </div>
            <Section title="Payments">{d.payments.length ? <div className="rows border-y">{d.payments.map((p) => <div key={p.id} className="flex justify-between gap-4 py-2.5"><span><span className="block">{{ payment: "Payment", deposit: "Deposit", refund: "Refund" }[p.kind]} by {p.method}</span><span className="text-sm text-muted">{day(p.receivedOn, b)}</span></span><span className="font-medium">{p.kind === "refund" ? "-" : ""}{m(p.amountCents)}</span></div>)}</div> : <p className="text-muted">Nothing received yet.</p>}</Section>
            {d.v ? <p className="text-sm text-muted">Made available {dateTime(d.v.createdAt, b)}. The sent version can&apos;t be edited. To change it, cancel it and make a new one.</p> : null}
          </aside></div>}
    </div>
  );
}
