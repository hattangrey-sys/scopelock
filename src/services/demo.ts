import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { schema, withScope } from "@/db";
import type { FileCategory } from "@/db/schema";
import { addDays, today, zonedToUtc } from "@/lib/format";
import type { PricedLine } from "@/lib/money";
import { analyseWithRules } from "@/lib/scope/engine";
import { guardFindings } from "@/lib/scope/guard";
import { painting } from "@/lib/scope/painting";
import { draftReply } from "@/lib/scope/reply";
import { saveFile } from "@/lib/storage";
import { createAccount } from "./accounts";
import { addNote, saveAppointment, saveWorker } from "./records";
import { quoteOf, type Ctx } from "./core";
import { decide, saveChangeOrder, sendChangeOrder, sendQuote, type ScopeInput } from "./documents";
import { createInvoice, getInvoice, recordPayment, sendInvoice } from "./invoices";
import { createCustomer, createJob, setJobStatus } from "./jobs";
import { savePrice } from "./prices";
import { ensureLink } from "./links";
import { agreementOf, priceItems, saveRequest } from "./requests";

const L = (kind: PricedLine["kind"], description: string, quantity: number, unit: string, unitPriceCents: number, costCents: number, optional = false): PricedLine => ({ kind, description, quantity, unit, unitPriceCents, costCents, optional });
const work = (description: string, hours: number) => L("labour", description, hours, "hr", 6500, hours * 3200);
const paint = (description: string, gallons: number) => L("material", description, gallons, "gal", 7800, gallons * 6500);
const scope = (included: string[], excluded: string[], conditions: string[] = []): ScopeInput => [
  ...included.map((text) => ({ kind: "included" as const, text })), ...excluded.map((text) => ({ kind: "excluded" as const, text })), ...conditions.map((text) => ({ kind: "condition" as const, text })),
];

/**
 * A throwaway workspace of invented sample data, marked is_demo so every screen labels it. It is deleted after 24 hours.
 * People, addresses and phone numbers are fictional (555-01xx numbers and example.com addresses are reserved for this).
 */
export async function createDemo() {
  const { user, business } = await createAccount({ name: "Sam Rivera", email: `demo-${randomUUID()}@example.com`, password: randomUUID(), businessName: "Northline Painting", isDemo: true });
  const tz = business.timezone, now = today(tz);
  const ago = (days: number, hour = 10) => new Date(zonedToUtc(`${addDays(now, -days)}T${String(hour).padStart(2, "0")}:${days % 2 ? "20" : "45"}`, tz));
  const photo = (name: string) => readFile(path.join(process.cwd(), "src/assets/demo", name));

  await withScope({ businessId: business.id, userId: user.id }, async (tx) => {
    await tx.update(schema.businesses).set({ onboardedAt: new Date(), phone: "416-555-0142", address: "18 Sample Street", city: "Toronto", region: "ON", postalCode: "M5V 0A1", email: "hello@example.com", taxNumber: "00000 0000 RT0001 (sample)" }).where(eq(schema.businesses.id, business.id));
    const [b] = await tx.select().from(schema.businesses);
    const at = (days: number, hour?: number, actor = user.name): Ctx => ({ tx, business: b, actor, at: ago(days, hour) });
    const person = (name: string, phone: string, address: string, city = "Toronto") => createCustomer(at(60), { name, phone, email: `${name.split(" ")[0].toLowerCase()}@example.com`, address, city, region: "ON", postalCode: null, notes: null });

    const approve = async (days: number, docType: "quote" | "change_order", v: { id: string; docId: string; jobId: string }, name: string, hour = 19) => {
      const link = await ensureLink(at(days, hour), v.jobId);
      await decide(at(days, hour, "Customer"), { docType, docId: v.docId, versionId: v.id, action: "approved", signerName: name, comment: null, optionIds: [], linkId: link.id, ip: "203.0.113.24", userAgent: "Demo phone" });
    };
    const ask = async (days: number, jobId: string, customer: string, rawText: string) => {
      const c = at(days, 14), agreement = await agreementOf(c, jobId);
      const raw = analyseWithRules(rawText, agreement, painting, b.rates).map(({ evidence, ...f }) => ({ ...f, evidenceIds: evidence.map((e) => e.scopeItemId) }));
      const findings = guardFindings(raw, agreement, rawText);
      const req = await saveRequest(c, jobId, { channel: "text", rawText }, { findings, draftReply: draftReply(findings, customer, b.name), engine: "built-in", note: null, run: { engine: "built-in", ok: true, error: null, ms: 4, usage: null } });
      return tx.select().from(schema.requestItems).where(eq(schema.requestItems.requestId, req.id)).orderBy(schema.requestItems.position);
    };
    const cost = (days: number, jobId: string, kind: "labour" | "material" | "other", description: string, amountCents: number, hours: number | null = null) =>
      tx.insert(schema.costs).values({ businessId: b.id, jobId, kind, description, hours, amountCents, incurredOn: addDays(now, -days), createdAt: ago(days) });
    const file = async (days: number, jobId: string, category: FileCategory, name: string, asset: string, caption: string, shared = false) => saveFile(at(days, 8), { jobId, category, name, data: await photo(asset), caption, shared });

    // An invented supplier, so nobody mistakes these for real shop prices.
    const stock = (name: string, unit: string, costCents: number, useFor: "walls" | "ceiling" | "trim" | "primer" | null, days: number) => savePrice(at(days), null, { supplier: "Sample Paint Supply", code: null, name, unit, costCents, coverageSqft: null, useFor, pricedOn: addDays(now, -days) });
    await stock("Interior eggshell, sample brand", "gal", 5_850, "walls", 12);
    await stock("Ceiling flat, sample brand", "gal", 4_400, "ceiling", 12);
    await stock("Trim enamel semi-gloss, sample brand", "gal", 6_900, "trim", 12);
    await stock("Painter's tape, 1.5 in", "ea", 899, null, 200);

    // 1. Under way, with one approved extra and a fresh request nobody has priced yet.
    const smith = await person("John Smith", "416-555-0118", "42 Example Avenue");
    const living = await createJob(at(12), { customerId: smith.id, name: "Living room repaint", siteAddress: "42 Example Avenue, Toronto", description: "Paint living room walls and baseboards. Repair three small holes. Two coats.", startDate: addDays(now, -3),
      scope: scope(["Paint living room walls, two coats", "Paint living room baseboards", "Repair three small holes"], ["Ceiling painting", "Hallway painting", "Major drywall repairs", "Moving furniture"], ["Customer chooses colours before work starts"]),
      lines: [work("Paint living room walls, two coats", 9), work("Paint living room baseboards", 3), work("Repair three small holes", 1.5), paint("Wall paint", 3), L("material", "Trim paint and sundries", 1, "ea", 8900, 7200)] });
    let v = await sendQuote(at(11), living.id);
    await approve(10, "quote", v, "John Smith");
    const q1 = await quoteOf(at(10), living.id);
    await recordPayment(at(9), { jobId: living.id, invoiceId: null, kind: "deposit", amountCents: q1.depositCents, method: "e-transfer", receivedOn: addDays(now, -9), note: null });
    await setJobStatus(at(3, 8), living.id, "in_progress");
    await tx.update(schema.jobs).set({ progress: 60, endDate: addDays(now, 2) }).where(eq(schema.jobs.id, living.id));
    const [door] = await ask(3, living.id, "John Smith", "Could you also paint the front door while you're here?");
    const co1 = await priceItems(at(3, 15), [door.id]);
    await approve(3, "change_order", await sendChangeOrder(at(3, 15), co1.id), "John Smith", 18);
    await ask(0, living.id, "John Smith", "Can you also paint the hallway and repair the large hole near the entrance?");
    await cost(3, living.id, "material", "Paint and sundries, paint store", 26_840);
    await cost(2, living.id, "labour", "Day one, prep and first coat", 25_600, 8);
    await file(3, living.id, "before", "Living room before", "before.jpg", "North wall before work started");
    await file(2, living.id, "during", "First coat", "during.jpg", "First coat on, second one tomorrow", true);
    await addNote(at(2, 16), living.id, "update", "First coat is on and the holes are filled. Second coat tomorrow, then baseboards.");
    await addNote(at(3, 9), living.id, "note", "Dog in the house. Keep the back gate shut.");

    // 2. A change order the customer hasn't answered.
    const chen = await person("Priya Chen", "416-555-0163", "7 Placeholder Crescent");
    const beds = await createJob(at(20), { customerId: chen.id, name: "Two bedrooms and hallway", siteAddress: "7 Placeholder Crescent, Toronto", description: null, startDate: addDays(now, 4),
      scope: scope(["Paint two bedrooms, walls only, two coats", "Paint upstairs hallway walls", "Fill nail holes"], ["Ceilings", "Closet interiors", "Wallpaper removal"]),
      lines: [work("Paint two bedrooms, walls only, two coats", 18), work("Paint upstairs hallway walls", 6), paint("Wall paint", 7)] });
    v = await sendQuote(at(18), beds.id);
    await approve(16, "quote", v, "Priya Chen");
    const items = await ask(5, beds.id, "Priya Chen", "Could you do the closets as well? And take down the wallpaper in the small bedroom.");
    const closets = await priceItems(at(4), items.map((i) => i.id));
    await saveChangeOrder(at(4), closets.id, { title: closets.title, reason: closets.reason, scope: items.map((i) => i.text), discountCents: 0, taxes: closets.taxes, daysImpact: 1, lines: [work("Paint two closets, walls only", 3), work("Take down wallpaper in the small bedroom, skim and sand", 8), L("material", "Stripper, compound and paint", 1, "ea", 14_500, 11_800)] });
    await sendChangeOrder(at(4), closets.id);

    // 3. Finished and invoiced, but overdue.
    const okafor = await person("Daniel Okafor", "647-555-0107", "210 Specimen Road", "Mississauga");
    const kitchen = await createJob(at(48), { customerId: okafor.id, name: "Kitchen cabinets", siteAddress: "210 Specimen Road, Mississauga", description: null, startDate: addDays(now, -40),
      scope: scope(["Sand, prime and paint 22 cabinet doors", "Paint cabinet frames", "Reinstall existing hardware"], ["New hardware", "Cabinet interiors"]),
      lines: [work("Sand, prime and paint 22 cabinet doors", 30), work("Paint cabinet frames", 9), L("material", "Primer and cabinet enamel", 1, "ea", 42_000, 35_000)] });
    v = await sendQuote(at(47), kitchen.id);
    await approve(45, "quote", v, "Daniel Okafor");
    await setJobStatus(at(40, 8), kitchen.id, "in_progress");
    const [inside] = await ask(37, kitchen.id, "Daniel Okafor", "Can you paint the inside of the cabinets too?");
    const insides = await priceItems(at(37, 15), [inside.id]);
    await saveChangeOrder(at(37, 15), insides.id, { title: "Paint inside the cabinets", reason: insides.reason, scope: ["Paint cabinet interiors, one coat of primer and one of enamel"], discountCents: 0, taxes: insides.taxes, daysImpact: 2, lines: [work("Paint cabinet interiors", 12), L("material", "Extra primer and enamel", 1, "ea", 13_500, 11_000)] });
    await approve(36, "change_order", await sendChangeOrder(at(37, 16), insides.id), "Daniel Okafor", 9);
    const [hinge] = await ask(34, kitchen.id, "Daniel Okafor", "Would you mind painting the pantry door as well?");
    await approve(34, "change_order", await sendChangeOrder(at(34, 16), (await priceItems(at(34, 15), [hinge.id], { free: true })).id), "Daniel Okafor", 20);
    await cost(38, kitchen.id, "material", "Primer and enamel", 36_250);
    await cost(33, kitchen.id, "labour", "Sanding, priming, spraying", 137_600, 43);
    await setJobStatus(at(32, 17), kitchen.id, "completed");
    const inv = await createInvoice(at(31), kitchen.id);
    await sendInvoice(at(31), inv.id);
    await recordPayment(at(20), { jobId: kitchen.id, invoiceId: inv.id, kind: "payment", amountCents: 150_000, method: "e-transfer", receivedOn: addDays(now, -20), note: null });

    // 4. Paid in full.
    const tremblay = await person("Marie Tremblay", "416-555-0189", "95 Fictional Lane");
    const office = await createJob(at(80), { customerId: tremblay.id, name: "Home office", siteAddress: "95 Fictional Lane, Toronto", description: null, startDate: addDays(now, -70),
      scope: scope(["Paint home office walls and ceiling, two coats"], ["Built-in shelves"]), lines: [work("Paint home office walls and ceiling, two coats", 11), paint("Wall and ceiling paint", 3)] });
    v = await sendQuote(at(79), office.id);
    await approve(78, "quote", v, "Marie Tremblay");
    await cost(69, office.id, "labour", "Two long days", 41_600, 13);
    await cost(69, office.id, "material", "Paint", 19_800);
    await file(70, office.id, "before", "Office before", "before.jpg", "Cracks by the window, before work");
    await setJobStatus(at(68), office.id, "completed");
    await file(68, office.id, "after", "Office after", "after.jpg", "Finished, furniture back in place", true);
    const inv4 = await createInvoice(at(67), office.id);
    await sendInvoice(at(67), inv4.id);
    await recordPayment(at(60), { jobId: office.id, invoiceId: inv4.id, kind: "payment", amountCents: (await getInvoice(at(60), inv4.id)).dueCents, method: "cheque", receivedOn: addDays(now, -60), note: null });

    // Two more finished interiors that also took longer than planned, so there is a pattern to learn from.
    for (const [days, who, phone, address, name, planned, took] of [[110, "Lena Fischer", "416-555-0126", "8 Imaginary Court", "Dining room repaint", 10, 12.5], [140, "Omar Haddad", "647-555-0158", "33 Pretend Street", "Condo living room", 14, 17]] as const) {
      const c = await person(who, phone, address);
      const j = await createJob(at(days), { customerId: c.id, name, siteAddress: `${address}, Toronto`, description: null, startDate: addDays(now, -days + 8), scope: scope(["Paint walls, two coats"], ["Ceiling painting"]), lines: [work("Paint walls, two coats", planned), paint("Wall paint", 3)] });
      await approve(days - 2, "quote", await sendQuote(at(days - 1), j.id), who);
      await cost(days - 9, j.id, "labour", "Painting, two days", took * 3200, took);
      await cost(days - 9, j.id, "material", "Paint", 20_100);
      await file(days - 8, j.id, "before", `${name} before`, "before.jpg", "Before work started");
      await setJobStatus(at(days - 10), j.id, "completed");
      await file(days - 10, j.id, "after", `${name} after`, "after.jpg", "Finished", true);
      const i = await createInvoice(at(days - 11), j.id);
      await sendInvoice(at(days - 11), i.id);
      await recordPayment(at(days - 15), { jobId: j.id, invoiceId: i.id, kind: "payment", amountCents: (await getInvoice(at(days - 15), i.id)).dueCents, method: "e-transfer", receivedOn: addDays(now, -days + 15), note: null });
    }

    // 5. Costs have run past the estimate.
    const singh = await person("Harpreet Singh", "905-555-0121", "3 Mockup Drive", "Brampton");
    const fence = await createJob(at(15), { customerId: singh.id, name: "Fence and deck stain", siteAddress: "3 Mockup Drive, Brampton", description: null, startDate: addDays(now, -6),
      scope: scope(["Wash and stain 60 ft of fence, both sides", "Stain back deck, one coat"], ["Board replacement", "Second coat"]), lines: [work("Wash and stain 60 ft of fence, both sides", 10), work("Stain back deck, one coat", 5), L("material", "Stain", 1, "ea", 21_000, 17_500)] });
    v = await sendQuote(at(14), fence.id);
    await approve(13, "quote", v, "Harpreet Singh");
    await setJobStatus(at(6, 8), fence.id, "in_progress");
    await tx.update(schema.jobs).set({ progress: 80, endDate: addDays(now, 1) }).where(eq(schema.jobs.id, fence.id));
    await cost(5, fence.id, "labour", "Washing took a full extra day", 86_400, 27);
    await cost(5, fence.id, "material", "Stain, plus a second pail", 38_900);

    // 6. A quote nobody has answered, and 7. one still being written.
    const wilson = await person("Grace Wilson", "416-555-0135", "61 Illustration Way");
    const ext = await createJob(at(9), { customerId: wilson.id, name: "Exterior trim", siteAddress: "61 Illustration Way, Toronto", description: null,
      scope: scope(["Scrape, prime and paint exterior window trim, 14 windows", "Paint front and side doors"], ["Siding", "Wood replacement"], ["Work needs two dry days in a row"]),
      lines: [work("Scrape, prime and paint exterior window trim, 14 windows", 28), work("Paint front and side doors", 5), L("material", "Primer and exterior paint", 1, "ea", 31_000, 25_500), { ...work("Paint garage door", 4), optional: true }] });
    await sendQuote(at(8), ext.id);
    const brooks = await person("Alex Brooks", "647-555-0190", "12 Notional Court");
    await createJob(at(1), { customerId: brooks.id, name: "Basement repaint", siteAddress: "12 Notional Court, Toronto", description: null,
      scope: scope(["Paint basement walls, two coats"], ["Ceiling painting"]), lines: [work("Paint basement walls, two coats", 14), paint("Wall paint", 6)] });

    await saveWorker(at(30), null, { name: "Jordan Lee", phone: "416-555-0171", costRateCents: 2800, active: true });
    await saveWorker(at(30), null, { name: "Maya Costa", phone: "416-555-0172", costRateCents: 3000, active: true });
    const crew = await tx.select().from(schema.workers).orderBy(schema.workers.name);
    const book = (days: number, from: string, to: string, title: string, jobId: string | null, who: number[], kind: "work" | "visit" = "work") =>
      saveAppointment(at(1), null, { jobId, title, kind, startsAt: `${addDays(now, days)}T${from}`, endsAt: `${addDays(now, days)}T${to}`, workerIds: who.map((i) => crew[i].id), notes: null });
    await book(0, "08:00", "16:00", "Living room, second coat", living.id, [0]);
    await book(1, "08:00", "12:00", "Living room, baseboards", living.id, [0]);
    await book(1, "09:00", "15:00", "Fence, touch-ups", fence.id, [0, 1]);
    await book(2, "10:00", "11:00", "Quote visit, Alex Brooks", null, [], "visit");
    await book(4, "08:00", "16:00", "Bedrooms, day one", beds.id, [0, 1]);
  });
  return user.id;
}
