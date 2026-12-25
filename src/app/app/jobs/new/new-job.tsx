"use client";
import { Camera, Sparkles, X } from "lucide-react";
import { useRef, useState } from "react";
import { createJob, draftQuote } from "@/app/app/actions";
import { PageHead } from "@/components/bits";
import { bare, HistoryHints, LinesEditor, scaleLines, ScopeEditor, Totals, withKeys, type ELine, type EScope, type Fmt } from "@/components/editors";
import { Area, Choice, TextField, useAct } from "@/components/ui";
import { Dictate, UploadButton, type Uploaded } from "@/components/upload";
import { JOB_TYPES, type JobType } from "@/lib/scope/job-type";
import type { RateSettings, TaxLine } from "@/lib/settings";
import type { Suggestion } from "@/services/learning";

const EMPTY = { name: "", phone: "", email: "", address: "", city: "", region: "", postalCode: "", notes: "" };

export function NewJob({ customers, fmt, rates, taxes, describe, customerId: preset, photosRead, metric, history }: {
  history: Suggestion[];
  customers: { id: string; name: string; address: string }[]; fmt: Fmt; rates: RateSettings; taxes: TaxLine[]; describe: string; customerId: string; photosRead: boolean; metric: boolean;
}) {
  const { run, busy } = useAct();
  const [customerId, setCustomer] = useState(customers.some((c) => c.id === preset) ? preset : customers.length ? "" : "new"), [fresh, setFresh] = useState(EMPTY);
  const [description, setDescription] = useState(describe), [files, setFiles] = useState<Uploaded[]>([]);
  const [draft, setDraft] = useState<{ note: string | null; questions: string[]; engine: string } | null>(null);
  const [name, setName] = useState(""), [site, setSite] = useState(""), [start, setStart] = useState("");
  const [type, setType] = useState<JobType>("interior"), learned = history.filter((h) => h.type === type);
  const [scope, setScope] = useState<EScope[]>([]), [lines, setLines] = useState<ELine[]>([]);

  const read = async () => {
    const d = await run(() => draftQuote({ description, fileIds: files.map((f) => f.id) }), { stay: true });
    if (!d) return;
    setScope(withKeys([...d.included.map((text) => ({ kind: "included" as const, text })), ...d.excluded.map((text) => ({ kind: "excluded" as const, text })), ...d.conditions.map((text) => ({ kind: "condition" as const, text })), ...d.assumptions.map((text) => ({ kind: "assumption" as const, text }))]));
    setLines(withKeys(d.lines)); setName(d.jobName); setType(d.type); if (d.startDate) setStart(d.startDate); setDraft({ note: d.note, questions: d.questions, engine: d.engine });
    if (!site) setSite(customers.find((c) => c.id === customerId)?.address ?? [fresh.address, fresh.city].filter(Boolean).join(", "));
    window.scrollTo({ top: 0 });
  };
  // The save button is several screens below these boxes on a phone, so a refusal goes to the box it's about.
  const top = useRef<HTMLElement>(null), [tried, setTried] = useState(false);
  const save = async () => {
    const saved = await create();
    if (saved !== undefined) return;
    setTried(true);
    setTimeout(() => { const box = top.current?.querySelector<HTMLElement>("[aria-invalid=true]"); box?.scrollIntoView({ block: "center" }); box?.focus({ preventScroll: true }); }, 0);
  };
  const create = () => run(() => createJob({
    customerId: customerId === "new" || !customerId ? null : customerId, newCustomer: customerId === "new" ? fresh : null, name, type, siteAddress: site, description, startDate: start, scope: scope.map(({ kind, text }) => ({ kind, text })).filter((s) => s.text.trim()), lines: lines.map(bare), fileIds: files.map((f) => f.id),
  }), { done: "Quote saved", to: (id) => `/app/jobs/${id}/quote` });

  const who = (
    <section className="grid gap-4">
      <Choice label="Customer" aria-invalid={(tried && !customerId) || undefined} value={customerId} onChange={setCustomer} options={[...(customers.length ? [["", "Choose a customer"] as [string, string]] : []), ["new", "New customer"], ...customers.map((c) => [c.id, c.name] as [string, string])]} />
      {customerId === "new" ? <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Name" aria-invalid={(tried && !fresh.name.trim()) || undefined} value={fresh.name} onChange={(name) => setFresh({ ...fresh, name })} autoComplete="off" /><TextField label="Phone" type="tel" value={fresh.phone} onChange={(phone) => setFresh({ ...fresh, phone })} />
        <TextField label="Email" type="email" aria-invalid={(tried && !!fresh.email.trim() && !/^\S+@\S+\.\S+$/.test(fresh.email.trim())) || undefined} value={fresh.email} onChange={(email) => setFresh({ ...fresh, email })} /><TextField label="Address" value={fresh.address} onChange={(address) => setFresh({ ...fresh, address })} />
      </div> : null}
    </section>);

  if (!draft) return (
    <div className="mx-auto max-w-2xl">
      <PageHead title="New quote" sub="Describe the job the way you'd tell a friend. You'll get a scope and prices to check." back={{ href: "/app/jobs", label: "Jobs" }} />
      <div className="grid gap-7">
        {who}
        <div className="relative"><Area label="The work" rows={6} value={description} onChange={setDescription} placeholder={metric ? "Repaint a 14 m² bedroom, walls only, two coats. No ceiling. Customer moves the furniture." : "Repaint living room walls and baseboards, about 600 sq ft, two coats, fill a few small holes. No ceiling, no hallway."} hint="Mention rooms, sizes, coats, and anything that is not included. If you already have a price, say it." />
          <div className="absolute -top-4 right-0"><Dictate locale={fmt.locale} onText={(t) => setDescription((d) => (d ? `${d} ${t}` : t))} /></div></div>
        <div>
          <UploadButton fields={{ category: "document" }} onDone={(f) => setFiles((x) => [...x, ...f].slice(0, 6))} className="btn btn-line"><Camera size={17} aria-hidden />Add photos or a PDF</UploadButton>
          <p className="mt-2 text-sm text-muted">{photosRead ? "They're read by Claude to help with the draft, and kept with the job." : "They're kept with the job. Reading them for the draft needs a Claude connection, which this server doesn't have."}</p>
          {files.length ? <ul className="mt-3 flex flex-wrap gap-2">{files.map((f) => <li key={f.id} className="flex items-center gap-2 rounded-lg border bg-panel py-1.5 pr-1.5 pl-3 text-sm">{f.name}<button aria-label={`Leave out ${f.name}`} className="grid size-7 place-items-center rounded text-muted hover:text-ink" onClick={() => setFiles(files.filter((x) => x.id !== f.id))}><X size={14} /></button></li>)}</ul> : null}
        </div>
        <div className="flex flex-wrap gap-3"><button className="btn btn-lime" disabled={busy || (!description.trim() && !files.length)} onClick={read}><Sparkles size={17} aria-hidden />{busy ? "Drafting..." : "Draft the scope and price"}</button>
          <button className="btn btn-quiet" onClick={() => { setDraft({ note: null, questions: [], engine: "none" }); setScope(withKeys([{ kind: "included" as const, text: "" }])); }}>I&apos;ll fill it in myself</button></div>
      </div>
    </div>);

  return (
    <div>
      <PageHead title="Check the draft" sub="Change anything. Nothing goes to your customer until you send it." />
      {draft.engine !== "none" ? <div className="mb-6 rounded-lg border border-line-strong px-4 py-3 text-sm text-soft">Drafted by {draft.engine === "claude" ? "Claude" : "the built-in estimator"}, priced with your own rates. It&apos;s an estimate, not a market price.{draft.note ? ` ${draft.note}` : ""}
        {draft.questions.length ? <ul className="mt-2 list-disc pl-5 text-amber-text">{draft.questions.map((q) => <li key={q}>{q}</li>)}</ul> : null}</div> : null}
      <div className="grid gap-10 lg:grid-cols-[1fr_19rem]">
        <div className="grid min-w-0 gap-10">
          <section ref={top} className="grid gap-4 sm:grid-cols-2">{who.props.children ? <div className="sm:col-span-2">{who}</div> : null}
            <TextField label="Job name" aria-invalid={(tried && !name.trim()) || undefined} value={name} onChange={setName} placeholder="Living room repaint" /><Choice label="Kind of work" value={type} onChange={(v) => setType(v as JobType)} options={Object.entries(JOB_TYPES)} /><TextField label="Start date, if you know it" type="date" value={start} onChange={setStart} /><TextField label="Job address" value={site} onChange={setSite} /></section>
          <section><h2 className="mb-4 text-[1.2rem]!">What you&apos;re agreeing to</h2><ScopeEditor value={scope} onChange={setScope} /></section>
          <section><h2 className="mb-1 text-[1.2rem]!">Prices</h2><HistoryHints suggestions={learned} lines={lines} onChange={setLines} /><LinesEditor value={lines} onChange={setLines} fmt={fmt} rates={rates} allowOptional /></section>
        </div>
        <aside className="lg:sticky lg:top-8 lg:self-start"><div className="panel p-5"><Totals lines={lines} discountCents={0} taxes={taxes} fmt={fmt} targetPct={rates.targetMarginPct} onScale={(k) => setLines(scaleLines(lines, k))} /><button className="btn btn-lime mt-5 w-full" disabled={busy} onClick={save}>{busy ? "Saving..." : "Save the quote"}</button><button className="btn btn-quiet mt-1 w-full" onClick={() => setDraft(null)}>Back to the description</button></div></aside>
      </div>
    </div>
  );
}
