import { and, eq, isNull } from "drizzle-orm";
import { schema } from "@/db";
import type { FileCategory } from "@/db/schema";
import { sha256 } from "@/lib/crypto";
import { NotFoundError, UserError } from "@/lib/errors";
import { log, type Ctx } from "@/services/core";

export const MAX_FILE = 12 * 1024 * 1024;
export const MAX_PER_JOB = 300;

/** Decides the type from the bytes. The name and type a browser sends are never trusted. */
export function sniff(b: Buffer): { mime: string; ext: string } | null {
  const at = (i: number, s: string) => b.subarray(i, i + s.length).toString("latin1") === s;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (at(0, "\x89PNG\r\n\x1a\n")) return { mime: "image/png", ext: "png" };
  if (at(0, "RIFF") && at(8, "WEBP")) return { mime: "image/webp", ext: "webp" };
  if (at(0, "%PDF-")) return { mime: "application/pdf", ext: "pdf" };
  if (at(4, "ftyp") && /^(heic|heix|mif1|msf1)$/.test(b.subarray(8, 12).toString("latin1"))) return { mime: "image/heic", ext: "heic" };
  return null;
}

/**
 * Files live in Postgres behind the same row-level security as everything else, so there is no second set of access
 * rules to get wrong. To move them to object storage, change only the two places here that touch file_blobs.
 */
export async function saveFile(ctx: Ctx, f: {
  jobId: string | null; category: FileCategory; name: string; data: Buffer; caption?: string | null; uploadedBy?: "contractor" | "customer"; shared?: boolean;
}) {
  if (!f.data.length) throw new UserError("That file is empty.");
  if (f.data.length > MAX_FILE) throw new UserError("That file is over 12 MB. Try a smaller one.");
  const type = sniff(f.data);
  if (!type) throw new UserError("That file type isn't supported. Use a photo (JPG, PNG, WebP or HEIC) or a PDF.");
  if (f.category === "logo" && !["image/jpeg", "image/png"].includes(type.mime)) throw new UserError("Use a JPG or PNG for your logo.");
  if (f.jobId) {
    const n = await ctx.tx.$count(schema.files, and(eq(schema.files.jobId, f.jobId), isNull(schema.files.removedAt)));
    if (n >= MAX_PER_JOB) throw new UserError(`This job already has ${MAX_PER_JOB} files, which is the limit.`);
  }
  const name = f.name.replace(/[\\/\x00-\x1f"<>|:*?]+/g, " ").replace(/\.[a-z0-9]{1,5}$/i, "").trim().slice(0, 100) || "file";
  const [row] = await ctx.tx.insert(schema.files).values({
    businessId: ctx.business.id, jobId: f.jobId, category: f.category, name: `${name}.${type.ext}`, mime: type.mime, size: f.data.length, sha256: sha256(f.data),
    caption: f.caption ?? null, uploadedBy: f.uploadedBy ?? "contractor", shared: f.shared ?? false, createdAt: ctx.at,
  }).returning();
  await ctx.tx.insert(schema.fileBlobs).values({ fileId: row.id, businessId: ctx.business.id, data: f.data });
  return row;
}

export async function readFile(ctx: Ctx, id: string) {
  const [row] = await ctx.tx.select({ file: schema.files, data: schema.fileBlobs.data }).from(schema.files)
    .innerJoin(schema.fileBlobs, eq(schema.fileBlobs.fileId, schema.files.id)).where(eq(schema.files.id, id));
  if (!row) throw new NotFoundError("That file");
  return row;
}

/** Hides a file from view. It stays in the job record, marked as removed, so evidence can't quietly vanish. */
export async function removeFile(ctx: Ctx, id: string) {
  const [f] = await ctx.tx.update(schema.files).set({ removedAt: new Date(), shared: false }).where(eq(schema.files.id, id)).returning();
  if (!f) throw new NotFoundError("That file");
  if (f.jobId) await log(ctx, f.jobId, "file.removed", `Removed ${f.name} from the job`);
}
