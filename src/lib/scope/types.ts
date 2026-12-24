import type { Classification, Evidence, ScopeKind } from "@/db/schema";

export type AgreementLine = { id: string; kind: ScopeKind; text: string; changeOrder?: string };
export type Agreement = { jobName: string; description?: string | null; lines: AgreementLine[] };

export const ACTIONS = {
  none: "No change order needed",
  change_order: "Price it as a change order",
  review: "Check the agreement, then decide",
  clarify: "Ask the customer what they mean",
  credit: "Record it as a change order with a credit",
} as const;
export type RecommendedAction = keyof typeof ACTIONS;

export type Finding = {
  /** What the customer asked for, in their words. */
  text: string;
  classification: Classification;
  /** 0-100. Shown as high, medium or low, because a precise-looking percentage would overstate it. */
  confidence: number;
  reason: string;
  evidence: Evidence[];
  action: RecommendedAction;
  suggestedHours: number | null;
  suggestedMaterialsCents: number | null;
  basis: string | null;
};

export type Analysis = { findings: Finding[]; draftReply: string; engine: "claude" | "built-in"; note: string | null };

export const CLASS_LABEL: Record<Classification, string> = {
  included: "Included",
  potential: "Possibly extra",
  additional: "Extra work",
  unclear: "Unclear",
};
export const confidenceWord = (n: number) => (n >= 80 ? "High" : n >= 60 ? "Medium" : "Low");
