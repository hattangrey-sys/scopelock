import { and, asc, desc, eq, isNull } from "drizzle-orm";
import type { Metadata } from "next";
import { TabBar } from "@/components/tab-bar";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHead, Status } from "@/components/bits";
import { schema } from "@/db";
import { read } from "@/lib/ctx";
import { ago, day, docNumber, today } from "@/lib/format";
import { loadBook } from "@/services/book";
import { currentScope, linesOf } from "@/services/core";
import { billable } from "@/services/invoices";
import { typeOf } from "@/services/learning";
import { conversation, whatCustomersSaid } from "@/services/messages";
import { activeLink } from "@/services/links";
import { MoneyTab } from "./money";
import { ProofTab } from "./proof";
import { RequestsTab } from "./requests";
import { ScopeTab } from "./scope";
import { TimelineTab } from "./timeline";
import { JobMenu } from "./job-menu";

export const metadata: Metadata = { title: "Job" };
const TABS = [["scope", "Scope"], ["requests", "Requests"], ["money", "Money"], ["proof", "Proof"], ["timeline", "Timeline"]] as const;

async function load(id: string) {
  return read(async (c) => {
    const s = schema, [f] = await loadBook(c, id);
    if (!f) return null;
    const scope = await currentScope(c, id), pending = f.changeOrders.filter((x) => x.status === "sent" || x.status === "draft");
    return {
      b: c.business, f, scope, link: await activeLink(c, id), billable: await billable(c, id), pending,
      pendingLines: Object.fromEntries(await Promise.all(pending.map(async (co) => [co.id, await linesOf(c, { changeOrderId: co.id })] as const))),
      requests: await c.tx.select().from(s.requests).where(eq(s.requests.jobId, id)).orderBy(desc(s.requests.createdAt)),
      payments: await c.tx.select().from(s.payments).where(eq(s.payments.jobId, id)).orderBy(desc(s.payments.receivedOn)),
      workers: await c.tx.select().from(s.workers).orderBy(s.workers.name),
      costs: await c.tx.select().from(s.costs).where(eq(s.costs.jobId, id)).orderBy(desc(s.costs.incurredOn)),
      files: await c.tx.select().from(s.files).where(and(eq(s.files.jobId, id), isNull(s.files.removedAt))).orderBy(desc(s.files.createdAt)),
      notes: await c.tx.select().from(s.notes).where(eq(s.notes.jobId, id)).orderBy(desc(s.notes.createdAt)),
      activity: await c.tx.select().from(s.activity).where(eq(s.activity.jobId, id)).orderBy(desc(s.activity.createdAt), desc(s.activity.id)).limit(200),
      versions: await c.tx.select({ id: s.documentVersions.id, docType: s.documentVersions.docType, version: s.documentVersions.version, snapshot: s.documentVersions.snapshot, createdAt: s.documentVersions.createdAt, sha256: s.documentVersions.sha256 }).from(s.documentVersions).where(eq(s.documentVersions.jobId, id)).orderBy(asc(s.documentVersions.createdAt)),
      messages: await conversation(c, id), said: await whatCustomersSaid(c, id),
      approvals: await c.tx.select().from(s.approvals).where(eq(s.approvals.jobId, id)).orderBy(desc(s.approvals.createdAt)),
    };
  });
}
export type JobData = NonNullable<Awaited<ReturnType<typeof load>>>;

export default async function Job({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; new?: string }> }) {
  const { id } = await params, q = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();
  const d = await load(id);
  if (!d) notFound();
  const { f, b } = d, { job, customer } = f;
  const tab = TABS.some(([t]) => t === q.tab) ? q.tab! : "scope";
  const open = f.items.filter((i) => i.decision === "pending" && i.classification !== "included").length;
  const dates = job.startDate ? `${day(job.startDate, b, { month: "short", day: "numeric" })}${job.endDate ? ` to ${day(job.endDate, b, { month: "short", day: "numeric" })}` : ""}` : null;
  return (
    <div>
      <PageHead back={{ href: "/app/jobs", label: "Jobs" }} title={<span className="flex flex-wrap items-center gap-3">{job.name} <Status is={job.status} /></span>}
        sub={<span className="flex flex-wrap gap-x-4 gap-y-1"><Link className="link" href={`/app/customers/${customer.id}`}>{customer.name}</Link><span className="text-muted">{docNumber("job", job.number)}</span>{job.siteAddress ? <span className="text-muted">{job.siteAddress}</span> : null}{dates ? <span className="text-muted">{dates}</span> : null}</span>}>
        <JobMenu job={{ id, name: job.name, siteAddress: job.siteAddress ?? "", startDate: job.startDate ?? "", endDate: job.endDate ?? "", progress: job.progress, status: job.status, type: typeOf(f) }} approved={f.quote.status === "approved"} />
      </PageHead>
      <TabBar current={tab} aria-label="Job sections" className="no-bar -mx-4 mb-7 flex gap-1 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0">
        {TABS.map(([t, label]) => <Link key={t} href={`/app/jobs/${id}${t === "scope" ? "" : `?tab=${t}`}`} scroll={false} aria-current={tab === t ? "page" : undefined} className={`-mb-px flex min-h-11 items-center gap-1.5 border-b-2 px-2 text-[0.9rem] font-medium sm:gap-2 sm:px-3.5 sm:text-base whitespace-nowrap ${tab === t ? "border-lime-text text-ink" : "border-transparent text-muted hover:text-ink"}`}>{label}{t === "requests" && open ? <span className="grid h-5 min-w-5 place-items-center rounded-full bg-amber px-1.5 text-xs font-bold text-[#1d1200]" aria-label={`${open} undecided`}>{open}</span> : null}</Link>)}
      </TabBar>
      {tab === "scope" ? <ScopeTab d={d} viewed={d.link?.lastViewedAt ? ago(d.link.lastViewedAt) : null} /> : tab === "requests" ? <RequestsTab d={d} fresh={q.new} /> : tab === "money" ? <MoneyTab d={d} today={today(b.timezone)} /> : tab === "proof" ? <ProofTab d={d} /> : <TimelineTab d={d} />}
    </div>
  );
}
