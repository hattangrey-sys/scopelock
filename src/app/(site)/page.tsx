import { ArrowRight, Check, X } from "lucide-react";
import Link from "next/link";
import { DemoButton } from "@/app/(account)/forms";
import { Paper } from "@/components/paper";
import { money } from "@/lib/format";
import { PLANS } from "@/lib/plans";
import type { DocumentSnapshot } from "@/lib/snapshot";
import { Live } from "./live";

const SAMPLE: DocumentSnapshot = {
  type: "change_order", number: "CO-1", version: 1, issuedOn: "2026-05-12", currency: "CAD", locale: "en-CA",
  business: { name: "Your business", email: null, phone: "416-555-0142", address: "Toronto, ON", taxNumber: null, brandColor: "#2F6B3A", logoFileId: null },
  customer: { name: "John Smith", email: null, phone: null, address: "42 Example Avenue, Toronto" }, job: { number: "J-1001", name: "Living room repaint", siteAddress: null },
  title: "Paint the hallway", reason: "Requested by the customer. Not part of the original agreement.", scope: [{ kind: "included", text: "Paint the hallway walls, two coats" }],
  lines: [{ id: "a", kind: "labour", description: "Hallway walls", quantity: 4.25, unit: "hr", unitPriceCents: 6500, amountCents: 27625, optional: false, selected: false }, { id: "b", kind: "material", description: "Paint", quantity: 2, unit: "gal", unitPriceCents: 7800, amountCents: 15600, optional: false, selected: false }],
  discountCents: 0, subtotalCents: 43225, taxLines: [{ name: "HST", rate: 13000, amountCents: 5619 }], taxCents: 5619, totalCents: 48844, notes: null, terms: null,
  original: { number: "Q-1001", version: 1, totalCents: 135657, approvedOn: "2026-05-04" }, previousTotalCents: 135657, revisedTotalCents: 184501, daysImpact: 1,
};
const STEPS = [
  ["Write down the job", "Type it or say it. You get a scope and a price at your own rates, and you change whatever's wrong."],
  ["Get a yes by name", "Your customer opens a private link, reads it and types their name. They don't need an account."],
  ["Check anything new", "Paste the text they sent. ScopeLock points to the line in the agreement that covers it, or says there isn't one."],
  ["Send the price first", "The extra becomes a change order with the new total. Approved ones land on your invoice. The rest can't."],
] as const;
const FAQ = [
  ["Does it decide for me?", "No. It shows you what the agreement says, how sure it is, and what it would do next. You make the call, and nothing reaches your customer until you send it. When the agreement doesn't say, it tells you so."],
  ["Is an online approval legally binding?", "It's a clear record: who approved, when, the exact wording and price, and a fingerprint of the document. Whether that's binding depends on where you work and what was agreed. Have a lawyer read your terms once."],
  ["What if I want to do it for free?", "Go ahead. Price it, then switch it to free. Your customer sees what it was worth, and you see what you've given away this year."],
  ["Does it work for other trades?", "Quotes, approvals, photos and invoices do. The request checker knows painting best, so check its answers more carefully if you do something else."],
  ["Who sees my information?", "You, and each customer sees only their own job through a link you can switch off. The privacy page lists every place data goes."],
] as const;

export default function Landing() {
  const demo = process.env.DEMO_ENABLED === "true";
  return (
    <>
      <div className="mx-auto grid max-w-6xl items-start gap-x-14 gap-y-10 px-5 pt-8 pb-16 lg:grid-cols-[1fr_1.12fr] lg:pt-14 lg:pb-24">
        <div className="lg:sticky lg:top-14 lg:pt-6">
          <h1 className="text-[2.6rem] leading-[1.04]! font-bold! sm:text-[3.4rem]">Get paid for <span className="relative whitespace-nowrap text-lime-text">the extra work.</span></h1>
          <p className="mt-6 max-w-md text-[1.15rem] text-soft">“While you&apos;re here, could you just...” ScopeLock checks it against what you agreed, helps you price it, and gives your customer something to approve before you pick up a brush.</p>
          <div className="mt-8 flex flex-wrap gap-3"><Link href="/signup" className="btn btn-lime min-h-12 px-5">Start with your next job<ArrowRight size={18} aria-hidden /></Link>{demo ? <DemoButton className="btn btn-line min-h-12 px-5">Look around a demo</DemoButton> : null}</div>
          <p className="mt-4 text-sm text-muted">Free while we&apos;re testing. No card.</p>
        </div>
        <Live />
      </div>

      <section className="border-y bg-well"><div className="mx-auto max-w-6xl px-5 py-16 lg:py-20">
        <h2 className="max-w-xl text-[1.7rem]">From the first quote to the last payment</h2>
        <ol className="mt-10 grid gap-x-10 gap-y-9 sm:grid-cols-2 lg:grid-cols-4">{STEPS.map(([t, d], i) => <li key={t} className="border-t-2 border-lime-text pt-4"><span className="text-sm text-muted">Step {i + 1}</span><h3 className="mt-1 text-[1.1rem]">{t}</h3><p className="mt-2 text-soft">{d}</p></li>)}</ol>
      </div></section>

      <section className="mx-auto grid max-w-6xl items-center gap-x-16 gap-y-10 px-5 py-16 lg:grid-cols-[1.1fr_1fr] lg:py-24">
        <div className="snap"><Paper d={SAMPLE} approved /><p className="mt-3 text-center text-sm text-muted">A sample change order, as your customer sees it.</p></div>
        <div><h2 className="text-[1.7rem]">No awkward conversation on the doorstep</h2><p className="mt-4 text-[1.05rem] text-soft">Your customer sees what was agreed, what&apos;s new, and one new total. They approve or decline on their phone.</p>
          <ul className="mt-7 grid gap-4">{[["You never start on a maybe", "Work waiting for an answer stays amber, on your screen and theirs."], ["Every version is kept", "Sent documents can't be edited, not even by you. Changing one makes a new version that needs a new yes."], ["The invoice matches", "It's built from what was approved. Declined or unanswered extras can't get onto it."], ["You can prove it", "Photos, messages, versions and approvals for a job download as one file."]].map(([t, d]) => <li key={t} className="flex gap-3.5"><Check size={20} className="mt-0.5 shrink-0 text-lime-text" aria-hidden /><span><b className="font-semibold">{t}</b><span className="block text-soft">{d}</span></span></li>)}</ul></div>
      </section>

      <section className="border-y bg-well"><div className="mx-auto grid max-w-6xl gap-x-16 gap-y-10 px-5 py-16 md:grid-cols-2 lg:py-20">
        <div><h2 className="text-[1.35rem]">Also in there</h2><ul className="mt-5 grid gap-2.5 text-soft">{["Profit on each job, with a warning when costs run past plan", "A calendar that spots double-booked crew", "Before, during and after photos with upload times", "Invoices, deposits and part payments, with GST, HST and PST", "Reminders written for you, sent by you", "A sunlight screen you can read outdoors"].map((x) => <li key={x} className="flex gap-3"><Check size={18} className="mt-1 shrink-0 text-muted" aria-hidden />{x}</li>)}</ul></div>
        <div><h2 className="text-[1.35rem]">Not yet</h2><ul className="mt-5 grid gap-2.5 text-soft">{["Taking card payments", "A live QuickBooks connection. You can download a spreadsheet.", "Logins for your crew", "Texting customers for you. It opens your own messages, ready to send."].map((x) => <li key={x} className="flex gap-3"><X size={18} className="mt-1 shrink-0 text-muted" aria-hidden />{x}</li>)}</ul></div>
      </div></section>

      <section id="prices" className="mx-auto max-w-6xl scroll-mt-6 px-5 py-16 lg:py-24">
        <h2 className="text-[1.7rem]">Prices</h2><p className="mt-3 max-w-xl text-soft">Nobody pays yet. Every feature is open while we test, and this is what we plan to charge, in Canadian dollars a month before tax.</p>
        <div className="mt-8 grid gap-px overflow-hidden rounded-xl border bg-line sm:grid-cols-2 lg:grid-cols-4">{PLANS.map((p) => <div key={p.id} className="bg-bg p-6"><h3 className="text-[1.05rem]">{p.name}</h3><div className="wide mt-2 text-[2.1rem]">{money(p.priceCents, { locale: "en-CA", currency: "CAD" }, { whole: true })}</div><p className="mt-1 text-muted">{p.blurb}</p><ul className="mt-5 grid gap-2 text-sm text-soft">{p.features.map((x) => <li key={x}>{x}</li>)}</ul></div>)}</div>
      </section>

      <section className="mx-auto max-w-3xl px-5 pb-20"><h2 className="text-[1.7rem]">Fair questions</h2><div className="rows mt-6 border-y">{FAQ.map(([q, a]) => <details key={q} className="group py-1"><summary className="flex min-h-13 list-none items-center justify-between gap-4 py-3 font-semibold [&::-webkit-details-marker]:hidden">{q}<span aria-hidden className="text-xl text-muted transition-transform group-open:rotate-45">+</span></summary><p className="pb-5 text-soft">{a}</p></details>)}</div>
        <div className="mt-12 flex flex-wrap items-center justify-between gap-5"><p className="wide text-[1.3rem]">Set it up before the next “could you just”.</p><Link href="/signup" className="btn btn-lime min-h-12 px-5">Create an account</Link></div></section>
    </>
  );
}
