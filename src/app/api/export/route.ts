import { read } from "@/lib/ctx";
import { handle, send } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { accountExport } from "@/services/exports";

export const GET = () => handle(async () => {
  await rateLimit("export", await read(async (_c, s) => s.user.id), 10, 3600);
  return send(await read(accountExport), "scopelock-export.zip", "application/zip");
});
