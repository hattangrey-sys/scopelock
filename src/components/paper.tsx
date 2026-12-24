import type { ReactNode } from "react";
import { day, money } from "@/lib/format";
import type { DocumentSnapshot } from "@/lib/snapshot";

const TITLE = { quote: "Quote", change_order: "Change order", invoice: "Invoice" };
const UNIT: Record<string, string> = { hr: "hours", ea: "", job: "", gal: "gal", sqft: "sq ft", m2: "m²", L: "L", day: "days" };
const amount = (q: number, u: string) => `${q} ${q === 1 && (u === "hr" || u === "day") ? { hr: "hour", day: "day" }[u] : UNIT[u] ?? u}`.trim();
const Row = ({ a, b, strong }: { a: ReactNode; b: ReactNode; strong?: boolean }) => <div className={strong ? "wide mt-1 flex justify-between gap-6 border-t border-[#1b1e1c] pt-2.5 text-[1.12rem]" : "flex justify-between gap-6 text-[#4b534e]"}><dt>{a}</dt><dd className="text-right">{b}</dd></div>;

/**
 * A document as the customer sees it: light, plain and printable in every theme. The bracket is the scope line. A change
 * order's work is dashed amber until it's approved, then it joins the agreement.
 */
export function Paper({ d, logoUrl, approved, paid, pick }: {
  d: DocumentSnapshot; logoUrl?: string | null; approved?: boolean; paid?: { paidCents: number; dueCents: number } | null;
  pick?: { ids: string[]; toggle: (id: string) => void; totals: { subtotalCents: number; taxLines: { name: string; rate: number; amountCents: number }[]; totalCents: number } };
}) {
  const m = (c: number) => money(c, d), date = (v: string) => day(v, { locale: d.locale, timezone: "UTC" });
  const inc = d.scope.filter((s) => s.kind === "included");
  const others = ([["excluded", "Not included"], ["condition", "Conditions"], ["assumption", "Assumptions"]] as const).map(([k, t]) => [t, d.scope.filter((s) => s.kind === k)] as const).filter(([, x]) => x.length);
  const co = d.type === "change_order", groups = [...new Set(d.lines.map((l) => l.group))];
  const tot = pick?.totals ?? d;
  const green = "#4f6d00", amber = "#b87400";
  return (
    <article className="overflow-hidden rounded-xl bg-white text-[#1b1e1c] shadow-[0_16px_40px_-24px_#000]" style={{ colorScheme: "light" }}>
      <div style={{ background: d.business.brandColor }} className="h-1.5" />
      <div className="px-5 py-7 sm:px-9 sm:py-9">
        <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-5">
          <div className="min-w-0">
            {logoUrl ? <img src={logoUrl} alt={d.business.name} className="mb-3 h-12 max-w-[14rem] object-contain object-left" /> : null}
            <div className="wide text-[1.05rem]">{d.business.name}</div>
            <div className="text-sm text-[#5c645f]">{[d.business.address, d.business.phone, d.business.email, d.business.taxNumber && `Tax number ${d.business.taxNumber}`].filter(Boolean).map((x) => <div key={x as string} className="break-words">{x}</div>)}</div>
          </div>
          <div className="sm:text-right"><div className="wide text-[1.5rem]">{TITLE[d.type]}</div><div className="font-semibold">{d.number}{d.version > 1 ? `, version ${d.version}` : ""}</div>
            <div className="text-sm text-[#5c645f]">Dated {date(d.issuedOn)}{d.validUntil ? <><br />Valid until {date(d.validUntil)}</> : null}{d.dueDate ? <><br /><b className="font-semibold text-[#1b1e1c]">Due {date(d.dueDate)}</b></> : null}</div></div>
        </div>
        <div className="mt-6 grid gap-4 border-y border-[#e1e5e1] py-4 text-sm sm:grid-cols-2">
          <div><div className="text-[#5c645f]">For</div><div className="font-semibold">{d.customer.name}</div><div className="text-[#5c645f]">{d.customer.address}</div></div>
          <div><div className="text-[#5c645f]">Job</div><div className="font-semibold">{d.job.name} ({d.job.number})</div><div className="text-[#5c645f]">{d.job.siteAddress}</div></div>
        </div>

        {co ? <div className="mt-6"><h2 className="text-[1.2rem]!">{d.title}</h2>{d.reason ? <p className="mt-1">{d.reason}</p> : null}
          <p className="mt-2 text-sm text-[#5c645f]">Changes the agreement in {d.original!.number} version {d.original!.version}{d.original!.approvedOn ? `, approved ${date(d.original!.approvedOn)}` : ""}.</p></div> : null}

        {inc.length ? <section className="mt-6"><h2>{co ? "Work this adds" : "What's included"}</h2>
          <ul className="relative mt-3 grid gap-2 py-3 pl-5">
            <span aria-hidden className="bracket absolute inset-y-0 left-0 w-2.5 rounded-l-[3px] border-y-2 border-l-2" style={co && !approved ? { borderStyle: "dashed", borderColor: amber } : { borderColor: green }} />
            {inc.map((s, i) => <li key={i}>{s.text}</li>)}
          </ul></section> : null}
        {others.map(([t, items]) => <section key={t} className="mt-5"><h3>{t}</h3><ul className="mt-1.5 list-disc pl-5 text-[#3c433f] marker:text-[#a5ada8]">{items.map((s, i) => <li key={i}>{s.text}</li>)}</ul></section>)}

        <section className="mt-7"><h2>Price</h2>
          {groups.map((g) => <div key={g ?? "all"}>{g ? <h3 className="mt-4">{g}</h3> : null}
            <div className="mt-1 divide-y divide-[#e6e9e6]">{d.lines.filter((l) => l.group === g).map((l) => {
              const on = pick ? pick.ids.includes(l.id) : l.selected;
              const body = <><span className="min-w-0 flex-1"><span className="break-words">{l.description}</span>
                <span className="block text-sm text-[#5c645f]">{l.quantity === 1 && !UNIT[l.unit] ? "" : `${amount(l.quantity, l.unit)} at ${m(l.unitPriceCents)}`}{l.optional ? <b className="font-semibold">{l.quantity === 1 && !UNIT[l.unit] ? "" : ". "}{pick ? (on ? "Optional, added" : "Optional, tap to add") : on ? "Optional, chosen" : "Optional, not in the total"}</b> : null}</span></span><span className={l.optional && !on ? "text-[#5c645f]" : "font-medium"}>{m(l.amountCents)}</span></>;
              return l.optional && pick
                ? <label key={l.id} className="-mx-3 flex cursor-pointer items-start gap-3 rounded-lg px-3 py-3 hover:bg-[#f4f6f2]"><input type="checkbox" className="mt-1 size-5 accent-[#4f6d00]" checked={on} onChange={() => pick.toggle(l.id)} />{body}</label>
                : <div key={l.id} className="flex items-start gap-4 py-3">{body}</div>;
            })}</div></div>)}
          <dl className="mt-4 ml-auto grid max-w-sm gap-1.5">
            {d.discountCents ? <Row a="Discount" b={`-${m(d.discountCents)}`} /> : null}<Row a="Subtotal" b={m(tot.subtotalCents)} />
            {tot.taxLines.map((t) => <Row key={t.name} a={`${t.name} ${t.rate / 1000}%`} b={m(t.amountCents)} />)}
            <Row a={co ? "This change" : "Total"} b={m(tot.totalCents)} strong />
            {co ? <><Row a="Project total before" b={m(d.previousTotalCents!)} /><Row a="New project total" b={m(d.revisedTotalCents!)} strong /><Row a="Effect on the schedule" b={d.daysImpact ? `${d.daysImpact > 0 ? "+" : ""}${d.daysImpact} working ${Math.abs(d.daysImpact) === 1 ? "day" : "days"}` : "None"} /></> : null}
            {d.depositCents ? <Row a="Deposit to book" b={m(d.depositCents)} /> : null}
            {paid && paid.paidCents !== 0 ? <><Row a="Paid" b={`-${m(paid.paidCents)}`} /><Row a="Balance due" b={m(paid.dueCents)} strong /></> : null}
          </dl></section>
        {d.notes ? <section className="mt-7"><h3>Notes</h3><p className="mt-1 whitespace-pre-line">{d.notes}</p></section> : null}
        {d.terms ? <section className="mt-6 text-sm text-[#5c645f]"><h3 className="text-[#1b1e1c]">Terms</h3><p className="mt-1 whitespace-pre-line">{d.terms}</p></section> : null}
      </div>
    </article>
  );
}
