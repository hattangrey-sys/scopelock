"use client";
import { Mic, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cx, useToast } from "./ui";

/** Shrinks big photos on the phone, so uploads work on a weak signal. This also drops the photo's hidden location data. */
async function shrink(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/") || (file.size < 1_200_000 && !/hei[cf]/.test(file.type))) return file;
  try {
    const img = await createImageBitmap(file), k = Math.min(1, 2200 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return (await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.85))) ?? file;
  } catch { return file; }
}

export type Uploaded = { id: string; name: string; mime: string };
export async function uploadFile(file: File, fields: Record<string, string>, url = "/api/upload"): Promise<Uploaded> {
  const body = new FormData();
  body.set("file", await shrink(file), file.name);
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  let res: Response;
  try { res = await fetch(url, { method: "POST", body }); } catch { throw new Error(`${file.name} didn't upload. Check your connection and try again.`); }
  const data = await res.json().catch(() => ({ error: "That file didn't upload. Try a smaller one." }));
  if (!res.ok) throw new Error(data.error);
  return data;
}

export function UploadButton({ fields, url, onDone, children, className = "btn btn-line", accept = "image/*,application/pdf", multiple = true, capture }: {
  fields: Record<string, string>; url?: string; onDone: (f: Uploaded[]) => void; children: React.ReactNode; className?: string; accept?: string; multiple?: boolean; capture?: boolean;
}) {
  const [left, setLeft] = useState(0), toast = useToast(), ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={ref} type="file" hidden accept={accept} multiple={multiple} {...(capture ? { capture: "environment" as const } : {})} onChange={async (e) => {
        const files = [...(e.target.files ?? [])]; e.target.value = "";
        const ok: Uploaded[] = [];
        setLeft(files.length);
        for (const f of files) { try { ok.push(await uploadFile(f, fields, url)); } catch (x) { toast((x as Error).message, true); } setLeft((n) => n - 1); }
        if (ok.length) onDone(ok);
      }} />
      <button type="button" className={className} disabled={left > 0} onClick={() => ref.current?.click()}>{left ? `Uploading, ${left} left` : children}</button>
    </>
  );
}

type Recognition = { lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void; onresult: ((e: any) => void) | null; onend: (() => void) | null; onerror: ((e: any) => void) | null };

/** Uses the browser's own speech recognition. It's hidden where the browser doesn't have one. */
export function Dictate({ onText, locale }: { onText: (t: string) => void; locale: string }) {
  const [ok, setOk] = useState(false), [on, setOn] = useState(false), rec = useRef<Recognition | null>(null), toast = useToast();
  useEffect(() => { setOk("webkitSpeechRecognition" in window || "SpeechRecognition" in window); return () => rec.current?.stop(); }, []);
  if (!ok) return null;
  const start = () => {
    const w = window as unknown as Record<string, new () => Recognition>;
    const r = new (w.SpeechRecognition ?? w.webkitSpeechRecognition)();
    r.lang = locale; r.continuous = true; r.interimResults = false;
    r.onresult = (e) => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) onText(e.results[i][0].transcript.trim()); };
    r.onend = () => setOn(false);
    r.onerror = (e) => { setOn(false); if (e.error !== "aborted" && e.error !== "no-speech") toast(e.error === "not-allowed" ? "Allow the microphone in your browser to speak instead of typing." : "Speech didn't work this time. You can type instead.", true); };
    rec.current = r; r.start(); setOn(true);
  };
  return <button type="button" onClick={() => (on ? rec.current?.stop() : start())} aria-pressed={on} title="Your browser turns speech into text, which may use its maker's servers" className={cx("btn btn-sm", on ? "btn-red" : "btn-line")}>{on ? <Square size={15} aria-hidden /> : <Mic size={16} aria-hidden />}{on ? "Stop" : "Speak"}</button>;
}
