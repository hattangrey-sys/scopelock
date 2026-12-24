import { NextResponse } from "next/server";
import { failure } from "./action";

/** Files are served with a fixed type and no scripting, and only images and PDFs open in the browser. */
export function send(data: Uint8Array | string, name: string, mime: string, opts?: { inline?: boolean }) {
  const ascii = name.replace(/[^\x20-\x7e]|["\\]/g, "_");
  return new NextResponse(data as BodyInit, { headers: {
    "Content-Type": mime, "Content-Disposition": `${opts?.inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; sandbox",
  } });
}

/** Uploads come from our own pages only. */
export const sameOrigin = (req: Request) => {
  const origin = req.headers.get("origin");
  return !origin || origin === new URL(process.env.APP_URL ?? "http://localhost:3000").origin || new URL(origin).host === req.headers.get("host");
};

export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try { return await fn(); } catch (e) {
    const r = failure(e);
    return NextResponse.json({ error: r.error }, { status: /wasn't found/.test(r.error) ? 404 : 400 });
  }
}
/** Reads one file from a form, refusing oversized bodies before buffering them. */
export async function formFile(req: Request, max: number) {
  if (Number(req.headers.get("content-length") ?? 0) > max + 100_000) return null;
  const form = await req.formData();
  const file = form.get("file");
  return file instanceof File ? { form, name: file.name, data: Buffer.from(await file.arrayBuffer()) } : null;
}
