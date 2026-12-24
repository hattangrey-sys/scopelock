import { NextResponse } from "next/server";
import { handle, send } from "@/lib/http";
import { resolveLink } from "@/services/links";
import { businessLogo } from "@/services/portal";

export const GET = (_req: Request, { params }: { params: Promise<{ token: string }> }) => handle(async () => {
  const link = await resolveLink((await params).token), logo = link.ok ? await businessLogo(link.scope.businessId) : null;
  return logo ? send(logo.data, "logo", logo.mime, { inline: true }) : NextResponse.json({ error: "No logo." }, { status: 404 });
});
