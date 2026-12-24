import { randomUUID } from "node:crypto";
import { withScope } from "@/db";
import { painting } from "@/lib/scope/painting";
import { draftWithRules } from "@/lib/scope/draft";
import { DEFAULT_RATES, DEFAULT_TERMS } from "@/lib/settings";
import { createAccount } from "@/services/accounts";
import type { Business, Ctx } from "@/services/core";
import { createCustomer, createJob } from "@/services/jobs";
import { decide, sendQuote, type ScopeInput } from "@/services/documents";
import { agreementOf, analyseFor, saveRequest } from "@/services/requests";
import { asCustomer, ensureLink, resolveLink, type PortalScope } from "@/services/links";

export type Account = { business: Business; userId: string; run: <T>(fn: (ctx: Ctx) => Promise<T>) => Promise<T> };

export async function account(name = "Acme Painting"): Promise<Account> {
  const { user, business } = await createAccount({ name: "Pat Painter", email: `${randomUUID()}@example.test`, password: "correct horse battery", businessName: name });
  return { business, userId: user.id, run: (fn) => withScope({ businessId: business.id, userId: user.id }, (tx) => fn({ tx, business, actor: user.name })) };
}

export const nobody = { email: null, phone: null, address: null, city: null, region: null, postalCode: null, notes: null };
export const DESCRIPTION = "Living room walls and baseboards, fill three small holes, two coats. $800 labour and $400 materials. Not including ceiling, hallway or furniture moving.";

export async function livingRoomJob(a: Account) {
  const d = draftWithRules(DESCRIPTION, DEFAULT_RATES, painting);
  const scope: ScopeInput = [...d.included.map((text) => ({ kind: "included" as const, text })), ...d.excluded.map((text) => ({ kind: "excluded" as const, text }))];
  return a.run(async (ctx) => {
    const customer = await createCustomer(ctx, { ...nobody, name: "John Smith" });
    return createJob(ctx, { customerId: customer.id, name: d.jobName, siteAddress: null, description: DESCRIPTION, scope, lines: d.lines });
  });
}

export async function portal(a: Account, jobId: string): Promise<PortalScope> {
  const link = await a.run((ctx) => ensureLink(ctx, jobId));
  const r = await resolveLink(link.url.split("/p/")[1]);
  if (!r.ok) throw new Error(r.why);
  return r.scope;
}

export const answer = (scope: PortalScope, docType: "quote" | "change_order", docId: string, versionId: string, action: "approved" | "declined" = "approved", optionIds: string[] = []) =>
  asCustomer(scope, (ctx) => decide(ctx, { docType, docId, versionId, action, signerName: "John Smith", comment: null, optionIds, linkId: scope.linkId, ip: "203.0.113.9", userAgent: "test" }));

export async function approvedJob(a: Account) {
  const job = await livingRoomJob(a);
  const v = await a.run((ctx) => sendQuote(ctx, job.id));
  const scope = await portal(a, job.id);
  await answer(scope, "quote", v.docId, v.id);
  return { job, scope, quoteId: v.docId };
}

export async function request(a: Account, jobId: string, rawText: string) {
  const agreement = await a.run((ctx) => agreementOf(ctx, jobId));
  const result = await analyseFor(a, agreement, "John Smith", rawText);
  const req = await a.run((ctx) => saveRequest(ctx, jobId, { channel: "text", rawText }, result));
  return { req, result };
}
export { DEFAULT_TERMS };
