import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { authDb, closePool, schema, withScope } from "@/db";
import { hashPassword, parseShareToken, shareToken, verifyPassword } from "@/lib/crypto";
import { rateLimit } from "@/lib/rate-limit";
import { readFile, saveFile } from "@/lib/storage";
import { getJob, quoteOf } from "@/services/core";
import { sendQuote } from "@/services/documents";
import { createCustomer, createJob } from "@/services/jobs";
import { asCustomer, ensureLink, linkUrl, resolveLink, revokeLinks } from "@/services/links";
import { addCost, addNote } from "@/services/records";
import { priceItems } from "@/services/requests";
import { account, answer, approvedJob, livingRoomJob, nobody, portal, request, type Account } from "./helpers";

afterAll(closePool);
let a: Account, b: Account, jobA: string, jobB: string;
beforeAll(async () => {
  a = await account("Business A");
  b = await account("Business B");
  jobA = (await approvedJob(a)).job.id;
  jobB = (await approvedJob(b)).job.id;
});
/** Drizzle wraps database errors, so look at the cause. */
const dbError = (p: Promise<unknown>) => p.then(() => "no error", (e) => String(e.cause?.message ?? e.message));

describe("one business can't reach another", () => {
  it("sees only its own rows in every tenant table", async () => {
    const { rows } = await authDb().execute<{ table_name: string }>(sql`select table_name from information_schema.columns where table_schema='public' and column_name='business_id'`);
    expect(rows.length).toBeGreaterThan(20);
    for (const { table_name } of rows) {
      const n = await a.run(async (c) => (await c.tx.execute<{ n: number }>(sql`select count(*)::int n from ${sql.identifier(table_name)} where business_id <> ${a.business.id}`)).rows[0].n);
      expect(n, table_name).toBe(0);
      const none = (await authDb().execute<{ n: number }>(sql`select count(*)::int n from ${sql.identifier(table_name)}`)).rows[0].n;
      expect(none, `${table_name} with no tenant set`).toBe(0);
    }
  });
  it("has row-level security switched on for every tenant table", async () => {
    const { rows } = await authDb().execute<{ relname: string }>(sql`select c.relname from pg_class c join information_schema.columns i on i.table_name = c.relname and i.column_name = 'business_id' and i.table_schema='public' where c.relkind='r' and not c.relrowsecurity`);
    expect(rows).toEqual([]);
  });
  it("can't open, edit, send, share or bill another business's job by guessing its id", async () => {
    await expect(a.run((c) => getJob(c, jobB))).rejects.toThrow(/wasn't found/);
    await expect(a.run((c) => sendQuote(c, jobB))).rejects.toThrow(/wasn't found/);
    await expect(a.run((c) => ensureLink(c, jobB))).rejects.toThrow(/wasn't found/);
    expect(await a.run((c) => c.tx.update(schema.jobs).set({ name: "stolen" }).where(eq(schema.jobs.id, jobB)).returning())).toEqual([]);
    expect(await a.run((c) => c.tx.delete(schema.scopeItems).where(eq(schema.scopeItems.jobId, jobB)).returning())).toEqual([]);
    const { rows } = await b.run((c) => c.tx.execute(sql`select id from request_items limit 1`));
    expect(rows).toEqual([]);
  });
  it("can't write into another business, or link its own rows to another's", async () => {
    expect(await dbError(a.run((c) => c.tx.insert(schema.customers).values({ businessId: b.business.id, name: "x" })))).toMatch(/row-level security/);
    expect(await dbError(a.run((c) => c.tx.insert(schema.notes).values({ businessId: a.business.id, jobId: jobB, body: "x", author: "x" })))).toMatch(/foreign key/);
    const theirs = await b.run((c) => createCustomer(c, { ...nobody, name: "Theirs" }));
    await expect(a.run((c) => createJob(c, { customerId: theirs.id, name: "x", siteAddress: null, description: null, scope: [], lines: [] }))).rejects.toThrow(/wasn't found/);
  });
  it("can't price another business's requests", async () => {
    await request(b, jobB, "Can you paint the hallway?");
    const [i] = await b.run((c) => c.tx.select().from(schema.requestItems));
    await expect(a.run((c) => priceItems(c, [i.id]))).rejects.toThrow(/wasn't found/);
  });
});

describe("evidence can't be altered", () => {
  it("refuses to change or delete approvals, versions and history", async () => {
    for (const t of ["approvals", "document_versions", "activity"]) {
      expect(await dbError(a.run((c) => c.tx.execute(sql`delete from ${sql.identifier(t)}`)))).toMatch(/permission denied/);
      expect(await dbError(a.run((c) => c.tx.execute(sql`update ${sql.identifier(t)} set created_at = now()`)))).toMatch(/permission denied/);
    }
  });
  it("refuses to reword an approved scope or edit an approved quote", async () => {
    expect(await dbError(a.run((c) => c.tx.update(schema.scopeItems).set({ text: "x" }).where(eq(schema.scopeItems.jobId, jobA))))).toMatch(/approved agreement/);
    expect(await dbError(a.run((c) => c.tx.update(schema.quotes).set({ totalCents: 1 })))).toMatch(/cannot change/);
  });
  it("won't let the app delete a business without its owner", async () => {
    expect(await dbError(withScope({ businessId: b.business.id, userId: a.userId }, (tx) => tx.execute(sql`select purge_current_business()`)))).toMatch(/only the owner/);
    expect(await dbError(withScope({ businessId: b.business.id, userId: b.userId }, (tx) => tx.execute(sql`select purge_business_internal(${b.business.id})`)))).toMatch(/permission denied/);
  });
});

describe("customer links", () => {
  it("open one job only", async () => {
    const own = await livingRoomJob(a);
    const scope = await portal(a, own.id);
    await asCustomer(scope, async (c) => {
      expect((await c.tx.select().from(schema.jobs)).map((j) => j.id)).toEqual([own.id]);
      expect(new Set((await c.tx.select().from(schema.documentVersions)).map((v) => v.jobId)).has(jobA)).toBe(false);
      await expect(getJob(c, jobA)).rejects.toThrow(/wasn't found/);
    });
    const other = await a.run((c) => quoteOf(c, jobA));
    await expect(answer(scope, "quote", other.id, randomUUID())).rejects.toThrow(/wasn't found/);
  });
  it("can't read costs, requests, private notes or unshared files, even on their own job", async () => {
    const { job, scope } = await approvedJob(a);
    const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
    const [hidden, shown] = await a.run(async (c) => {
      await addCost(c, job.id, { kind: "material", description: "Paint", hours: null, amountCents: 5000, incurredOn: "2026-01-05" });
      await addNote(c, job.id, "note", "Customer is slow to pay");
      await addNote(c, job.id, "update", "We start Monday");
      return [await saveFile(c, { jobId: job.id, category: "receipt", name: "receipt.png", data: png }), await saveFile(c, { jobId: job.id, category: "after", name: "after.png", data: png, shared: true })];
    });
    await request(a, job.id, "Can you also paint the hallway?");
    await asCustomer(scope, async (c) => {
      for (const t of ["costs", "requests", "request_items", "appointments", "workers", "ai_runs", "price_items"]) expect((await c.tx.execute(sql`select 1 from ${sql.identifier(t)}`)).rows, t).toEqual([]);
      expect((await c.tx.select().from(schema.notes)).map((n) => n.body)).toEqual(["We start Monday"]);
      expect((await c.tx.select().from(schema.files)).map((f) => f.id)).toEqual([shown.id]);
      expect((await c.tx.execute<{ file_id: string }>(sql`select file_id from file_blobs`)).rows.map((r) => r.file_id)).toEqual([shown.id]);
      await expect(readFile(c, hidden.id)).rejects.toThrow(/wasn't found/);
    });
  });
  it("reject tampered, unknown, expired and switched-off links", async () => {
    const job = await livingRoomJob(a);
    const link = await a.run((c) => ensureLink(c, job.id));
    const token = link.url.split("/p/")[1];
    expect((await resolveLink(token)).ok).toBe(true);
    expect(await resolveLink(token.slice(0, -1) + (token.endsWith("A") ? "B" : "A"))).toEqual({ ok: false, why: "invalid" });
    expect(await resolveLink(shareToken(randomUUID()))).toEqual({ ok: false, why: "invalid" });
    expect(await resolveLink("../../etc/passwd")).toEqual({ ok: false, why: "invalid" });
    expect(parseShareToken(token)).toBe(link.id);
    await a.run((c) => c.tx.update(schema.shareLinks).set({ expiresAt: new Date(0) }).where(eq(schema.shareLinks.id, link.id)));
    expect(await resolveLink(token)).toEqual({ ok: false, why: "expired" });
    const fresh = await a.run((c) => ensureLink(c, job.id));
    await a.run((c) => revokeLinks(c, job.id));
    expect(await resolveLink(fresh.url.split("/p/")[1])).toEqual({ ok: false, why: "revoked" });
    expect(linkUrl("x")).toBe("http://localhost:3000/p/x");
  });
  it("viewing isn't approving", async () => {
    const job = await livingRoomJob(a);
    const v = await a.run((c) => sendQuote(c, job.id));
    const s = await portal(a, job.id);
    await asCustomer(s, (c) => c.tx.insert(schema.approvals).values({ businessId: s.businessId, jobId: s.jobId, documentVersionId: v.id, docId: v.docId, action: "viewed", linkId: s.linkId }));
    expect((await a.run((c) => quoteOf(c, job.id))).status).toBe("sent");
  });
});

describe("accounts", () => {
  it("hashes passwords with a unique salt", async () => {
    const [x, y] = await Promise.all([hashPassword("hunter2hunter2"), hashPassword("hunter2hunter2")]);
    expect(x).not.toBe(y);
    expect(await verifyPassword("hunter2hunter2", x)).toBe(true);
    expect(await verifyPassword("hunter2hunter3", x)).toBe(false);
  });
  it("stops repeated attempts", async () => {
    const who = randomUUID();
    for (let i = 0; i < 3; i++) await rateLimit("t", who, 3, 3600);
    await expect(rateLimit("t", who, 3, 3600)).rejects.toThrow(/Too many/);
  });
  it("deletes everything when the owner closes the account", async () => {
    const c = await account("Closing");
    await approvedJob(c);
    await withScope({ businessId: c.business.id, userId: c.userId }, (tx) => tx.execute(sql`select purge_current_business()`));
    expect(await c.run((x) => x.tx.select().from(schema.jobs))).toEqual([]);
    expect(await authDb().select().from(schema.users).where(eq(schema.users.id, c.userId))).toEqual([]);
    expect((await a.run((x) => x.tx.select().from(schema.jobs))).length).toBeGreaterThan(0);
  });
});
