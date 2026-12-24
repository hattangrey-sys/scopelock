"use client";
import { useState } from "react";
import { finishOnboarding } from "../actions";
import { ColourPicker, RateFields, TaxEditor } from "@/components/business-fields";
import { Area, Choice, cx, TextField, useAct } from "@/components/ui";
import { UploadButton } from "@/components/upload";
import { TRADES } from "@/lib/scope/packs";
import { CA_REGIONS, COUNTRIES, type RateSettings, type TaxLine, type TermsSettings } from "@/lib/settings";

const STEPS = ["Your business", "Where you work", "Your rates", "Your documents"];
export function Onboarding({ name, email, rates: r0, terms: t0, color, logo: l0 }: { name: string; email: string; rates: RateSettings; terms: TermsSettings; color: string; logo: string | null }) {
  const { run, busy } = useAct(), [step, setStep] = useState(0);
  const [b, setB] = useState({ name, trade: "painting", phone: "", email, address: "", city: "", postalCode: "", country: "CA", region: "", units: "imperial" as "imperial" | "metric", taxNumber: "", brandColor: color });
  const [taxes, setTaxes] = useState<TaxLine[]>([]), [rates, setRates] = useState(r0), [terms, setTerms] = useState(t0), [logo, setLogo] = useState(l0), [days, setDays] = useState(String(t0.paymentDays)), [dep, setDep] = useState(String(t0.depositPct));
  const set = (p: Partial<typeof b>) => setB({ ...b, ...p }), region = b.country === "CA" ? CA_REGIONS[b.region] : undefined, trade = TRADES.find((t) => t.id === b.trade)!;
  const next = () => { setStep(step + 1); window.scrollTo({ top: 0 }); };
  const finish = () => run(() => finishOnboarding({ ...b, taxes, rates, terms: { ...terms, paymentDays: Math.min(180, Math.max(0, Math.round(Number(days) || 0))), depositPct: Math.min(100, Math.max(0, Number(dep) || 0)) } }), { to: "/app" });
  return (
    <div className="mx-auto w-full max-w-xl">
      <ol aria-label="Steps" className="mb-7 grid grid-cols-4 gap-1.5">{STEPS.map((s, i) => <li key={s} aria-current={i === step ? "step" : undefined}><span className={cx("block h-1.5 rounded-full", i <= step ? "bg-lime-text" : "bg-raised")} /><span className={cx("mt-1.5 hidden text-xs sm:block", i === step ? "text-ink" : "text-muted")}>{s}</span></li>)}</ol>
      <h1>{STEPS[step]}</h1>
      <form className="mt-6 grid gap-5" onSubmit={(e) => { e.preventDefault(); if (step < 3) next(); else void finish(); }}>
        {step === 0 ? <>
          <TextField label="Business name" required value={b.name} onChange={(name) => set({ name })} /><Choice label="What do you do?" value={b.trade} onChange={(trade) => set({ trade })} options={TRADES.map((t) => [t.id, t.name])} hint={trade.ready ? undefined : "ScopeLock knows painting best so far. Quotes, approvals and invoices work the same for you, but check request results more carefully."} />
          <div className="grid gap-5 sm:grid-cols-2"><TextField label="Phone" type="tel" value={b.phone} onChange={(phone) => set({ phone })} /><TextField label="Email for customers" type="email" value={b.email} onChange={(email) => set({ email })} /></div>
          <TextField label="Address" value={b.address} onChange={(address) => set({ address })} /><div className="grid grid-cols-2 gap-5"><TextField label="City" value={b.city} onChange={(city) => set({ city })} /><TextField label="Postal code" value={b.postalCode} onChange={(postalCode) => set({ postalCode })} /></div></> : null}
        {step === 1 ? <>
          <div className="grid gap-5 sm:grid-cols-2"><Choice label="Country" value={b.country} onChange={(country) => { set({ country, region: "", units: COUNTRIES[country].units as "metric" }); setTaxes([]); }} options={Object.entries(COUNTRIES).map(([k, c]) => [k, c.name])} hint={`Money shows in ${COUNTRIES[b.country].currency}.`} />
            {b.country === "CA" ? <Choice label="Province or territory" required value={b.region} onChange={(region) => { set({ region }); setTaxes(CA_REGIONS[region]?.taxes ?? []); }} options={[["", "Choose one"], ...Object.entries(CA_REGIONS).map(([k, x]) => [k, x.name] as [string, string])]} /> : <TextField label="State or region" value={b.region} onChange={(region) => set({ region })} />}</div>
          <fieldset><legend className="mb-1 font-medium">Tax you charge</legend><p className="mb-3 text-sm text-muted">{region ? `This is the usual starting point for ${region.name}. Change or remove it if you're not registered, or if your accountant says otherwise.` : "Add what you're registered to charge. You can change this later."}</p>{region?.note ? <p className="mb-3 rounded-lg border border-amber/50 bg-amber-wash px-3 py-2.5 text-sm">{region.note}</p> : null}<TaxEditor key={b.region} value={taxes} onChange={setTaxes} /></fieldset>
          {taxes.length ? <TextField label="Tax registration number" value={b.taxNumber} onChange={(taxNumber) => set({ taxNumber })} hint="Printed on invoices. Leave it empty if you don't have it handy." /> : null}
          <Choice label="Measurements" value={b.units} onChange={(units) => set({ units: units as "metric" })} options={[["imperial", "Square feet and gallons"], ["metric", "Square metres and litres"]]} /></> : null}
        {step === 2 ? <><p className="-mt-2 text-soft">Used to draft quotes and price extra work. These are typical starting numbers, not market prices, so put in your own.</p><RateFields value={rates} onChange={setRates} metric={b.units === "metric"} short /></> : null}
        {step === 3 ? <>
          <div className="flex flex-wrap items-center gap-4">{logo ? <img src={`/api/files/${logo}`} alt="Your logo" className="h-14 max-w-40 rounded bg-white object-contain p-1" /> : null}<UploadButton fields={{ category: "logo" }} accept="image/png,image/jpeg" multiple={false} onDone={([f]) => setLogo(f.id)}>{logo ? "Change your logo" : "Add your logo"}</UploadButton><span className="text-sm text-muted">Optional. PNG or JPEG.</span></div>
          <ColourPicker value={b.brandColor} onChange={(brandColor) => set({ brandColor })} />
          <div className="grid grid-cols-2 gap-5"><TextField label="Days to pay an invoice" inputMode="numeric" value={days} onChange={setDays} /><TextField label="Deposit, % of the quote" inputMode="decimal" value={dep} onChange={setDep} /></div>
          <Area label="Quote terms" rows={4} value={terms.quoteTerms} onChange={(quoteTerms) => setTerms({ ...terms, quoteTerms })} hint="A starting point, not legal advice. Have a lawyer check your terms, because rules for home contracts differ by province." /><Area label="Payment terms" rows={2} value={terms.paymentTerms} onChange={(paymentTerms) => setTerms({ ...terms, paymentTerms })} /></> : null}
        <div className="mt-2 flex justify-between gap-3">{step ? <button type="button" className="btn btn-quiet" onClick={() => setStep(step - 1)}>Back</button> : <span />}<button className="btn btn-lime" disabled={busy}>{step < 3 ? "Continue" : busy ? "Saving..." : "Finish setup"}</button></div>
      </form>
    </div>
  );
}
