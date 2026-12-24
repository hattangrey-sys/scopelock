import { FileText } from "lucide-react";
import { Section } from "@/components/bits";
import { dateTime, day } from "@/lib/format";
import { FileMenu, ProofUpload } from "./proof-actions";
import type { JobData } from "./page";

const GROUPS = [["before", "Before"], ["during", "During"], ["after", "After"]] as const;

export function ProofTab({ d }: { d: JobData }) {
  const { b, f } = d, docs = d.files.filter((x) => ["receipt", "document", "customer_upload"].includes(x.category));
  return (
    <div className="grid gap-10">
      <div className="flex flex-wrap items-center justify-between gap-4"><p className="max-w-xl text-soft">Photos are stamped with their upload time and a fingerprint, so you can show what the job looked like and when.</p><a className="btn btn-line" href={`/api/jobs/${f.job.id}/record`}>Download the full job record</a></div>
      <div className="grid gap-8 md:grid-cols-3">{GROUPS.map(([k, t]) => {
        const photos = d.files.filter((x) => x.category === k);
        return <Section key={k} title={t} action={<ProofUpload jobId={f.job.id} category={k} />}>
          {photos.length ? <div className="grid gap-4">{photos.map((p) => <figure key={p.id}><a href={`/api/files/${p.id}`} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border bg-well">{p.mime === "image/heic" ? <span className="grid aspect-[4/3] place-items-center p-4 text-center text-sm text-muted">{p.name}. Your browser can&apos;t show this format. Open it to download.</span> : p.mime === "application/pdf" ? <span className="grid aspect-[4/3] place-items-center text-sm text-muted">{p.name}</span> : <img src={`/api/files/${p.id}`} alt={p.caption ?? p.name} loading="lazy" className="aspect-[4/3] w-full object-cover" />}</a>
            <figcaption className="mt-1.5 flex items-start justify-between gap-2 text-sm"><span className="min-w-0"><span className="block">{p.caption ?? p.name}</span><span className="text-muted">{dateTime(p.createdAt, b)}{p.shared ? ". Customer can see it" : ""}</span></span><FileMenu file={{ id: p.id, name: p.name, caption: p.caption ?? "", shared: p.shared }} /></figcaption></figure>)}</div>
            : <p className="rounded-lg border border-dashed border-line-strong px-4 py-8 text-center text-sm text-muted">{k === "before" ? "Take these before you move or touch anything." : k === "during" ? "Show what was behind the wall, and each coat." : "Show the finished work before you leave."}</p>}</Section>;
      })}</div>
      <div className="grid gap-10 lg:grid-cols-2">
        <Section title="Documents and receipts" action={<ProofUpload jobId={f.job.id} category="document" />}>
          {docs.length ? <div className="rows border-y">{docs.map((x) => <div key={x.id} className="flex items-center justify-between gap-3 py-2.5"><a href={`/api/files/${x.id}`} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-3 hover:underline"><FileText size={18} className="shrink-0 text-muted" aria-hidden /><span className="min-w-0"><span className="block truncate">{x.caption ?? x.name}</span><span className="text-sm text-muted">{x.category === "customer_upload" ? `From ${f.customer.name}` : x.category === "receipt" ? "Receipt" : "Document"}, {day(x.createdAt, b)}{x.shared ? ". Customer can see it" : ""}</span></span></a><FileMenu file={{ id: x.id, name: x.name, caption: x.caption ?? "", shared: x.shared }} /></div>)}</div> : <p className="text-muted">No documents yet.</p>}</Section>
        <Section title="Every version sent">
          {d.versions.length ? <div className="rows border-y">{[...d.versions].reverse().map((v) => { const a = d.approvals.find((x) => x.documentVersionId === v.id && (x.action === "approved" || x.action === "declined")); return <a key={v.id} href={`/api/pdf/${v.id}`} className="flex items-center justify-between gap-4 py-2.5 hover:bg-raised/50"><span><span className="block">{v.snapshot.number} version {v.version}</span><span className="text-sm text-muted">{a ? `${a.action === "approved" ? "Approved" : "Declined"} by ${a.signerName}, ${dateTime(a.createdAt, b)}` : `Made available ${dateTime(v.createdAt, b)}`}</span></span><span className="text-sm text-muted">PDF</span></a>; })}</div> : <p className="text-muted">Nothing has been sent yet.</p>}</Section>
      </div>
    </div>
  );
}
