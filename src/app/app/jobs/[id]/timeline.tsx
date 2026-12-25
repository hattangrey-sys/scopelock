import Link from "next/link";
import { Section } from "@/components/bits";
import { ago, dateTime } from "@/lib/format";
import { NoteForm } from "./note-form";
import type { JobData } from "./page";

const KIND = { note: "Private note", update: "Update for the customer", message_in: "From the customer", message_out: "To the customer" };
export function TimelineTab({ d }: { d: JobData }) {
  const { b } = d, comments = d.approvals.filter((a) => a.action === "commented"), doc = new Map(d.versions.map((v) => [v.id, v.snapshot.number]));
  const colour = (t: string) => (/approved|payment\.(payment|deposit)|completed/.test(t) ? "bg-lime-text" : /declined|void|cancelled|removed|refund|revoked/.test(t) ? "bg-red" : /request|commented|change_order\.(sent|created)/.test(t) ? "bg-amber" : "bg-line-strong");
  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_22rem]">
      <Section title="Everything that happened" className="order-2 min-w-0 lg:order-1">
        <ol className="relative ml-1.5 grid gap-5 border-l pl-6">{d.activity.map((a) => <li key={a.id} className="relative"><span aria-hidden className={`absolute top-1.5 -left-[1.86rem] size-2.5 rounded-full ring-4 ring-bg ${colour(a.type)}`} /><p className="break-words">{a.summary}</p><p className="text-sm text-muted">{a.actor}, <time dateTime={a.createdAt.toISOString()}>{dateTime(a.createdAt, b)}</time></p></li>)}</ol>
        <p className="mt-6 text-sm text-muted">This history can only be added to. Nobody can edit it, including you.</p>
      </Section>
      <aside className="order-1 grid content-start gap-8 lg:order-2">
        <Section title="Add a note"><NoteForm jobId={d.f.job.id} customer={d.f.customer.name} /></Section>
        {comments.length ? <Section title="Customer comments"><div className="rows border-y">{comments.map((c) => <div key={c.id} className="py-3"><p>“{c.comment}”</p><p className="mt-0.5 text-sm text-muted">{c.signerName}, on {doc.get(c.documentVersionId)}, {ago(c.createdAt)}</p>{d.f.quote.status === "approved" ? <Link className="link text-sm" href={`/app/check?job=${d.f.job.id}&comment=${c.id}`}>Check it against the agreement</Link> : null}</div>)}</div></Section> : null}
        {d.notes.length ? <Section title="Notes"><div className="rows border-y">{d.notes.map((n) => <div key={n.id} className="py-3"><p className="whitespace-pre-line">{n.body}</p><p className="mt-0.5 text-sm text-muted">{KIND[n.kind]}, {n.author}, {ago(n.createdAt)}</p></div>)}</div></Section> : null}
      </aside>
    </div>
  );
}
