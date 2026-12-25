import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, schema } from "@/db";
import { alertsFor, loadBook } from "@/services/book";
import { latestVersion, quoteOf } from "@/services/core";
import { sendQuote } from "@/services/documents";
import { asCustomer } from "@/services/links";
import { changeAskedOn, conversation, whatCustomersSaid } from "@/services/messages";
import { comment, portalView } from "@/services/portal";
import { addNote } from "@/services/records";
import { account, livingRoomJob, portal, type Account } from "./helpers";

afterAll(closePool);
const who = { name: "Casey", ip: "192.0.2.1", userAgent: "test" };
const keys = async (a: Account) => (await a.run(async (c) => alertsFor(c, await loadBook(c)))).map((x) => x.key.split(":")[0]);
async function sent(a: Account) {
  const job = await livingRoomJob(a); await a.run((c) => sendQuote(c, job.id));
  const q = await a.run((c) => quoteOf(c, job.id)), v = (await a.run((c) => latestVersion(c, q.id)))!;
  return { job, q, v, scope: await portal(a, job.id) };
}

describe("messages between a contractor and their customer", () => {
  it("raises a change request until it's answered, and never treats it as an approval", async () => {
    const a = await account(), { job, q, v, scope } = await sent(a);
    await asCustomer(scope, (c) => comment(c, scope, { ...who, versionId: v.id, text: "Satin please", change: true }));
    expect(await keys(a)).toContain("change");
    expect((await a.run((c) => quoteOf(c, job.id))).status).toBe("sent");
    expect((await asCustomer(scope, (c) => portalView(c, scope))).docs[0]).toMatchObject({ status: "sent", changeAsked: true });
    await a.run((c) => addNote(c, job.id, "reply", "Yes, we can"));
    expect(await keys(a)).not.toContain("change");
    const both = await a.run((c) => conversation(c, job.id));
    expect(both.map((m) => [m.from, m.text, m.change])).toEqual([["customer", "Satin please", true], ["contractor", "Yes, we can", false]]);
    expect(await asCustomer(scope, (c) => conversation(c, job.id))).toEqual(both);
    expect(changeAskedOn(await a.run((c) => whatCustomersSaid(c, job.id)), { ...q, version: q.version + 1 })).toBeUndefined();
  });
  it("shows a customer replies and updates, but no private note, even when asked for directly", async () => {
    const a = await account(), { job, scope } = await sent(a);
    for (const k of ["note", "message_in", "message_out", "update", "reply"] as const) await a.run((c) => addNote(c, job.id, k, `${k} text`));
    const seen = await asCustomer(scope, (c) => c.tx.select().from(schema.notes));
    expect(seen.map((n) => n.kind).sort()).toEqual(["reply", "update"]);
  });
  it("keeps one job's conversation away from another customer and another business", async () => {
    const a = await account(), b = await account(), one = await sent(a), two = await sent(a);
    await asCustomer(one.scope, (c) => comment(c, one.scope, { ...who, versionId: one.v.id, text: "Mine" }));
    await a.run((c) => addNote(c, one.job.id, "reply", "Private to one"));
    expect(await asCustomer(two.scope, (c) => conversation(c, one.job.id))).toEqual([]);
    expect(await b.run((c) => conversation(c, one.job.id))).toEqual([]);
    expect(await b.run((c) => whatCustomersSaid(c))).toEqual([]);
    await expect(asCustomer(two.scope, (c) => comment(c, two.scope, { ...who, versionId: one.v.id, text: "x" }))).rejects.toThrow(/wasn't found/);
    await expect(b.run((c) => addNote(c, one.job.id, "reply", "x"))).rejects.toThrow(/wasn't found/);
  });
  it("won't take a change request on a document that isn't waiting for an answer", async () => {
    const a = await account(), { q, v, scope } = await sent(a);
    await a.run((c) => c.tx.update(schema.quotes).set({ status: "draft" }).where(eq(schema.quotes.id, q.id)));
    await expect(asCustomer(scope, (c) => comment(c, scope, { ...who, versionId: v.id, text: "x", change: true }))).rejects.toThrow(/isn't waiting/);
    await asCustomer(scope, (c) => comment(c, scope, { ...who, versionId: v.id, text: "A question is still fine" }));
    expect(await keys(a)).toContain("comment");
  });
});
