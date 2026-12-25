import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHead, Status } from "@/components/bits";
import { Paper } from "@/components/paper";
import { schema } from "@/db";
import { read } from "@/lib/ctx";
import { dateTime, docNumber } from "@/lib/format";
import { approvalOf, getJob, latestVersion, linesOf, quoteOf } from "@/services/core";
import { approvedTotal, getChangeOrder, previewChangeOrder } from "@/services/documents";
import { changeAskedOn, whatCustomersSaid } from "@/services/messages";
import { Asked } from "../../asked";
import { activeLink } from "@/services/links";
import { ChangeOrderEditor, DocumentTools } from "../../doc-editor";

export const metadata: Metadata = { title: "Change order" };
export default async function ChangeOrder({ params }: { params: Promise<{ id: string; coId: string }> }) {
  const { id, coId } = await params;
  const isNew = coId === "new";
  if (!z.uuid().safeParse(id).success || (!isNew && !z.uuid().safeParse(coId).success)) notFound();
  const d = await read(async (c) => {
    const { job, customer } = await getJob(c, id), q = await quoteOf(c, id), previous = await approvedTotal(c, id);
    if (isNew) return { b: c.business, job, customer, q, previous, co: null };
    const co = await getChangeOrder(c, coId);
    if (co.jobId !== id) notFound();
    const linked = await c.tx.select({ d: schema.requestItems.decision }).from(schema.requestItems).where(eq(schema.requestItems.changeOrderId, co.id));
    return { b: c.business, job, customer, q, previous, co, asked: changeAskedOn(await whatCustomersSaid(c, id), co), free: linked.some((x) => x.d === "goodwill"), v: await latestVersion(c, co.id), a: await approvalOf(c, co.id), link: await activeLink(c, id), lines: await linesOf(c, { changeOrderId: co.id }), preview: await previewChangeOrder(c, co.id),
      scope: await c.tx.select().from(schema.scopeItems).where(eq(schema.scopeItems.changeOrderId, co.id)).orderBy(schema.scopeItems.position) };
  }).catch((e) => { if (e?.constructor?.name === "NotFoundError") notFound(); throw e; });
  const { b, job, customer, q, co } = d;
  const fmt = { locale: b.locale, currency: b.currency, timezone: b.timezone };
  const live = co && co.status !== "draft" && d.v;
  return (
    <div>
      <PageHead back={{ href: `/app/jobs/${id}`, label: job.name }} title={co ? <span className="flex flex-wrap items-center gap-3">Change order {docNumber("change_order", co.number)} <Status is={co.status} /></span> : "New change order"}
        sub={!co ? "For extra work, or a credit for work that's no longer needed." : d.a && live && co.status !== "sent" ? `${d.a.signerName} ${d.a.action} version ${d.v!.version} on ${dateTime(d.a.createdAt, b)}.${d.a.comment ? ` “${d.a.comment}”` : ""}` : co.status === "sent" ? `Version ${co.version}, made available ${dateTime(co.sentAt!, b)}. Wait for approval before starting this work.` : co.status === "draft" ? `Check the price, then send it to ${customer.name}. It isn't part of the job until it's approved.` : "This was cancelled."} />
      {"asked" in d ? <Asked x={d.asked} jobId={id} what="change order" /> : null}
      <ChangeOrderEditor jobId={id} id={co?.id ?? null} status={co?.status ?? "draft"} sentBefore={(co?.version ?? 0) > 0} customer={customer.name} initialFree={!!d.free} fmt={fmt} rates={b.rates} defaultTaxes={q.taxes} previous={d.previous}
        initial={{ title: co?.title ?? "", reason: co?.reason ?? "", scope: d.scope?.map((s) => s.text) ?? [""], lines: d.lines ?? [], discountCents: co?.discountCents ?? 0, taxes: co?.taxes ?? q.taxes, daysImpact: co?.daysImpact ?? 0 }}
        tools={co ? <DocumentTools pdf={live ? `/api/pdf/${d.v!.id}` : null} link={co.status === "sent" ? d.link?.url ?? null : null} to={{ jobId: id, customer: customer.name, phone: customer.phone, email: customer.email }} subject={`Change order for ${job.name}`} body={`Hi ${customer.name.split(" ")[0]}, here's the price for the extra work on ${job.name}: ${co.title}. If you're happy with it, approve it here and I'll get started:\n{link}\n\nThanks,\n${b.name}`} /> : null}>
        {co ? <Paper d={live ? d.v!.snapshot : d.preview!} logoUrl={b.logoFileId ? `/api/files/${b.logoFileId}` : null} approved={co.status === "approved"} /> : null}
      </ChangeOrderEditor>
    </div>
  );
}
