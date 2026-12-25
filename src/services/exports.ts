import { and, asc, eq } from "drizzle-orm";
import { zipSync, strToU8, type Zippable } from "fflate";
import { schema } from "@/db";
import { NotFoundError } from "@/lib/errors";
import { dateTime, docNumber, money, today } from "@/lib/format";
import { invoiceState } from "@/lib/money";
import { renderPdf, type PdfExtras } from "@/lib/pdf";
import { loadBook } from "./book";
import { getJob, type Ctx } from "./core";

async function logoOf(ctx: Ctx, id: string | null) {
  if (!id) return null;
  const [r] = await ctx.tx.select({ data: schema.fileBlobs.data, mime: schema.files.mime }).from(schema.files).innerJoin(schema.fileBlobs, eq(schema.fileBlobs.fileId, schema.files.id)).where(eq(schema.files.id, id));
  return r ?? null;
}

/** The PDF of one stored version: exactly what was sent, plus the customer's answer if there was one. */
export async function versionPdf(ctx: Ctx, versionId: string, logo?: PdfExtras["logo"]) {
  const [v] = await ctx.tx.select().from(schema.documentVersions).where(eq(schema.documentVersions.id, versionId));
  if (!v) throw new NotFoundError("That document");
  const [a] = await ctx.tx.select().from(schema.approvals).where(and(eq(schema.approvals.documentVersionId, v.id), eq(schema.approvals.action, "approved")));
  const [no] = a ? [] : await ctx.tx.select().from(schema.approvals).where(and(eq(schema.approvals.documentVersionId, v.id), eq(schema.approvals.action, "declined")));
  const d = a ?? no;
  let paid: PdfExtras["paid"] = null;
  if (v.docType === "invoice") {
    const [inv] = await ctx.tx.select().from(schema.invoices).where(eq(schema.invoices.id, v.docId));
    const pays = await ctx.tx.select().from(schema.payments).where(eq(schema.payments.invoiceId, v.docId));
    if (inv) paid = invoiceState(inv, pays, today(ctx.business.timezone));
  }
  const pdf = await renderPdf(v.snapshot, {
    logo: logo !== undefined ? logo : await logoOf(ctx, v.snapshot.business.logoFileId), sha256: v.sha256, paid,
    approval: d ? { action: d.action, signerName: d.signerName, at: dateTime(d.createdAt, ctx.business), statement: d.statement, comment: d.comment } : null,
  });
  return { pdf, name: `${v.snapshot.number}-v${v.version}.pdf`, version: v };
}

/** Excel and Google Sheets run cells that start with these characters, so they are neutralised. */
const cell = (v: unknown) => {
  let s = v == null ? "" : v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const csv = (rows: Record<string, unknown>[]) => rows.length ? [Object.keys(rows[0]).join(","), ...rows.map((r) => Object.values(r).map(cell).join(","))].join("\r\n") + "\r\n" : "";

export async function jobRecord(ctx: Ctx, jobId: string) {
  const { job, customer } = await getJob(ctx, jobId);
  const b = ctx.business, s = schema, out: Zippable = {};
  const label = docNumber("job", job.number);
  const when = (d: Date) => dateTime(d, b);
  const versions = await ctx.tx.select().from(s.documentVersions).where(eq(s.documentVersions.jobId, jobId)).orderBy(asc(s.documentVersions.createdAt));
  for (const v of versions) { const { pdf, name } = await versionPdf(ctx, v.id); out[`documents/${name}`] = new Uint8Array(pdf); }
  const files = await ctx.tx.select({ f: s.files, data: s.fileBlobs.data }).from(s.files).innerJoin(s.fileBlobs, eq(s.fileBlobs.fileId, s.files.id)).where(eq(s.files.jobId, jobId)).orderBy(asc(s.files.createdAt));
  files.forEach(({ f, data }, i) => { out[`files/${f.category}/${String(i + 1).padStart(3, "0")}-${f.name}`] = [new Uint8Array(data), { level: 0 }]; });
  const [f] = await loadBook(ctx, jobId);
  const activity = await ctx.tx.select().from(s.activity).where(eq(s.activity.jobId, jobId)).orderBy(asc(s.activity.createdAt), asc(s.activity.id));
  const approvals = await ctx.tx.select().from(s.approvals).where(eq(s.approvals.jobId, jobId)).orderBy(asc(s.approvals.createdAt));
  const requests = await ctx.tx.select().from(s.requests).where(eq(s.requests.jobId, jobId)).orderBy(asc(s.requests.createdAt));
  const notes = await ctx.tx.select().from(s.notes).where(eq(s.notes.jobId, jobId)).orderBy(asc(s.notes.createdAt));
  const doc = new Map(versions.map((v) => [v.id, `${v.snapshot.number} version ${v.version}`]));
  out["README.txt"] = strToU8([
    `Job record: ${job.name} (${label})`, `Customer: ${customer.name}`, `Business: ${b.name}`, `Exported: ${when(new Date())}`, "",
    `Agreed total, tax included: ${money(f.contractCents, b)}`, `Received: ${money(f.receivedCents, b)}`, "",
    "documents/    every version sent to the customer, as a PDF with their answer",
    "files/        photos, receipts and documents, as uploaded", "timeline.csv  everything that happened, in order",
    "approvals.csv who approved, declined, viewed or commented, when, and on which exact version",
    "requests.csv  the customer's requests, word for word, and how each was handled", "files.csv     a fingerprint (SHA-256) and upload time for each file", "notes.csv     job notes", "",
    "This is a record of what was entered in ScopeLock. The upload time is when a file reached ScopeLock, which may be later than when a photo was taken.",
  ].join("\r\n"));
  out["timeline.csv"] = strToU8(csv(activity.map((a) => ({ when: when(a.createdAt), who: a.actor, what: a.summary }))));
  out["approvals.csv"] = strToU8(csv(approvals.map((a) => ({ when: when(a.createdAt), action: a.action, name: a.signerName, document: doc.get(a.documentVersionId), comment: a.comment, statement: a.statement, ip: a.ip, device: a.userAgent, fingerprint: versions.find((v) => v.id === a.documentVersionId)?.sha256 }))));
  out["requests.csv"] = strToU8(csv(requests.flatMap((r) => { const items = f.items.filter((i) => i.requestId === r.id); return (items.length ? items : [null]).map((i) => ({ received: when(r.receivedAt), message: r.rawText, item: i?.text, reading: i?.classification, reason: i?.reason, decision: i?.decision })); })));
  out["files.csv"] = strToU8(csv(files.map(({ f: x }) => ({ name: x.name, type: x.category, uploaded: when(x.createdAt), by: x.uploadedBy, removed: x.removedAt ? when(x.removedAt) : "", caption: x.caption, sha256: x.sha256 }))));
  out["notes.csv"] = strToU8(csv(notes.map((n) => ({ when: when(n.createdAt), who: n.author, kind: n.kind, text: n.body }))));
  return { zip: zipSync(out), name: `${label}-${job.name.replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 50)}.zip` };
}

/** Everything the business has stored, except file contents, as spreadsheets plus one JSON file. */
export async function accountExport(ctx: Ctx) {
  const s = schema, out: Zippable = {}, all: Record<string, unknown[]> = {};
  const tables = {
    customers: s.customers, jobs: s.jobs, scope_items: s.scopeItems, quotes: s.quotes, change_orders: s.changeOrders, invoices: s.invoices, line_items: s.lineItems, requests: s.requests,
    request_items: s.requestItems, payments: s.payments, costs: s.costs, notes: s.notes, workers: s.workers, price_items: s.priceItems, appointments: s.appointments, activity: s.activity, approvals: s.approvals, document_versions: s.documentVersions, files: s.files,
  };
  for (const [name, t] of Object.entries(tables)) {
    const rows = (await ctx.tx.select().from(t)) as Record<string, unknown>[];
    all[name] = rows;
    out[`${name}.csv`] = strToU8(csv(rows));
  }
  out["everything.json"] = strToU8(JSON.stringify({ exportedAt: new Date(), business: ctx.business, ...all }, null, 2));
  return zipSync(out);
}

/** Columns an accountant can import. This is a file, not a live QuickBooks connection. */
export async function invoicesCsv(ctx: Ctx) {
  const book = await loadBook(ctx);
  const d = (c: number) => (c / 100).toFixed(2);
  return csv(book.flatMap((f) => f.invoices.filter((i) => i.status === "sent").map((i) => ({
    Invoice: docNumber("invoice", i.number), Customer: f.customer.name, Job: f.job.name, "Invoice date": i.issueDate, "Due date": i.dueDate, Subtotal: d(i.subtotalCents), Tax: d(i.taxCents), Total: d(i.totalCents), Paid: d(i.paidCents), Owing: d(i.dueCents), Status: i.state,
  }))));
}
