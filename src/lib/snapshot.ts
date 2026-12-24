import { createHash } from "node:crypto";
import type { ScopeKind } from "@/db/schema";

/**
 * The exact content a customer sees. Costs, margins and internal notes are left out by construction:
 * this type has nowhere to put them.
 */
export type DocumentSnapshot = {
  type: "quote" | "change_order" | "invoice";
  number: string;
  version: number;
  issuedOn: string;
  currency: string;
  locale: string;
  business: {
    name: string; email: string | null; phone: string | null; address: string; taxNumber: string | null; brandColor: string;
    logoFileId: string | null;
  };
  customer: { name: string; email: string | null; phone: string | null; address: string };
  job: { number: string; name: string; siteAddress: string | null };
  title?: string;
  reason?: string | null;
  scope: { kind: ScopeKind; text: string; from?: string }[];
  lines: {
    id: string; kind: "labour" | "material" | "fee"; description: string; quantity: number; unit: string;
    unitPriceCents: number; amountCents: number; optional: boolean; selected: boolean; group?: string;
  }[];
  discountCents: number;
  subtotalCents: number;
  taxLines: { name: string; rate: number; amountCents: number }[];
  taxCents: number;
  totalCents: number;
  notes: string | null;
  terms: string | null;
  approvalStatement?: string;
  // Quote
  depositCents?: number;
  validUntil?: string | null;
  // Change order
  original?: { number: string; version: number; totalCents: number; approvedOn: string | null };
  previousTotalCents?: number;
  revisedTotalCents?: number;
  daysImpact?: number;
  // Invoice
  dueDate?: string;
};

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

/** Key order doesn't survive a jsonb round trip, so hash a canonical form. */
export const snapshotHash = (s: DocumentSnapshot) => createHash("sha256").update(canonical(s)).digest("hex");
