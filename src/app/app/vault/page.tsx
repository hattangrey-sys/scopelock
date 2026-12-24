import { and, desc, isNull, ne, sql } from "drizzle-orm";
import { FileText, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Empty, PageHead } from "@/components/bits";
import { Filters } from "@/components/filters";
import { schema } from "@/db";
import { read } from "@/lib/ctx";
import { day, docNumber, plural } from "@/lib/format";

export const metadata: Metadata = { title: "Proof Vault" };
export default async function Vault({ searchParams }: { searchParams: Promise<{ q?: string; show?: string }> }) {
  const p = await searchParams, q = (p.q ?? "").toLowerCase(), show = ["photos", "approvals", "papers"].includes(p.show ?? "") ? p.show! : "all";
  const d = await read(async (c) => {
    const s = schema;
    return {
      b: c.business,
      jobs: await c.tx.select({ id: s.jobs.id, name: s.jobs.name, number: s.jobs.number, customer: s.customers.name, createdAt: s.jobs.createdAt }).from(s.jobs).innerJoin(s.customers, sql`${s.customers.id} = ${s.jobs.customerId}`),
      files: await c.tx.select().from(s.files).where(and(isNull(s.files.removedAt), ne(s.files.category, "logo"))).orderBy(desc(s.files.createdAt)),
      versions: await c.tx.select({ id: s.documentVersions.id, jobId: s.documentVersions.jobId, version: s.documentVersions.version, number: sql<string>`${s.documentVersions.snapshot}->>'number'`, createdAt: s.documentVersions.createdAt }).from(s.documentVersions).orderBy(desc(s.documentVersions.createdAt)),
      approvals: await c.tx.select().from(s.approvals).where(sql`${s.approvals.action} in ('approved','declined')`).orderBy(desc(s.approvals.createdAt)),
    };
  });
  const photo = (c: string) => ["before", "during", "after"].includes(c), ver = new Map(d.versions.map((v) => [v.id, v]));
  const groups = d.jobs.map((j) => {
    const files = d.files.filter((f) => f.jobId === j.id), photos = files.filter((f) => photo(f.category)), papers = files.filter((f) => !photo(f.category));
    const versions = d.versions.filter((v) => v.jobId === j.id), answers = d.approvals.filter((a) => a.jobId === j.id);
    return { j, photos, papers, versions, answers, last: Math.max(0, ...[...files, ...versions, ...answers].map((x) => x.createdAt.getTime())) };
  }).filter((g) => (show === "photos" ? g.photos.length : show === "approvals" ? g.answers.length : show === "papers" ? g.papers.length || g.versions.length : g.photos.length || g.papers.length || g.versions.length)
    && [g.j.name, g.j.customer, docNumber("job", g.j.number), ...g.photos.map((x) => x.caption), ...g.papers.map((x) => x.caption ?? x.name), ...g.versions.map((v) => v.number)].join(" ").toLowerCase().includes(q)).sort((a, b) => b.last - a.last);
  const wants = (k: string) => show === "all" || show === k;
  return (
    <div>
      <PageHead title="Proof Vault" sub="Every photo, version and answer, by job. Sent versions and answers can't be edited, not even by you." />
      <Filters options={[["all", "Everything"], ["photos", "Photos"], ["approvals", "Answers"], ["papers", "Documents"]]} value={show} q={p.q} placeholder="Search by customer, job or document" />
      {groups.length ? <div className="grid gap-9">{groups.map(({ j, photos, papers, versions, answers, last }) => (
        <section key={j.id}>
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3"><div className="min-w-0"><h2><Link href={`/app/jobs/${j.id}?tab=proof`} className="hover:underline">{j.customer}: {j.name}</Link></h2><p className="mt-0.5 text-sm text-muted">{[docNumber("job", j.number), photos.length ? plural(photos.length, "photo") : null, versions.length ? plural(versions.length, "sent version") : null, answers.length ? plural(answers.length, "answer") : null, `last added ${day(new Date(last), d.b)}`].filter(Boolean).join(", ")}</p></div><a href={`/api/jobs/${j.id}/record`} className="btn btn-line btn-sm">Download the record</a></div>
          {wants("photos") && photos.length ? <ul className="no-bar -mx-4 flex gap-3 overflow-x-auto px-4 sm:mx-0 sm:px-0">{photos.slice(0, 12).map((f) => <li key={f.id} className="w-40 shrink-0"><a href={`/api/files/${f.id}`} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border bg-well">{f.mime === "image/heic" ? <span className="grid aspect-[4/3] place-items-center p-2 text-center text-xs text-muted">{f.name}</span> : <img src={`/api/files/${f.id}`} alt={f.caption ?? f.name} loading="lazy" className="aspect-[4/3] w-full object-cover" />}</a><span className="mt-1 block text-xs text-muted">{f.category[0].toUpperCase() + f.category.slice(1)}, {day(f.createdAt, d.b)}</span></li>)}</ul> : null}
          {(wants("approvals") && answers.length) || (wants("papers") && (papers.length || versions.length)) ? <div className="mt-3 flex flex-wrap gap-2 text-sm">
            {wants("approvals") ? answers.map((a) => <a key={a.id} href={`/api/pdf/${a.documentVersionId}`} className="flex min-h-9 items-center gap-2 rounded-md border px-3 hover:bg-raised"><ShieldCheck size={15} className={a.action === "approved" ? "text-lime-text" : "text-red-text"} aria-hidden />{ver.get(a.documentVersionId)?.number} {a.action}, {day(a.createdAt, d.b)}</a>) : null}
            {wants("papers") ? <>{versions.filter((v) => show === "papers" || !answers.some((a) => a.documentVersionId === v.id)).map((v) => <a key={v.id} href={`/api/pdf/${v.id}`} className="flex min-h-9 items-center gap-2 rounded-md border px-3 hover:bg-raised"><FileText size={15} className="text-muted" aria-hidden />{v.number} version {v.version}, {day(v.createdAt, d.b)}</a>)}{papers.map((f) => <a key={f.id} href={`/api/files/${f.id}`} target="_blank" rel="noreferrer" className="flex min-h-9 max-w-full items-center gap-2 rounded-md border px-3 hover:bg-raised"><FileText size={15} className="shrink-0 text-muted" aria-hidden /><span className="truncate">{f.caption ?? f.name}</span></a>)}</> : null}
          </div> : null}
        </section>))}</div>
        : <Empty title={q || show !== "all" ? "Nothing matches" : "Nothing in the vault yet"}>{q || show !== "all" ? "Try a different search, or show everything." : "Photos you add to a job, and every quote or change order you send, are kept here."}</Empty>}
    </div>
  );
}
