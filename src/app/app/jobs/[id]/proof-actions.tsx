"use client";
import { Camera, Ellipsis, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { updateFile } from "@/app/app/actions";
import { Confirm, Sheet, TextField, Toggle, useAct, useToast } from "@/components/ui";
import { UploadButton } from "@/components/upload";

export function ProofUpload({ jobId, category }: { jobId: string; category: string }) {
  const router = useRouter(), toast = useToast(), photo = category !== "document";
  return <UploadButton fields={{ jobId, category }} accept={photo ? "image/*" : "image/*,application/pdf"} className="btn btn-line btn-sm" onDone={(f) => { toast(f.length === 1 ? "Added to the job" : `${f.length} files added to the job`); router.refresh(); }}>{photo ? <Camera size={16} aria-hidden /> : <Plus size={16} aria-hidden />}Add<span className="sr-only"> to {category}</span></UploadButton>;
}
export function FileMenu({ file }: { file: { id: string; name: string; caption: string; shared: boolean } }) {
  const [open, setOpen] = useState(false), [caption, setCaption] = useState(file.caption), [shared, setShared] = useState(file.shared), { run, busy } = useAct();
  return (
    <>
      <button aria-label={`Options for ${file.name}`} className="-mt-1 grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-raised hover:text-ink" onClick={() => setOpen(true)}><Ellipsis size={18} /></button>
      <Sheet open={open} onClose={() => setOpen(false)} title={file.name}>
        <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if ((await run(() => updateFile({ id: file.id, caption, shared }), { done: "Saved" })) !== undefined) setOpen(false); }}>
          <TextField label="Caption" value={caption} onChange={setCaption} /><Toggle label="Show it to the customer" detail="It appears on their private page." on={shared} onChange={setShared} /><button className="btn btn-lime" disabled={busy}>Save</button>
        </form>
        <div className="mt-4 flex flex-wrap gap-2 border-t pt-4"><a className="btn btn-line btn-sm" href={`/api/files/${file.id}?download`}>Download</a><Confirm label="Remove" className="btn btn-quiet btn-sm" title="Remove this file?" confirm="Remove it" tone="red" body="It's hidden from you and your customer. The exported job record keeps it, marked as removed, so the history stays complete." onConfirm={async () => { const r = await run(() => updateFile({ id: file.id, remove: true }), { done: "Removed" }); if (r !== undefined) setOpen(false); return r; }} /></div>
      </Sheet>
    </>
  );
}
