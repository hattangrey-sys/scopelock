import type { Metadata } from "next";
import { claudeConfigured } from "@/lib/ai/claude";
import { emailConfigured } from "@/lib/email";

export const metadata: Metadata = { title: "Privacy" };
export default function Privacy() {
  const claude = claudeConfigured(), email = emailConfigured();
  const S = ({ t, children }: { t: string; children: React.ReactNode }) => <section className="mt-10"><h2 className="text-[1.2rem]">{t}</h2><div className="mt-3 grid gap-3 text-soft">{children}</div></section>;
  return (
    <article className="mx-auto max-w-2xl px-5 pt-10 pb-20 text-[1.02rem]">
      <h1 className="text-[2.2rem]">How your information is handled</h1>
      <p className="mt-4 text-soft">This describes what the software does. It isn&apos;t a legal privacy policy. Whoever runs this copy of ScopeLock needs to add their name, contact details and hosting location, and have a lawyer review it, before taking on real customers.</p>
      <S t="What's stored"><p>Your name, email and a scrambled form of your password. Your business details. What you enter about customers and jobs: contact details, addresses, quotes, requests, costs, payments, notes, photos and documents. We store that a payment happened, never card or bank numbers.</p><p>When a customer answers a document, we record their name, the time, the exact version and wording, their internet address and their browser. That&apos;s what makes the record useful to both sides.</p></S>
      <S t="Who can see it"><p>You see your own business and nobody else&apos;s. The database itself enforces this, not only the screens.</p><p>A customer&apos;s link opens one job. It shows what you sent, updates you posted and files you chose to share. It never shows your costs, private notes or other customers. Links stop after 90 days, and you can switch one off any time. Anyone holding a working link can open it.</p><p>Whoever runs the server can technically reach its database and backups.</p></S>
      <S t="Who else it goes to">
        {claude ? <p><b className="text-ink">Anthropic.</b> When you check a request, draft a quote or ask the assistant something, that text and the job details needed to answer go to Anthropic&apos;s Claude. This includes photos and PDFs you attach to a draft. The model used here needs Anthropic to keep requests for up to 30 days. Anthropic&apos;s servers may be outside Canada.</p> : <p><b className="text-ink">No AI company, on this server.</b> Claude isn&apos;t connected, so requests are checked by code that runs here. If the operator connects it, the text of requests, quotes and questions would go to Anthropic, which may keep it for up to 30 days, and this page would say so.</p>}
        {email ? <p><b className="text-ink">Resend.</b> Delivers password reset emails, so it receives your address.</p> : null}
        <p><b className="text-ink">Your browser&apos;s maker, if you use Speak.</b> Turning speech into text is done by your browser, and some send the sound to Google or Apple to do it.</p><p>There are no ads and no trackers. We set two cookies: one keeps you logged in, and one remembers the sunlight screen.</p></S>
      <S t="Taking it with you, or deleting it"><p>Download everything from Settings, any time. Deleting your account removes your records and photos from the live database straight away. Copies in backups last until those backups expire, which depends on the operator.</p><p>If you&apos;re a customer of a contractor who uses ScopeLock, ask them to see, correct or delete what they hold about you. It&apos;s their record, and they decide.</p></S>
      <S t="The law"><p>Canadian businesses may have duties under PIPEDA or a provincial law such as Quebec&apos;s Law 25. ScopeLock gives you tools that help, including access limits, export and deletion. Using it doesn&apos;t make you compliant by itself, and we don&apos;t claim any certification.</p></S>
    </article>
  );
}
