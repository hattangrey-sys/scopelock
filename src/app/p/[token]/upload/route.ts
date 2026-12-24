import { NextResponse } from "next/server";
import { clientInfo } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { formFile, handle, sameOrigin } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { MAX_FILE, saveFile } from "@/lib/storage";
import { log } from "@/services/core";
import { asCustomer, resolveLink } from "@/services/links";

export const POST = (req: Request, { params }: { params: Promise<{ token: string }> }) => handle(async () => {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  const link = await resolveLink((await params).token);
  if (!link.ok) throw new UserError("This link no longer works. Ask your contractor for a new one.");
  await rateLimit("portal-upload", `${link.scope.linkId}:${(await clientInfo()).ip}`, 30, 3600);
  const up = await formFile(req, MAX_FILE);
  if (!up) throw new UserError("Choose a file under 12 MB.");
  const file = await asCustomer(link.scope, async (c) => {
    const f = await saveFile(c, { jobId: link.scope.jobId, category: "customer_upload", name: up.name, data: up.data, uploadedBy: "customer", shared: true });
    await log(c, link.scope.jobId, "file.received", `The customer sent a file: ${f.name}`);
    return f;
  });
  return NextResponse.json({ id: file.id, name: file.name, mime: file.mime });
});
