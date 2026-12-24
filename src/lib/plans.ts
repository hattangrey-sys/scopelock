/** Prices and limits are proposals to validate, so they live in one place. Nothing else hard-codes them. */
export type PlanId = "free" | "solo" | "pro" | "business";
export type Plan = {
  id: PlanId; name: string; priceCents: number; activeJobs: number | null; aiRunsPerMonth: number | null; blurb: string;
  features: string[];
};

export const PLANS: Plan[] = [
  { id: "free", name: "Free", priceCents: 0, activeJobs: 3, aiRunsPerMonth: 20, blurb: "Try it on a real job.",
    features: ["3 active jobs", "Quotes and customers", "Request checks, 20 a month"] },
  { id: "solo", name: "Solo", priceCents: 1900, activeJobs: 15, aiRunsPerMonth: 200, blurb: "For one person with a van.",
    features: ["15 active jobs", "Change orders and customer approvals", "Quote builder", "Invoices"] },
  { id: "pro", name: "Pro", priceCents: 3900, activeJobs: null, aiRunsPerMonth: 1000, blurb: "For a small crew that's always busy.",
    features: ["Unlimited jobs", "Proof Vault and job record export", "Profit tracking and cost warnings", "Reminders"] },
  { id: "business", name: "Business", priceCents: 7900, activeJobs: null, aiRunsPerMonth: 5000, blurb: "For several people in the office.",
    features: ["Everything in Pro", "Multiple logins (not built yet)", "Permissions (not built yet)"] },
];

export const planById = (id: string) => PLANS.find((p) => p.id === id) ?? PLANS[0];

/** Off until pricing is validated: limits are shown, not applied. */
export const billingEnforced = () => process.env.BILLING_ENFORCED === "true";
