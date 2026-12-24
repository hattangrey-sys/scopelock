import { expect, it } from "vitest";
import { draftWithRules } from "@/lib/scope/draft";
import { describe as read } from "@/lib/scope/describe";
import { painting } from "@/lib/scope/painting";
import { DEFAULT_RATES } from "@/lib/settings";
it("every way of naming one or two rooms gives exactly those rooms, once each", () => {
  const rooms = ["master bedroom","primary bedroom","guest bedroom","guest room","spare room","kids room","kid's bedroom","nursery","master","master bathroom","master bath","ensuite","powder room","main bathroom","living room","family room","dining room","kitchen","hallway","upstairs hallway","basement","office","laundry room","entryway","front entry","mudroom","stairwell","den","foyer","garage"];
  const T: [string, (a: string, b: string) => string, number][] = [["the A walls",(a)=>`Paint the ${a} walls`,1],["walls in A",(a)=>`Paint walls in the ${a}, two coats`,1],["our A",(a)=>`Repaint our ${a}`,1],["bare",(a)=>`${a} walls and trim`,1],["the A and B walls",(a,b)=>`Paint the ${a} and ${b} walls, two coats`,2],["the A and the B",(a,b)=>`Paint the ${a} and the ${b}`,2],["A, B",(a,b)=>`${a}, ${b}: walls only`,2],["caps",(a,b)=>`Paint ${a[0].toUpperCase()+a.slice(1)} & ${b[0].toUpperCase()+b.slice(1)} walls`,2]];
  const bad: string[] = [];
  for (const [i, a] of rooms.entries()) for (const [name, f, want] of T) for (const k of want === 2 ? [3, 7, 11] : [0]) {
    const b = rooms[(i + k) % rooms.length], t = f(a, b);
    const d = read(t, painting, "2026-12-24"), got = d.rooms.reduce((x, r) => x + r.n, 0), q = draftWithRules(t, DEFAULT_RATES, painting, false, "2026-12-24");
    if (got !== want || /\bthe the\b|\b(\w+) \1\b(?<!that that)/i.test(q.included.join(" | ")) || !q.included.some((x) => /paint/i.test(x))) bad.push(`${name}: "${t}" → ${got}/${want} ${d.rooms.map((r) => `${r.label}[${r.area}]`).join(", ")} | ${q.included.join(" / ").slice(0, 120)}`);
  }
  expect(bad).toEqual([]);
});
