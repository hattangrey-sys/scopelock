import { NextResponse } from "next/server";
import { handle, send } from "@/lib/http";
import { readFile } from "@/lib/storage";
import { asCustomer, resolveLink } from "@/services/links";

export const GET = (_req: Request, { params }: { params: Promise<{ token: string; id: string }> }) => handle(async () => {
  const { token, id } = await params, link = await resolveLink(token);
  if (!link.ok) return NextResponse.json({ error: "This link no longer works." }, { status: 404 });
  const { file, data } = await asCustomer(link.scope, (c) => readFile(c, id));
  return send(data, file.name, file.mime, { inline: file.mime !== "image/heic" });
});
