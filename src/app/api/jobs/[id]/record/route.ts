import { read } from "@/lib/ctx";
import { handle, send } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { jobRecord } from "@/services/exports";

export const GET = (_req: Request, { params }: { params: Promise<{ id: string }> }) => handle(async () => {
  await rateLimit("record", await read(async (_c, s) => s.user.id), 30, 3600);
  const { zip, name } = await read(async (c) => jobRecord(c, (await params).id));
  return send(zip, name, "application/zip");
});
