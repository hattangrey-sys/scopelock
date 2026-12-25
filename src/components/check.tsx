"use client";
import { ScanSearch } from "lucide-react";
import { useState } from "react";
import { checkRequest } from "@/app/app/actions";
import { Dictate } from "./upload";
import { Area, Choice, cx, useAct } from "./ui";

export type JobPick = { id: string; name: string; customer: string };

/** The two-tap job of the whole product: paste what they said, see whether it was agreed. */
export function CheckForm({ jobs, jobId: fixed, locale, written }: { jobs: JobPick[]; jobId?: string; locale: string; /** A message the customer left on their page. */ written?: string }) {
  const [jobId, setJob] = useState(fixed ?? jobs[0]?.id ?? ""), [message, setMessage] = useState(written ?? ""), [channel, setChannel] = useState(written ? "portal" : "text");
  const { run, busy } = useAct();
  return (
    <form className="grid gap-5" onSubmit={async (e) => {
      e.preventDefault();
      const r = await run(() => checkRequest({ jobId, channel: channel as "text", message }), { to: (d) => `/app/jobs/${jobId}?tab=requests&new=${d.id}#r-${d.id}` });
      if (r) setMessage("");
    }}>
      {fixed ? null : <fieldset><legend className="mb-2 text-sm font-medium text-soft">Which job?</legend>
        <div className="grid gap-2 sm:grid-cols-2">{jobs.map((j) => (
          <label key={j.id} className={cx("flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border px-4 py-2.5", jobId === j.id ? "border-lime-text bg-lime-wash" : "border-line-strong hover:bg-raised")}>
            <input type="radio" name="job" className="size-4 accent-[var(--lime-text)]" checked={jobId === j.id} onChange={() => setJob(j.id)} /><span className="min-w-0"><span className="block truncate font-semibold">{j.name}</span><span className="block truncate text-sm text-muted">{j.customer}</span></span></label>))}</div></fieldset>}
      <div className="relative"><Area label="What did they ask for?" rows={5} value={message} onChange={setMessage} placeholder="Can you also paint the hallway and repair the large hole near the entrance?" hint="Paste the text or email, or say it in your own words. It's kept with the job, exactly as entered." />
        <div className="absolute -top-4 right-0"><Dictate locale={locale} onText={(t) => setMessage((m) => (m ? `${m} ${t}` : t))} /></div></div>
      <div className="flex flex-wrap items-end gap-3">
        <Choice label="How did they ask?" className="w-44" value={channel} onChange={setChannel} options={[...(written ? [["portal", "On their page"] as [string, string]] : []), ["text", "Text message"], ["email", "Email"], ["call", "Phone call"], ["in_person", "In person"]]} />
        <button className="btn btn-lime flex-1 sm:flex-none" disabled={busy || !message.trim() || !jobId}><ScanSearch size={18} aria-hidden />{busy ? "Comparing with the agreement..." : "Check it against the agreement"}</button>
      </div>
    </form>
  );
}
