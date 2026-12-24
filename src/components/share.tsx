"use client";
import { Mail, MessageSquare } from "lucide-react";
import { makeLink, revokeLink, snooze } from "@/app/app/actions";
import { useState } from "react";
import { Confirm, Copy, Sheet, useAct } from "./ui";

export type Recipient = { jobId: string; customer: string; phone: string | null; email: string | null };

/** The contractor sends the message from their own phone or email. ScopeLock only writes it. */
export function SendMessage({ to, subject, body: initial, link, onSent }: { to: Recipient; subject: string; body: string; link: string; onSent?: () => void }) {
  const [body, setBody] = useState(initial.replaceAll("{link}", link));
  return (
    <div className="grid gap-4">
      <label><span className="mb-1.5 block text-sm font-medium text-soft">Message to {to.customer}</span><textarea className="field" rows={9} value={body} onChange={(e) => setBody(e.target.value)} /></label>
      <div className="flex flex-wrap gap-2">
        <a className="btn btn-lime" href={`sms:${(to.phone ?? "").replace(/[^\d+]/g, "")}?&body=${encodeURIComponent(body)}`} onClick={onSent}><MessageSquare size={17} aria-hidden />Text it</a>
        <a className="btn btn-line" href={`mailto:${encodeURIComponent(to.email ?? "")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`} onClick={onSent}><Mail size={17} aria-hidden />Email it</a>
        <Copy text={body} label="Copy message" className="btn btn-line" done="Message copied. Paste it wherever you talk to them." />
      </div>
      <p className="text-sm text-muted">This opens your own messages or email app, with the text filled in. ScopeLock hasn&apos;t sent anything.</p>
    </div>
  );
}

export function Remind({ to, subject, body, alertKey }: { to: Recipient; subject: string; body: string; alertKey?: string }) {
  const [link, setLink] = useState<string | null>(null), { run, busy } = useAct();
  return (
    <>
      <button className="btn btn-line btn-sm" disabled={busy} onClick={async () => { const url = await run(() => makeLink({ id: to.jobId }), { stay: true }); if (url) setLink(url); }}>Write a reminder</button>
      <Sheet open={link !== null} onClose={() => setLink(null)} title="Remind your customer">{link ? <SendMessage to={to} subject={subject} body={body} link={link} onSent={() => { if (alertKey) void run(() => snooze({ key: alertKey, days: 3 })); }} /> : null}</Sheet>
    </>
  );
}

export function LinkBox({ to, url, expires, viewed, subject, body }: { to: Recipient; url: string | null; expires: string | null; viewed: string | null; subject: string; body: string }) {
  const { run, busy } = useAct(), [open, setOpen] = useState(false);
  if (!url) return <div><p className="text-soft">There&apos;s no working customer link for this job.</p><button className="btn btn-line btn-sm mt-3" disabled={busy} onClick={() => run(() => makeLink({ id: to.jobId }), { done: "New link ready" })}>Make a link</button></div>;
  return (
    <div>
      <p className="text-sm text-soft">Opens {to.customer}&apos;s private page for this job, with no account needed. {viewed ? `Last opened ${viewed}.` : "Not opened yet."} Works until {expires}.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn btn-lime btn-sm" onClick={() => setOpen(true)}>Send the link</button><Copy text={url} label="Copy link" done="Link copied" /><a className="btn btn-quiet btn-sm" href={url} target="_blank" rel="noreferrer">See their view</a>
        <Confirm label="Switch off" className="btn btn-quiet btn-sm" title="Switch off this link?" confirm="Switch it off" tone="red" body={`${to.customer} won't be able to open the job page with the link they have. You can make a new one afterwards.`} onConfirm={() => run(() => revokeLink({ id: to.jobId }), { done: "Link switched off" })} />
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title="Send the link"><SendMessage to={to} subject={subject} body={body} link={url} /></Sheet>
    </div>
  );
}
