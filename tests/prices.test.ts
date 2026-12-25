import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, schema } from "@/db";
import { addDays, today } from "@/lib/format";
import { basisText, confidence } from "@/lib/price-basis";
import { guessColumns, parseCsv, readMoney, readRows, readUnit } from "@/lib/price-list";
import { guessJobType } from "@/lib/scope/job-type";
import { draftWithRules, priceItems } from "@/lib/scope/draft";
import { painting } from "@/lib/scope/painting";
import { DEFAULT_AUTOMATION, DEFAULT_RATES, withDefaults } from "@/lib/settings";
import { alertsFor, loadBook, type JobFigures } from "@/services/book";
import { createInvoice, getInvoice, recordPayment, updateInvoice, voidInvoice } from "@/services/invoices";
import { setJobStatus } from "@/services/jobs";
import { learn, suggestionsFor } from "@/services/learning";
import { asCustomer } from "@/services/links";
import { comment, portalView } from "@/services/portal";
import { chosenProducts, importPrices, removeSupplier, savePrice, searchPrices, type PriceInput } from "@/services/prices";
import { addCost, saveWorker } from "@/services/records";
import { TOOLS, route } from "@/services/assistant";
import { linesOf } from "@/services/core";
import { account, answer, approvedJob, livingRoomJob, portal, request } from "./helpers";
import { saveChangeOrder, sendChangeOrder } from "@/services/documents";
import { priceItems as priceRequests } from "@/services/requests";

afterAll(closePool);
const now = today("America/Toronto");
const LIST = `Sample Paint Supply Ltd,,,,\r\nPrepared for: contractor accounts,,,,\r\nSKU,Description,Size,List Price,Your Price\r\n1001,"Eggshell, white base",GAL,"$82.99","$54.10"\r\n1002,Ceiling flat 5 gal,Pail,"$240.00","$1,189.50"\r\n1003,Roller sleeve,EA,12.99,call\r\n,,,,\r\n1001,"Eggshell, white base",GAL,"$82.99","$54.10"\r\n1004,Free sample,EA,0,0\r\n`;
const item = (p: Partial<PriceInput> = {}): PriceInput => ({ supplier: "Shop", code: null, name: "Wall paint", unit: "gal", costCents: 5000, coverageSqft: null, useFor: null, pricedOn: now, ...p });

describe("reading a supplier's list", () => {
  it("finds the headings below the letterhead and prefers the contractor's own price", () => {
    const rows = parseCsv(LIST), g = guessColumns(rows);
    expect(g).toEqual({ header: 2, map: { code: 0, name: 1, unit: 2, cost: 4 } });
    const r = readRows(rows, g.header, g.map);
    expect(r.rows).toEqual([{ code: "1001", name: "Eggshell, white base", unit: "gal", costCents: 5410, coverageSqft: null }, { code: "1002", name: "Ceiling flat 5 gal", unit: "pail", costCents: 118_950, coverageSqft: null }]);
    expect(r.skipped.map((s) => s.why)).toEqual([expect.stringMatching(/No price/), expect.stringMatching(/twice/), expect.stringMatching(/zero/)]);
  });
  it("reads quotes, separators and line breaks inside a cell", () => {
    expect(parseCsv('a;b\n"x ""y"" z";"1\n2"\n')).toEqual([["a", "b"], ['x "y" z', "1\n2"]]);
    expect(parseCsv("\uFEFFa\tb\r\n1\t2")).toEqual([["a", "b"], ["1", "2"]]);
    expect(parseCsv("")).toEqual([]);
  });
  it("never guesses at an amount it can't read", () => {
    expect(["$1,234.50", "54.99 CAD", "12,5", "1.234,50", ".5", "7"].map(readMoney)).toEqual([123_450, 5499, 1250, 123_450, 50, 700]);
    expect(["", "call", "-5", "10-12", "2 for 5.00!", "1,23,4"].map(readMoney)).toEqual([null, null, null, null, null, null]);
  });
  it("reads units", () => expect(["GAL", "3.78 L", "Pail", "Each", "", "Litre", "sq ft", "box"].map(readUnit)).toEqual(["gal", "gal", "pail", "ea", "ea", "L", "sqft", "box"]));
});

describe("the price book", () => {
  const load = { supplier: "Sample Paint Supply", fileName: "list.csv", header: 2, map: { code: 0, name: 1, unit: 2, cost: 4 } };
  it("imports, then updates the same products and keeps the old price beside the new one", async () => {
    const a = await account();
    expect(await a.run((c) => importPrices(c, { ...load, csv: LIST, pricedOn: addDays(now, -30) }))).toMatchObject({ added: 2, changed: 0, skipped: 3 });
    expect(await a.run((c) => importPrices(c, { ...load, csv: LIST.replaceAll("$54.10", "$59.00"), pricedOn: now }))).toMatchObject({ added: 0, changed: 1, same: 1, up: 1, down: 0 });
    const [p] = await a.run((c) => searchPrices(c, "eggshell"));
    expect(p).toMatchObject({ costCents: 5900, previousCents: 5410, previousOn: addDays(now, -30), pricedOn: now, source: "file" });
    // An older list never overwrites a newer price.
    expect(await a.run((c) => importPrices(c, { ...load, csv: LIST, pricedOn: addDays(now, -90) }))).toMatchObject({ older: 2, added: 0, changed: 0 });
    expect((await a.run((c) => searchPrices(c, "sample 1001")))[0].costCents).toBe(5900);
    expect(await a.run((c) => removeSupplier(c, "Sample Paint Supply"))).toBe(2);
  });
  it("refuses bad files, future dates and duplicates", async () => {
    const a = await account();
    await expect(a.run((c) => importPrices(c, { ...load, csv: "hello", pricedOn: now }))).rejects.toThrow(/No products/);
    await expect(a.run((c) => importPrices(c, { ...load, csv: LIST, map: { name: 1 }, pricedOn: now }))).rejects.toThrow(/Choose which columns/);
    await expect(a.run((c) => importPrices(c, { ...load, csv: LIST, pricedOn: addDays(now, 2) }))).rejects.toThrow(/future/);
    await a.run((c) => savePrice(c, null, item()));
    await expect(a.run((c) => savePrice(c, null, item({ name: "WALL  paint" })))).rejects.toThrow(/already in your price book/);
    await expect(a.run((c) => savePrice(c, null, item({ name: "Tape", unit: "ea", useFor: "walls" })))).rejects.toThrow(/square feet/);
    await expect(a.run((c) => savePrice(c, null, item({ name: "Free", costCents: 0 })))).rejects.toThrow(/above zero/);
  });
  it("searches safely, and uses one product per surface", async () => {
    const a = await account();
    await a.run((c) => savePrice(c, null, item({ name: "100% acrylic", useFor: "walls" })));
    await a.run((c) => savePrice(c, null, item({ name: "Other paint", useFor: "walls" })));
    expect((await a.run((c) => chosenProducts(c))).walls?.name).toBe("Other paint");
    expect((await a.run((c) => searchPrices(c, "0% a"))).map((p) => p.name)).toEqual(["100% acrylic"]);
    expect(await a.run((c) => searchPrices(c, "%_%'; drop"))).toEqual([]);
  });
  it("is private to the business, and never shown to its customers", async () => {
    const a = await account(), b = await account(), { scope } = await approvedJob(a);
    const row = await a.run((c) => savePrice(c, null, item()));
    expect(await b.run((c) => searchPrices(c, ""))).toEqual([]);
    await expect(b.run((c) => savePrice(c, row.id, item({ costCents: 1 })))).rejects.toThrow(/wasn't found/);
    await asCustomer(scope, async (c) => { expect(await c.tx.select().from(schema.priceItems)).toEqual([]); expect(JSON.stringify(await portalView(c, scope))).not.toMatch(/basis|supplier|costCents/); });
  });
});

describe("where a price came from", () => {
  const products = { walls: { id: "7f3b6a52-0f4e-4c1e-9d43-0d6f4d1f0a01", name: "Eggshell", supplier: "Shop", unit: "gal", costCents: 5000, coverageSqft: 400, pricedOn: now } };
  it("prices drafts from the chosen product, in whole containers, with the markup", () => {
    const d = draftWithRules("Paint the living room walls, 900 sq ft, two coats.", DEFAULT_RATES, painting, false, now, products);
    const l = d.lines.find((x) => x.description === "Eggshell")!;
    expect(l).toMatchObject({ kind: "material", unit: "gal", quantity: 5, costCents: 25_000, unitPriceCents: Math.round(5000 * (1 + DEFAULT_RATES.materialMarkupPct / 100)), basis: { from: "book", supplier: "Shop", on: now } });
    expect(d.lines.find((x) => x.kind === "labour")!.basis).toEqual({ from: "rates" });
    const plain = draftWithRules("Paint the living room walls, 900 sq ft, two coats.", DEFAULT_RATES, painting, false, now);
    expect(plain.lines.every((x) => x.basis && x.basis.from !== "book")).toBe(true);
  });
  it("marks hours that were only guessed", () => {
    const [l] = priceItems([{ surface: "other", description: "Remove wallpaper", sqft: null, count: null, coats: null, hours: 6, materialsCents: null, optional: false } as never], DEFAULT_RATES);
    expect(l.basis).toEqual({ from: "guess" });
    expect(basisText(l.basis, "labour", (d) => d, now)).toMatchObject({ check: true });
  });
  it("lowers confidence for old prices and placeholders", () => {
    const line = (basis: unknown) => ({ kind: "material" as const, description: "x", quantity: 1, unit: "ea", unitPriceCents: 1000, costCents: 800, basis: basis as never });
    const book = (on: string) => ({ from: "book", item: products.walls.id, supplier: "Shop", on });
    expect(confidence([line(book(now))], now)!.level).toBe("High");
    expect(confidence([line({ from: "rates" })], now)!.level).toBe("Medium");
    expect(confidence([line(book(addDays(now, -200)))], now)!.level).toBe("Low");
    expect(confidence([line({ from: "guess" })], now)!.level).toBe("Low");
    expect(confidence([], now)).toBeNull();
  });
  it("sorts jobs by kind", () => {
    expect([["Kitchen cabinets", []], ["Fence and deck stain", []], ["Exterior trim", []], ["Living room repaint", ["Paint living room walls", "Repair three small holes"]], ["Patch drywall", []], ["Odd job", []]].map(([n, w]) => guessJobType(n as string, w as string[])))
      .toEqual(["cabinets", "deck_fence", "exterior", "interior", "repair", "other"]);
  });
});

describe("deposits", () => {
  const dep = (jobId: string, amountCents: number) => ({ jobId, invoiceId: null, kind: "deposit" as const, amountCents, method: "e-transfer", receivedOn: "2026-01-05", note: null });
  it("carries what a small invoice doesn't need to the next one, and never loses a cent", async () => {
    const a = await account(), { job, scope } = await approvedJob(a);
    await request(a, job.id, "Can you also paint the hallway?");
    const items = await a.run((c) => c.tx.select().from(schema.requestItems).where(eq(schema.requestItems.jobId, job.id)));
    const co = await a.run((c) => priceRequests(c, items.map((i) => i.id)));
    await a.run((c) => saveChangeOrder(c, co.id, { title: "Hallway", reason: null, scope: ["Paint hallway"], discountCents: 0, taxes: [], daysImpact: 0, lines: [{ kind: "labour", description: "Hallway", quantity: 1, unit: "job", unitPriceCents: 20_000, costCents: 10_000 }] }));
    const v = await a.run((c) => sendChangeOrder(c, co.id));
    await answer(scope, "change_order", v.docId, v.id);
    await a.run((c) => recordPayment(c, dep(job.id, 50_000)));
    const first = await a.run((c) => createInvoice(c, job.id, { quote: false, changeOrderIds: [co.id] }));
    const one = await a.run((c) => getInvoice(c, first.id));
    expect(one.dueCents).toBe(0); expect(one.paidCents).toBe(one.inv.totalCents);
    const second = await a.run((c) => createInvoice(c, job.id));
    const two = await a.run((c) => getInvoice(c, second.id));
    expect(one.paidCents + two.paidCents).toBe(50_000);
    expect(two.dueCents).toBe(two.inv.totalCents - two.paidCents);
    // A discount on the draft gives the spare money back, and cancelling frees all of it.
    await a.run((c) => updateInvoice(c, second.id, { discountCents: two.inv.subtotalCents - 100, issueDate: two.inv.issueDate, dueDate: two.inv.dueDate, notes: null, terms: null }));
    const cut = await a.run((c) => getInvoice(c, second.id));
    expect(cut.dueCents).toBe(0); expect(cut.paidCents).toBe(cut.inv.totalCents);
    await a.run((c) => voidInvoice(c, second.id));
    const rows = await a.run((c) => c.tx.select().from(schema.payments).where(eq(schema.payments.jobId, job.id)));
    expect(rows.reduce((t, r) => t + r.amountCents, 0)).toBe(50_000);
    expect(rows.every((r) => r.amountCents > 0)).toBe(true);
  });
});

describe("costs and learning", () => {
  it("uses the named person's own rate, and refuses someone else's crew", async () => {
    const a = await account(), b = await account(), { job } = await approvedJob(a);
    for (const [x, rate] of [[a, 4100], [b, 100]] as const) await x.run((c) => saveWorker(c, null, { name: "Jo", phone: null, costRateCents: rate, active: true }));
    const id = async (x: typeof a) => (await x.run((c) => c.tx.select().from(schema.workers)))[0].id;
    const base = { kind: "labour" as const, description: "Prep", hours: 2.5, amountCents: null, incurredOn: now };
    await a.run(async (c) => addCost(c, job.id, { ...base, workerId: await id(a) }));
    await a.run((c) => addCost(c, job.id, { kind: "subcontractor", description: "Drywaller", hours: 9, amountCents: 30_000, incurredOn: now }));
    const theirs = await id(b);
    await expect(a.run((c) => addCost(c, job.id, { ...base, workerId: theirs }))).rejects.toThrow(/wasn't found/);
    const rows = await a.run((c) => c.tx.select().from(schema.costs).orderBy(schema.costs.amountCents));
    expect(rows.map((r) => [r.kind, r.amountCents, r.hours])).toEqual([["labour", 10_250, 2.5], ["subcontractor", 30_000, null]]);
    const [f] = await a.run((c) => loadBook(c, job.id));
    expect(f.profit.actualCostCents).toBe(40_250); expect(f.actual.subcontractor).toBe(30_000);
  });
  const fake = (planned: number, actual: number, over: Partial<JobFigures["job"]> = {}) => ({ job: { status: "completed", type: "interior", name: "x", ...over }, hours: { planned, actual: actual || null }, estimated: { labour: planned * 3000, material: 10_000 }, actual: { labour: actual * 3000, material: actual ? 10_000 : 0 }, profit: { actualCostCents: actual * 3000, revenueCents: 200_000, forecastProfitCents: 50_000 } }) as unknown as JobFigures;
  it("suggests a change only from enough finished jobs with real hours", () => {
    const [r] = learn([fake(10, 12), fake(10, 13), fake(20, 22), fake(10, 40, { status: "in_progress" }), fake(10, 0)]);
    expect(r).toMatchObject({ type: "interior", jobs: 3, hours: { planned: 40, actual: 47, jobs: 3 }, labour: { jobs: 3, over: 3, pct: 20 }, material: { over: 0, pct: 0 } });
    expect(suggestionsFor(r)).toEqual([{ kind: "labour", pct: 20, jobs: 3, over: 3, type: "interior", typeName: "Interior rooms" }]);
    expect(suggestionsFor(learn([fake(10, 15), fake(10, 15)])[0])).toEqual([]);
    expect(suggestionsFor(learn([fake(10, 10.2), fake(10, 10), fake(10, 25)])[0])).toEqual([]);
    expect(learn([])).toEqual([]);
  });
  it("leaves margins blank when a job's labour was never recorded", () => {
    const f = fake(10, 12); f.actual = { material: 10_000 }; f.hours = { planned: 10, actual: null };
    expect(learn([f])[0].marginPct).toBeNull();
  });
});

describe("reminders", () => {
  const keys = async (a: Awaited<ReturnType<typeof account>>) => (await a.run(async (c) => alertsFor(c, await loadBook(c)))).map((x) => x.key.split(":")[0]);
  it("covers start dates, missing dates, unbilled work and missing costs", async () => {
    const a = await account(), { job } = await approvedJob(a), set = (startDate: string | null, endDate: string | null = null) => a.run((c) => c.tx.update(schema.jobs).set({ startDate, endDate }).where(eq(schema.jobs.id, job.id)));
    expect(await keys(a)).toContain("nodate");
    await set(addDays(now, 1)); expect(await keys(a)).toContain("start");
    await set(addDays(now, 9)); expect(await keys(a)).not.toContain("start");
    await set(addDays(now, -3)); expect(await keys(a)).toContain("late");
    await a.run((c) => setJobStatus(c, job.id, "in_progress")); await set(addDays(now, -9), addDays(now, -1)); expect(await keys(a)).toContain("end");
    await a.run((c) => setJobStatus(c, job.id, "completed")); expect(await keys(a)).toEqual(expect.arrayContaining(["nocosts", "bill"]));
    await a.run((c) => createInvoice(c, job.id)); const k = await keys(a); expect(k).toContain("invdraft"); expect(k).not.toContain("bill");
  });
  it("says a quote has expired instead of asking for a follow-up", async () => {
    const a = await account(), job = await livingRoomJob(a);
    await a.run(async (c) => (await import("@/services/documents")).sendQuote(c, job.id));
    await a.run((c) => c.tx.update(schema.quotes).set({ validUntil: addDays(now, -1), sentAt: new Date(Date.now() - 20 * 86_400_000) }).where(eq(schema.quotes.jobId, job.id)));
    const k = await keys(a); expect(k).toContain("expired"); expect(k).not.toContain("quote");
  });
  it("offers a customer's message for checking until it has been checked", async () => {
    const a = await account(), { job, scope } = await approvedJob(a), [v] = await a.run((c) => c.tx.select().from(schema.documentVersions));
    await asCustomer(scope, (c) => comment(c, scope, { versionId: v.id, name: "John", text: "Can you paint the hallway too?", ip: "x", userAgent: "x" }));
    const [x] = (await a.run(async (c) => alertsFor(c, await loadBook(c)))).filter((y) => y.key.startsWith("comment"));
    expect(x.href).toMatch(new RegExp(`^/app/check\\?job=${job.id}&comment=`));
    await a.run((c) => c.tx.insert(schema.requests).values({ businessId: a.business.id, jobId: job.id, channel: "portal", rawText: "Can you paint the hallway too?", engine: "built-in" }));
    expect(await keys(a)).not.toContain("comment");
    expect(await a.run((c) => linesOf(c, { quoteId: v.docId }))).not.toEqual([]);
  });
});

describe("older accounts and questions", () => {
  it("gives new settings a default without touching saved ones", () => {
    const b = withDefaults({ rates: { labourRateCents: 1 }, terms: {}, automation: { missingPhotos: false } } as never) as unknown as { rates: typeof DEFAULT_RATES; automation: typeof DEFAULT_AUTOMATION };
    expect(b.rates).toEqual({ ...DEFAULT_RATES, labourRateCents: 1 }); expect(b.automation).toEqual({ ...DEFAULT_AUTOMATION, missingPhotos: false });
  });
  it("answers price questions only from the price book", async () => {
    expect(route("What's the price of a gallon of eggshell?")).toEqual({ tool: "price_lookup", arg: "eggshell" });
    expect(route("Which jobs do I underestimate?")?.tool).toBe("estimate_accuracy");
    expect(route("How much money am I waiting to receive?")?.tool).toBe("money_owed");
    expect(route("Which customers haven't approved their quotes?")?.tool).toBe("unapproved_quotes");
    const a = await account();
    expect((await a.run((c) => TOOLS.price_lookup.run(c, [], "eggshell"))).text).toMatch(/Nothing in your price book/);
    await a.run((c) => savePrice(c, null, item({ name: "Eggshell" })));
    expect((await a.run((c) => TOOLS.price_lookup.run(c, [], "eggshell"))).text).toMatch(/\$50\.00.*Shop/);
    expect((await a.run((c) => TOOLS.estimate_accuracy.run(c, [], ""))).text).toMatch(/can't tell yet/);
  });
});
