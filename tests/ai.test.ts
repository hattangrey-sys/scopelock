import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { closePool } from "@/db";
import { resetClaude } from "@/lib/ai/claude";
import { analyseRequest } from "@/lib/scope/analyse";
import { draftScope } from "@/lib/scope/draft";
import { DEFAULT_RATES } from "@/lib/settings";
import { ask, route, SUGGESTIONS, TOOLS } from "@/services/assistant";
import { sendQuote } from "@/services/documents";
import { LIVING } from "./scope-cases";
import { account, approvedJob, livingRoomJob, request, type Account } from "./helpers";

/**
 * A local stand-in for the Claude API. It proves our side of the contract (what we send, how we treat good, bad and
 * missing answers). It does NOT prove how well the real model performs: run `npm run eval:claude` with a key for that.
 */
type Reply = { status?: number; body?: unknown; hang?: boolean };
let server: Server, replies: Reply[] = [];
const seen: any[] = [];
const message = (content: unknown[], stop_reason = "end_turn") => ({ body: { id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-6", content, stop_reason, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 5 } } });
const json = (v: unknown, stop?: string) => message([{ type: "text", text: JSON.stringify(v) }], stop);

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c)).on("end", () => {
      seen.push({ url: req.url, key: req.headers["x-api-key"], ...JSON.parse(raw) });
      const r = replies.shift() ?? { status: 500, body: { type: "error", error: { type: "api_error", message: "none queued" } } };
      if (r.hang) return req.socket.destroy();
      res.writeHead(r.status ?? 200, { "content-type": "application/json", "retry-after": "0" }).end(JSON.stringify(r.body));
    });
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
beforeEach(() => { process.env.ANTHROPIC_API_KEY = "test-key"; resetClaude(); replies = []; seen.length = 0; });
afterAll(async () => { process.env.ANTHROPIC_API_KEY = ""; server.close(); await closePool(); });

const MSG = "Can you also paint the hallway?";
const analyse = (msg = MSG) => analyseRequest({ message: msg, agreement: LIVING, trade: "painting", rates: DEFAULT_RATES, customerName: "John", businessName: "Acme" });
const item = { request_text: "Paint the hallway", classification: "additional", confidence: 95, reason: "The agreement excludes the hallway.", evidence_ids: ["e1"], action: "change_order", labour_hours: 5, materials_dollars: 60 };

describe("request checks through Claude", () => {
  it("uses a good answer, and sends the agreement with line ids", async () => {
    replies = [json({ asks: [item], draft_reply: "Hi John" })];
    const r = await analyse();
    expect([r.engine, r.note, r.draftReply]).toEqual(["claude", null, "Hi John"]);
    expect(r.findings[0]).toMatchObject({ classification: "additional", suggestedHours: 5, suggestedMaterialsCents: 6000, evidence: [{ scopeItemId: "e1", text: "Hallway painting" }] });
    expect(seen[0]).toMatchObject({ url: "/v1/messages", model: "claude-opus-5-6", output_config: { effort: "medium" } });
    expect(JSON.stringify(seen[0].messages)).toContain("e1 | excluded | Hallway painting");
  });
  it("throws out invented evidence and invented quotations", async () => {
    replies = [json({ asks: [{ ...item, classification: "included", evidence_ids: ["zz"], reason: 'Clause 9 says "all halls included".' }], draft_reply: "" })];
    const [f] = (await analyse()).findings;
    expect([f.classification, f.evidence]).toEqual(["unclear", []]);
    expect(f.reason).not.toContain("Clause 9");
  });
  const fail = { status: 500, body: { type: "error", error: { type: "api_error", message: "x" } } };
  it.each<[string, Reply[], RegExp]>([
    ["server errors", [fail, fail], /error \(500\)/],
    ["a bad key", [{ status: 401, body: { type: "error", error: { type: "authentication_error", message: "no" } } }], /rejected the API key/],
    ["rate limits", [{ status: 429, body: { type: "error", error: { type: "rate_limit_error", message: "x" } } }, { status: 429, body: { type: "error", error: { type: "rate_limit_error", message: "x" } } }], /rate limit/],
    ["dropped connections", [{ hang: true }, { hang: true }], /reached/],
    ["refusals", [json({ asks: [], draft_reply: "" }, "refusal")], /refusal/],
    ["answers cut short", [message([{ type: "text", text: '{"asks":[' }], "max_tokens")], /./],
    ["the wrong shape", [json({ nope: 1 })], /./],
  ])("falls back to the built-in checker on %s, and says so", async (_n, queue, err) => {
    replies = queue;
    const r = await analyse();
    expect(r.engine).toBe("built-in");
    expect(r.note).toMatch(/Claude wasn't available/);
    expect(r.run).toMatchObject({ ok: false });
    expect(r.run.error).toMatch(err);
    expect(r.findings[0]).toMatchObject({ classification: "additional", evidence: [{ text: "Hallway painting" }] });
  });
  it("works with no key at all, without mentioning a failure", async () => {
    process.env.ANTHROPIC_API_KEY = "";
    const r = await analyse();
    expect([r.engine, r.note, seen.length]).toEqual(["built-in", null, 0]);
  });
});

describe("quote drafting through Claude", () => {
  it("falls back when the call fails", async () => {
    const r = await draftScope({ description: "Paint the bedroom walls, 400 sq ft", trade: "painting", rates: DEFAULT_RATES });
    expect(r.run.ok).toBe(false);
    expect(r.lines.length).toBeGreaterThan(0);
  });
});

describe("assistant", () => {
  let a: Account;
  beforeAll(async () => {
    process.env.ANTHROPIC_API_KEY = "";
    a = await account();
    const { job } = await approvedJob(a);
    await request(a, job.id, "Can you also paint the hallway?");
    const j2 = await livingRoomJob(a);
    await a.run((c) => sendQuote(c, j2.id));
  });

  it.each([
    ["Which customers haven't approved their quotes?", "unapproved_quotes"], ["Which jobs are currently losing money?", "losing_money"],
    ["How much money am I waiting to receive?", "money_owed"], ["Which jobs have outstanding change orders?", "open_change_orders"],
    ["What extra work has been requested this week?", "extra_work_requested"], ["Which invoices are overdue?", "overdue_invoices"],
    ["How much profit did I make last month?", "profit"], ["Create a quote for this new customer.", "new_quote"],
    ["Summarize everything that has happened on the Johnson job.", "job_summary"], ["What needs my attention today?", "attention"],
    ["What's on my schedule this week?", "schedule"], ["who owes me money", "money_owed"], ["what's going on with the Smith job", "job_summary"],
    ["How much work have I given away?", "given_away"], ["what profit have I made this month", "profit"],
  ])("built-in understands “%s”", (q, tool) => expect(route(q)?.tool).toBe(tool));

  it("answers every suggested question from real records", async () => {
    process.env.ANTHROPIC_API_KEY = "";
    for (const q of SUGGESTIONS) expect((await ask(a.run, q)).text.length, q).toBeGreaterThan(20);
    expect((await ask(a.run, SUGGESTIONS[4])).text).toBe("1 quote is waiting for an answer, worth $1,356.00 in total.");
    expect((await ask(a.run, "Is it going to rain?")).text).toMatch(/can't answer/);
    expect((await ask(a.run, "What happened on the Johnson job?")).text).toMatch(/couldn't find/);
  });
  it("only prepares a quote; it never creates one", async () => {
    process.env.ANTHROPIC_API_KEY = "";
    const r = await ask(a.run, "Create a quote for painting two bedrooms, 800 sq ft");
    expect(r.link?.href).toContain("/app/jobs/new?describe=painting%20two%20bedrooms");
    expect(r.text).toContain("Nothing has been created");
  });
  it("lets Claude choose lookups, and gives it the same figures", async () => {
    replies = [message([{ type: "tool_use", id: "t1", name: "unapproved_quotes", input: {} }], "tool_use"), message([{ type: "text", text: "One quote is waiting, worth $1,356.00." }])];
    const r = await ask(a.run, "any quotes pending?");
    expect(r).toMatchObject({ engine: "claude", text: "One quote is waiting, worth $1,356.00." });
    expect(r.rows![0].value).toBe("$1,356.00");
    expect(JSON.stringify(seen[1].messages.at(-1))).toContain("1,356.00");
  });
  it("survives an unknown tool, and falls back if Claude loops or fails", async () => {
    replies = [message([{ type: "tool_use", id: "t1", name: "delete_everything", input: {} }], "tool_use"), message([{ type: "text", text: "ok" }])];
    expect((await ask(a.run, "x")).text).toBe("ok");
    replies = Array.from({ length: 6 }, () => message([{ type: "tool_use", id: "t", name: "attention", input: {} }], "tool_use"));
    expect(await ask(a.run, "Which invoices are overdue?")).toMatchObject({ engine: "built-in", text: "No invoices are overdue." });
  });
  it("has no lookup that can change anything", async () => {
    const before = await a.run((c) => c.tx.execute("select (select count(*) from jobs) j, (select count(*) from activity) x"));
    for (const t of Object.values(TOOLS)) await a.run(async (c) => t.run(c, [], "x"));
    expect((await a.run((c) => c.tx.execute("select (select count(*) from jobs) j, (select count(*) from activity) x"))).rows).toEqual(before.rows);
  });
});
