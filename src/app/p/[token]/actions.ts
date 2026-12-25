"use server";
import { z } from "zod";
import { action } from "@/lib/action";
import { clientInfo, getSession } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import * as f from "@/lib/forms";
import { rateLimit } from "@/lib/rate-limit";
import { decide } from "@/services/documents";
import { asCustomer, resolveLink } from "@/services/links";
import * as portal from "@/services/portal";

const token = z.string().min(20).max(200);
const GONE = "This link no longer works. Ask your contractor for a new one.";

async function open(t: string) {
  const link = await resolveLink(t);
  if (!link.ok) throw new UserError(GONE);
  const info = await clientInfo(), s = await getSession();
  await rateLimit("portal", `${link.scope.linkId}:${info.ip}`, 60, 600);
  return { scope: link.scope, ...info, own: s?.business.id === link.scope.businessId ? s : null };
}

/** The browser reports a view once the page is really on screen, so message-app link previews don't count as one. */
export const seen = action(z.object({ token, versionIds: z.array(f.id).max(5) }), async (d) => {
  const o = await open(d.token);
  if (o.own) return;
  await asCustomer(o.scope, (c) => portal.recordViews(c, o.scope, d.versionIds, o.ip, o.userAgent));
});

export const answer = action(z.object({
  token, docType: z.enum(["quote", "change_order"]), docId: f.id, versionId: f.id, action: z.enum(["approved", "declined"]), name: f.text("your full name", 100), agreed: z.boolean(), comment: f.maybe(2000), optionIds: z.array(f.id).max(50),
}), async (d) => {
  const o = await open(d.token);
  // A contractor can preview this page, but can't answer for the customer.
  if (o.own && !o.own.business.isDemo) throw new UserError("You're logged in as the contractor. Only your customer can answer this.");
  if (d.action === "approved" && !d.agreed) throw new UserError("Tick the box to confirm you've read it.");
  const v = await asCustomer(o.scope, (c) => decide(c, { docType: d.docType, docId: d.docId, versionId: d.versionId, action: d.action, signerName: d.name, comment: d.comment, optionIds: d.optionIds, linkId: o.scope.linkId, ip: o.ip, userAgent: o.userAgent }));
  return { version: v.version };
});

export const sendComment = action(z.object({ token, versionId: f.id, name: f.text("your name", 100), text: f.text("a message", 2000), change: z.boolean().default(false) }), async (d) => {
  const o = await open(d.token);
  if (o.own && !o.own.business.isDemo) throw new UserError("You're logged in as the contractor. This box is for your customer.");
  await asCustomer(o.scope, (c) => portal.comment(c, o.scope, { versionId: d.versionId, name: d.name, text: d.text, change: d.change, ip: o.ip, userAgent: o.userAgent }));
});
