import { and, desc, eq, inArray } from "drizzle-orm";
import { schema } from "@/db";
import type { Ctx } from "./core";

export type Message = { id: string; from: "customer" | "contractor"; name: string; text: string; at: Date; /** The document they had open, by number. */ about: string | null; change: boolean };
const SAID = ["commented", "change_asked"] as const;

/** Everything the two sides wrote to each other on one job, oldest first. Both see the same list. */
export async function conversation(ctx: Ctx, jobId: string): Promise<Message[]> {
  const a = schema.approvals, v = schema.documentVersions, n = schema.notes;
  const said = await ctx.tx.select({ a, snapshot: v.snapshot }).from(a).innerJoin(v, eq(v.id, a.documentVersionId)).where(and(eq(a.jobId, jobId), inArray(a.action, [...SAID]))).orderBy(desc(a.createdAt)).limit(50);
  const replies = await ctx.tx.select().from(n).where(and(eq(n.jobId, jobId), eq(n.kind, "reply"))).orderBy(desc(n.createdAt)).limit(50);
  return [
    ...said.map((x) => ({ id: x.a.id, from: "customer" as const, name: x.a.signerName ?? "Customer", text: x.a.comment ?? "", at: x.a.createdAt, about: x.snapshot.number, change: x.a.action === "change_asked" })),
    ...replies.map((x) => ({ id: x.id, from: "contractor" as const, name: x.author, text: x.body, at: x.createdAt, about: null, change: false })),
  ].sort((x, y) => x.at.getTime() - y.at.getTime());
}

export type Said = { id: string; jobId: string; docId: string; version: number; change: boolean; name: string | null; text: string; at: Date; /** Whether the contractor has written back since. */ answered: boolean };
/** The latest messages customers left, newest first, for the whole business or one job. */
export async function whatCustomersSaid(ctx: Ctx, jobId?: string): Promise<Said[]> {
  const a = schema.approvals, v = schema.documentVersions, n = schema.notes;
  const rows = await ctx.tx.select({ a, version: v.version }).from(a).innerJoin(v, eq(v.id, a.documentVersionId)).where(and(inArray(a.action, [...SAID]), jobId ? eq(a.jobId, jobId) : undefined)).orderBy(desc(a.createdAt)).limit(200);
  if (!rows.length) return [];
  const replies = await ctx.tx.select({ jobId: n.jobId, at: n.createdAt }).from(n).where(and(eq(n.kind, "reply"), inArray(n.jobId, [...new Set(rows.map((r) => r.a.jobId))])));
  return rows.map(({ a: x, version }) => ({ id: x.id, jobId: x.jobId, docId: x.docId, version, change: x.action === "change_asked", name: x.signerName, text: x.comment ?? "", at: x.createdAt, answered: replies.some((r) => r.jobId === x.jobId && r.at > x.createdAt) }));
}

/** A change the customer asked for on the version they're looking at now. Sending a new version, or their answer, settles it. */
export const changeAskedOn = (said: Said[], doc: { id: string; status: string; version: number }) =>
  doc.status === "sent" ? said.find((s) => s.change && s.docId === doc.id && s.version === doc.version) : undefined;
