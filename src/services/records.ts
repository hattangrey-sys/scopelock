import { and, eq, gt, inArray, lt, ne, sql } from "drizzle-orm";
import { schema } from "@/db";
import type { CostKind } from "@/db/schema";
import { NotFoundError, UserError } from "@/lib/errors";
import { day, money, today, zonedToUtc } from "@/lib/format";
import { roundCents } from "@/lib/money";
import { getJob, log, type Ctx } from "./core";

export type Appointment = typeof schema.appointments.$inferSelect;
export type Worker = typeof schema.workers.$inferSelect;

export async function addNote(ctx: Ctx, jobId: string, kind: "note" | "message_in" | "message_out" | "update" | "reply", body: string) {
  await getJob(ctx, jobId);
  await ctx.tx.insert(schema.notes).values({ businessId: ctx.business.id, jobId, kind, body, author: ctx.actor, createdAt: ctx.at });
  if (kind === "reply") await log(ctx, jobId, "reply.posted", `Replied to the customer: “${body.slice(0, 120)}”`);
  if (kind === "update") await log(ctx, jobId, "update.posted", `Posted an update for the customer: “${body.slice(0, 120)}”`);
}

export type CostInput = { kind: CostKind; description: string; hours: number | null; amountCents: number | null; incurredOn: string; fileId?: string | null; workerId?: string | null };

/** Hours are costed at the person's own rate when one is named and set, otherwise at the business's usual rate. */
export async function addCost(ctx: Ctx, jobId: string, c: CostInput) {
  await getJob(ctx, jobId);
  if (c.incurredOn > today(ctx.business.timezone)) throw new UserError("That date is in the future.");
  const labour = c.kind === "labour";
  const [who] = labour && c.workerId ? await ctx.tx.select().from(schema.workers).where(eq(schema.workers.id, c.workerId)) : [];
  if (labour && c.workerId && !who) throw new NotFoundError("That person");
  const amountCents = c.amountCents ?? (c.kind === "labour" && c.hours ? roundCents(c.hours * (who?.costRateCents || ctx.business.rates.labourCostCents)) : null);
  if (!amountCents || amountCents <= 0) throw new UserError(c.kind === "labour" ? "Enter the hours, or an amount." : "Enter an amount above zero.");
  await ctx.tx.insert(schema.costs).values({ businessId: ctx.business.id, jobId, ...c, hours: labour ? c.hours : null, workerId: who?.id ?? null, amountCents });
  await log(ctx, jobId, "cost.added", `Recorded a cost: ${c.description}${who ? ` (${who.name})` : ""}, ${money(amountCents, ctx.business)}`);
}

export async function removeCost(ctx: Ctx, id: string) {
  const [c] = await ctx.tx.delete(schema.costs).where(eq(schema.costs.id, id)).returning();
  if (!c) throw new NotFoundError("That cost");
  await log(ctx, c.jobId, "cost.removed", `Removed a cost: ${c.description}, ${money(c.amountCents, ctx.business)}`);
}

export async function saveWorker(ctx: Ctx, id: string | null, w: { name: string; phone: string | null; costRateCents: number; active: boolean }) {
  if (id) {
    const [row] = await ctx.tx.update(schema.workers).set(w).where(eq(schema.workers.id, id)).returning();
    if (!row) throw new NotFoundError("That person");
  } else await ctx.tx.insert(schema.workers).values({ businessId: ctx.business.id, ...w });
}

export type AppointmentInput = { jobId: string | null; title: string; kind: "work" | "visit" | "other"; startsAt: string; endsAt: string; workerIds: string[]; notes: string | null };

/** Times arrive as the business's local wall-clock time. Returns any clashes: they are a warning, not a block. */
export async function saveAppointment(ctx: Ctx, id: string | null, a: AppointmentInput) {
  const tz = ctx.business.timezone;
  const startsAt = zonedToUtc(a.startsAt, tz), endsAt = zonedToUtc(a.endsAt, tz);
  if (!(endsAt > startsAt)) throw new UserError("The end time has to be after the start time.");
  if (endsAt.getTime() - startsAt.getTime() > 31 * 86_400_000) throw new UserError("That's longer than a month. Split it up.");
  if (a.jobId) await getJob(ctx, a.jobId);
  if (a.workerIds.length) {
    const found = await ctx.tx.select({ id: schema.workers.id }).from(schema.workers).where(inArray(schema.workers.id, a.workerIds));
    if (found.length !== new Set(a.workerIds).size) throw new NotFoundError("One of those people");
  }
  const values = { ...a, startsAt, endsAt };
  if (id) {
    const [row] = await ctx.tx.update(schema.appointments).set(values).where(eq(schema.appointments.id, id)).returning();
    if (!row) throw new NotFoundError("That booking");
  } else [{ id }] = await ctx.tx.insert(schema.appointments).values({ businessId: ctx.business.id, ...values }).returning();
  if (a.jobId) await log(ctx, a.jobId, "job.booked", `Booked “${a.title}” for ${day(startsAt, ctx.business)}`);
  return { id: id!, clashes: await clashesFor(ctx, id!, startsAt, endsAt, a.workerIds) };
}

/** Two bookings clash when they overlap and share a person, or when neither names anyone (so it's the owner's own time). */
export async function clashesFor(ctx: Ctx, id: string, startsAt: Date, endsAt: Date, workerIds: string[]) {
  const t = schema.appointments;
  const rows = await ctx.tx.select().from(t).where(and(ne(t.id, id), lt(t.startsAt, endsAt), gt(t.endsAt, startsAt)));
  const people = new Map((await ctx.tx.select().from(schema.workers)).map((w) => [w.id, w.name]));
  return rows.flatMap((r) => {
    const shared = r.workerIds.filter((w) => workerIds.includes(w));
    if (shared.length) return [{ id: r.id, title: r.title, who: shared.map((w) => people.get(w) ?? "Someone").join(", ") }];
    return !r.workerIds.length && !workerIds.length ? [{ id: r.id, title: r.title, who: "You" }] : [];
  });
}

export const appointmentsBetween = (ctx: Ctx, from: Date, to: Date) => {
  const t = schema.appointments;
  return ctx.tx.select({ a: t, jobName: schema.jobs.name }).from(t).leftJoin(schema.jobs, eq(schema.jobs.id, t.jobId))
    .where(and(lt(t.startsAt, to), gt(t.endsAt, from))).orderBy(t.startsAt);
};

export async function removeAppointment(ctx: Ctx, id: string) {
  const [a] = await ctx.tx.delete(schema.appointments).where(eq(schema.appointments.id, id)).returning();
  if (!a) throw new NotFoundError("That booking");
  if (a.jobId) await log(ctx, a.jobId, "job.unbooked", `Removed the booking “${a.title}”`);
}

/** Every open clash in a window, for the calendar. */
export function findClashes(rows: Appointment[]) {
  const bad = new Set<string>();
  rows.forEach((a, i) => rows.slice(i + 1).forEach((b) => {
    const overlap = a.startsAt < b.endsAt && b.startsAt < a.endsAt;
    const same = a.workerIds.some((w) => b.workerIds.includes(w)) || (!a.workerIds.length && !b.workerIds.length);
    if (overlap && same) { bad.add(a.id); bad.add(b.id); }
  }));
  return bad;
}

export const engineStats = async (ctx: Ctx) => {
  const { rows } = await ctx.tx.execute<{ n: number; failed: number }>(sql`select count(*)::int n, count(*) filter (where not ok)::int failed from ai_runs where created_at > now() - interval '30 days'`);
  return rows[0];
};
