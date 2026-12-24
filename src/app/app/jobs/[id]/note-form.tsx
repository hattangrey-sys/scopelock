"use client";
import { useState } from "react";
import { addNote } from "@/app/app/actions";
import { Area, Choice, useAct } from "@/components/ui";

export function NoteForm({ jobId, customer }: { jobId: string; customer: string }) {
  const [body, setBody] = useState(""), [kind, setKind] = useState("note"), { run, busy } = useAct();
  return (
    <form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); if ((await run(() => addNote({ jobId, kind: kind as "note", body }), { done: kind === "update" ? "Posted to the customer's page" : "Note saved" })) !== undefined) setBody(""); }}>
      <Choice label="Kind" value={kind} onChange={setKind} options={[["note", "Private note"], ["update", `Update on ${customer}'s page`], ["message_in", "Something they said"], ["message_out", "Something I told them"]]} />
      <Area label="Note" value={body} onChange={setBody} hint={kind === "update" ? `${customer} will see this on their private page.` : "Only you can see this."} /><button className="btn btn-lime" disabled={busy || !body.trim()}>{kind === "update" ? "Post the update" : "Save the note"}</button>
    </form>
  );
}
