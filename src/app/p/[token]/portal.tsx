"use client";
import { Check, Download, Paperclip } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Paper } from "@/components/paper";
import { Area, Sheet, TextField, useAct, useToast } from "@/components/ui";
import { UploadButton } from "@/components/upload";
import { money } from "@/lib/format";
import { computeTotals } from "@/lib/money";
import type { DocumentSnapshot } from "@/lib/snapshot";
import { answer, seen, sendComment } from "./actions";

export function Document({ token, versionId, docId, d, status, expired, changeAsked, paid, logo, pdf, customerName, businessName, approval, more }: {
  token: string; versionId: string; docId: string; d: DocumentSnapshot; status: string; expired: boolean; changeAsked: boolean; paid: { paidCents: number; dueCents: number } | null; logo: string | null; pdf: string; customerName: string; businessName: string; more: boolean;
  approval: { action: string; name: string; at: string; when: string; comment: string | null } | null;
}) {
  const { run, busy } = useAct(), told = useRef(false);
  const [picked, setPicked] = useState<string[]>([]), [name, setName] = useState(""), [agreed, setAgreed] = useState(false), [comment, setComment] = useState(""), [declining, setDeclining] = useState(false);
  useEffect(() => { if (!told.current) { told.current = true; void seen({ token, versionIds: [versionId] }); } }, [token, versionId]);
  const can = status === "sent" && !expired && d.type !== "invoice", options = d.lines.some((l) => l.optional);
  const totals = computeTotals(d.lines.map((l) => ({ ...l, costCents: 0, selected: !l.optional || picked.includes(l.id) })), d.discountCents, d.taxLines), total = can && options ? totals.totalCents : d.totalCents;
  const fresh = approval ? Date.now() - Date.parse(approval.at) < 60_000 : false;
  const send = (action: "approved" | "declined") => run(() => answer({ token, docType: d.type as "quote", docId, versionId, action, name, agreed, comment, optionIds: action === "approved" ? picked : [] }));
  const what = d.type === "quote" ? "quote" : "change";
  return (
    <div>
      {approval && status !== "sent" && status !== "draft" ? <div role="status" className={`mb-5 rounded-xl border px-5 py-4 ${approval.action === "approved" ? "border-lime-text/50 bg-lime-wash" : "border-line-strong bg-panel"}`}>
        <h2 className="flex items-center gap-2">{approval.action === "approved" ? <Check size={20} className="text-lime-text" aria-hidden /> : null}{approval.action === "approved" ? "Approved" : "Declined"} by {approval.name}</h2>
        <p className="mt-1 text-soft">{d.number} version {d.version}, {approval.when.replace(/\.$/, "")}. {approval.action === "approved" ? `Keep a copy for your records. ${businessName} can see your answer.` : `${businessName} can see your answer.`}</p>{approval.comment ? <p className="mt-1">“{approval.comment}”</p> : null}
        {fresh && more ? <p className="mt-2 text-sm font-medium">There&apos;s another document waiting for you above.</p> : null}</div> : null}
      {status === "draft" ? <p className="mb-5 rounded-xl border border-line-strong bg-panel px-5 py-4">{businessName} is updating this {what}. You&apos;ll be able to answer once the new version is sent.</p> : null}
      {expired ? <p className="mb-5 rounded-xl border border-amber bg-amber-wash px-5 py-4">This quote has expired, so it can&apos;t be approved. Ask {businessName} for an updated one.</p> : null}
      {can && changeAsked ? <p role="status" className="mb-5 rounded-xl border border-amber bg-amber-wash px-5 py-4">You asked for a change. {businessName} can send you a new version or write back here. You can still approve this one as it is.</p> : null}
      {can ? <p className="mb-5 text-soft">Please read it, then answer at the bottom. Nothing is agreed until you approve it.</p> : null}
      <div className={fresh && approval?.action === "approved" ? "snap" : undefined}><Paper d={d} logoUrl={logo} approved={status === "approved"} paid={paid} pick={can && options ? { ids: picked, toggle: (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])), totals } : undefined} /></div>
      <div className="mt-4"><a className="btn btn-line" href={pdf}><Download size={17} aria-hidden />Download the PDF</a></div>
      {can ? <section aria-label="Your answer" className="panel mt-7 p-5 sm:p-7">
        <h2 className="text-[1.25rem]!">Your answer</h2>
        <form className="mt-4 grid gap-4" onSubmit={(e) => { e.preventDefault(); void send("approved"); }}>
          <label className="flex cursor-pointer items-start gap-3"><input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[#4f6d00]" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /><span>{d.approvalStatement}</span></label>
          <TextField label="Type your full name" autoComplete="name" value={name} onChange={setName} placeholder={customerName} /><TextField label="Comment, if you have one" value={comment} onChange={setComment} />
          <div className="flex flex-wrap gap-3"><button className="btn btn-lime min-h-13 flex-1 px-6 text-base" disabled={busy || !agreed || !name.trim()}>{busy ? "Sending..." : d.type === "quote" ? `Approve ${money(total, d)}` : total < 0 ? `Approve a ${money(-total, d)} credit` : `Approve ${money(total, d)} more`}</button><button type="button" className="btn btn-line min-h-13" disabled={busy} onClick={() => setDeclining(true)}>Decline</button></div>
          <p className="text-sm text-muted">Your name, the time, this version and your internet address are recorded with your answer.</p>
        </form></section> : null}
      <Sheet open={declining} onClose={() => setDeclining(false)} title={`Decline this ${what}?`}><form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (await send("declined")) setDeclining(false); }}><p className="text-soft">{d.type === "quote" ? `Nothing goes ahead. ${businessName} can send you a revised quote.` : "The extra work doesn't go ahead, and the original agreement stays as it is."}</p><TextField label="Type your full name" value={name} onChange={setName} /><Area label="Why? It helps them send you something better." value={comment} onChange={setComment} /><button className="btn btn-red" disabled={busy || !name.trim()}>Decline</button></form></Sheet>
    </div>
  );
}

export function Ask({ token, versionId, customerName, number }: { token: string; versionId: string; customerName: string; /** The document waiting for an answer, if one is open. */ number: string | null }) {
  const [change, setChange] = useState(false), [text, setText] = useState(""), [name, setName] = useState(customerName), { run, busy } = useAct();
  return <form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); if ((await run(() => sendComment({ token, versionId, name, text, change: change && !!number }), { done: change ? "Sent. They'll see that you want a change." : "Sent" })) !== undefined) { setText(""); setChange(false); } }}><Area label="Your message" value={text} onChange={setText} />{number ? <label className="flex cursor-pointer items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[#4f6d00]" checked={change} onChange={(e) => setChange(e.target.checked)} /><span>I&apos;d like {number} changed before I approve it</span></label> : null}{text ? <TextField label="Your name" value={name} onChange={setName} /> : null}<button className="btn btn-line justify-self-start" disabled={busy || !text.trim()}>Send the message</button></form>;
}
export function SendFile({ token }: { token: string }) {
  const router = useRouter(), toast = useToast();
  return <UploadButton fields={{}} url={`/p/${token}/upload`} onDone={() => { toast("Sent"); router.refresh(); }}><Paperclip size={16} aria-hidden />Choose a file</UploadButton>;
}
