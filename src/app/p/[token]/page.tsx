import type { Metadata } from "next";
import { TabBar } from "@/components/tab-bar";
import Link from "next/link";
import { ago, day, money, today } from "@/lib/format";
import { getSession } from "@/lib/auth";
import { asCustomer, resolveLink } from "@/services/links";
import { portalView } from "@/services/portal";
import { Ask, Document, SendFile } from "./portal";

export const metadata: Metadata = { title: "Your job", robots: { index: false, follow: false }, referrer: "no-referrer" };

const WHY = {
  invalid: ["This link isn't right", "Part of it may be missing. Open it again from the original message, or ask your contractor to resend it."],
  expired: ["This link has expired", "Links work for 90 days, to keep your documents private. Ask your contractor for a new one."],
  revoked: ["This link was switched off", "Your contractor may have made a newer one. Check your messages, or ask them to resend it."],
};
const DOC = { quote: "Quote", change_order: "Change order", invoice: "Invoice" };

export default async function Portal({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ doc?: string }> }) {
  const { token } = await params, link = await resolveLink(token);
  if (!link.ok) return <div data-theme="sun" className="grid min-h-dvh place-items-center bg-bg px-6 text-ink"><div className="max-w-md"><h1>{WHY[link.why][0]}</h1><p className="mt-3 text-soft">{WHY[link.why][1]}</p></div></div>;
  const { v, b } = await asCustomer(link.scope, async (c) => ({ v: await portalView(c, link.scope), b: c.business }));
  const own = (await getSession())?.business.id === b.id, m = (n: number) => money(n, b), base = `/p/${token}`;

  const docs = [
    ...v.docs.map((d) => ({ id: d.id, type: d.type, version: d.version, status: d.status, approval: d.approval ?? null, paid: null as null | { paidCents: number; dueCents: number }, open: d.status === "sent",
      changeAsked: d.changeAsked, note: { sent: d.changeAsked ? "You asked for a change" : "Waiting for your answer", approved: "You approved this", declined: "You declined this", draft: "Being updated", void: "" }[d.status] })),
    ...v.invoices.map((i) => ({ id: i.id, type: "invoice" as const, version: i.version, status: i.state as string, approval: null, paid: { paidCents: i.paidCents, dueCents: i.dueCents }, open: i.dueCents > 0, changeAsked: false,
      note: i.dueCents > 0 ? `${m(i.dueCents)} ${i.state === "overdue" ? "overdue" : "to pay"}` : i.state === "refunded" ? "Refunded" : "Paid" })),
  ];
  const q = (await searchParams).doc, doc = docs.find((d) => d.id === q) ?? docs.find((d) => d.open) ?? docs[0];
  const todo = docs.filter((d) => d.open && d.type !== "invoice").length;
  const expired = doc?.type === "quote" && doc.status === "sent" && !!doc.version.snapshot.validUntil && doc.version.snapshot.validUntil < today(b.timezone);
  const photos = v.files.filter((f) => f.mime.startsWith("image/") && f.mime !== "image/heic" && f.uploadedBy === "contractor"), others = v.files.filter((f) => !photos.includes(f));

  return (
    <div data-theme="sun" className="min-h-dvh bg-bg text-ink">
      {own ? <div className="bg-[#14180a] px-4 py-2.5 text-center text-sm text-white">{b.isDemo ? "Demo: this is what your customer sees. Try approving something." : "This is what your customer sees. You can look, but only they can answer."} <Link className="font-semibold underline underline-offset-4" href={`/app/jobs/${link.scope.jobId}`}>Back to the job</Link></div> : null}
      <div className="mx-auto max-w-6xl px-4 pt-7 pb-20 sm:px-6 sm:pt-10">
        <header className="mb-7 flex flex-wrap items-end justify-between gap-x-8 gap-y-3"><div><p className="text-soft">{b.name}</p><h1 className="mt-0.5 text-[1.7rem]!">{v.job.name}</h1><p className="mt-1 text-muted">{v.job.siteAddress}</p></div>
          {["approved", "in_progress", "completed"].includes(v.job.status) ? <div className="min-w-44 text-sm"><div className="flex justify-between gap-4"><span>{{ approved: "Booked", in_progress: "Under way", completed: "Complete" }[v.job.status as "approved"]}</span><span className="text-muted">{v.job.status === "approved" ? (v.job.startDate ? `Starts ${day(v.job.startDate, b, { month: "short", day: "numeric" })}` : "") : `${v.job.status === "completed" ? 100 : v.job.progress}%`}</span></div>{v.job.status !== "approved" ? <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-raised"><div className="h-full rounded-full bg-lime-text" style={{ width: `${v.job.status === "completed" ? 100 : v.job.progress}%` }} /></div> : null}</div> : null}</header>
        {!doc ? <p className="text-soft">There&apos;s nothing to look at yet. {b.name} hasn&apos;t sent you a document.</p> :
          <div className="grid gap-8 lg:grid-cols-[1fr_19rem]">
            <div className="min-w-0">
              {docs.length > 1 ? <TabBar current={doc.id} aria-label="Documents" className="no-bar -mx-4 mb-5 flex gap-2.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">{docs.map((d) => <Link key={d.id} href={`${base}?doc=${d.id}`} scroll={false} aria-current={d.id === doc.id ? "page" : undefined} className={`min-w-44 rounded-lg border px-4 py-2.5 ${d.id === doc.id ? "border-ink bg-panel" : "border-line-strong hover:bg-panel"}`}><span className="block font-semibold whitespace-nowrap">{DOC[d.type]} {d.version.snapshot.number}</span><span className={`block text-sm whitespace-nowrap ${d.open ? "text-amber-text" : "text-muted"}`}>{d.note}</span></Link>)}</TabBar> : null}
              <Document key={doc.version.id} token={token} versionId={doc.version.id} docId={doc.id} d={doc.version.snapshot} status={doc.status} expired={expired} changeAsked={doc.changeAsked} paid={doc.paid} logo={b.logoFileId ? `${base}/logo` : null} pdf={`${base}/pdf/${doc.version.id}`} customerName={v.customerName}
                approval={doc.approval ? { action: doc.approval.action, name: doc.approval.signerName ?? "", at: doc.approval.createdAt.toISOString(), when: day(doc.approval.createdAt, b, { year: "numeric", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }), comment: doc.approval.comment } : null} more={todo > 1 || (todo === 1 && doc.status !== "sent")} businessName={b.name} />
            </div>
            <aside className="grid content-start gap-9">
              <section><h2>Questions?</h2><p className="mt-1 mb-3 text-sm text-soft">Write to {b.name} here{b.phone ? <>, or call <a className="link" href={`tel:${b.phone}`}>{b.phone}</a></> : null}. Asking a question doesn&apos;t approve anything.</p><Ask key={doc.id} token={token} versionId={doc.version.id} customerName={v.customerName} number={doc.type !== "invoice" && doc.status === "sent" ? doc.version.snapshot.number : null} />
                {v.messages.length ? <ul aria-label="Messages" className="mt-5 grid gap-4 border-t pt-4">{[...v.messages].reverse().map((x) => <li key={x.id} className={x.from === "contractor" ? "scope-in py-1" : undefined}><p className="whitespace-pre-line break-words">{x.text}</p><p className="text-sm text-muted">{x.from === "contractor" ? b.name : x.name}{x.change ? `, asking for a change to ${x.about}` : ""}, {ago(x.at)}</p></li>)}</ul> : null}</section>
              {v.updates.length ? <section><h2 className="mb-3">Updates</h2><ul className="grid gap-3">{v.updates.map((u) => <li key={u.id}><p className="whitespace-pre-line">{u.body}</p><p className="text-sm text-muted">{day(u.createdAt, b)}</p></li>)}</ul></section> : null}
              {photos.length ? <section><h2 className="mb-3">Photos</h2><div className="grid grid-cols-2 gap-2">{photos.map((f) => <a key={f.id} href={`${base}/files/${f.id}`} target="_blank" rel="noreferrer"><img src={`${base}/files/${f.id}`} alt={f.caption ?? f.name} loading="lazy" className="aspect-[4/3] w-full rounded-lg object-cover" /></a>)}</div></section> : null}
              <section><h2>Send a file</h2><p className="mt-1 mb-3 text-sm text-soft">A photo of the room, a colour sample, or anything {b.name} asked for.</p><SendFile token={token} />{others.length ? <ul className="mt-3 grid gap-1.5 text-sm">{others.map((f) => <li key={f.id}><a className="link break-words" href={`${base}/files/${f.id}`} target="_blank" rel="noreferrer">{f.caption ?? f.name}</a></li>)}</ul> : null}</section>
            </aside></div>}
        <footer className="mt-16 border-t pt-5 text-sm text-muted">This page is private to you. Anyone with the link can open it, so don&apos;t forward it. {b.name} is responsible for what&apos;s in these documents. <Link className="link" href="/privacy">How ScopeLock handles your information</Link></footer>
      </div>
    </div>
  );
}
