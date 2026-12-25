import type { Metadata } from "next";
import { TabBar } from "@/components/tab-bar";
import Link from "next/link";
import { PageHead } from "@/components/bits";
import { schema } from "@/db";
import { claudeConfigured, claudeModel } from "@/lib/ai/claude";
import { read } from "@/lib/ctx";
import { emailConfigured } from "@/lib/email";
import { engineStats } from "@/services/records";
import { loginSummary } from "@/lib/auth";
import { BusinessForm, CloseAccount, Crew, Login, RatesForm, RemindersForm, TermsForm } from "./forms";

export const metadata: Metadata = { title: "Settings" };
const TABS = [["business", "Business"], ["prices", "Rates and tax"], ["documents", "Documents"], ["reminders", "Reminders"], ["crew", "Crew"], ["login", "Login"], ["connections", "Connections"], ["data", "Your data"]] as const;

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const want = (await searchParams).tab, tab = TABS.some(([t]) => t === want) ? want! : "business";
  const { b, workers, ai, user } = await read(async (c, s) => ({ b: c.business, user: s.user.id, workers: await c.tx.select().from(schema.workers).orderBy(schema.workers.name), ai: await engineStats(c) }));
  const claude = claudeConfigured(), login = tab === "login" ? await loginSummary(user) : null;
  const links: [string, boolean, string, string][] = [
    ["Claude, by Anthropic", claude, claude ? `Reads requests, drafts quotes and answers questions, using ${claudeModel()}. ${ai.n ? `Used ${ai.n} times in 30 days${ai.failed ? `, and ${ai.failed} fell back to the built-in checker` : ""}.` : "Not used yet."}` : "The built-in checker does this work instead, and handles common painting requests. Connecting Claude adds photo and PDF reading and copes better with unusual wording.", "Needs an Anthropic API key on the server (ANTHROPIC_API_KEY)."],
    ["Email, by Resend", emailConfigured(), emailConfigured() ? "Sends password reset links. Messages to customers always go from your own phone or email." : "Password resets by email don't work until this is set up, so make recovery codes under Login. Messages to customers always go from your own phone or email.", "Needs RESEND_API_KEY and EMAIL_FROM on the server."],
    ["Supplier price feeds", false, "Not built. Prices in your price book are ones you type or import from a supplier's list, with the date you got them.", "Would need an agreement with each supplier."],
    ["Card payments", false, "Not built yet. Record e-transfers, cheques and cash yourself. ScopeLock never sees card numbers.", "Would use Stripe."],
    ["QuickBooks", false, "Not built yet. You can download your invoices as a spreadsheet from Insights.", "Would need an Intuit developer app."],
    ["Google or Outlook calendar", false, "Not built yet. Bookings stay in ScopeLock.", "Would need Google and Microsoft apps."],
  ];
  return (
    <div className="mx-auto max-w-3xl">
      <PageHead title="Settings" />
      <TabBar current={tab} aria-label="Settings" className="no-bar -mx-4 mb-8 flex overflow-x-auto border-b px-4 sm:mx-0 sm:px-0">{TABS.map(([t, l]) => <Link key={t} href={`/app/settings${t === "business" ? "" : `?tab=${t}`}`} aria-current={tab === t ? "page" : undefined} className={`-mb-px flex min-h-11 items-center border-b-2 px-3 font-medium whitespace-nowrap ${tab === t ? "border-lime-text text-ink" : "border-transparent text-muted hover:text-ink"}`}>{l}</Link>)}</TabBar>
      {tab === "business" ? <BusinessForm initial={{ name: b.name, email: b.email ?? "", phone: b.phone ?? "", address: b.address ?? "", city: b.city ?? "", region: b.region ?? "", postalCode: b.postalCode ?? "", country: b.country, timezone: b.timezone, units: b.units as "metric", taxNumber: b.taxNumber ?? "", brandColor: b.brandColor, logoFileId: b.logoFileId }} />
        : tab === "prices" ? <RatesForm rates={b.rates} taxes={b.taxes} metric={b.units === "metric"} />
        : tab === "documents" ? <TermsForm initial={b.terms} />
        : tab === "reminders" ? <RemindersForm initial={b.automation} />
        : tab === "crew" ? <Crew workers={workers.map((w) => ({ id: w.id, name: w.name, phone: w.phone ?? "", costRateCents: w.costRateCents, active: w.active }))} />
        : login ? <Login demo={b.isDemo} {...login} />
        : tab === "connections" ? <div className="rows border-y">{links.map(([name, on, text, need]) => <div key={name} className="py-4"><div className="flex items-center justify-between gap-4"><h2>{name}</h2><span className={`rounded-md border px-2 py-0.5 text-[0.78rem] font-medium whitespace-nowrap ${on ? "border-lime-text/40 text-lime-text" : "border-line-strong text-muted"}`}>{on ? "Connected" : "Not connected"}</span></div><p className="mt-1.5 text-soft">{text}</p>{on ? null : <p className="mt-1 text-sm text-muted">{need}</p>}</div>)}</div>
        : <div className="grid gap-10">
            <section><h2>Take a copy</h2><p className="mt-1.5 text-soft">Everything you&apos;ve entered, as spreadsheets and one JSON file. Photos and documents come with each job&apos;s own record, from its Proof tab.</p><a href="/api/export" className="btn btn-line mt-4">Download my data</a></section>
            <section><h2>How it&apos;s kept</h2><p className="mt-1.5 text-soft">See <Link href="/privacy" className="link">what&apos;s stored, where it goes and who can see it</Link>. You&apos;re responsible for telling your own customers how you use their information.</p></section>
            <CloseAccount name={b.name} demo={b.isDemo} />
          </div>}
    </div>
  );
}
