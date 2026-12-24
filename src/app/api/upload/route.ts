import { NextResponse } from "next/server";
import { z } from "zod";
import { schema } from "@/db";
import { eq } from "drizzle-orm";
import { write } from "@/lib/ctx";
import { UserError } from "@/lib/errors";
import { formFile, handle, sameOrigin } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { MAX_FILE, saveFile } from "@/lib/storage";
import { getJob, log } from "@/services/core";

const meta = z.object({ jobId: z.uuid().nullable(), category: z.enum(["before", "during", "after", "receipt", "document", "logo"]), caption: z.string().max(300).nullable() });

export const POST = (req: Request) => handle(async () => {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  await rateLimit("upload", await write(async (_c, s) => s.user.id), 600, 3600);
  const up = await formFile(req, MAX_FILE);
  if (!up) throw new UserError("Choose a file under 12 MB.");
  const m = meta.parse({ jobId: up.form.get("jobId") || null, category: up.form.get("category"), caption: up.form.get("caption") || null });
  const file = await write(async (c) => {
    if (m.jobId) await getJob(c, m.jobId);
    const f = await saveFile(c, { ...m, name: up.name, data: up.data });
    if (m.category === "logo") await c.tx.update(schema.businesses).set({ logoFileId: f.id }).where(eq(schema.businesses.id, c.business.id));
    if (m.jobId) await log(c, m.jobId, "file.added", `Added ${m.category === "document" || m.category === "receipt" ? `a ${m.category}` : `a “${m.category}” photo`}: ${f.name}`);
    return f;
  });
  return NextResponse.json({ id: file.id, name: file.name, mime: file.mime });
});
