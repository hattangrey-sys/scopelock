import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { authDb, schema, withScope } from "@/db";
import { parseShareToken, shareToken } from "@/lib/crypto";
import { UserError } from "@/lib/errors";
import { withDefaults } from "@/lib/settings";
import { getJob, log, type Business, type Ctx } from "./core";

const DAYS = 90;

export const linkUrl = (token: string) => `${(process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "")}/p/${token}`;

export const activeLink = async (ctx: Ctx, jobId: string) => {
  const s = schema.shareLinks;
  const [l] = await ctx.tx.select().from(s).where(and(eq(s.jobId, jobId), isNull(s.revokedAt), gt(s.expiresAt, new Date()))).orderBy(desc(s.createdAt)).limit(1);
  return l ? { ...l, url: linkUrl(shareToken(l.id)) } : null;
};

/** One private link per job. It is made when something is first sent, and renewed if it has expired or been switched off. */
export async function ensureLink(ctx: Ctx, jobId: string) {
  await getJob(ctx, jobId);
  const existing = await activeLink(ctx, jobId);
  if (existing) return existing;
  const [l] = await ctx.tx.insert(schema.shareLinks).values({ businessId: ctx.business.id, jobId, expiresAt: new Date(Date.now() + DAYS * 86_400_000) }).returning();
  await log(ctx, jobId, "link.created", "Created the customer's private link");
  return { ...l, url: linkUrl(shareToken(l.id)) };
}

export async function revokeLinks(ctx: Ctx, jobId: string) {
  const s = schema.shareLinks;
  const rows = await ctx.tx.update(s).set({ revokedAt: new Date() }).where(and(eq(s.jobId, jobId), isNull(s.revokedAt))).returning();
  if (rows.length) await log(ctx, jobId, "link.revoked", "Switched off the customer's private link");
}

export type PortalScope = { businessId: string; jobId: string; linkId: string };
export type LinkResult = { ok: true; scope: PortalScope } | { ok: false; why: "invalid" | "expired" | "revoked" };

export async function resolveLink(token: string): Promise<LinkResult> {
  const linkId = parseShareToken(token);
  if (!linkId) return { ok: false, why: "invalid" };
  const { rows } = await authDb().execute<{ business_id: string; job_id: string; expires_at: string; revoked_at: string | null }>(sql`select * from resolve_share_link(${linkId})`);
  const l = rows[0];
  if (!l) return { ok: false, why: "invalid" };
  if (l.revoked_at) return { ok: false, why: "revoked" };
  if (new Date(l.expires_at) < new Date()) return { ok: false, why: "expired" };
  return { ok: true, scope: { businessId: l.business_id, jobId: l.job_id, linkId } };
}

/** Runs as a customer: the database only shows this one job, whatever ids the request contains. */
export function asCustomer<T>(scope: PortalScope, fn: (ctx: Ctx) => Promise<T>): Promise<T> {
  return withScope({ businessId: scope.businessId, jobId: scope.jobId }, async (tx) => {
    const [business] = (await tx.select().from(schema.businesses)) as Business[];
    if (!business) throw new UserError("This link no longer works.");
    return fn({ tx, business: withDefaults(business), actor: "Customer" });
  });
}
