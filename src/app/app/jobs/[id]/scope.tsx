import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { Figure, Section } from "@/components/bits";
import { LinkBox } from "@/components/share";
import { day, docNumber, money, plural } from "@/lib/format";
import { itemValue } from "@/services/requests";
import { changeAskedOn } from "@/services/messages";
import type { JobData } from "./page";
import { CompleteButton, StartButton, type Loose } from "./status-button";

/** The one thing that moves this job forward, worked out from where it stands. */
function nextStep(d: JobData): { title: string; body: string; href?: string; action?: string; status?: "in_progress" | "completed" } {
  const { f, b } = d, id = f.job.id, base = `/app/jobs/${id}`, m = (c: number) => money(c, b);
  const open = f.items.filter((i) => i.decision === "pending" && i.classification !== "included");
  const draftCo = f.changeOrders.find((c) => c.status === "draft"), sentCo = f.changeOrders.find((c) => c.status === "sent");
  if (f.job.status === "cancelled") return { title: "This job is cancelled", body: "Its record is kept, and you can still export it." };
  if (f.quote.status === "draft") return { title: "Send the quote", body: "Check the scope and price, then send it to your customer to approve.", href: `${base}/quote`, action: "Open the quote" };
  if (f.quote.status === "declined") return { title: "The quote was declined", body: "Revise it and send a new version if they're still interested.", href: `${base}/quote`, action: "Revise the quote" };
  const wants = changeAskedOn(d.said, f.quote);
  if (wants && !wants.answered) return { title: `${wants.name ?? f.customer.name} wants a change`, body: `“${wants.text.slice(0, 160)}”`, href: `${base}/quote`, action: "Open the quote" };
  if (f.quote.status === "sent") return { title: "Waiting for approval", body: `Don't start until ${f.customer.name} approves the quote.`, href: `${base}/quote`, action: "View the quote" };
  if (open.length) return { title: `Decide on ${plural(open.length, "request")}`, body: "Your customer asked for work that may be outside the agreement.", href: `${base}?tab=requests`, action: "Review" };
  if (draftCo) return { title: `Finish ${docNumber("change_order", draftCo.number)}`, body: "It's priced but hasn't been sent.", href: `${base}/change/${draftCo.id}`, action: "Check and send" };
  if (f.job.status === "approved") return { title: "Ready to start", body: `${f.customer.name} approved the scope and price.`, status: "in_progress", action: "Start the job" };
  if (sentCo) return { title: `${docNumber("change_order", sentCo.number)} is waiting`, body: "Leave that part until it's approved. Everything else can carry on.", href: `${base}/change/${sentCo.id}`, action: "View it" };
  if (f.job.status === "in_progress") return { title: "Work is under way", body: "Check anything new they ask for before you say yes. When everything's done, mark the job complete.", status: "completed", action: "Mark complete" };
  if (f.toInvoice) return { title: "Send the invoice", body: "Approved change orders are added for you. Unapproved work is left out.", href: `${base}?tab=money`, action: "Create the invoice" };
  const draft = f.invoices.find((i) => i.status === "draft");
  if (draft) return { title: "Send the invoice", body: `${docNumber("invoice", draft.number)} is ready to check.`, href: `/app/invoices/${draft.id}`, action: "Open it" };
  const owed = f.invoices.find((i) => i.status === "sent" && i.dueCents > 0);
  if (owed) return { title: `${m(owed.dueCents)} to come`, body: `${docNumber("invoice", owed.number)} is due ${day(owed.dueDate, b)}.`, href: `/app/invoices/${owed.id}`, action: "Record a payment" };
  return { title: "Done and paid", body: "Keep a copy of the full record.", href: `/api/jobs/${id}/record`, action: "Download the record" };
}

function looseEnds(d: JobData): Loose[] {
  const { f } = d, base = `/app/jobs/${f.job.id}`, out: Loose[] = [];
  const open = f.items.filter((i) => i.decision === "pending" && i.classification !== "included").length, waiting = f.changeOrders.filter((c) => c.status === "sent" || c.status === "draft");
  if (open) out.push({ warn: true, text: `${plural(open, "request still needs", "requests still need")} a decision.`, href: `${base}?tab=requests` });
  if (waiting.length) out.push({ warn: true, text: `${waiting.map((c) => docNumber("change_order", c.number)).join(" and ")} ${waiting.length === 1 ? "isn't" : "aren't"} approved, so ${waiting.length === 1 ? "it" : "they"} can't be invoiced.`, href: `${base}/change/${waiting[0].id}` });
  if (!f.photos.after) out.push({ text: "There are no photos of the finished work.", href: `${base}?tab=proof` });
  if (!f.actual.labour && f.estimated.labour) out.push({ text: "No hours are recorded, so the profit will look higher than it was.", href: `${base}?tab=money` });
  if (!f.actual.material && f.estimated.material) out.push({ text: "No materials are recorded.", href: `${base}?tab=money` });
  return out;
}

export function ScopeTab({ d, viewed }: { d: JobData; viewed: string | null }) {
  const { f, b, scope } = d, m = (c: number) => money(c, b), base = `/app/jobs/${f.job.id}`;
  const step = nextStep(d);
  const finish = (plain: boolean) => <CompleteButton id={f.job.id} plain={plain} loose={looseEnds(d)} canInvoice={!!d.billable.quote || d.billable.changeOrders.length > 0} />;
  const inc = scope.filter((s) => s.kind === "included"), original = inc.filter((s) => !s.changeOrderId), added = inc.filter((s) => s.changeOrderId);
  const loose = f.items.filter((i) => ["pending", "clarify"].includes(i.decision) && i.classification !== "included");
  const agreed = f.quote.status === "approved", outside = d.pending.length + loose.length;
  const groups = ([["excluded", "Not included"], ["condition", "Conditions"], ["assumption", "Assumptions"]] as const).map(([k, t]) => [t, scope.filter((s) => s.kind === k)] as const).filter(([, x]) => x.length);
  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_20rem]">
      <div className="grid min-w-0 content-start gap-8">
        <section aria-label="Work">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3"><h2>{agreed ? "Agreed work" : "Proposed work"}</h2><Link className="link text-sm" href={`${base}/quote`}>{docNumber("quote", f.quote.number)}, {m(f.quote.totalCents)}</Link></div>
          <div className={agreed ? "scope-in py-4" : "scope-in py-4 opacity-90 before:border-dashed! before:border-line-strong!"}>
            <ul className="grid gap-2.5 text-[1.03rem]">{original.map((s) => <li key={s.id}>{s.text}</li>)}{!original.length ? <li className="text-muted">Nothing listed yet.</li> : null}</ul>
            {added.length ? <><div className="mt-4 mb-2 text-sm text-muted">Added later, with approval</div><ul className="grid gap-2.5 text-[1.03rem]">{added.map((s) => <li key={s.id} className="flex flex-wrap items-baseline gap-x-3">{s.text}<Link href={`${base}/change/${s.changeOrderId}`} className="link text-sm text-lime-text">{s.changeOrder}</Link></li>)}</ul></> : null}
          </div>
          {outside ? <div className="mt-6">
            <h3 className="mb-2 text-amber-text">Outside the agreement</h3>
            <div className="scope-out grid gap-3 py-4">
              {d.pending.map((c) => <Link key={c.id} href={`${base}/change/${c.id}`} className="group flex flex-wrap items-baseline justify-between gap-x-5"><span className="text-[1.03rem] group-hover:underline">{c.title}</span><span className="text-sm text-amber-text">{docNumber("change_order", c.number)}, {m(c.totalCents)}. {c.status === "sent" ? "Waiting for approval" : "Not sent"}</span></Link>)}
              {loose.map((i) => { const v = itemValue(i, b.rates); return <Link key={i.id} href={`${base}?tab=requests#i-${i.id}`} className="group flex flex-wrap items-baseline justify-between gap-x-5"><span className="text-[1.03rem] group-hover:underline">{i.text}</span><span className="text-sm text-amber-text">{v ? `Worth about ${money(v, b, { whole: true })}. ` : ""}{i.decision === "clarify" ? "Waiting for details" : "Not decided"}</span></Link>; })}
            </div></div> : null}
        </section>
        {groups.length ? <div className="grid gap-6 sm:grid-cols-2">{groups.map(([t, items]) => <section key={t}><h3 className="mb-2">{t}</h3><ul className="grid gap-1.5 text-soft">{items.map((s) => <li key={s.id} className="flex gap-2.5"><span aria-hidden className="text-muted">{t === "Not included" ? "✕" : "•"}</span>{s.text}</li>)}</ul></section>)}</div> : null}
        {f.changeOrders.some((c) => !["sent", "draft"].includes(c.status)) || agreed ? <Section title="Change orders" action={agreed ? <Link className="btn btn-quiet btn-sm" href={`${base}/change/new`}>New change order</Link> : null}>
          {f.changeOrders.length ? <div className="rows border-y">{f.changeOrders.map((c) => <Link key={c.id} href={`${base}/change/${c.id}`} className="flex items-center justify-between gap-4 py-3 hover:bg-raised/50"><span className="min-w-0"><span className="block truncate font-medium">{docNumber("change_order", c.number)}: {c.title}</span><span className="text-sm text-muted">{{ draft: "Not sent", sent: "Waiting for approval", approved: c.discountCents && !c.totalCents ? "Approved, done for free" : "Approved", declined: "Declined", void: "Cancelled" }[c.status]}{c.decidedAt && c.status !== "void" ? `, ${day(c.decidedAt, b)}` : ""}</span></span><span className="font-medium">{m(c.totalCents)}</span></Link>)}</div> : <p className="text-muted">None yet. When they ask for something new, check it first and the change order writes itself.</p>}
        </Section> : null}
      </div>
      <aside className="contents lg:grid lg:content-start lg:gap-7">
        <div className="panel order-first p-5 lg:order-none"><h2 className="text-[1.15rem]!">{step.title}</h2><p className="mt-1.5 text-soft">{step.body}</p>
          <div className="mt-4 flex flex-wrap gap-2">{step.status === "in_progress" ? <StartButton id={f.job.id} label={step.action!} /> : step.status === "completed" ? finish(false) : step.href ? (step.href.startsWith("/api") ? <a className="btn btn-lime" href={step.href}>{step.action}</a> : <Link className="btn btn-lime" href={step.href}>{step.action}<ArrowRight size={17} aria-hidden /></Link>) : null}
            {agreed && ["approved", "in_progress"].includes(f.job.status) ? <Link className="btn btn-line" href={`${base}?tab=requests`}>Check a request</Link> : null}{f.job.status === "in_progress" && step.status !== "completed" ? finish(true) : null}</div></div>
        <div className="grid grid-cols-2 gap-5"><Figure label="Agreed total" value={m(f.contractCents)} note="Tax included" /><Figure label="Received" value={m(f.receivedCents)} /><Figure label="Extra work approved" value={m(f.protectedCents)} tone={f.protectedCents ? "lime" : undefined} /><Figure label="Still undecided" value={m(f.atRiskCents)} tone={f.atRiskCents ? "amber" : undefined} /></div>
        {f.job.status === "in_progress" ? <div><div className="mb-1.5 flex justify-between text-sm"><span className="text-muted">Progress</span><span>{f.job.progress}%</span></div><div className="h-2 overflow-hidden rounded-full bg-raised"><div className="h-full rounded-full bg-lime-text" style={{ width: `${f.job.progress}%` }} /></div></div> : null}
        <section className="border-t pt-5"><h2 className="mb-2">Customer&apos;s private page</h2>
          <LinkBox to={{ jobId: f.job.id, customer: f.customer.name, phone: f.customer.phone, email: f.customer.email }} url={d.link?.url ?? null} expires={d.link ? day(d.link.expiresAt, b) : null} viewed={viewed} subject={f.job.name} body={`Hi ${f.customer.name.split(" ")[0]}, here's your page for ${f.job.name}, with everything we've agreed so far:\n{link}\n\nThanks,\n${b.name}`} /></section>
      </aside>
    </div>
  );
}
