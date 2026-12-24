import type { Metadata } from "next";
import { Check } from "lucide-react";
import { PageHead } from "@/components/bits";
import { read } from "@/lib/ctx";
import { money } from "@/lib/format";
import { billingEnforced, planById, PLANS } from "@/lib/plans";
import { loadBook } from "@/services/book";
import { engineStats } from "@/services/records";

export const metadata: Metadata = { title: "Plan" };
export default async function Billing() {
  const { b, active, ai } = await read(async (c) => ({ b: c.business, active: (await loadBook(c)).filter((f) => ["draft", "quoted", "approved", "in_progress"].includes(f.job.status)).length, ai: await engineStats(c) }));
  const mine = planById(b.plan);
  return (
    <div>
      <PageHead title="Plan" sub={billingEnforced() ? `You're on ${mine.name}.` : "Everything is open while ScopeLock is being tested. Nobody is being charged, and there's nowhere to enter a card."} />
      <dl className="mb-9 flex flex-wrap gap-x-12 gap-y-4"><div><dt className="text-sm text-muted">Open jobs</dt><dd className="wide mt-0.5 text-[1.3rem]">{active}</dd></div><div><dt className="text-sm text-muted">Questions and checks in 30 days</dt><dd className="wide mt-0.5 text-[1.3rem]">{ai.n}</dd></div></dl>
      <h2 className="mb-1">Planned prices</h2><p className="mb-5 text-soft">In Canadian dollars a month, before tax. They may change before anyone pays.</p>
      <div className="grid gap-px overflow-hidden rounded-xl border bg-line md:grid-cols-2 xl:grid-cols-4">{PLANS.map((p) => (
        <section key={p.id} className="flex flex-col bg-bg p-5"><h3 className="flex items-center justify-between">{p.name}{p.id === mine.id && billingEnforced() ? <span className="text-sm font-medium text-lime-text">Yours</span> : null}</h3><div className="wide mt-2 text-[1.7rem]">{money(p.priceCents, { locale: "en-CA", currency: "CAD" }, { whole: true })}</div><p className="mt-1 text-sm text-muted">{p.blurb}</p><ul className="mt-4 grid gap-2 text-sm text-soft">{p.features.map((x) => <li key={x} className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0 text-lime-text" aria-hidden />{x}</li>)}</ul></section>))}</div>
    </div>
  );
}
