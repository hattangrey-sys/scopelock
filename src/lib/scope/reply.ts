import type { Finding } from "./types";

/** A neutral reply the contractor can edit. It never says the customer did anything wrong. */
export function draftReply(findings: Finding[], customerName: string, businessName: string): string {
  const first = customerName.split(/\s+/)[0];
  const extra = findings.filter((f) => f.classification === "additional" || f.classification === "potential");
  const ok = findings.filter((f) => f.classification === "included");
  const unclear = findings.filter((f) => f.classification === "unclear");
  const say = (fs: Finding[]) => {
    const t = fs.map((f) => f.text.charAt(0).toLowerCase() + f.text.slice(1)).map((x) => `"${x}"`);
    return t.length < 2 ? t[0] : `${t.slice(0, -1).join(", ")} and ${t.at(-1)}`;
  };
  if (!findings.length) return "";
  const parts = [`Hi ${first}, thanks for the message.`];
  if (ok.length) parts.push(`On ${say(ok)}: that's already part of the job, so nothing changes there.`);
  if (extra.length) parts.push(`On ${say(extra)}: happy to look at that. It isn't listed in what we agreed, so I'll send you a short change order with the price first. You can approve it from your phone, and I'll start on it once you have.`);
  if (unclear.length) parts.push(`On ${say(unclear)}: could you tell me a bit more, or send a photo, so I get it right?`);
  parts.push(`Thanks, ${businessName}`);
  return parts.join("\n\n");
}
