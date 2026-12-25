"use server";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { schema } from "@/db";
import type { Attachment } from "@/lib/ai/claude";
import { action } from "@/lib/action";
import * as auth from "@/lib/auth";
import { verifyPassword } from "@/lib/crypto";
import { read, write } from "@/lib/ctx";
import { NotFoundError, UserError } from "@/lib/errors";
import { today } from "@/lib/format";
import * as f from "@/lib/forms";
import { rateLimit } from "@/lib/rate-limit";
import { COST_KINDS } from "@/lib/money";
import { FIELDS } from "@/lib/price-list";
import { draftScope } from "@/lib/scope/draft";
import { guessJobType, JOB_TYPES, type JobType } from "@/lib/scope/job-type";
import { automationSchema, COUNTRIES, rateSettingsSchema, termsSchema } from "@/lib/settings";
import { readFile, removeFile } from "@/lib/storage";
import * as assistant from "@/services/assistant";
import { getJob } from "@/services/core";
import * as docs from "@/services/documents";
import * as inv from "@/services/invoices";
import * as jobs from "@/services/jobs";
import { ensureLink, revokeLinks } from "@/services/links";
import * as prices from "@/services/prices";
import * as rec from "@/services/records";
import * as req from "@/services/requests";

const byId = z.object({ id: f.id });
const jobType = z.enum(Object.keys(JOB_TYPES) as [JobType, ...JobType[]]);

// ---- Customers and jobs --------------------------------------------------------------------------------------------
export const saveCustomer = action(z.object({ id: f.id.nullable(), customer: f.customer }), (d) =>
  write(async (c) => (d.id ? await jobs.updateCustomer(c, d.id, d.customer) : await jobs.createCustomer(c, d.customer)).id));

/** Reads a description (and any photos or PDFs) into a draft. Nothing is saved: the contractor edits it first. */
export const draftQuote = action(z.object({ description: z.string().trim().max(8000, "Keep the description under 8,000 characters."), fileIds: z.array(f.id).max(6, "Use up to 6 files at a time.") }), async (d) => {
  const { business, attachments, user, products } = await write(async (c, s) => {
    const attachments: Attachment[] = [];
    for (const id of d.fileIds) { const { file, data } = await readFile(c, id); if (file.mime !== "image/heic") attachments.push({ mime: file.mime, data }); }
    return { business: c.business, attachments, user: s.user.id, products: await prices.chosenProducts(c) };
  });
  if (!d.description && !attachments.length) throw new UserError("Describe the work first.");
  await rateLimit("draft", user, 60, 3600);
  const { run, ...draft } = await draftScope({ description: d.description, trade: business.trade, rates: business.rates, metric: business.units === "metric", today: today(business.timezone), attachments, products });
  await write((c) => req.recordAiRun(c, "draft", run));
  return { ...draft, type: guessJobType(draft.jobName, draft.included) };
});

export const createJob = action(z.object({
  customerId: f.id.nullable(), newCustomer: f.customer.nullable(), name: f.text("a name for the job", 120), siteAddress: f.maybe(), description: f.maybe(8000), startDate: f.maybeDate, scope: f.scopeLines, lines: f.lines, fileIds: z.array(f.id).max(20), type: jobType.optional(),
}), (d) => write(async (c) => {
  let customerId = d.customerId;
  if (!customerId) {
    if (!d.newCustomer) throw new UserError("Choose a customer, or add a new one.");
    customerId = (await jobs.createCustomer(c, d.newCustomer)).id;
  }
  const job = await jobs.createJob(c, { ...d, customerId });
  for (const id of d.fileIds) {
    const [row] = await c.tx.update(schema.files).set({ jobId: job.id }).where(sql`${schema.files.id} = ${id} and ${schema.files.jobId} is null`).returning();
    if (!row) throw new NotFoundError("One of those files");
  }
  return job.id;
}));

export const updateJob = action(z.object({ id: f.id, name: f.text("a name for the job", 120), siteAddress: f.maybe(), startDate: f.maybeDate, endDate: f.maybeDate, progress: z.number().int().min(0).max(100), type: jobType.optional() }), ({ id, ...d }) => write((c) => jobs.updateJob(c, id, d)));
export const setJobStatus = action(z.object({ id: f.id, status: z.enum(["in_progress", "completed", "cancelled"]) }), (d) => write((c) => jobs.setJobStatus(c, d.id, d.status)));
/** Closes the job and, if asked, prepares a draft invoice for whatever is approved and not billed. The contractor still checks and sends it. */
export const completeJob = action(z.object({ id: f.id, invoice: z.boolean() }), (d) => write(async (c) => {
  await jobs.setJobStatus(c, d.id, "completed");
  const due = d.invoice ? await inv.billable(c, d.id) : null;
  return { invoiceId: due && (due.quote || due.changeOrders.length) ? (await inv.createInvoice(c, d.id)).id : null };
}));

// ---- Quotes and change orders --------------------------------------------------------------------------------------
const quoteInput = z.object({ lines: f.lines, discountCents: f.cents, taxes: f.taxes, depositCents: f.cents, notes: f.maybe(4000), terms: f.maybe(4000), validUntil: f.maybeDate });
const coInput = z.object({ title: f.text("a title", 120), reason: f.maybe(1000), scope: z.array(z.string().trim().max(500)).max(100), lines: f.lines, discountCents: f.cents, taxes: f.taxes, daysImpact: z.number().min(-365).max(365) });

export const saveQuote = action(z.object({ jobId: f.id, quote: quoteInput, scope: f.scopeLines, send: z.boolean() }), (d) => write(async (c) => {
  await docs.saveQuote(c, d.jobId, d.quote, d.scope);
  if (!d.send) return null;
  await docs.sendQuote(c, d.jobId);
  return (await ensureLink(c, d.jobId)).url;
}));

export const saveChangeOrder = action(z.object({ id: f.id.nullable(), jobId: f.id, changeOrder: coInput, send: z.boolean() }), (d) => write(async (c) => {
  const id = d.id ?? (await docs.createChangeOrder(c, d.jobId, d.changeOrder)).id;
  if (d.id) await docs.saveChangeOrder(c, id, d.changeOrder);
  if (d.send) { await docs.sendChangeOrder(c, id); await ensureLink(c, d.jobId); }
  return id;
}));
export const voidChangeOrder = action(byId, (d) => write((c) => docs.voidChangeOrder(c, d.id)));

export const makeLink = action(byId, (d) => write(async (c) => (await ensureLink(c, d.id)).url));
export const revokeLink = action(byId, (d) => write((c) => revokeLinks(c, d.id)));

// ---- Requests ------------------------------------------------------------------------------------------------------
export const checkRequest = action(z.object({ jobId: f.id, channel: z.enum(["text", "email", "call", "in_person", "portal"]), message: f.text("what the customer asked for", 8000) }), async (d) => {
  const { business, agreement, customer, user } = await write(async (c, s) => ({ business: c.business, user: s.user.id, agreement: await req.agreementOf(c, d.jobId), customer: (await getJob(c, d.jobId)).customer.name }));
  await rateLimit("check", user, 120, 3600);
  // The engine runs outside a transaction, so a slow answer never holds a database connection.
  const result = await req.analyseFor({ business }, agreement, customer, d.message);
  const saved = await write((c) => req.saveRequest(c, d.jobId, { channel: d.channel, rawText: d.message }, result));
  return { id: saved.id, count: result.findings.length };
});
export const decideRequest = action(z.object({ id: f.id, decision: z.enum(["included", "goodwill", "declined", "clarify", "pending"]), goodwillCents: f.cents.optional() }), (d) => write(async (c) => { await req.decideItem(c, d.id, d.decision, d.goodwillCents); }));
export const priceRequests = action(z.object({ ids: z.array(f.id).min(1, "Pick at least one request.").max(50), free: z.boolean() }), (d) => write(async (c) => { const co = await req.priceItems(c, d.ids, { free: d.free }); return { id: co.id, jobId: co.jobId }; }));
export const addRequestItem = action(z.object({ requestId: f.id, text: f.text("the work", 500) }), (d) => write((c) => req.addItem(c, d.requestId, d.text)));

// ---- Invoices and money --------------------------------------------------------------------------------------------
export const createInvoice = action(z.object({ jobId: f.id, quote: z.boolean(), changeOrderIds: z.array(f.id).max(100) }), (d) => write(async (c) => (await inv.createInvoice(c, d.jobId, d)).id));
export const updateInvoice = action(z.object({ id: f.id, discountCents: f.cents, issueDate: f.date, dueDate: f.date, notes: f.maybe(4000), terms: f.maybe(4000), send: z.boolean() }), ({ id, send, ...d }) => write(async (c) => {
  await inv.updateInvoice(c, id, d);
  if (send) { await inv.sendInvoice(c, id); await ensureLink(c, (await inv.getInvoice(c, id)).inv.jobId); }
}));
export const voidInvoice = action(byId, (d) => write((c) => inv.voidInvoice(c, d.id)));
export const recordPayment = action(z.object({ jobId: f.id, invoiceId: f.id.nullable(), kind: z.enum(["payment", "deposit", "refund"]), amountCents: f.cents, method: f.text("how it was paid", 40), receivedOn: f.date, note: f.maybe(500) }), (d) => write((c) => inv.recordPayment(c, d)));
export const addCost = action(z.object({ jobId: f.id, kind: z.enum(COST_KINDS), workerId: f.id.nullable().optional(), description: f.text("what it was for", 200), hours: z.number().min(0).max(10_000).nullable(), amountCents: f.cents.nullable(), incurredOn: f.date, fileId: f.id.nullable() }), ({ jobId, ...d }) => write((c) => rec.addCost(c, jobId, d)));
export const removeCost = action(byId, (d) => write((c) => rec.removeCost(c, d.id)));

// ---- Price book ----------------------------------------------------------------------------------------------------
export const searchPrices = action(z.object({ q: z.string().max(100) }), (d) => read((c) => prices.searchPrices(c, d.q, 30)));
export const savePrice = action(z.object({ id: f.id.nullable(), supplier: z.string().trim().max(80), code: f.maybe(60), name: f.text("the product's name", 200), unit: z.string().trim().min(1, "Choose a unit.").max(12), costCents: f.cents, coverageSqft: z.number().positive().max(100_000).nullable(), useFor: z.enum(["walls", "ceiling", "trim", "primer"]).nullable(), pricedOn: f.date }), ({ id, ...d }) => write(async (c) => { await prices.savePrice(c, id, d); }));
export const removePrice = action(byId, (d) => write((c) => prices.removePrice(c, d.id)));
export const removeSupplier = action(z.object({ supplier: z.string().max(80) }), (d) => write((c) => prices.removeSupplier(c, d.supplier)));
const column = z.number().int().min(0).max(200).optional();
export const importPrices = action(z.object({ supplier: f.text("the supplier's name", 80), pricedOn: f.date, fileName: z.string().max(300), csv: z.string().min(1, "That file is empty.").max(900_000, "That file is too large. Split it into smaller ones."), header: z.number().int().min(0).max(50), map: z.object(Object.fromEntries(FIELDS.map((k) => [k, column])) as Record<(typeof FIELDS)[number], typeof column>) }), (d) => write((c) => prices.importPrices(c, d)));

// ---- Login ---------------------------------------------------------------------------------------------------------
const loginOwner = () => read(async (c, s) => { if (c.business.isDemo) throw new UserError("The demo has no password. Start your own account to use this."); return s.user.id; });
export const changePassword = action(z.object({ current: z.string().max(200), next: f.password }), async (d) => auth.changePassword(await loginOwner(), d.current, d.next));
export const makeRecoveryCodes = action(z.object({ password: z.string().max(200) }), async (d) => auth.makeRecoveryCodes(await loginOwner(), d.password));
export const signOutOthers = action(z.object({}), async () => auth.signOutOthers(await loginOwner()));

// ---- Notes, files, schedule ----------------------------------------------------------------------------------------
export const addNote = action(z.object({ jobId: f.id, kind: z.enum(["note", "message_in", "message_out", "update", "reply"]), body: f.text("a note", 4000) }), (d) => write((c) => rec.addNote(c, d.jobId, d.kind, d.body)));
export const updateFile = action(z.object({ id: f.id, shared: z.boolean().optional(), caption: f.maybe(300).optional(), remove: z.boolean().optional() }), (d) => write(async (c) => {
  if (d.remove) return removeFile(c, d.id);
  await c.tx.update(schema.files).set({ ...(d.shared !== undefined ? { shared: d.shared } : {}), ...(d.caption !== undefined ? { caption: d.caption } : {}) }).where(eq(schema.files.id, d.id));
}));
export const saveWorker = action(z.object({ id: f.id.nullable(), name: f.text("a name", 100), phone: f.maybe(40), costRateCents: f.cents, active: z.boolean() }), ({ id, ...d }) => write((c) => rec.saveWorker(c, id, d)));
export const saveAppointment = action(z.object({ id: f.id.nullable(), jobId: f.id.nullable(), title: f.text("a title", 150), kind: z.enum(["work", "visit", "other"]), startsAt: f.localTime, endsAt: f.localTime, workerIds: z.array(f.id).max(50), notes: f.maybe(1000) }), ({ id, ...d }) => write((c) => rec.saveAppointment(c, id, d)));
export const removeAppointment = action(byId, (d) => write((c) => rec.removeAppointment(c, d.id)));
export const snooze = action(z.object({ key: z.string().min(3).max(200), days: z.number().int().min(1).max(30) }), (d) => write(async (c) => {
  const until = new Date(Date.now() + d.days * 86_400_000);
  await c.tx.insert(schema.alertSnoozes).values({ businessId: c.business.id, alertKey: d.key, until }).onConflictDoUpdate({ target: [schema.alertSnoozes.businessId, schema.alertSnoozes.alertKey], set: { until } });
}));

// ---- Assistant -----------------------------------------------------------------------------------------------------
export const askAssistant = action(z.object({ question: f.text("a question", 1000), history: z.array(z.object({ q: z.string().max(1000), a: z.string().max(4000) })).max(10) }), async (d) => {
  await rateLimit("assistant", await read(async (_c, s) => s.user.id), 120, 3600);
  return assistant.ask((fn) => read((c) => fn(c)), d.question, d.history);
});

// ---- Settings ------------------------------------------------------------------------------------------------------
const business = z.object({
  name: f.text("your business name", 120), email: f.maybeEmail, phone: f.maybe(40), address: f.maybe(), city: f.maybe(100), region: f.maybe(100), postalCode: f.maybe(20), country: z.string().refine((c) => c in COUNTRIES, "Choose a country."),
  timezone: z.string().max(60).refine((t) => { try { new Intl.DateTimeFormat("en", { timeZone: t }); return true; } catch { return false; } }, "Choose a time zone."), units: z.enum(["imperial", "metric"]), taxNumber: f.maybe(60), brandColor: z.string().regex(/^#[0-9a-f]{6}$/i, "Choose a colour."), logoFileId: f.id.nullable(),
}).partial();
export const saveSettings = action(z.object({ business: business.optional(), taxes: f.taxes.optional(), rates: rateSettingsSchema.optional(), terms: termsSchema.optional(), automation: automationSchema.optional() }), (d) => write(async (c, s) => {
  if (s.role !== "owner" && s.role !== "admin") throw new UserError("Only an owner can change settings.");
  const { business: b, ...rest } = d;
  const country = b?.country && b.country !== c.business.country ? { currency: COUNTRIES[b.country].currency, locale: COUNTRIES[b.country].locale } : {};
  await c.tx.update(schema.businesses).set({ ...b, ...country, ...rest }).where(eq(schema.businesses.id, c.business.id));
}));

export const deleteAccount = action(z.object({ password: z.string().max(200), confirm: z.string().max(200) }), async (d) => {
  await write(async (c, s) => {
    if (s.role !== "owner") throw new UserError("Only the owner can delete the account.");
    if (d.confirm.trim() !== c.business.name) throw new UserError("Type your business name exactly as shown.");
    await rateLimit("delete", s.user.id, 5, 900);
    const [u] = await c.tx.select().from(schema.users).where(eq(schema.users.id, s.user.id));
    if (!c.business.isDemo && !(await verifyPassword(d.password, u.passwordHash))) throw new UserError("That password isn't right.");
    await c.tx.execute(sql`select purge_current_business()`);
  });
  await auth.endSession();
});
