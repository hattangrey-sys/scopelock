"use client";
import { useState } from "react";
import { addNote } from "@/app/app/actions";
import { Area, useAct } from "@/components/ui";

export function Reply({ jobId, customer }: { jobId: string; customer: string }) {
  const [body, setBody] = useState(""), { run, busy } = useAct();
  return <form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); if ((await run(() => addNote({ jobId, kind: "reply", body }), { done: `Posted on ${customer}'s page` })) !== undefined) setBody(""); }}>
    <Area label={`Reply to ${customer}`} value={body} onChange={setBody} hint="They'll see it on their private page. ScopeLock doesn't notify them, so tell them it's there." /><button className="btn btn-line justify-self-start" disabled={busy || !body.trim()}>Post the reply</button></form>;
}
