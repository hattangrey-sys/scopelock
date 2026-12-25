"use client";
import { useState } from "react";
import { changePassword, deleteAccount, makeRecoveryCodes, saveSettings, saveWorker, signOutOthers } from "@/app/app/actions";
import { ColourPicker, RateFields, TaxEditor } from "@/components/business-fields";
import { Area, Choice, Confirm, Copy, MoneyField, Sheet, TextField, Toggle, useAct } from "@/components/ui";
import { UploadButton } from "@/components/upload";
import { CA_REGIONS, COUNTRIES, REGION_TIMEZONES, type AutomationSettings, type RateSettings, type TaxLine, type TermsSettings } from "@/lib/settings";

const clamp = (s: string, lo: number, hi: number, round = true) => { const n = Number(s) || 0; return Math.min(hi, Math.max(lo, round ? Math.round(n) : n)); };
const Save = ({ busy }: { busy: boolean }) => <div><button className="btn btn-lime" disabled={busy}>{busy ? "Saving..." : "Save"}</button></div>;
const useSave = () => { const { run, busy } = useAct(); return { busy, save: (d: Parameters<typeof saveSettings>[0]) => run(() => saveSettings(d), { done: "Saved" }) }; };

type Biz = { name: string; email: string; phone: string; address: string; city: string; region: string; postalCode: string; country: string; timezone: string; units: "imperial" | "metric"; taxNumber: string; brandColor: string; logoFileId: string | null };
export function BusinessForm({ initial }: { initial: Biz }) {
  const [b, setB] = useState(initial), { save, busy } = useSave(), set = (p: Partial<Biz>) => setB((x) => ({ ...x, ...p }));
  const zones = [...new Set([b.timezone, ...Object.values(REGION_TIMEZONES), ...Object.values(COUNTRIES).map((c) => c.timezone), "America/Chicago", "America/Denver", "America/Los_Angeles", "Australia/Brisbane", "Australia/Perth"])];
  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); void save({ business: b }); }}>
      <div className="flex flex-wrap items-center gap-4">{b.logoFileId ? <img src={`/api/files/${b.logoFileId}`} alt="Your logo" className="h-14 max-w-40 rounded bg-white object-contain p-1" /> : null}<UploadButton fields={{ category: "logo" }} accept="image/png,image/jpeg" multiple={false} onDone={([f]) => set({ logoFileId: f.id })}>{b.logoFileId ? "Change the logo" : "Add your logo"}</UploadButton>{b.logoFileId ? <button type="button" className="btn btn-quiet" onClick={() => set({ logoFileId: null })}>Remove it</button> : null}</div>
      <TextField label="Business name" required value={b.name} onChange={(name) => set({ name })} />
      <div className="grid gap-5 sm:grid-cols-2"><TextField label="Phone" type="tel" value={b.phone} onChange={(phone) => set({ phone })} /><TextField label="Email for customers" type="email" value={b.email} onChange={(email) => set({ email })} /></div>
      <TextField label="Address" value={b.address} onChange={(address) => set({ address })} /><div className="grid grid-cols-2 gap-5"><TextField label="City" value={b.city} onChange={(city) => set({ city })} /><TextField label="Postal code" value={b.postalCode} onChange={(postalCode) => set({ postalCode })} /></div>
      <div className="grid gap-5 sm:grid-cols-2"><Choice label="Country" value={b.country} onChange={(country) => set({ country, region: "", timezone: COUNTRIES[country].timezone, units: COUNTRIES[country].units as "metric" })} options={Object.entries(COUNTRIES).map(([k, c]) => [k, c.name])} hint={`Money shows in ${COUNTRIES[b.country].currency}. Changing this doesn't convert old prices.`} />
        {b.country === "CA" ? <Choice label="Province or territory" value={b.region} onChange={(region) => set({ region, timezone: REGION_TIMEZONES[region] ?? b.timezone })} options={[["", "Choose one"], ...Object.entries(CA_REGIONS).map(([k, x]) => [k, x.name] as [string, string])]} hint="Your tax rates don't change by themselves. Check them under Rates and tax." /> : <TextField label="State or region" value={b.region} onChange={(region) => set({ region })} />}
        <Choice label="Time zone" value={b.timezone} onChange={(timezone) => set({ timezone })} options={zones.map((z) => [z, z.replaceAll("_", " ").replace("/", ", ")])} /><Choice label="Measurements" value={b.units} onChange={(u) => set({ units: u as "metric" })} options={[["imperial", "Square feet and gallons"], ["metric", "Square metres and litres"]]} /></div>
      <TextField label="Tax registration number" value={b.taxNumber} onChange={(taxNumber) => set({ taxNumber })} hint="Printed on quotes and invoices." /><ColourPicker value={b.brandColor} onChange={(brandColor) => set({ brandColor })} /><Save busy={busy} />
    </form>);
}
export function RatesForm({ rates: r0, taxes: t0, metric }: { rates: RateSettings; taxes: TaxLine[]; metric: boolean }) {
  const [rates, setRates] = useState(r0), [taxes, setTaxes] = useState(t0), { save, busy } = useSave();
  return (
    <form className="grid gap-9" onSubmit={(e) => { e.preventDefault(); void save({ rates, taxes }); }}>
      <section><h2>Your rates</h2><p className="mt-1.5 mb-5 text-soft">Used to draft quotes and price extra work. They&apos;re your numbers, not market prices. Documents you&apos;ve already made keep theirs.</p><RateFields value={rates} onChange={setRates} metric={metric} /></section>
      <section><h2>Tax you charge</h2><p className="mt-1.5 mb-5 text-soft">Added to new quotes. You can change it on any document. Rules differ by province and by job, so check with your accountant.</p><TaxEditor value={taxes} onChange={setTaxes} /></section><Save busy={busy} />
    </form>);
}
export function TermsForm({ initial }: { initial: TermsSettings }) {
  const [t, setT] = useState(initial), [n, setN] = useState({ pay: String(initial.paymentDays), valid: String(initial.quoteValidDays), dep: String(initial.depositPct) }), { save, busy } = useSave();
  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); void save({ terms: { ...t, paymentDays: clamp(n.pay, 0, 180), quoteValidDays: clamp(n.valid, 1, 365), depositPct: clamp(n.dep, 0, 100, false) } }); }}>
      <p className="rounded-lg border border-amber/50 bg-amber-wash px-4 py-3 text-sm">These are starting points, not legal advice. Home renovation contracts have their own rules in many provinces, including cooling-off periods and wording that has to be there. Have a lawyer read yours once.</p>
      <div className="grid grid-cols-2 gap-5 sm:grid-cols-3"><TextField label="Quote is good for, days" inputMode="numeric" value={n.valid} onChange={(valid) => setN({ ...n, valid })} /><TextField label="Deposit, %" inputMode="decimal" value={n.dep} onChange={(dep) => setN({ ...n, dep })} /><TextField label="Days to pay an invoice" inputMode="numeric" value={n.pay} onChange={(pay) => setN({ ...n, pay })} /></div>
      <Area label="Quote terms" rows={5} value={t.quoteTerms} onChange={(quoteTerms) => setT({ ...t, quoteTerms })} /><Area label="Payment terms" rows={3} value={t.paymentTerms} onChange={(paymentTerms) => setT({ ...t, paymentTerms })} />
      <Area label="What customers agree to when they approve" rows={3} required minLength={10} value={t.approvalStatement} onChange={(approvalStatement) => setT({ ...t, approvalStatement })} hint="Shown beside the checkbox, and saved word for word with each approval. An online approval is good evidence, but whether it's binding depends on where you work and what was agreed." /><Save busy={busy} />
    </form>);
}
export function RemindersForm({ initial }: { initial: AutomationSettings }) {
  const [a, setA] = useState(initial), [n, setN] = useState({ q: String(initial.quoteFollowUpDays), c: String(initial.approvalReminderDays), w: String(initial.costWarnPct), s: String(initial.startReminderDays) }), { save, busy } = useSave();
  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); void save({ automation: { ...a, quoteFollowUpDays: clamp(n.q, 0, 60), approvalReminderDays: clamp(n.c, 0, 60), costWarnPct: clamp(n.w, 0, 300), startReminderDays: clamp(n.s, 0, 30) } }); }}>
      <p className="text-soft">These appear under “Needs you” on Today, with a message ready to go. ScopeLock never contacts a customer by itself: you read it, then send it from your own phone or email.</p>
      <div className="grid gap-5 sm:grid-cols-2"><TextField label="Follow up on a quote after, days" inputMode="numeric" value={n.q} onChange={(q) => setN({ ...n, q })} hint="0 turns it off." /><TextField label="Remind about a change order after, days" inputMode="numeric" value={n.c} onChange={(c) => setN({ ...n, c })} hint="0 turns it off." /><TextField label="Warn when costs reach, % of plan" inputMode="numeric" value={n.w} onChange={(w) => setN({ ...n, w })} hint="0 turns it off." /><TextField label="Before a job starts, days" inputMode="numeric" value={n.s} onChange={(s) => setN({ ...n, s })} hint="With a message to confirm it. 0 turns it off." /></div>
      <div className="rows border-y"><Toggle label="Overdue invoices" detail="As soon as the due date passes." on={a.overdueReminders} onChange={(overdueReminders) => setA({ ...a, overdueReminders })} /><Toggle label="Requests you haven't decided on" detail="So extra work isn't started by accident." on={a.requestAlerts} onChange={(requestAlerts) => setA({ ...a, requestAlerts })} /><Toggle label="Missing before and after photos" detail="When a job starts or finishes without them." on={a.missingPhotos} onChange={(missingPhotos) => setA({ ...a, missingPhotos })} /><Toggle label="Loose ends" detail="Jobs with no date, jobs past their end date, finished jobs with no costs, and invoices you haven't sent." on={a.looseEnds} onChange={(looseEnds) => setA({ ...a, looseEnds })} /></div><Save busy={busy} />
    </form>);
}
type W = { id: string | null; name: string; phone: string; costRateCents: number; active: boolean };
export function Crew({ workers }: { workers: W[] }) {
  const [edit, setEdit] = useState<W | null>(null), { run, busy } = useAct();
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4"><p className="max-w-md text-soft">People you can book on the calendar. They don&apos;t get a login, and customers don&apos;t see them.</p><button className="btn btn-lime" onClick={() => setEdit({ id: null, name: "", phone: "", costRateCents: 0, active: true })}>Add someone</button></div>
      {workers.length ? <div className="rows border-y">{workers.map((w) => <button key={w.id} onClick={() => setEdit(w)} className="flex w-full items-center justify-between gap-4 py-3.5 text-left hover:bg-raised/50"><span><span className="block font-medium">{w.name}</span><span className="text-sm text-muted">{[w.phone, w.costRateCents ? `costs you $${(w.costRateCents / 100).toFixed(2)} an hour` : null].filter(Boolean).join(", ") || "No details"}</span></span><span className="text-sm text-muted">{w.active ? "Edit" : "Not active"}</span></button>)}</div> : <p className="rounded-xl border border-dashed border-line-strong px-6 py-9 text-center text-muted">It&apos;s just you so far.</p>}
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Edit crew member" : "Add someone"}>{edit ? <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (await run(() => saveWorker(edit), { done: "Saved" })) setEdit(null); }}>
        <TextField label="Name" required value={edit.name} onChange={(name) => setEdit({ ...edit, name })} /><TextField label="Phone" type="tel" value={edit.phone} onChange={(phone) => setEdit({ ...edit, phone })} /><MoneyField label="An hour costs you" cents={edit.costRateCents} onChange={(c) => setEdit({ ...edit, costRateCents: Math.max(0, c) })} hint="Used when you record their hours on a job. Leave it empty to use your usual cost." />
        {edit.id ? <Toggle label="Works with you now" detail="Turn off to hide them from new bookings." on={edit.active} onChange={(active) => setEdit({ ...edit, active })} /> : null}<button className="btn btn-lime" disabled={busy}>Save</button></form> : null}</Sheet>
    </div>);
}
export function Login({ demo, devices, codes }: { demo: boolean; devices: number; codes: number }) {
  const [p, setP] = useState({ current: "", next: "" }), [pw, setPw] = useState(""), [made, setMade] = useState<string[] | null>(null), { run, busy } = useAct();
  if (demo) return <p className="text-soft">The demo has no password. In your own account, this is where you change it, make recovery codes and sign out other devices.</p>;
  return (
    <div className="grid gap-10">
      <section><h2>Recovery codes</h2><p className="mt-1.5 text-soft">If you forget your password, one of these gets you back in without email. Each works once. {codes ? `You have ${codes} left.` : "You don't have any yet."}</p>
        {made ? <div className="mt-4 rounded-xl border border-lime-text/50 bg-lime-wash p-5"><p className="font-semibold">Save these now. They won&apos;t be shown again.</p><ul className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1.5 font-mono text-[1.02rem] sm:grid-cols-2" aria-label="Recovery codes">{made.map((c) => <li key={c}>{c}</li>)}</ul><div className="mt-4 flex flex-wrap gap-2"><Copy text={made.join("\n")} label="Copy them" /><button type="button" className="btn btn-quiet btn-sm" onClick={() => setMade(null)}>I&apos;ve saved them</button></div></div>
          : <form className="mt-4 flex max-w-md flex-wrap items-end gap-3" onSubmit={async (e) => { e.preventDefault(); const r = await run(() => makeRecoveryCodes({ password: pw })); if (r) { setMade(r); setPw(""); } }}><TextField className="min-w-52 flex-1" label="Your password" type="password" autoComplete="current-password" required value={pw} onChange={setPw} /><button className="btn btn-line" disabled={busy}>{codes ? "Replace my codes" : "Make recovery codes"}</button></form>}</section>
      <section><h2>Change your password</h2><p className="mt-1.5 mb-4 text-soft">Every other device is signed out.</p>
        <form className="grid max-w-md gap-4" onSubmit={async (e) => { e.preventDefault(); if ((await run(() => changePassword(p), { done: "Password changed" })) !== undefined) setP({ current: "", next: "" }); }}><TextField label="Current password" type="password" autoComplete="current-password" required value={p.current} onChange={(current) => setP({ ...p, current })} /><TextField label="New password" type="password" autoComplete="new-password" minLength={10} required value={p.next} onChange={(next) => setP({ ...p, next })} hint="At least 10 characters." /><div><button className="btn btn-lime" disabled={busy}>Change it</button></div></form></section>
      <section><h2>Other devices</h2><p className="mt-1.5 text-soft">{devices > 1 ? `You're logged in on ${devices} browsers, counting this one.` : "You're only logged in here."}</p>{devices > 1 ? <button className="btn btn-line mt-4" disabled={busy} onClick={() => run(() => signOutOthers({}), { done: "Signed out everywhere else" })}>Sign out the others</button> : null}</section>
    </div>);
}
export function CloseAccount({ name, demo }: { name: string; demo: boolean }) {
  const [password, setPassword] = useState(""), [confirm, setConfirm] = useState(""), { run } = useAct();
  if (demo) return <section><h2>Delete the account</h2><p className="mt-1.5 text-soft">This is a demo. It&apos;s deleted by itself after 24 hours.</p></section>;
  return (
    <section><h2>Delete the account</h2><p className="mt-1.5 mb-4 text-soft">Removes every customer, job, document, photo and approval straight away, and switches off every customer link. It can&apos;t be undone, so download your data and any job records first. You may need to keep invoices for tax.</p>
      <Confirm label="Delete my account" className="btn btn-line text-red-text!" title="Delete everything?" body={<>Every record belonging to {name} will be gone for good.</>} confirm="Delete it all" tone="red" onConfirm={() => run(() => deleteAccount({ password, confirm }), { to: "/" })}>
        <div className="mt-5 grid gap-4"><TextField label={`Type “${name}” to confirm`} value={confirm} onChange={setConfirm} /><TextField label="Your password" type="password" autoComplete="current-password" value={password} onChange={setPassword} /></div></Confirm></section>);
}
