import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { unzipSync, strFromU8 } from "fflate";
import { closePool, schema, withScope } from "@/db";
import { sniff, saveFile } from "@/lib/storage";
import { alertsFor, loadBook, sumBook } from "@/services/book";
import type { Ctx } from "@/services/core";
import { createDemo } from "@/services/demo";
import { accountExport, csv, invoicesCsv, jobRecord, versionPdf } from "@/services/exports";
import { sendQuote } from "@/services/documents";
import { asCustomer } from "@/services/links";
import { comment, portalView, recordViews } from "@/services/portal";
import { addCost, addNote, findClashes, saveAppointment, saveWorker } from "@/services/records";
import { account, livingRoomJob, portal, type Account } from "./helpers";

afterAll(closePool);
describe("the demo workspace", () => {
  let run: <T>(fn: (c: Ctx) => Promise<T>) => Promise<T>;
  beforeAll(async () => {
    const userId = await createDemo();
    const [m] = await withScope({ userId }, (tx) => tx.select().from(schema.memberships).where(eq(schema.memberships.userId, userId)));
    run = (fn) => withScope({ businessId: m.businessId, userId }, async (tx) => fn({ tx, business: (await tx.select().from(schema.businesses))[0], actor: "Sam" }));
  });
  it("is marked as a demo and exercises every part of the app", async () => {
    const { book, alerts, b } = await run(async (c) => { const book = await loadBook(c); return { book, alerts: await alertsFor(c, book), b: c.business }; });
    expect(b.isDemo).toBe(true);
    const t = sumBook(book);
    for (const k of ["protectedCents", "atRiskCents", "givenAwayCents", "owingCents", "overdueCents"] as const) expect(t[k], k).toBeGreaterThan(0);
    expect(new Set(alerts.map((a) => a.key.split(":")[0]))).toEqual(new Set(["before", "requests", "quote", "co", "overdue", "cost", "deposit", "after"]));
    expect(book.some((f) => f.profit.forecastProfitCents < 0)).toBe(true);
  });
  it("exports a complete, readable job record", async () => {
    const zip = await run(async (c) => jobRecord(c, (await loadBook(c)).find((f) => f.job.name === "Kitchen cabinets")!.job.id));
    const files = unzipSync(zip.zip);
    expect(Object.keys(files)).toEqual(expect.arrayContaining(["README.txt", "timeline.csv", "approvals.csv", "requests.csv", "files.csv", "documents/Q-1003-v1.pdf", "documents/CO-1-v1.pdf"]));
    expect(strFromU8(files["documents/Q-1003-v1.pdf"].subarray(0, 5))).toBe("%PDF-");
    expect(strFromU8(files["approvals.csv"])).toContain("Daniel Okafor");
  });
  it("exports the whole account and an accountant's file", async () => {
    const [zip, inv] = await run(async (c) => [await accountExport(c), await invoicesCsv(c)] as const);
    expect(JSON.parse(strFromU8(unzipSync(zip)["everything.json"])).customers.length).toBeGreaterThan(5);
    expect(inv.split("\r\n")[0]).toContain("Invoice,Customer");
    expect(strFromU8(unzipSync(zip)["everything.json"])).not.toContain("passwordHash");
  });
});

describe("files", () => {
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(50)]);
  it("judges type by content, not by name", () => {
    expect(sniff(Buffer.from("<svg onload=alert(1)>"))).toBeNull();
    expect(sniff(Buffer.from("<html>"))).toBeNull();
    expect(sniff(jpg)?.mime).toBe("image/jpeg");
  });
  it("refuses unsafe files and cleans names", async () => {
    const a = await account(), job = await livingRoomJob(a);
    await expect(a.run((c) => saveFile(c, { jobId: job.id, category: "before", name: "x.jpg", data: Buffer.from("<script>") }))).rejects.toThrow(/isn't supported/);
    await expect(a.run((c) => saveFile(c, { jobId: job.id, category: "before", name: "x.jpg", data: Buffer.alloc(0) }))).rejects.toThrow(/empty/);
    const f = await a.run((c) => saveFile(c, { jobId: job.id, category: "before", name: "../../etc/pass\nwd.exe", data: jpg }));
    expect(f.name).toMatch(/^[^/\\\n]+\.jpg$/);
  });
  it("defuses spreadsheet formulas", () => {
    expect(csv([{ a: '=HYPERLINK("x")', b: -5 }])).toBe('a,b\r\n"\'=HYPERLINK(""x"")",-5\r\n');
  });
});

describe("the customer's page", () => {
  let a: Account, jobId: string;
  beforeAll(async () => {
    a = await account();
    jobId = (await livingRoomJob(a)).id;
    await a.run(async (c) => { await addNote(c, jobId, "note", "SECRET internal note"); await addNote(c, jobId, "update", "Starting Monday"); });
  });
  it("shows nothing until something is sent, and never internal notes, costs or margins", async () => {
    const s = await portal(a, jobId);
    let v = await asCustomer(s, (c) => portalView(c, s));
    expect(v.docs).toEqual([]);
    await a.run((c) => sendQuote(c, jobId));
    v = await asCustomer(s, (c) => portalView(c, s));
    expect(v.docs).toHaveLength(1);
    expect(v.updates.map((u) => u.body)).toEqual(["Starting Monday"]);
    expect(JSON.stringify(v)).not.toMatch(/SECRET|costCents|margin/);
  });
  it("logs a view once an hour and keeps comments", async () => {
    const s = await portal(a, jobId);
    const v = await asCustomer(s, (c) => portalView(c, s));
    const id = v.docs[0].version.id;
    for (let i = 0; i < 3; i++) await asCustomer(s, (c) => recordViews(c, s, [id], "203.0.113.1", "x"));
    await asCustomer(s, (c) => comment(c, s, { versionId: id, name: "John", text: "Is primer included?", ip: "x", userAgent: "x" }));
    const rows = await a.run((c) => c.tx.select().from(schema.approvals).where(eq(schema.approvals.jobId, jobId)));
    expect(rows.map((r) => r.action).sort()).toEqual(["commented", "viewed"]);
  });
  it("can't read the customer list or staff through a customer link", async () => {
    await a.run((c) => saveWorker(c, null, { name: "Jo", phone: null, costRateCents: 3000, active: true }));
    await livingRoomJob(a);
    const s = await portal(a, jobId);
    await asCustomer(s, async (c) => {
      expect(await c.tx.select().from(schema.customers)).toHaveLength(1);
      expect(await c.tx.select().from(schema.workers)).toEqual([]);
    });
  });
  it("makes a PDF in a few currencies and scripts", async () => {
    const [v] = await a.run((c) => c.tx.select().from(schema.documentVersions));
    expect((await a.run((c) => versionPdf(c, v.id))).pdf.length).toBeGreaterThan(5000);
  });
});

describe("scheduling and costs", () => {
  it("spots clashes only when people overlap", async () => {
    const a = await account();
    await a.run((c) => saveWorker(c, null, { name: "Jo", phone: null, costRateCents: 3000, active: true }));
    const [w] = await a.run((c) => c.tx.select().from(schema.workers));
    const add = (from: string, to: string, who: string[]) => a.run((c) => saveAppointment(c, null, { jobId: null, title: "x", kind: "work", startsAt: `2026-07-01T${from}`, endsAt: `2026-07-01T${to}`, workerIds: who, notes: null }));
    expect((await add("09:00", "12:00", [w.id])).clashes).toEqual([]);
    expect((await add("12:00", "13:00", [w.id])).clashes).toEqual([]);
    expect((await add("11:00", "14:00", [])).clashes).toEqual([]);
    expect((await add("11:00", "12:30", [w.id])).clashes.map((x) => x.who)).toEqual(["Jo", "Jo"]);
    expect(findClashes(await a.run((c) => c.tx.select().from(schema.appointments))).size).toBe(3);
    await expect(add("12:00", "11:00", [])).rejects.toThrow(/after the start/);
  });
  it("prices hours at the contractor's cost rate", async () => {
    const a = await account(), job = await livingRoomJob(a);
    await a.run((c) => addCost(c, job.id, { kind: "labour", description: "Day 1", hours: 8, amountCents: null, incurredOn: "2026-01-05" }));
    expect((await a.run((c) => loadBook(c, job.id)))[0].profit.actualCostCents).toBe(8 * 3200);
    await expect(a.run((c) => addCost(c, job.id, { kind: "other", description: "x", hours: null, amountCents: 0, incurredOn: "2026-01-05" }))).rejects.toThrow(/above zero/);
  });
});
