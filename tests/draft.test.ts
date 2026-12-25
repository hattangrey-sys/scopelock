import { describe, expect, it } from "vitest";
import { computeTotals } from "@/lib/money";
import { startDate } from "@/lib/scope/describe";
import { draftWithRules } from "@/lib/scope/draft";
import { analyseWithRules } from "@/lib/scope/engine";
import { painting } from "@/lib/scope/painting";
import type { Agreement } from "@/lib/scope/types";
import { DEFAULT_RATES } from "@/lib/settings";
import { DRAFT_CASES, DRAFT_CHECK } from "./draft-cases";

const TODAY = "2026-12-24";
const draft = (d: string) => draftWithRules(d, DEFAULT_RATES, painting, false, TODAY);

describe("job descriptions the way painters type them", () => {
  it.each([...DRAFT_CASES, ...DRAFT_CHECK].map((c) => [c.d, c] as const))("%s", (_d, c) => {
    const d = draft(c.d), inc = d.included.map((x) => x.toLowerCase());
    for (const r of c.inc) expect(inc.some((x) => r.test(x)), `${r} in ${inc.join(" | ")}`).toBe(true);
    for (const r of c.not ?? []) expect(inc.filter((x) => r.test(x)), `${r} should not be included`).toEqual([]);
    for (const r of c.exc ?? []) expect(d.excluded.some((x) => r.test(x)), `${r} in ${d.excluded.join(" | ")}`).toBe(true);
    const sum = (kind?: string) => computeTotals(d.lines.filter((l) => !kind || l.kind === kind), 0, []).totalCents;
    if (c.paint != null) expect(d.lines.some((l) => l.description === "Paint")).toBe(c.paint);
    if (c.start !== undefined) expect(d.startDate).toBe(c.start);
    if (c.labour != null) expect(sum("labour")).toBe(c.labour);
    if (c.materials != null) expect(sum("material")).toBe(c.materials);
    if (c.total != null) expect(sum()).toBe(c.total);
  });

  it("never prints notes meant for the contractor on the quote", () => {
    for (const c of [...DRAFT_CASES, ...DRAFT_CHECK]) {
      const d = draft(c.d);
      expect([...d.included, ...d.excluded, ...d.conditions, ...d.assumptions].join(" "), c.d).not.toMatch(/measure before|placeholder|you gave|guess/i);
    }
  });
  it("says so when something mentioned has no place in the scope", () => {
    const d = draft("Repaint living room, new flooring going in after, move the piano");
    expect(d.included.join(" ")).toMatch(/walls in the living room/);
    expect(d.questions[0]).toMatch(/floors and furniture/);
  });
  it("keeps the estimated cost when a total is given, so the profit is real", () => {
    const cheap = draft("Paint bathroom walls, $200 total"), dear = draft("Paint bathroom walls, $900 total");
    const cost = (d: typeof cheap) => d.lines.reduce((t, l) => t + (l.costCents ?? 0), 0);
    expect(cost(cheap)).toBe(cost(dear));
  });
});

describe("sizes said beside the walls", () => {
  it("takes a number next to “walls” as wall area, and one about the home as floor area", () => {
    const wall = (t: string) => draftWithRules(t, DEFAULT_RATES, painting).assumptions[0];
    for (const t of ["Paint the living room walls, 900 sq ft, two coats.", "Paint living room walls, wall area is about 900 sq ft.", "Paint 900 sq ft of living room walls.", "Living room walls and baseboards, about 900 sq ft."]) expect(wall(t), t).toMatch(/900 sq ft of wall/);
    for (const t of ["Main floor repaint, walls only, 900 sq ft", "Whole house, walls, 900 sq ft, two coats"]) expect(wall(t), t).toMatch(/2,250 sq ft of wall/);
  });
});

describe("start dates", () => {
  it.each([
    ["start next tuesday", "2026-12-29"], ["start friday", "2026-12-25"], ["starting monday", "2026-12-28"], ["start tomorrow", "2026-12-25"], ["start jan 4", "2027-01-04"], ["start on the 15th of may", "2027-05-15"],
    ["start 01/18", "2027-01-18"], ["start 2027-02-03", "2027-02-03"], ["start next week", "2026-12-28"],
    // 03/04 is March 4 or April 3, so it's left for the contractor.
    ["start 03/04", null], ["start feb 30", null], ["paint the bedroom", null], ["start with the ceiling", null],
  ])("%s", (s, want) => expect(startDate(s, TODAY)).toBe(want));
});

describe("requests about a drafted agreement", () => {
  const ask = (job: string, message: string) => {
    const d = draft(job);
    const lines = [...d.included.map((text) => ({ kind: "included" as const, text })), ...d.excluded.map((text) => ({ kind: "excluded" as const, text })), ...d.conditions.map((text) => ({ kind: "condition" as const, text }))];
    return analyseWithRules(message, { jobName: d.jobName, lines: lines.map((l, i) => ({ ...l, id: `l${i}` })) } as Agreement, painting, DEFAULT_RATES);
  };
  const MASTER = "Master bedroom and hallway walls, 2 coats, customer has paint. Patch a few dings. Not doing ceilings or trim.";
  it("reads a rushed text message", () => {
    const [ensuite, ceilings, crack] = ask(MASTER, "Hey can u do the ensuite too and the ceilings? Also theres a crack over the closet door");
    expect(ensuite).toMatchObject({ text: "Paint the ensuite", classification: "additional" });
    expect(ceilings).toMatchObject({ text: "Paint the ceilings", classification: "additional" });
    expect(ceilings.suggestedHours).toBeGreaterThan(0);
    // The customer supplies the paint, so extras don't charge for it either.
    expect(ceilings.suggestedMaterialsCents).toBeLessThan(DEFAULT_RATES.paintPerGallonCents);
    expect(ceilings.basis).toMatch(/Paint isn't counted/);
    // The closet door says where the crack is. It isn't another room.
    expect(crack).toMatchObject({ text: "Crack over the closet door", classification: "included" });
    expect(crack.reason).toMatch(/look before you agree/);
  });
  it.each([
    [MASTER, "can you paint the guest room as well", "additional"], ["Powder room walls, two coats", "Could you do the ensuite too?", "additional"],
    ["Bedroom walls, 2 coats", "can you paint the guest bedroom", "potential"], ["3 bedrooms walls only", "can you also paint the guest room", "potential"],
    [MASTER, "Is the master included?", "included"], [MASTER, "theres a big hole behind the bedroom door", "additional"], [MASTER, "can you grab the paint for us", "additional"],
  ])("%s / %s", (job, message, want) => expect(ask(job, message).map((f) => f.classification)).toEqual([want]));
});
