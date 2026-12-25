import { z } from "zod";

/** Tax rates are thousandths of a percent, so Quebec's 9.975% is exactly 9975. */
export const taxLineSchema = z.object({
  name: z.string().trim().min(1).max(30),
  rate: z.number().int().min(0).max(50_000),
});
export type TaxLine = z.infer<typeof taxLineSchema>;

export const rateSettingsSchema = z.object({
  /** What the customer pays per hour. */
  labourRateCents: z.number().int().min(0).max(1_000_000),
  /** What an hour costs the business: wages, payroll costs, or your own draw. */
  labourCostCents: z.number().int().min(0).max(1_000_000),
  materialMarkupPct: z.number().min(0).max(500),
  equipmentMarkupPct: z.number().min(0).max(500).default(10),
  subcontractorMarkupPct: z.number().min(0).max(500).default(10),
  /** The share of each quote you want to keep. 0 means no target. */
  targetMarginPct: z.number().min(0).max(90).default(0),
  wallSqftPerHour: z.number().min(10).max(2000),
  ceilingSqftPerHour: z.number().min(10).max(2000),
  trimFtPerHour: z.number().min(5).max(1000),
  hoursPerDoor: z.number().min(0.1).max(20),
  prepPct: z.number().min(0).max(300),
  paintPerGallonCents: z.number().int().min(0).max(100_000),
  sqftPerGallon: z.number().min(50).max(1000),
});
export type RateSettings = z.infer<typeof rateSettingsSchema>;

export const termsSchema = z.object({
  quoteTerms: z.string().trim().max(4000),
  paymentTerms: z.string().trim().max(2000),
  paymentDays: z.number().int().min(0).max(180),
  quoteValidDays: z.number().int().min(1).max(365),
  depositPct: z.number().min(0).max(100),
  approvalStatement: z.string().trim().min(10).max(2000),
});
export type TermsSettings = z.infer<typeof termsSchema>;

export const automationSchema = z.object({
  quoteFollowUpDays: z.number().int().min(0).max(60),
  approvalReminderDays: z.number().int().min(0).max(60),
  overdueReminders: z.boolean(),
  /** Warn when actual costs pass this share of the estimate. */
  costWarnPct: z.number().int().min(0).max(300),
  missingPhotos: z.boolean(),
  requestAlerts: z.boolean(),
  /** Days before a start date to remind you, so the customer can be told. 0 is off. */
  startReminderDays: z.number().int().min(0).max(30).default(2),
  /** Drafts never sent, approved jobs with no date, jobs past their end date, finished jobs with no costs. */
  looseEnds: z.boolean().default(true),
});
export type AutomationSettings = z.infer<typeof automationSchema>;

export const DEFAULT_RATES: RateSettings = {
  labourRateCents: 6500,
  labourCostCents: 3200,
  materialMarkupPct: 20,
  equipmentMarkupPct: 10,
  subcontractorMarkupPct: 10,
  targetMarginPct: 0,
  wallSqftPerHour: 180,
  ceilingSqftPerHour: 160,
  trimFtPerHour: 60,
  hoursPerDoor: 1,
  prepPct: 20,
  paintPerGallonCents: 6500,
  sqftPerGallon: 350,
};

export const DEFAULT_TERMS: TermsSettings = {
  quoteTerms:
    "This quote covers only the work listed as included. Work that is not listed needs a written change order, approved by the customer, before it starts.",
  paymentTerms: "Payment is due by the date shown. E-transfer, cheque or cash accepted.",
  paymentDays: 14,
  quoteValidDays: 30,
  depositPct: 25,
  approvalStatement:
    "I have read this document and approve the work and price shown. I understand that work outside it needs a separate written approval.",
};

export const DEFAULT_AUTOMATION: AutomationSettings = {
  quoteFollowUpDays: 3,
  approvalReminderDays: 2,
  overdueReminders: true,
  costWarnPct: 90,
  missingPhotos: true,
  requestAlerts: true,
  startReminderDays: 2,
  looseEnds: true,
};

/** Settings are saved whole, so an account made before a setting existed gets its default here. */
export const withDefaults = <B extends { rates: RateSettings; terms: TermsSettings; automation: AutomationSettings }>(b: B): B =>
  ({ ...b, rates: { ...DEFAULT_RATES, ...b.rates }, terms: { ...DEFAULT_TERMS, ...b.terms }, automation: { ...DEFAULT_AUTOMATION, ...b.automation } });

type Region = { name: string; taxes: TaxLine[]; note?: string };
const gst: TaxLine = { name: "GST", rate: 5000 };
const hst = (rate: number): TaxLine[] => [{ name: "HST", rate }];
const real =
  "Provincial sales tax on work done to buildings follows special contractor rules here. Many painters pay it on materials instead of charging it to the customer, so only GST is suggested. Check with your accountant.";

/** Suggestions for onboarding, never applied silently: the contractor confirms or edits them. */
export const CA_REGIONS: Record<string, Region> = {
  AB: { name: "Alberta", taxes: [gst] },
  BC: { name: "British Columbia", taxes: [gst], note: real },
  MB: { name: "Manitoba", taxes: [gst], note: real },
  NB: { name: "New Brunswick", taxes: hst(15000) },
  NL: { name: "Newfoundland and Labrador", taxes: hst(15000) },
  NS: { name: "Nova Scotia", taxes: hst(14000) },
  NT: { name: "Northwest Territories", taxes: [gst] },
  NU: { name: "Nunavut", taxes: [gst] },
  ON: { name: "Ontario", taxes: hst(13000) },
  PE: { name: "Prince Edward Island", taxes: hst(15000) },
  QC: { name: "Quebec", taxes: [gst, { name: "QST", rate: 9975 }] },
  SK: {
    name: "Saskatchewan",
    taxes: [gst, { name: "PST", rate: 6000 }],
    note: "Saskatchewan charges PST on services to buildings, and contractors generally have to register. Check with your accountant.",
  },
  YT: { name: "Yukon", taxes: [gst] },
};

export const COUNTRIES: Record<string, { name: string; currency: string; locale: string; units: string; timezone: string }> = {
  CA: { name: "Canada", currency: "CAD", locale: "en-CA", units: "imperial", timezone: "America/Toronto" },
  US: { name: "United States", currency: "USD", locale: "en-US", units: "imperial", timezone: "America/New_York" },
  GB: { name: "United Kingdom", currency: "GBP", locale: "en-GB", units: "metric", timezone: "Europe/London" },
  AU: { name: "Australia", currency: "AUD", locale: "en-AU", units: "metric", timezone: "Australia/Sydney" },
};

export const REGION_TIMEZONES: Record<string, string> = {
  AB: "America/Edmonton", BC: "America/Vancouver", MB: "America/Winnipeg", NB: "America/Moncton", NL: "America/St_Johns",
  NS: "America/Halifax", NT: "America/Yellowknife", NU: "America/Iqaluit", ON: "America/Toronto", PE: "America/Halifax",
  QC: "America/Toronto", SK: "America/Regina", YT: "America/Whitehorse",
};
