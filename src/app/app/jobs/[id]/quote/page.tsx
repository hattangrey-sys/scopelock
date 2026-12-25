import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHead, Status } from "@/components/bits";
import { Paper } from "@/components/paper";
import { read } from "@/lib/ctx";
import { dateTime, docNumber } from "@/lib/format";
import { approvalOf, currentScope, getJob, latestVersion, linesOf, quoteOf } from "@/services/core";
import { previewQuote } from "@/services/documents";
import { loadBook } from "@/services/book";
import { learn, suggestionsFor, typeOf } from "@/services/learning";
import { changeAskedOn, whatCustomersSaid } from "@/services/messages";
import { Asked } from "../asked";
import { activeLink } from "@/services/links";
import { DocumentTools, QuoteEditor } from "../doc-editor";

export const metadata: Metadata = { title: "Quote" };
export default async function Quote({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const d = await read(async (c) => {
    const { job, customer } = await getJob(c, id), q = await quoteOf(c, id), v = await latestVersion(c, q.id);
    const book = q.status === "approved" ? [] : await loadBook(c), me = book.find((x) => x.job.id === id), kind = me && typeOf(me);
    return { b: c.business, asked: changeAskedOn(await whatCustomersSaid(c, id), q), history: kind ? suggestionsFor(learn(book).find((r) => r.type === kind)) : [], job, customer, q, v, a: await approvalOf(c, q.id), link: await activeLink(c, id), lines: await linesOf(c, { quoteId: q.id }), scope: (await currentScope(c, id)).filter((s) => !s.changeOrderId && s.position < 500), preview: await previewQuote(c, id) };
  }).catch((e) => { if (e?.constructor?.name === "NotFoundError") notFound(); throw e; });
  const { b, q, v, a, job, customer } = d;
  const fmt = { locale: b.locale, currency: b.currency, timezone: b.timezone };
  const live = q.status !== "draft" && v;
  const shown = live ? v.snapshot : d.preview;
  return (
    <div>
      <PageHead back={{ href: `/app/jobs/${id}`, label: job.name }} title={<span className="flex flex-wrap items-center gap-3">Quote {docNumber("quote", q.number)} <Status is={q.status} /></span>}
        sub={a && live && q.status !== "sent" ? `${a.signerName} ${a.action} version ${v.version} on ${dateTime(a.createdAt, b)}.${a.comment ? ` “${a.comment}”` : ""}` : q.status === "sent" ? `Version ${q.version}, made available ${dateTime(q.sentAt!, b)}. Opening it isn't approval: ${customer.name} has to approve it by name.` : q.version ? `Version ${q.version} is withdrawn while you revise it. Your customer can't approve it until you send the new one.` : `For ${customer.name}. Check it, then send it.`} />
      <Asked x={d.asked} jobId={id} what="quote" />
      <QuoteEditor history={d.history} jobId={id} customer={customer.name} fmt={fmt} rates={b.rates} defaultTaxes={b.taxes} locked={q.status === "approved"} status={q.status}
        initial={{ scope: d.scope.map((s) => ({ kind: s.kind, text: s.text })), lines: d.lines, discountCents: q.discountCents, depositCents: q.depositCents, taxes: q.taxes, notes: q.notes ?? "", terms: q.terms ?? "", validUntil: q.validUntil ?? "" }}
        tools={<DocumentTools pdf={live ? `/api/pdf/${v.id}` : null} link={live && q.status === "sent" ? d.link?.url ?? null : null} to={{ jobId: id, customer: customer.name, phone: customer.phone, email: customer.email }} subject={`Your quote for ${job.name}`} body={`Hi ${customer.name.split(" ")[0]}, here's the quote for ${job.name}. You can read it, ask questions and approve it from your phone:\n{link}\n\nThanks,\n${b.name}`} />}>
        <Paper d={shown} logoUrl={b.logoFileId ? `/api/files/${b.logoFileId}` : null} approved={q.status === "approved"} />
      </QuoteEditor>
    </div>
  );
}
