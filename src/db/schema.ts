import { sql } from "drizzle-orm";
import {
  bigserial, boolean, customType, date, index, integer, jsonb, numeric, pgTable, primaryKey, text, timestamp,
  uniqueIndex, uuid,
} from "drizzle-orm/pg-core";
import type { LineBasis } from "@/lib/price-basis";
import type { JobType } from "@/lib/scope/job-type";
import type { AutomationSettings, RateSettings, TaxLine, TermsSettings } from "@/lib/settings";
import type { DocumentSnapshot } from "@/lib/snapshot";

/**
 * Table shapes only. Foreign keys, row-level security, append-only grants and triggers live in
 * drizzle/0001_security.sql, because tenant-safe keys are composite: (business_id, job_id) must match a
 * job in the SAME business. A plain job_id key would let one tenant point a row at another tenant's job.
 *
 * Money is integer cents. Tax rates are thousandths of a percent (9.975% = 9975).
 */
const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

const id = () => uuid("id").primaryKey().defaultRandom();
const tenant = () => uuid("business_id").notNull();
const at = (name: string) => timestamp(name, { withTimezone: true });
const created = () => at("created_at").notNull().defaultNow();
const cents = (name: string) => integer(name).notNull().default(0);

export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  name: text("name").notNull(),
  createdAt: created(),
});

export const sessions = pgTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull(),
  expiresAt: at("expires_at").notNull(),
  createdAt: created(),
}, (t) => [index("sessions_user").on(t.userId)]);

export const passwordResets = pgTable("password_resets", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull(),
  expiresAt: at("expires_at").notNull(),
  usedAt: at("used_at"),
});

/** One-time codes for getting back in without email. Only fingerprints are stored. */
export const recoveryCodes = pgTable("recovery_codes", {
  codeHash: text("code_hash").primaryKey(),
  userId: uuid("user_id").notNull(),
  usedAt: at("used_at"),
  createdAt: created(),
}, (t) => [index("recovery_codes_user").on(t.userId)]);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").notNull(),
  windowStart: at("window_start").notNull(),
  count: integer("count").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.key, t.windowStart] })]);

export const businesses = pgTable("businesses", {
  id: id(),
  name: text("name").notNull(),
  trade: text("trade").notNull().default("painting"),
  email: text("email"),
  phone: text("phone"),
  address: text("address"),
  city: text("city"),
  region: text("region"),
  postalCode: text("postal_code"),
  country: text("country").notNull().default("CA"),
  currency: text("currency").notNull().default("CAD"),
  locale: text("locale").notNull().default("en-CA"),
  timezone: text("timezone").notNull().default("America/Toronto"),
  units: text("units").notNull().default("imperial"),
  taxNumber: text("tax_number"),
  taxes: jsonb("taxes").$type<TaxLine[]>().notNull(),
  rates: jsonb("rates").$type<RateSettings>().notNull(),
  terms: jsonb("terms").$type<TermsSettings>().notNull(),
  automation: jsonb("automation").$type<AutomationSettings>().notNull(),
  brandColor: text("brand_color").notNull().default("#2F6B3A"),
  logoFileId: uuid("logo_file_id"),
  plan: text("plan").notNull().default("pro"),
  isDemo: boolean("is_demo").notNull().default(false),
  onboardedAt: at("onboarded_at"),
  createdAt: created(),
});

export const memberships = pgTable("memberships", {
  businessId: tenant(),
  userId: uuid("user_id").notNull(),
  role: text("role").$type<"owner" | "admin" | "viewer">().notNull().default("owner"),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.businessId, t.userId] })]);

export const counters = pgTable("counters", {
  businessId: tenant(),
  kind: text("kind").notNull(),
  value: integer("value").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.businessId, t.kind] })]);

export const customers = pgTable("customers", {
  id: id(),
  businessId: tenant(),
  name: text("name").notNull(),
  email: text("email"),
  phone: text("phone"),
  address: text("address"),
  city: text("city"),
  region: text("region"),
  postalCode: text("postal_code"),
  notes: text("notes"),
  createdAt: created(),
}, (t) => [uniqueIndex("customers_tenant").on(t.businessId, t.id)]);

export type JobStatus = "draft" | "quoted" | "approved" | "in_progress" | "completed" | "cancelled";

export const jobs = pgTable("jobs", {
  id: id(),
  businessId: tenant(),
  customerId: uuid("customer_id").notNull(),
  number: integer("number").notNull(),
  name: text("name").notNull(),
  siteAddress: text("site_address"),
  description: text("description"),
  status: text("status").$type<JobStatus>().notNull().default("draft"),
  startDate: date("start_date"),
  endDate: date("end_date"),
  progress: integer("progress").notNull().default(0),
  /** What sort of work it is, so finished jobs can be compared with new ones. See src/lib/scope/job-type.ts. */
  type: text("type").$type<JobType>(),
  completedAt: at("completed_at"),
  createdAt: created(),
}, (t) => [uniqueIndex("jobs_tenant").on(t.businessId, t.id), index("jobs_status").on(t.businessId, t.status)]);

export type ScopeKind = "included" | "excluded" | "condition" | "assumption";

export const scopeItems = pgTable("scope_items", {
  id: id(),
  businessId: tenant(),
  jobId: uuid("job_id").notNull(),
  kind: text("kind").$type<ScopeKind>().notNull(),
  text: text("text").notNull(),
  position: integer("position").notNull().default(0),
  /** Null for the original agreement; set when an approved change order added this line. */
  changeOrderId: uuid("change_order_id"),
  /** Set when the customer approves. A trigger rejects any later edit or delete. */
  lockedAt: at("locked_at"),
  createdAt: created(),
}, (t) => [index("scope_items_job").on(t.businessId, t.jobId)]);

export type DocStatus = "draft" | "sent" | "approved" | "declined" | "void";

const priced = () => ({
  taxes: jsonb("taxes").$type<TaxLine[]>().notNull(),
  discountCents: cents("discount_cents"),
  subtotalCents: cents("subtotal_cents"),
  taxCents: cents("tax_cents"),
  totalCents: cents("total_cents"),
});

export const quotes = pgTable("quotes", {
  id: id(),
  businessId: tenant(),
  jobId: uuid("job_id").notNull(),
  number: integer("number").notNull(),
  version: integer("version").notNull().default(0),
  status: text("status").$type<DocStatus>().notNull().default("draft"),
  ...priced(),
  depositCents: cents("deposit_cents"),
  notes: text("notes"),
  terms: text("terms"),
  validUntil: date("valid_until"),
  sentAt: at("sent_at"),
  decidedAt: at("decided_at"),
  createdAt: created(),
}, (t) => [uniqueIndex("quotes_tenant").on(t.businessId, t.id), uniqueIndex("quotes_job").on(t.jobId)]);

export const changeOrders = pgTable("change_orders", {
  id: id(),
  businessId: tenant(),
  jobId: uuid("job_id").notNull(),
  number: integer("number").notNull(),
  title: text("title").notNull(),
  reason: text("reason"),
  version: integer("version").notNull().default(0),
  status: text("status").$type<DocStatus>().notNull().default("draft"),
  ...priced(),
  daysImpact: numeric("days_impact", { precision: 5, scale: 1, mode: "number" }).notNull().default(0),
  sentAt: at("sent_at"),
  decidedAt: at("decided_at"),
  createdAt: created(),
}, (t) => [
  uniqueIndex("change_orders_tenant").on(t.businessId, t.id),
  uniqueIndex("change_orders_number").on(t.jobId, t.number),
]);

export const invoices = pgTable("invoices", {
  id: id(),
  businessId: tenant(),
  jobId: uuid("job_id").notNull(),
  number: integer("number").notNull(),
  version: integer("version").notNull().default(0),
  status: text("status").$type<"draft" | "sent" | "void">().notNull().default("draft"),
  ...priced(),
  issueDate: date("issue_date").notNull(),
  dueDate: date("due_date").notNull(),
  notes: text("notes"),
  terms: text("terms"),
  sentAt: at("sent_at"),
  createdAt: created(),
}, (t) => [uniqueIndex("invoices_tenant").on(t.businessId, t.id), index("invoices_job").on(t.jobId)]);

/** Which approved document each invoice bills. Unique keys make double-billing impossible. */
export const invoiceSources = pgTable("invoice_sources", {
  id: id(),
  businessId: tenant(),
  invoiceId: uuid("invoice_id").notNull(),
  quoteId: uuid("quote_id"),
  changeOrderId: uuid("change_order_id"),
}, (t) => [
  uniqueIndex("invoice_sources_quote").on(t.quoteId).where(sql`quote_id is not null`),
  uniqueIndex("invoice_sources_co").on(t.changeOrderId).where(sql`change_order_id is not null`),
]);

export type LineKind = "labour" | "material" | "equipment" | "subcontractor" | "fee";
export type CostKind = "labour" | "material" | "equipment" | "subcontractor" | "other";

export const lineItems = pgTable("line_items", {
  id: id(),
  businessId: tenant(),
  jobId: uuid("job_id").notNull(),
  quoteId: uuid("quote_id"),
  changeOrderId: uuid("change_order_id"),
  invoiceId: uuid("invoice_id"),
  kind: text("kind").$type<LineKind>().notNull(),
  description: text("description").notNull(),
  quantity: numeric("quantity", { precision: 12, scale: 2, mode: "number" }).notNull().default(1),
  unit: text("unit").notNull().default("ea"),
  unitPriceCents: cents("unit_price_cents"),
  amountCents: cents("amount_cents"),
  /** What this line is expected to cost the contractor. Never shown to the customer. */
  costCents: cents("cost_cents"),
  /** Optional extras on a quote: offered, but outside the total until the customer picks them. */
  optional: boolean("optional").notNull().default(false),
  selected: boolean("selected").notNull().default(true),
  /** Where the cost came from. Private to the contractor, like the cost itself. */
  basis: jsonb("basis").$type<LineBasis>(),
  position: integer("position").notNull().default(0),
}, (t) => [index("line_items_quote").on(t.quoteId), index("line_items_co").on(t.changeOrderId), index("line_items_inv").on(t.invoiceId)]);

export type Classification = "included" | "potential" | "additional" | "unclear";
export type Decision = "pending" | "billable" | "included" | "goodwill" | "declined" | "clarify";
export type Evidence = { scopeItemId: string; kind: ScopeKind; text: string };

export const requests = pgTable("requests", {
  id: id(),
  businessId: tenant(),
  jobId: uuid("job_id").notNull(),
  channel: text("channel").notNull().default("text"),
  rawText: text("raw_text").notNull(),
  engine: text("engine").notNull(),
  engineNote: text("engine_note"),
  draftReply: text("draft_reply"),
  receivedAt: at("received_at").notNull().defaultNow(),
  createdAt: created(),
}, (t) => [uniqueIndex("requests_tenant").on(t.businessId, t.id), index("requests_job").on(t.jobId)]);

export const requestItems = pgTable("request_items", {
  id: id(),
  businessId: tenant(),
  jobId: uuid("job_id").notNull(),
  requestId: uuid("request_id").notNull(),
  text: text("text").notNull(),
  classification: text("classification").$type<Classification>().notNull(),
  confidence: integer("confidence").notNull(),
  reason: text("reason").notNull(),
  evidence: jsonb("evidence").$type<Evidence[]>().notNull(),
  action: text("action").notNull(),
  suggestedHours: numeric("suggested_hours", { precision: 8, scale: 2, mode: "number" }),
  suggestedMaterialsCents: integer("suggested_materials_cents"),
  /** What the suggestion was worked out from, in plain words. */
  basis: text("basis"),
  decision: text("decision").$type<Decision>().notNull().default("pending"),
  /** The contractor's own estimate of what a freebie was worth. */
  goodwillCents: cents("goodwill_cents"),
  changeOrderId: uuid("change_order_id"),
  decidedAt: at("decided_at"),
  position: integer("position").notNull().default(0),
  createdAt: created(),
}, (t) => [index("request_items_job").on(t.jobId), index("request_items_decision").on(t.businessId, t.decision)]);

/** Append-only. Exactly what the customer was shown, with a hash of the content. */
export const documentVersions = pgTable("document_versions", {
  id: id(),
  businessId: tenant(),
  jobId: uuid("job_id").notNull(),
  docType: text("doc_type").$type<"quote" | "change_order" | "invoice">().notNull(),
  docId: uuid("doc_id").notNull(),
  version: integer("version").notNull(),
  snapshot: jsonb("snapshot").$type<DocumentSnapshot>().notNull(),
  sha256: text("sha256").notNull(),
  createdAt: created(),
}, (t) => [uniqueIndex("document_versions_unique").on(t.docId, t.version), uniqueIndex("document_versions_tenant").on(t.businessId, t.id)]);

/** Append-only. Viewing a document is recorded here too, and is never treated as approval. */
export const approvals = pgTable("approvals", {
  id: id(),
  businessId: tenant(),
  jobId: uuid("job_id").notNull(),
  documentVersionId: uuid("document_version_id").notNull(),
  docId: uuid("doc_id").notNull(),
  action: text("action").$type<"viewed" | "approved" | "declined" | "commented" | "change_asked">().notNull(),
  signerName: text("signer_name"),
  comment: text("comment"),
  statement: text("statement"),
  linkId: uuid("link_id").notNull(),
  ip: text("ip"),
  userAgent: text("user_agent"),
  createdAt: created(),
}, (t) => [
  index("approvals_doc").on(t.docId),
  uniqueIndex("approvals_one_decision").on(t.documentVersionId).where(sql`action in ('approved','declined')`),
]);

export const shareLinks = pgTable("share_links", {
  id: id(),
  businessId: tenant(),
  jobId: uuid("job_id").notNull(),
  expiresAt: at("expires_at").notNull(),
  revokedAt: at("revoked_at"),
  lastViewedAt: at("last_viewed_at"),
  createdAt: created(),
}, (t) => [index("share_links_job").on(t.jobId)]);

export const payments = pgTable("payments", {
  id: id(),
  businessId: tenant(),
  jobId: uuid("job_id").notNull(),
  /** Null while a deposit waits for an invoice to be applied to. */
  invoiceId: uuid("invoice_id"),
  kind: text("kind").$type<"payment" | "deposit" | "refund">().notNull().default("payment"),
  amountCents: integer("amount_cents").notNull(),
  method: text("method").notNull().default("e-transfer"),
  receivedOn: date("received_on").notNull(),
  note: text("note"),
  createdAt: created(),
}, (t) => [index("payments_job").on(t.jobId)]);

export const costs = pgTable("costs", {
  id: id(),
  businessId: tenant(),
  jobId: uuid("job_id").notNull(),
  kind: text("kind").$type<CostKind>().notNull(),
  description: text("description").notNull(),
  hours: numeric("hours", { precision: 8, scale: 2, mode: "number" }),
  amountCents: integer("amount_cents").notNull(),
  incurredOn: date("incurred_on").notNull(),
  fileId: uuid("file_id"),
  workerId: uuid("worker_id"),
  createdAt: created(),
}, (t) => [index("costs_job").on(t.jobId)]);

export type PriceUse = "walls" | "ceiling" | "trim" | "primer";

/** What materials cost this contractor. Every price keeps its supplier and the date it was true. */
export const priceItems = pgTable("price_items", {
  id: id(),
  businessId: tenant(),
  supplier: text("supplier").notNull().default(""),
  code: text("code"),
  name: text("name").notNull(),
  unit: text("unit").notNull().default("ea"),
  costCents: integer("cost_cents").notNull(),
  /** Square feet one unit covers, one coat. */
  coverageSqft: numeric("coverage_sqft", { precision: 8, scale: 1, mode: "number" }),
  /** The surface new quotes use this for. One product per surface. */
  useFor: text("use_for").$type<PriceUse>(),
  /** The supplier and product code (or name), so a newer list updates the same product. */
  matchKey: text("match_key").notNull(),
  source: text("source").$type<"typed" | "file">().notNull().default("typed"),
  fileName: text("file_name"),
  pricedOn: date("priced_on").notNull(),
  previousCents: integer("previous_cents"),
  previousOn: date("previous_on"),
  createdAt: created(),
}, (t) => [
  uniqueIndex("price_items_match").on(t.businessId, t.matchKey), index("price_items_name").on(t.businessId, t.name),
  uniqueIndex("price_items_use").on(t.businessId, t.useFor).where(sql`use_for is not null`),
]);

export type FileCategory = "before" | "during" | "after" | "receipt" | "document" | "customer_upload" | "logo";

export const files = pgTable("files", {
  id: id(),
  businessId: tenant(),
  jobId: uuid("job_id"),
  category: text("category").$type<FileCategory>().notNull(),
  name: text("name").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  sha256: text("sha256").notNull(),
  caption: text("caption"),
  uploadedBy: text("uploaded_by").$type<"contractor" | "customer">().notNull().default("contractor"),
  shared: boolean("shared").notNull().default(false),
  removedAt: at("removed_at"),
  createdAt: created(),
}, (t) => [uniqueIndex("files_tenant").on(t.businessId, t.id), index("files_job").on(t.jobId)]);

/** File bytes sit in Postgres behind the same row-level security. See src/lib/storage.ts to swap this out. */
export const fileBlobs = pgTable("file_blobs", {
  fileId: uuid("file_id").primaryKey(),
  businessId: tenant(),
  data: bytea("data").notNull(),
});

export const notes = pgTable("notes", {
  id: id(),
  businessId: tenant(),
  jobId: uuid("job_id").notNull(),
  kind: text("kind").$type<"note" | "message_in" | "message_out" | "update" | "reply">().notNull().default("note"),
  body: text("body").notNull(),
  author: text("author").notNull(),
  createdAt: created(),
}, (t) => [index("notes_job").on(t.jobId)]);

export const workers = pgTable("workers", {
  id: id(),
  businessId: tenant(),
  name: text("name").notNull(),
  phone: text("phone"),
  costRateCents: cents("cost_rate_cents"),
  active: boolean("active").notNull().default(true),
  createdAt: created(),
}, (t) => [uniqueIndex("workers_tenant").on(t.businessId, t.id)]);

export const appointments = pgTable("appointments", {
  id: id(),
  businessId: tenant(),
  jobId: uuid("job_id"),
  title: text("title").notNull(),
  kind: text("kind").notNull().default("work"),
  startsAt: at("starts_at").notNull(),
  endsAt: at("ends_at").notNull(),
  workerIds: jsonb("worker_ids").$type<string[]>().notNull().default([]),
  notes: text("notes"),
  createdAt: created(),
}, (t) => [index("appointments_time").on(t.businessId, t.startsAt)]);

/** Append-only history. `actor` is a person's name, "Customer" or "ScopeLock". */
export const activity = pgTable("activity", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  businessId: tenant(),
  jobId: uuid("job_id"),
  actor: text("actor").notNull(),
  type: text("type").notNull(),
  summary: text("summary").notNull(),
  data: jsonb("data").$type<Record<string, unknown>>(),
  createdAt: created(),
}, (t) => [index("activity_recent").on(t.businessId, t.createdAt), index("activity_job").on(t.jobId)]);

export const alertSnoozes = pgTable("alert_snoozes", {
  businessId: tenant(),
  alertKey: text("alert_key").notNull(),
  until: at("until").notNull(),
}, (t) => [primaryKey({ columns: [t.businessId, t.alertKey] })]);

export const aiRuns = pgTable("ai_runs", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  businessId: tenant(),
  feature: text("feature").notNull(),
  engine: text("engine").notNull(),
  ok: boolean("ok").notNull(),
  error: text("error"),
  ms: integer("ms").notNull(),
  inputTokens: integer("input_tokens"),
  outputTokens: integer("output_tokens"),
  createdAt: created(),
}, (t) => [index("ai_runs_recent").on(t.businessId, t.createdAt)]);
