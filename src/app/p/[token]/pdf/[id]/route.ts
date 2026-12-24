import { NextResponse } from "next/server";
import { clientInfo } from "@/lib/auth";
import { handle, send } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { versionPdf } from "@/services/exports";
import { asCustomer, resolveLink } from "@/services/links";
import { businessLogo } from "@/services/portal";

export const GET = (_req: Request, { params }: { params: Promise<{ token: string; id: string }> }) => handle(async () => {
  const { token, id } = await params, link = await resolveLink(token);
  if (!link.ok) return NextResponse.json({ error: "This link no longer works." }, { status: 404 });
  await rateLimit("portal-pdf", `${link.scope.linkId}:${(await clientInfo()).ip}`, 40, 600);
  const logo = await businessLogo(link.scope.businessId);
  const { pdf, name } = await asCustomer(link.scope, (c) => versionPdf(c, id, logo));
  return send(pdf, name, "application/pdf");
});
