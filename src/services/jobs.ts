import { count, eq, inArray } from "drizzle-orm";
import { schema } from "@/db";
import { NotFoundError, UserError } from "@/lib/errors";
import { addDays, docNumber, today } from "@/lib/format";
import { roundCents, type PricedLine } from "@/lib/money";
import { billingEnforced, planById } from "@/lib/plans";
import type { JobStatus } from "@/db/schema";
import { guessJobType, type JobType } from "@/lib/scope/job-type";
import { getJob, log, nextNumber, quoteOf, replaceLines, totalsColumns, type Ctx } from "./core";
import { replaceOriginalScope, type ScopeInput } from "./documents";

export type CustomerInput = {
  name: string; email: string | null; phone: string | null; address: string | null; city: string | null; region: string | null; postalCode: string | null; notes: string | null;
};

export async function createCustomer(ctx: Ctx, input: CustomerInput) {
  const [c] = await ctx.tx.insert(schema.customers).values({ businessId: ctx.business.id, ...input }).returning();
  await log(ctx, null, "customer.created", `Added customer ${c.name}`, { customerId: c.id });
  return c;
}

export async function updateCustomer(ctx: Ctx, id: string, input: CustomerInput) {
  const [c] = await ctx.tx.update(schema.customers).set(input).where(eq(schema.customers.id, id)).returning();
  if (!c) throw new NotFoundError("That customer");
  return c;
}

export const ACTIVE: JobStatus[] = ["draft", "quoted", "approved", "in_progress"];

export async function createJob(ctx: Ctx, input: {
  customerId: string; name: string; siteAddress: string | null; description: string | null; scope: ScopeInput; lines: PricedLine[]; startDate?: string | null; type?: JobType | null;
}) {
  const plan = planById(ctx.business.plan);
  if (billingEnforced() && plan.activeJobs != null) {
    const [{ n }] = await ctx.tx.select({ n: count() }).from(schema.jobs).where(inArray(schema.jobs.status, ACTIVE));
    if (n >= plan.activeJobs) throw new UserError(`The ${plan.name} plan includes ${plan.activeJobs} active jobs. Finish one, or change your plan.`);
  }
  const [customer] = await ctx.tx.select().from(schema.customers).where(eq(schema.customers.id, input.customerId));
  if (!customer) throw new NotFoundError("That customer");
  const b = ctx.business;
  const [job] = await ctx.tx.insert(schema.jobs).values({
    businessId: b.id, customerId: customer.id, number: await nextNumber(ctx, "job"), name: input.name, siteAddress: input.siteAddress,
    description: input.description, startDate: input.startDate ?? null, type: input.type ?? guessJobType(input.name, input.scope.filter((s) => s.kind === "included").map((s) => s.text)), createdAt: ctx.at,
  }).returning();
  const totals = totalsColumns(input.lines, 0, b.taxes);
  const [quote] = await ctx.tx.insert(schema.quotes).values({
    businessId: b.id, jobId: job.id, number: await nextNumber(ctx, "quote"), ...totals, depositCents: roundCents((totals.totalCents * b.terms.depositPct) / 100),
    terms: b.terms.quoteTerms, validUntil: addDays(today(b.timezone, ctx.at), b.terms.quoteValidDays),
  }).returning();
  await replaceLines(ctx, job.id, { quoteId: quote.id }, input.lines);
  await replaceOriginalScope(ctx, job.id, input.scope);
  await log(ctx, job.id, "job.created", `Created job ${docNumber("job", job.number)}: ${job.name}`);
  return job;
}

const STATUS_WORD: Record<JobStatus, string> = {
  draft: "draft", quoted: "quoted", approved: "approved", in_progress: "in progress", completed: "complete", cancelled: "cancelled",
};

export async function setJobStatus(ctx: Ctx, jobId: string, status: "in_progress" | "completed" | "cancelled") {
  const { job } = await getJob(ctx, jobId);
  const quote = await quoteOf(ctx, jobId);
  if (status !== "cancelled" && quote.status !== "approved") throw new UserError("The customer hasn't approved the quote yet, so this job can't start.");
  await ctx.tx.update(schema.jobs).set({
    status, completedAt: status === "completed" ? (ctx.at ?? new Date()) : null, progress: status === "completed" ? 100 : job.progress === 100 ? 90 : job.progress,
  }).where(eq(schema.jobs.id, jobId));
  await log(ctx, jobId, `job.${status}`, `Marked the job ${STATUS_WORD[status]}`);
}

export async function updateJob(ctx: Ctx, jobId: string, input: { name: string; siteAddress: string | null; startDate: string | null; endDate: string | null; progress: number; type?: JobType }) {
  if (input.startDate && input.endDate && input.endDate < input.startDate) throw new UserError("The end date is before the start date.");
  const { job } = await getJob(ctx, jobId);
  await ctx.tx.update(schema.jobs).set(input).where(eq(schema.jobs.id, jobId));
  if (job.startDate !== input.startDate || job.endDate !== input.endDate)
    await log(ctx, jobId, "job.scheduled", input.startDate ? `Set the dates to ${input.startDate}${input.endDate ? ` until ${input.endDate}` : ""}` : "Cleared the dates");
}
