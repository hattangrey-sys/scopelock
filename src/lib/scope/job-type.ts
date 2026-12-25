export const JOB_TYPES = { interior: "Interior rooms", cabinets: "Cabinets", exterior: "Exterior", deck_fence: "Decks and fences", repair: "Drywall and repairs", other: "Other work" } as const;
export type JobType = keyof typeof JOB_TYPES;

const SIGNS: [JobType, RegExp][] = [
  ["cabinets", /\b(cabinets?|cupboards?|vanity|vanities)\b/],
  ["deck_fence", /\b(decks?|fences?|pergolas?|railings?)\b/],
  ["exterior", /\b(exterior|outside|siding|soffits?|fascia|eaves|stucco|garage doors?|window trim|porch|shutters?|clapboard)\b/],
  ["repair", /\b(drywall|plaster|patch(es|ing)?|skim|holes?|water damage)\b/],
  ["interior", /\b(bed|bath|living|dining|family|laundry|powder) ?rooms?\b|\b(bedrooms?|bathrooms?|kitchens?|hallways?|basements?|walls?|ceilings?|baseboards?|office|den|closets?|stairwells?|interior|condo|foyer)\b/],
];

/**
 * A guess from the wording, which the contractor can correct in the job's details. Work on a surface outranks a small
 * repair, so filling three nail holes doesn't turn a living room into a drywall job.
 */
export function guessJobType(name: string, work: string[] = []): JobType {
  const score = new Map<JobType, number>();
  [name, name, ...work].forEach((t) => {
    const hit = SIGNS.find(([, re]) => re.test(t.toLowerCase()));
    if (hit) score.set(hit[0], (score.get(hit[0]) ?? 0) + (hit[0] === "repair" ? 0.5 : 1));
  });
  return [...score].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "other";
}
