import { read } from "@/lib/ctx";
import { handle, send } from "@/lib/http";
import { versionPdf } from "@/services/exports";

export const GET = (_req: Request, { params }: { params: Promise<{ id: string }> }) => handle(async () => {
  const { pdf, name } = await read(async (c) => versionPdf(c, (await params).id));
  return send(pdf, name, "application/pdf");
});
