import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, schema } from "@/db";
import { computeTotals } from "@/lib/money";
import { snapshotHash } from "@/lib/snapshot";
import { alertsFor, loadBook, monthly, sumBook } from "@/services/book";
import { currentScope, getJob, latestVersion, linesOf, quoteOf } from "@/services/core";
import { createChangeOrder, saveChangeOrder, saveQuote, sendChangeOrder, sendQuote, voidChangeOrder } from "@/services/documents";
import { billable, createInvoice, getInvoice, invoiceContent, recordPayment, sendInvoice, updateInvoice, voidInvoice } from "@/services/invoices";
import { setJobStatus } from "@/services/jobs";
import { decideItem, priceItems } from "@/services/requests";
import { account, answer, approvedJob, livingRoomJob, portal, request } from "./helpers";

afterAll(closePool);
const items = (a: Awaited<ReturnType<typeof account>>, jobId: string) => a.run((c) => c.tx.select().from(schema.requestItems).where(eq(schema.requestItems.jobId, jobId)).orderBy(schema.requestItems.position));
const pay = (jobId: string, invoiceId: string | null, amountCents: number, kind: "payment" | "deposit" | "refund" = "payment") => ({ jobId, invoiceId, kind, amountCents, method: "e-transfer", receivedOn: "2026-01-05", note: null });

describe.concurrent("customer to payment, start to finish", () => {
  it("runs the whole workflow with the right money at every step", async () => {
    const a = await account();
    const job = await livingRoomJob(a);
    // Quote: $1,200 + 13% HST
    const v = await a.run((c) => sendQuote(c, job.id));
    expect(v.snapshot.totalCents).toBe(135_600);
    const link = await portal(a, job.id);
    await answer(link, "quote", v.docId, v.id);
    expect((await a.run((c) => getJob(c, job.id))).job.status).toBe("approved");
    await a.run((c) => recordPayment(c, pay(job.id, null, 33_900, "deposit")));
    await a.run((c) => setJobStatus(c, job.id, "in_progress"));

    // Extra work: two asks found, two priced into a change order
    await request(a, job.id, "Can you also paint the hallway and repair the large hole near the entrance?");
    const found = await items(a, job.id);
    expect(found.map((i) => i.classification)).toEqual(["additional", "additional"]);
    const co = await a.run((c) => priceItems(c, found.map((i) => i.id)));
    const cv = await a.run((c) => sendChangeOrder(c, co.id));
    expect(cv.snapshot.previousTotalCents).toBe(135_600);
    expect(cv.snapshot.revisedTotalCents).toBe(135_600 + co.totalCents);

    // Not approved yet: it can't be billed or counted
    expect((await a.run((c) => billable(c, job.id))).changeOrders).toEqual([]);
    let [f] = await a.run((c) => loadBook(c));
    expect([f.contractCents, f.protectedCents, f.atRiskCents]).toEqual([135_600, 0, co.subtotalCents]);

    await answer(link, "change_order", co.id, cv.id);
    [f] = await a.run((c) => loadBook(c));
    expect([f.contractCents, f.protectedCents, f.atRiskCents]).toEqual([135_600 + co.totalCents, co.subtotalCents, 0]);

    // The approved extra is now part of the agreement, so asking again is "included"
    const again = await request(a, job.id, "Can you paint the hallway?");
    expect(again.result.findings[0].evidence.some((e) => /hallway/i.test(e.text))).toBe(true);

    await a.run((c) => setJobStatus(c, job.id, "completed"));
    const inv = await a.run((c) => createInvoice(c, job.id));
    await a.run((c) => sendInvoice(c, inv.id));
    let view = await a.run((c) => getInvoice(c, inv.id));
    expect(view.inv.totalCents).toBe(135_600 + co.totalCents);
    expect(view.dueCents).toBe(135_600 + co.totalCents - 33_900);
    await a.run((c) => recordPayment(c, pay(job.id, inv.id, view.dueCents)));
    view = await a.run((c) => getInvoice(c, inv.id));
    expect(view.state).toBe("paid");
    const types = (await a.run((c) => c.tx.select().from(schema.activity))).map((x) => x.type);
    expect(types).toEqual(expect.arrayContaining(["quote.sent", "quote.approved", "request.logged", "change_order.approved", "invoice.sent", "payment.payment"]));
  });
});

describe.concurrent("approvals", () => {
  it("records who, when, which version, the statement and a matching fingerprint", async () => {
    const a = await account();
    const { quoteId } = await approvedJob(a);
    const [row] = await a.run((c) => c.tx.select().from(schema.approvals));
    const v = (await a.run((c) => latestVersion(c, quoteId)))!;
    expect(row).toMatchObject({ action: "approved", signerName: "John Smith", documentVersionId: v.id, ip: "203.0.113.9" });
    expect(row.statement).toContain("I have read this document");
    expect(snapshotHash(v.snapshot)).toBe(v.sha256);
  });
  it("refuses an answer to a version that has since changed", async () => {
    const a = await account();
    const job = await livingRoomJob(a);
    const v1 = await a.run((c) => sendQuote(c, job.id));
    const link = await portal(a, job.id);
    const q = await a.run((c) => quoteOf(c, job.id));
    await a.run(async (c) => saveQuote(c, job.id, { lines: await linesOf(c, { quoteId: q.id }), discountCents: 0, taxes: q.taxes, depositCents: 0, notes: null, terms: null, validUntil: null }, [{ kind: "included", text: "Paint walls" }]));
    await expect(answer(link, "quote", v1.docId, v1.id)).rejects.toThrow(/updating this/);
    await a.run((c) => sendQuote(c, job.id));
    await expect(answer(link, "quote", v1.docId, v1.id)).rejects.toThrow(/updated after you opened it/);
  });
  it("accepts only one answer when two arrive together", async () => {
    const a = await account();
    const job = await livingRoomJob(a);
    const v = await a.run((c) => sendQuote(c, job.id));
    const link = await portal(a, job.id);
    const r = await Promise.allSettled([answer(link, "quote", v.docId, v.id), answer(link, "quote", v.docId, v.id, "declined"), answer(link, "quote", v.docId, v.id)]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await a.run((c) => c.tx.select().from(schema.approvals))).toHaveLength(1);
  });
  it("won't approve an expired quote", async () => {
    const a = await account();
    const job = await livingRoomJob(a);
    const v = await a.run((c) => sendQuote(c, job.id));
    await a.run((c) => c.tx.update(schema.quotes).set({ validUntil: "2020-01-01" }));
    await expect(answer(await portal(a, job.id), "quote", v.docId, v.id)).rejects.toThrow(/expired/);
  });
  it("prices the extras the customer picked, into a new version", async () => {
    const a = await account();
    const job = await livingRoomJob(a);
    const q = await a.run((c) => quoteOf(c, job.id));
    await a.run(async (c) => saveQuote(c, job.id, {
      lines: [...(await linesOf(c, { quoteId: q.id })), { kind: "labour", description: "Paint ceiling", quantity: 1, unit: "job", unitPriceCents: 20_000, costCents: 9000, optional: true }],
      discountCents: 0, taxes: q.taxes, depositCents: 0, notes: null, terms: null, validUntil: null,
    }, [{ kind: "included", text: "Paint living room walls" }]));
    const v = await a.run((c) => sendQuote(c, job.id));
    expect(v.snapshot.totalCents).toBe(135_600);
    const done = await answer(await portal(a, job.id), "quote", v.docId, v.id, "approved", [v.snapshot.lines.find((l) => l.optional)!.id]);
    expect([done.version, done.snapshot.totalCents]).toEqual([2, 158_200]);
    expect((await a.run((c) => currentScope(c, job.id))).map((s) => s.text)).toContain("Paint ceiling");
  });
  it("reissues other open change orders with the right project total", async () => {
    const a = await account();
    const { job, scope } = await approvedJob(a);
    const make = (title: string, cents: number) => a.run(async (c) => {
      const co = await createChangeOrder(c, job.id, { title, reason: null, scope: [title], lines: [{ kind: "labour", description: title, quantity: 1, unit: "job", unitPriceCents: cents, costCents: 0 }], discountCents: 0, taxes: [], daysImpact: 1 });
      return { co, v: await sendChangeOrder(c, co.id) };
    });
    const one = await make("Hallway", 10_000), two = await make("Ceiling", 5000);
    await answer(scope, "change_order", one.co.id, one.v.id);
    await expect(answer(scope, "change_order", two.co.id, two.v.id)).rejects.toThrow(/updated after/);
    const latest = (await a.run((c) => latestVersion(c, two.co.id)))!;
    expect([latest.version, latest.snapshot.previousTotalCents, latest.snapshot.revisedTotalCents]).toEqual([2, 145_600, 150_600]);
  });
});

describe.concurrent("change orders", () => {
  it("can't be made before there's an approved agreement", async () => {
    const a = await account();
    const job = await livingRoomJob(a);
    await request(a, job.id, "Can you paint the hallway?");
    const [i] = await items(a, job.id);
    await expect(a.run((c) => priceItems(c, [i.id]))).rejects.toThrow(/isn't approved yet/);
  });
  it("can be edited, re-sent and cancelled, but not once approved", async () => {
    const a = await account();
    const { job, scope } = await approvedJob(a);
    await request(a, job.id, "Can you paint the hallway?");
    const [i] = await items(a, job.id);
    const co = await a.run((c) => priceItems(c, [i.id]));
    await expect(a.run((c) => priceItems(c, [i.id]))).rejects.toThrow(/already on a change order/);
    const input = { title: "Hallway walls", reason: null, scope: ["Paint hallway walls"], lines: [{ kind: "labour" as const, description: "Hallway", quantity: 4, unit: "hr", unitPriceCents: 7000, costCents: 0 }], discountCents: 0, taxes: job && a.business.taxes, daysImpact: 1 };
    await a.run((c) => saveChangeOrder(c, co.id, input));
    const v = await a.run((c) => sendChangeOrder(c, co.id));
    expect(v.snapshot.totalCents).toBe(31_640);
    await a.run((c) => voidChangeOrder(c, co.id));
    expect((await items(a, job.id))[0]).toMatchObject({ decision: "pending", changeOrderId: null });
    const co2 = await a.run((c) => priceItems(c, [i.id]));
    const v2 = await a.run((c) => sendChangeOrder(c, co2.id));
    await answer(scope, "change_order", co2.id, v2.id);
    await expect(a.run((c) => saveChangeOrder(c, co2.id, input))).rejects.toThrow(/approved/);
    await expect(a.run((c) => voidChangeOrder(c, co2.id))).rejects.toThrow(/approved/);
  });
  it("won't send work with no hours or quantity, or make up a price for it", async () => {
    const a = await account(), { job } = await approvedJob(a);
    await request(a, job.id, "Could you take down the wallpaper in the bedroom?");
    const [item] = await items(a, job.id);
    expect(item).toMatchObject({ suggestedHours: null, suggestedMaterialsCents: null });
    const co = await a.run((c) => priceItems(c, [item.id]));
    expect(co.totalCents).toBe(0);
    await expect(a.run((c) => sendChangeOrder(c, co.id))).rejects.toThrow(/no quantity yet/);
  });
  it("shows the value of free work and counts it as given away", async () => {
    const a = await account();
    const { job } = await approvedJob(a);
    await request(a, job.id, "Can you paint the hallway?");
    const [i] = await items(a, job.id);
    const co = await a.run((c) => priceItems(c, [i.id], { free: true }));
    expect(co.totalCents).toBe(0);
    expect(co.discountCents).toBeGreaterThan(0);
    const t = sumBook(await a.run((c) => loadBook(c)));
    expect([t.givenAwayCents, t.protectedCents]).toEqual([co.discountCents, 0]);
  });
});

describe.concurrent("invoices", () => {
  it("never include declined or unanswered extras", async () => {
    const a = await account();
    const { job, scope } = await approvedJob(a);
    await request(a, job.id, "Can you paint the hallway? Can you paint the ceiling too?");
    const [x, y] = await items(a, job.id);
    const no = await a.run((c) => priceItems(c, [x.id]));
    const nv = await a.run((c) => sendChangeOrder(c, no.id));
    await answer(scope, "change_order", no.id, nv.id, "declined");
    const waiting = await a.run((c) => priceItems(c, [y.id]));
    await a.run((c) => sendChangeOrder(c, waiting.id));
    const inv = await a.run((c) => createInvoice(c, job.id));
    expect((await a.run((c) => getInvoice(c, inv.id))).inv.totalCents).toBe(135_600);
    expect((await a.run((c) => currentScope(c, job.id))).some((s) => s.changeOrderId)).toBe(false);
  });
  it("can't bill the same work twice, even at the same moment", async () => {
    const a = await account();
    const { job } = await approvedJob(a);
    const r = await Promise.allSettled([a.run((c) => createInvoice(c, job.id)), a.run((c) => createInvoice(c, job.id))]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  });
  it("adds up to exactly what was approved, cent for cent", async () => {
    const a = await account();
    const { job, scope } = await approvedJob(a);
    let agreed = 135_600;
    for (const cents of [3333, 7777, 1111]) {
      const co = await a.run((c) => createChangeOrder(c, job.id, { title: "x", reason: null, scope: ["x"], lines: [{ kind: "labour", description: "x", quantity: 1, unit: "ea", unitPriceCents: cents, costCents: 0 }], discountCents: 0, taxes: a.business.taxes, daysImpact: 0 }));
      const v = await a.run((c) => sendChangeOrder(c, co.id));
      await answer(scope, "change_order", co.id, v.id);
      agreed += co.totalCents;
    }
    const inv = await a.run((c) => createInvoice(c, job.id));
    const c = await a.run((x) => invoiceContent(x, inv.id, 0));
    expect(c.totalCents).toBe(agreed);
    expect(c.subtotalCents + c.taxLines.reduce((t, l) => t + l.amountCents, 0)).toBe(c.totalCents);
  });
  it("supports a last-minute discount, cancelling, and re-billing with the deposit kept", async () => {
    const a = await account();
    const { job } = await approvedJob(a);
    await a.run((c) => recordPayment(c, pay(job.id, null, 10_000, "deposit")));
    const inv = await a.run((c) => createInvoice(c, job.id));
    await a.run((c) => updateInvoice(c, inv.id, { discountCents: 10_000, issueDate: "2026-01-01", dueDate: "2026-01-15", notes: null, terms: null }));
    expect((await a.run((c) => getInvoice(c, inv.id))).inv.totalCents).toBe(124_300);
    await a.run((c) => sendInvoice(c, inv.id));
    await expect(a.run((c) => updateInvoice(c, inv.id, { discountCents: 0, issueDate: "2026-01-01", dueDate: "2026-01-15", notes: null, terms: null }))).rejects.toThrow(/already sent/);
    await a.run((c) => voidInvoice(c, inv.id));
    const next = await a.run((c) => createInvoice(c, job.id));
    expect((await a.run((c) => getInvoice(c, next.id))).paidCents).toBe(10_000);
  });
  it("rejects overpayments and excess refunds", async () => {
    const a = await account();
    const { job } = await approvedJob(a);
    const inv = await a.run((c) => createInvoice(c, job.id));
    await a.run((c) => sendInvoice(c, inv.id));
    await expect(a.run((c) => recordPayment(c, pay(job.id, inv.id, 135_601)))).rejects.toThrow(/owing/);
    await expect(a.run((c) => recordPayment(c, pay(job.id, inv.id, 1, "refund")))).rejects.toThrow(/refund up to/);
  });
});

describe.concurrent("reminders and reports", () => {
  it("raises, snoozes and clears the right alerts", async () => {
    const a = await account();
    const job = await livingRoomJob(a);
    await a.run((c) => sendQuote(c, job.id));
    const alerts = () => a.run(async (c) => alertsFor(c, await loadBook(c)));
    expect(await alerts()).toEqual([]);
    await a.run((c) => c.tx.update(schema.quotes).set({ sentAt: new Date(Date.now() - 5 * 86_400_000) }));
    const [al] = await alerts();
    expect(al.title).toContain("No answer");
    expect(al.reminder!.body).toContain("{link}");
    await a.run((c) => c.tx.insert(schema.alertSnoozes).values({ businessId: a.business.id, alertKey: al.key, until: new Date(Date.now() + 86_400_000) }));
    expect(await alerts()).toEqual([]);
  });
  it("warns about unpriced requests, overdue invoices and cost overruns", async () => {
    const a = await account();
    const { job } = await approvedJob(a);
    await request(a, job.id, "Can you paint the hallway?");
    const inv = await a.run((c) => createInvoice(c, job.id));
    await a.run((c) => sendInvoice(c, inv.id));
    await a.run((c) => c.tx.update(schema.invoices).set({ dueDate: "2026-01-01", issueDate: "2025-12-01" }));
    await a.run((c) => c.tx.insert(schema.costs).values({ businessId: a.business.id, jobId: job.id, kind: "material", description: "Paint", amountCents: 90_000, incurredOn: "2026-01-01" }));
    const keys = (await a.run(async (c) => alertsFor(c, await loadBook(c)))).map((x) => x.key.split(":")[0]);
    expect(keys).toEqual(expect.arrayContaining(["requests", "overdue", "cost"]));
  });
  it("reports invoiced work minus costs by month", async () => {
    const a = await account();
    const { job } = await approvedJob(a);
    const inv = await a.run((c) => createInvoice(c, job.id));
    await a.run((c) => sendInvoice(c, inv.id));
    await a.run((c) => c.tx.execute(sql`insert into costs (business_id, job_id, kind, description, amount_cents, incurred_on) values (${a.business.id}, ${job.id}, 'labour', 'x', 50000, current_date)`));
    const m = await a.run((c) => monthly(c));
    expect(m).toHaveLength(6);
    expect(m.reduce((t, x) => t + x.profitCents, 0)).toBe(70_000);
  });
  it("keeps a contractor's costs out of customer documents", async () => {
    const a = await account();
    const { quoteId } = await approvedJob(a);
    const v = (await a.run((c) => latestVersion(c, quoteId)))!;
    expect(JSON.stringify(v.snapshot)).not.toMatch(/cost|margin|profit/i);
    expect(computeTotals(await a.run((c) => linesOf(c, { quoteId })), 0, []).costCents).toBeGreaterThan(0);
  });
  it("lets a contractor overrule the engine", async () => {
    const a = await account();
    const { job } = await approvedJob(a);
    await request(a, job.id, "Can you paint the hallway?");
    const [i] = await items(a, job.id);
    await a.run((c) => decideItem(c, i.id, "included"));
    expect(sumBook(await a.run((c) => loadBook(c))).atRiskCents).toBe(0);
  });
});
