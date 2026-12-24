import Link from "next/link";
import { ClassTag } from "@/components/bits";
import { CheckForm } from "@/components/check";
import { ago, docNumber, money } from "@/lib/format";
import { ACTIONS, confidenceWord, type RecommendedAction } from "@/lib/scope/types";
import { itemValue } from "@/services/requests";
import type { JobData } from "./page";
import { AddItem, DecideItem, PriceAll, ReplyBox } from "./request-actions";

const CHANNEL: Record<string, string> = { text: "By text", email: "By email", call: "On the phone", in_person: "In person", portal: "On their page" };
const DECIDED: Record<string, string> = { included: "You marked this as already included.", goodwill: "You're doing this for free.", declined: "Not going ahead.", clarify: "Waiting for the customer to explain." };
const KIND: Record<string, string> = { included: "Included", excluded: "Not included", condition: "Condition", assumption: "Assumption" };

export function RequestsTab({ d, fresh }: { d: JobData; fresh?: string }) {
  const { f, b } = d, m = (c: number) => money(c, b), agreed = f.quote.status === "approved", base = `/app/jobs/${f.job.id}`;
  const co = new Map(f.changeOrders.map((c) => [c.id, c]));
  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_22rem]">
      <div className="order-2 min-w-0 lg:order-1">
        {!d.requests.length ? <p className="text-muted">Nothing logged yet. When your customer asks for something, check it here before you say yes.</p> : null}
        <div className="grid gap-10">
          {d.requests.map((r) => {
            const items = f.items.filter((i) => i.requestId === r.id).sort((x, y) => x.position - y.position);
            const priceable = items.filter((i) => i.decision === "pending" && !i.changeOrderId && ["additional", "potential"].includes(i.classification));
            return (
              <article key={r.id} id={`r-${r.id}`} className="scroll-mt-6">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm text-muted"><span>{f.customer.name}, {CHANNEL[r.channel]?.toLowerCase()}, {ago(r.receivedAt)}</span><span>Read by {r.engine === "claude" ? "Claude" : "the built-in checker"}</span></div>
                <blockquote className="mt-2 rounded-xl rounded-tl-sm bg-raised px-4 py-3 text-[1.03rem] whitespace-pre-line">{r.rawText}</blockquote>
                {r.engineNote ? <p className="mt-2 text-sm text-amber-text">{r.engineNote}</p> : null}
                {!items.length ? <p className="mt-4 text-soft">No request for work was found in this message. If that&apos;s wrong, add it yourself below.</p> : null}
                <div className="mt-5 grid gap-6">
                  {items.map((i) => {
                    const linked = i.changeOrderId ? co.get(i.changeOrderId) : null, v = itemValue(i, b.rates), done = i.decision !== "pending";
                    const good = i.classification === "included" || i.decision === "included" || linked?.status === "approved";
                    return (
                      <div key={i.id} id={`i-${i.id}`} className={`${good ? "scope-in" : "scope-out"} scroll-mt-6 py-3`}>
                        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2"><h3 className="min-w-0 flex-1 text-[1.06rem]!">{i.text}</h3><ClassTag is={i.classification} /></div>
                        <p className="mt-2 text-soft">{i.reason}</p>
                        {i.evidence.length ? <div className="mt-3"><div className="text-sm text-muted">From the agreement</div><ul className="mt-1.5 grid gap-1.5">{i.evidence.map((e) => <li key={e.scopeItemId} className="border-l-2 border-line-strong pl-3">“{e.text}” <span className="text-sm text-muted">listed under {KIND[e.kind].toLowerCase()}</span></li>)}</ul></div> : i.confidence ? <p className="mt-3 text-sm text-muted">No line of the agreement covers this, one way or the other.</p> : null}
                        <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm"><div className="flex gap-2"><dt className="text-muted">Suggested step</dt><dd>{ACTIONS[i.action as RecommendedAction] ?? ACTIONS.review}</dd></div>{i.confidence ? <div className="flex gap-2"><dt className="text-muted">Confidence</dt><dd>{confidenceWord(i.confidence)}</dd></div> : null}{v && i.classification !== "included" ? <div className="flex gap-2"><dt className="text-muted">Rough value</dt><dd>about {money(Math.round(v / 100) * 100, b, { whole: true })} at your rates</dd></div> : null}</dl>
                        {v && i.basis && i.classification !== "included" ? <p className="mt-1.5 text-sm text-muted">{i.basis}</p> : !v && i.classification === "additional" ? <p className="mt-1.5 text-sm text-muted">There&apos;s nothing here to estimate a price from, so you&apos;ll enter one.</p> : null}
                        <div className="mt-3">
                          {linked ? <p className="text-sm">{i.decision === "goodwill" ? "Offered for free on " : "On "}<Link className="link" href={`${base}/change/${linked.id}`}>{docNumber("change_order", linked.number)}</Link>, {{ draft: "not sent yet", sent: "waiting for approval", approved: "approved", declined: "declined", void: "cancelled" }[linked.status]}.</p>
                            : <DecideItem id={i.id} decision={i.decision} note={done ? DECIDED[i.decision] : null} included={i.classification === "included"} canPrice={agreed} />}
                        </div>
                      </div>);
                  })}
                </div>
                <div className="mt-5 flex flex-wrap items-start gap-2">{agreed && priceable.length > 1 ? <PriceAll ids={priceable.map((i) => i.id)} /> : null}{r.draftReply && r.id === (fresh ?? d.requests[0].id) ? <ReplyBox text={r.draftReply} customer={f.customer.name} phone={f.customer.phone} /> : null}<AddItem requestId={r.id} /></div>
              </article>);
          })}
        </div>
      </div>
      <aside className="order-1 lg:order-2"><div className="panel p-5 lg:sticky lg:top-8"><h2 className="mb-4 text-[1.15rem]!">Check a new request</h2>
        {!agreed ? <p className="mb-4 rounded-lg border border-line-strong px-3 py-2.5 text-sm text-soft">The quote isn&apos;t approved yet, so this compares with your draft. Add new work to the quote instead of a change order.</p> : null}
        <CheckForm jobs={[]} jobId={f.job.id} locale={b.locale} /></div></aside>
    </div>
  );
}
