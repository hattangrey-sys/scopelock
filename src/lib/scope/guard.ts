import type { Agreement, Finding } from "./types";

/**
 * Checks applied to every engine's output before anyone sees it. A model can misread an agreement, but it can't
 * add a term to one: evidence is a list of line ids, and the wording shown is always the agreement's own.
 */
export function guardFindings(raw: (Omit<Finding, "evidence"> & { evidenceIds: string[] })[], agreement: Agreement, message: string): Finding[] {
  const byId = new Map(agreement.lines.map((l) => [l.id, l]));
  const known = [...agreement.lines.map((l) => l.text), message, agreement.jobName].join("\n").toLowerCase().replace(/[\u2018\u2019]/g, "'");
  return raw.map(({ evidenceIds, ...f }) => {
    const evidence = [...new Set(evidenceIds)].flatMap((id) => {
      const l = byId.get(id);
      return l ? [{ scopeItemId: l.id, kind: l.kind, text: l.text }] : [];
    }).slice(0, 4);
    const out: Finding = { ...f, evidence, confidence: Math.max(0, Math.min(100, Math.round(f.confidence))) };

    // Anything in quotation marks must really appear in the agreement or the message.
    const quotes = [...f.reason.matchAll(/["\u201c]([^"\u201d]{4,})["\u201d]/g)].map((m) => m[1].toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[.,]$/, ""));
    if (quotes.some((q) => !known.includes(q))) {
      out.reason = evidence.length
        ? `Compare the request with this line of the agreement: "${evidence[0].text}".`
        : "The agreement has no line that clearly settles this.";
      out.confidence = Math.min(out.confidence, 50);
    }
    if (!agreement.lines.some((l) => l.kind === "included")) return { ...out, classification: "unclear", action: "review", confidence: Math.min(out.confidence, 30) };
    if (out.classification === "included" && !evidence.some((e) => e.kind !== "excluded"))
      return { ...out, classification: "unclear", action: "review", confidence: Math.min(out.confidence, 45), reason: `${out.reason} No line of the agreement was found to support calling this included.` };
    if (out.classification === "additional" && !evidence.length)
      return { ...out, classification: "potential", action: "review", confidence: Math.min(out.confidence, 60) };
    return out;
  });
}
