import { read } from "@/lib/ctx";
import { handle, send } from "@/lib/http";
import { readFile } from "@/lib/storage";

export const GET = (req: Request, { params }: { params: Promise<{ id: string }> }) => handle(async () => {
  const { file, data } = await read(async (c) => readFile(c, (await params).id));
  return send(data, file.name, file.mime, { inline: !new URL(req.url).searchParams.has("download") && file.mime !== "image/heic" });
});
