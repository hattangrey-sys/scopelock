import type { RateSettings } from "@/lib/settings";
import { roundCents } from "@/lib/money";
import type { TradePack } from "./painting";
import {
  concepts, isColourChange, isExtraCoat, isFinishIssue, isRemoval, isSupply, normalize, splitAsks, type Ask, type Concepts,
} from "./parse";
import type { Agreement, AgreementLine, Finding, RecommendedAction } from "./types";

/**
 * The built-in engine. Rules, not a language model: the same request always gives the same answer, it needs no
 * network, and every conclusion points at a line of the agreement. It leans towards "check this" over "included",
 * because telling a contractor that extra work is already covered is the mistake that costs them money.
 */
type Line = AgreementLine & { c: Concepts };

const list = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const the = (area: string) => (/^(stairs|exterior)$/.test(area) ? `the ${area}` : `the ${area}`);
const quote = (l: AgreementLine) => `"${l.text}"`;

const SURFACE_NAME: Record<string, string> = {
  damage: "wall or drywall repairs", casings: "door and window trim", crown: "crown moulding", texture: "textured or popcorn surfaces",
  fixtures: "fixtures or hanging items", supplies: "supplying paint", walls: "walls", siding: "exterior siding and trim",
};
const surfaceName = (s: string) => SURFACE_NAME[s] ?? s;
const ACTION_NAME: Record<string, string> = {
  paint: "painting", repair: "repairs", prep: "prep work", prime: "priming", move: "moving things", remove: "removal", install: "installation",
  clean: "cleaning", stain: "staining or refinishing", caulk: "caulking",
};

export function analyseWithRules(message: string, agreement: Agreement, pack: TradePack, rates: RateSettings): Finding[] {
  const lines: Line[] = agreement.lines.map((l) => ({ ...l, c: concepts(l.text, pack) }));
  // Quote "Paint walls in the hallway" as evidence before "Prepare walls in the hallway: protect floors...".
  const prepLine = (l: Line) => Number(/^prep/i.test(l.text));
  const included = lines.filter((l) => l.kind === "included").sort((a, b) => prepLine(a) - prepLine(b));
  const excluded = lines.filter((l) => l.kind === "excluded");
  const other = lines.filter((l) => l.kind === "condition" || l.kind === "assumption");
  const named = concepts(agreement.jobName, pack).areas;
  // Rooms the agreement covers: named by an included line, or by the job's own title.
  const covered = [...new Set([...included.flatMap((l) => l.c.areas), ...(included.length ? named : [])])];
  const whole = included.some((l) => l.c.wholeHome) || concepts(agreement.jobName, pack).wholeHome;

  const customerPaints = other.some((l) => /\b(customer|client|homeowner|owner)s?\b.*\b(suppl|provid|buy|purchas)\w*\b.*\bpaint\b|\bpaint\b.*\bby (the )?(customer|client|homeowner|owner)/i.test(l.text));

  return splitAsks(message, pack).map((ask) => {
    const f = classify(ask, { included, excluded, other, covered, named, whole, pack });
    return { text: ask.text, ...f, ...estimateAsk(ask.concepts, pack, rates, f.classification, covered, customerPaints) };
  });
}

type Ctx = { included: Line[]; excluded: Line[]; other: Line[]; covered: string[]; named: string[]; whole: boolean; pack: TradePack };
type Verdict = Pick<Finding, "classification" | "confidence" | "reason" | "evidence" | "action">;

const verdict = (
  classification: Finding["classification"], confidence: number, reason: string, evidence: AgreementLine[], action: RecommendedAction,
): Verdict => ({
  classification, confidence, reason, action,
  evidence: evidence.slice(0, 3).map(({ id, kind, text }) => ({ scopeItemId: id, kind, text })),
});

const sameKind = (a: string[], b: string[], pack: TradePack) =>
  !a.length || !b.length || a.some((x) => b.includes(x) || pack.sameWork.some((g) => g.includes(x) && b.some((y) => g.includes(y))));

/** Does surface `outer`, as written in the agreement, take in `inner`, as asked for? */
const surfaceCovers = (outer: string[], inner: string, pack: TradePack) => outer.some((o) => o === inner || pack.covers[o]?.includes(inner));

const INTERIOR = (a: string) => !["exterior", "porch", "shed", "garage", "driveway"].includes(a);

function classify(ask: Ask, ctx: Ctx): Verdict {
  const { included, excluded, other, covered, pack } = ctx;
  const c = ask.concepts;
  const raw = normalize(ask.text);

  if (!included.length)
    return verdict("unclear", 30, "This job has no agreed work to compare with. Add what's included first.", [], "review");

  if (isFinishIssue(raw) && !isExtraCoat(raw))
    return verdict("unclear", 50, "This may be about the finish on work you already agreed to do, which is usually yours to put right. Look at it before pricing anything.",
      included.filter((l) => overlaps(l.c, c, pack)), "review");

  if (isRemoval(raw)) {
    const hit = included.filter((l) => c.surfaces.some((s) => surfaceCovers(l.c.surfaces, s, pack)) || c.areas.some((a) => l.c.areas.includes(a)));
    return hit.length
      ? verdict("potential", 72, `The customer wants to drop agreed work. The agreement includes ${quote(hit[0])}. Recording the change keeps the price and the scope in step.`, hit, "credit")
      : verdict("unclear", 45, "The customer wants to leave something out, but the agreement doesn't clearly include it.", [], "clarify");
  }

  if (isExtraCoat(raw)) {
    const coats = included.filter((l) => l.c.coats);
    const wanted = c.coats ?? 0;
    if (coats.length) {
      const agreed = Math.max(...coats.map((l) => l.c.coats!));
      const line = coats.find((l) => l.c.coats === agreed)!;
      return wanted && wanted <= agreed && !/\b(another|extra|additional|more)\b/.test(raw)
        ? verdict("included", 82, `The agreement includes ${agreed} coats: ${quote(line)}.`, [line], "none")
        : verdict("additional", 86, `The agreement includes ${agreed} ${agreed === 1 ? "coat" : "coats"}: ${quote(line)}. Another coat goes past that. If coverage is poor because of the work itself, you may choose to do it anyway.`, [line], "change_order");
    }
    return verdict("potential", 62, "The agreement doesn't say how many coats are included, so another coat may or may not be extra.", included.filter((l) => l.c.actions.includes("paint")), "review");
  }

  if (isColourChange(raw) && !covered.every((a) => !c.areas.includes(a)) || (isColourChange(raw) && !c.areas.length)) {
    const colour = [...included, ...other, ...excluded].filter((l) => /\bcolou?rs?\b/i.test(l.text));
    if (colour[0]?.kind === "excluded")
      return verdict("additional", 90, `The agreement excludes this: ${quote(colour[0])}.`, colour, "change_order");
    return verdict("potential", 68,
      colour.length
        ? `The agreement mentions colour: ${quote(colour[0])}. If paint is already bought or a coat is on, a change may cost paint and time.`
        : "The agreement doesn't say what happens if the colour changes. If paint is already bought or a coat is on, this may mean new paint and another round of work.",
      colour.length ? colour : included.filter((l) => l.c.actions.includes("paint")).slice(0, 1), "review");
  }

  if (isSupply(raw)) {
    const terms = [...other, ...excluded, ...included].filter((l) => /\b(suppl(y|ied|ies)|provides?|purchase)\b.*\bpaint\b|\bpaint\b.*\b(suppl(y|ied)|provided|purchased?)\b|\bmaterials?\b/i.test(l.text));
    if (terms.length) {
      const customers = /\b(customer|client|homeowner|owner)\b/i.test(terms[0].text) || terms[0].kind === "excluded";
      return customers
        ? verdict("additional", 84, `The agreement leaves this with the customer: ${quote(terms[0])}.`, terms, "change_order")
        : verdict("included", 82, `The agreement covers materials: ${quote(terms[0])}.`, terms, "none");
    }
    return verdict("unclear", 50, "The agreement doesn't say who supplies the paint.", [], "review");
  }

  // "Make sure the primer goes on first" names no surface, but the agreement has a line for that work.
  const task = ask.vague && !c.more ? included.find((l) => !l.c.surfaces.length && c.actions.some((a) => a !== "paint" && l.c.actions.includes(a))) : undefined;
  if (task) return verdict("included", 70, `This matches the agreement: ${quote(task)}.`, [task], "none");
  if (ask.vague)
    return verdict("unclear", 35, "There isn't enough detail to compare this with the agreement. Ask which room and what work they have in mind.", [], "clarify");

  // 1. Explicit exclusions win over everything else.
  const barred = excluded.filter((l) => excludes(l.c, c, ctx, l.text));
  if (barred.length) {
    const l = barred[0];
    const sizeMatters = l.c.surfaces.includes("damage") && l.c.size === "large" && c.size !== "large";
    if (!sizeMatters) return verdict("additional", 95, `The agreement lists this as not included: ${quote(l)}.`, barred, "change_order");
    const small = included.filter((i) => i.c.surfaces.includes("damage"));
    if (c.size !== "small" && !small.length)
      return verdict("potential", 66, `The agreement excludes larger repairs: ${quote(l)}. The size isn't clear from the message, so check it first.`, barred, "review");
  }

  const outside = c.areas.filter((a) => !covered.includes(a) && !(ctx.whole && INTERIOR(a)));
  const where = included.filter((l) => l.c.areas.length || l.c.wholeHome);

  // 2. A room the agreement doesn't cover.
  if (c.otherRoom && covered.length) {
    return verdict("additional", 85, `The agreement covers ${list(covered.map(the))}. Another room goes past that.`, where.length ? where : included.slice(0, 1), "change_order");
  }
  if (outside.length) {
    if (!covered.length && !ctx.whole)
      return verdict("unclear", 45, "The agreement doesn't name any rooms, so it isn't clear whether this one is covered.", included, "review");
    // A location can be a landmark inside the covered room ("the wall by the entrance"), so stay cautious there.
    const landmark = /\b(near|by|beside|next to|close to|around|leading to|going to) (the |my |our )?/.test(raw) && c.surfaces.length > 0;
    const inside = c.areas.some((a) => covered.includes(a));
    if (landmark && (inside || !c.surfaces.includes("damage")))
      return verdict("potential", 60, `The agreement covers ${coverage(ctx)}. It isn't clear whether this spot is inside that area.`, where.length ? where : included.slice(0, 1), "review");
    return verdict("additional", landmark ? 80 : 90, `The agreement covers ${coverage(ctx)}. It doesn't mention ${list(outside.map(the))}.`, where.length ? where : included.slice(0, 2), "change_order");
  }
  if (c.wholeHome && !ctx.whole && covered.length)
    return verdict("additional", 88, `The agreement covers ${list(covered.map(the))}, not the whole home.`, where.length ? where : included.slice(0, 1), "change_order");

  // The master bedroom was agreed and the guest room is asked for: the same kind of room, but not the same room.
  const kin = included.filter((l) => l.c.areas.some((a) => c.areas.includes(a)));
  if (c.which.length && kin.length && kin.every((l) => !l.c.roomCount)) {
    const agreedTo = new Set(kin.flatMap((l) => l.c.which)), other = c.which.filter((w) => !agreedTo.has(w));
    if (other.length && agreedTo.size)
      return verdict("additional", 84, `The agreement names a different room: ${quote(kin[0])}.`, [kin[0]], "change_order");
    if (other.length) return verdict("potential", 62, `The agreement covers ${quote(kin[0])}. Check whether that means this room.`, [kin[0]], "review");
  }

  if (c.which.length && kin.some((l) => l.c.roomCount))
    return verdict("potential", 62, `The agreement covers a set number of rooms: ${quote(kin.find((l) => l.c.roomCount)!)}. Check whether this is one of them.`, kin.slice(0, 1), "review");

  // "Three bedrooms" agreed, "the fourth bedroom" or "another bedroom" asked for.
  const counted = included.find((l) => l.c.roomCount && l.c.areas.some((a) => c.areas.includes(a)));
  if (counted && c.areas.length === 1 && ((c.roomCount ?? 0) > counted.c.roomCount! || /\b(another|extra|additional|other|one more)\b/.test(raw)))
    return verdict("additional", 84, `The agreement covers a set number of rooms: ${quote(counted)}. This sounds like one more.`, [counted], "change_order");

  // 3. Inside the agreed area: is this surface and this kind of work listed?
  const roomMatch = (l: Line) => !l.c.areas.length || !c.areas.length || c.areas.every((a) => l.c.areas.includes(a)) || (l.c.wholeHome && c.areas.every(INTERIOR));
  if (!c.surfaces.length) {
    const hits = included.filter((l) => roomMatch(l) && sameKind(c.actions, l.c.actions, pack));
    if (hits.length && c.areas.length && !c.actions.some((a) => ["move", "remove", "install", "clean", "stain"].includes(a)))
      return verdict("included", c.more ? 62 : 80, `${cap(list(c.areas.map(the)))} is part of the agreement: ${quote(hits[0])}.`, hits, "none");
    if (hits.length && c.wholeHome) return verdict("included", 78, `This matches the agreement: ${quote(hits[0])}.`, hits, "none");
    return verdict("unclear", 42, "It isn't clear which surface or what work this means.", included.slice(0, 1), "clarify");
  }

  const matched = c.surfaces.map((s) => ({
    s, line: included.find((l) => roomMatch(l) && surfaceCovers(l.c.surfaces, s, pack) && sameKind(c.actions, l.c.actions, pack)),
    near: included.find((l) => surfaceCovers(l.c.surfaces, s, pack)),
  }));
  // "Apply primer where required" names no surface, so it applies to the surfaces the agreement does name.
  for (const m of matched) if (!m.line && m.near && roomMatch(m.near)) m.line = included.find((l) => !l.c.surfaces.length && !l.c.areas.length && c.actions.some((a) => l.c.actions.includes(a)));
  const missing = matched.filter((m) => !m.line);

  if (!missing.length) {
    const hits = matched.map((m) => m.line!);
    const l = hits[0];
    const room = l.c.areas.length ? 0 : c.areas.length ? 3 : 0;
    if (l.c.surfaces.includes("damage")) {
      if (c.size === "large" && l.c.size !== "large")
        return verdict("additional", 84, `The agreement covers ${quote(l)}. This one is described as larger.`, hits, "change_order");
      if (l.c.quantity && (c.more || (c.quantity ?? 0) > l.c.quantity))
        return verdict("additional", 80, `The agreement covers a set number: ${quote(l)}. This sounds like more than that.`, hits, "change_order");
      if (!l.c.quantity && l.c.size === "small" && !c.size)
        return verdict("included", 64, `The agreement covers small repairs: ${quote(l)}. The message doesn't say how big this is, so look before you agree.`, hits, "review");
      if (l.c.quantity) return verdict("potential", 60, `The agreement covers ${quote(l)}. Check whether this is one of those.`, hits, "review");
    } else if ((l.c.quantity && c.quantity && c.quantity > l.c.quantity)) {
      return verdict("additional", 80, `The agreement covers ${quote(l)}. This asks for more than that.`, hits, "change_order");
    } else if (/\b(another|additional|extra|more|other)\b/.test(raw)) {
      return verdict("potential", 64, `The agreement covers ${quote(l)}, but the message sounds like something beyond it.`, hits, "review");
    }
    return verdict("included", 90 - room, `This matches the agreement: ${quote(l)}.`, hits, "none");
  }

  const s = missing[0];
  if (s.near && !roomMatch(s.near))
    return verdict("additional", 82, `The agreement covers ${quote(s.near)}, but not ${surfaceName(s.s)} in ${list(c.areas.map(the))}.`, [s.near], "change_order");
  if (s.near)
    return verdict("potential", 66, `The agreement mentions ${surfaceName(s.s)} for different work: ${quote(s.near)}. It doesn't cover ${list(c.actions.map((a) => ACTION_NAME[a] ?? a))}.`, [s.near], "review");

  const work = included.filter((l) => l.c.actions.length);
  const differentTrade = c.actions.some((a) => ["install", "remove", "clean", "stain", "move"].includes(a)) && !work.some((l) => sameKind(c.actions, l.c.actions, pack));
  const outdoors = c.surfaces.some((x) => ["deck", "fence", "siding", "eaves", "shutters"].includes(x));
  const bigItem = c.surfaces.some((x) => ["cabinets", "floor", "wallpaper", "texture"].includes(x));
  const ev = (c.areas.length ? included.filter(roomMatch) : included).slice(0, 2);
  if (differentTrade || outdoors || bigItem)
    return verdict("additional", 82, `The agreement lists ${list(ev.map(quote))}. It doesn't mention ${surfaceName(s.s)}, and this is a different kind of work.`, ev, "change_order");
  return verdict("potential", 72, `The agreement doesn't mention ${surfaceName(s.s)}, either as included or not included.`, ev, "review");
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const coverage = (ctx: Ctx) => (ctx.whole ? (ctx.covered.length ? list(ctx.covered.map(the)) : "the interior") : list(ctx.covered.map(the)));
const overlaps = (a: Concepts, b: Concepts, pack: TradePack) =>
  b.surfaces.some((s) => surfaceCovers(a.surfaces, s, pack)) || b.areas.some((x) => a.areas.includes(x));

function excludes(e: Concepts, c: Concepts, ctx: Ctx, text: string): boolean {
  if (e.otherRoom || /\b(any|all) other (rooms?|areas?)\b/i.test(text)) return c.otherRoom || c.areas.some((a) => !ctx.covered.includes(a));
  if (e.surfaces.includes("rot") && c.surfaces.includes("rot")) return true;
  if (!e.areas.length && !e.surfaces.length) return false;
  // An excluded surface only bars a request that names it. "Paint the hallway" isn't barred by "no ceilings".
  const surfaceOk = !e.surfaces.length || (c.surfaces.length > 0 && c.surfaces.every((s) => surfaceCovers(e.surfaces, s, ctx.pack)));
  const areaOk = !e.areas.length || (c.areas.length > 0 && c.areas.every((a) => e.areas.includes(a)));
  // "Painting doors" excluded doesn't bar "hang a door", but an exclusion with no verb bars the whole subject.
  return surfaceOk && areaOk && (sameKind(e.actions, c.actions, ctx.pack) || !e.actions.length);
}

/** A first guess at the size of an extra, from the contractor's own rates and typical room sizes. Always editable. */
export function estimateAsk(c: Concepts, pack: TradePack, r: RateSettings, cls: Finding["classification"], covered: string[] = [], customerPaints = false) {
  // Primer, filler and tape come to about a tenth of the paint. When the customer supplies the paint, that's all there is to charge.
  const share = customerPaints ? 0.1 : 1.1;
  const none = { suggestedHours: null, suggestedMaterialsCents: null, basis: null };
  if (cls === "included" || c.actions.some((a) => ["install", "remove", "clean", "stain", "move"].includes(a))) return none;
  if (c.surfaces.includes("damage")) {
    const n = Math.max(1, c.quantity ?? 1);
    return c.size === "large"
      ? { suggestedHours: 2 * n, suggestedMaterialsCents: 3500 * n, basis: "A patch, sanding and touch-up: about 2 hours each. Drying time may mean a second visit." }
      : { suggestedHours: Math.max(0.5, 0.25 * n), suggestedMaterialsCents: 500 * n, basis: "Small holes: about 15 minutes each." };
  }
  // "Paint the ceiling too" names no room. Assume the agreed ones, and say so.
  const assumed = !c.areas.length && covered.length > 0 && covered.length <= 5 && c.surfaces.length > 0 && !c.surfaces.includes("doors");
  const areas = c.areas.length ? c.areas : assumed ? covered : [];
  const sized = areas.map((a) => pack.typicalSize[a]).filter(Boolean);
  if (!sized.length && c.surfaces.includes("doors")) {
    const n = Math.max(1, c.quantity ?? 1);
    return { suggestedHours: Math.max(0.5, Math.round(n * r.hoursPerDoor * (1 + r.prepPct / 100) * 4) / 4), suggestedMaterialsCents: roundCents(Math.max(0.5, Math.ceil((n * 80) / r.sqftPerGallon)) * r.paintPerGallonCents * share), basis: `Based on ${n === 1 ? "one door" : `${n} doors`} at your rate per door, plus prep. Check the size and condition first.` };
  }
  if (!sized.length) return none;
  const total = sized.reduce((t, z) => ({ walls: t.walls + z.walls, ceiling: t.ceiling + z.ceiling, trim: t.trim + z.trim, doors: t.doors + z.doors }));
  const coats = 2;
  let hours = 0;
  let sqft = 0;
  const parts: string[] = [];
  const wantsWalls = c.surfaces.includes("walls") || !c.surfaces.length;
  if (wantsWalls) { hours += (total.walls * coats) / r.wallSqftPerHour; sqft += total.walls * coats; parts.push(`${total.walls} sq ft of wall`); }
  if (c.surfaces.includes("ceiling")) { hours += (total.ceiling * coats) / r.ceilingSqftPerHour; sqft += total.ceiling * coats; parts.push(`${total.ceiling} sq ft of ceiling`); }
  if (c.surfaces.some((s) => ["trim", "baseboards", "casings", "crown"].includes(s))) { hours += (total.trim * coats) / r.trimFtPerHour; sqft += total.trim * coats * 0.5; parts.push(`${total.trim} ft of trim`); }
  if (c.surfaces.includes("doors")) { const n = c.quantity ?? Math.max(1, total.doors); hours += n * r.hoursPerDoor; sqft += n * 40; parts.push(`${n} ${n === 1 ? "door" : "doors"}`); }
  if (!parts.length) return none;
  hours = Math.max(0.5, Math.round(hours * (1 + r.prepPct / 100) * 4) / 4);
  const gallons = Math.max(1, Math.ceil(sqft / r.sqftPerGallon));
  return {
    suggestedHours: hours,
    suggestedMaterialsCents: roundCents(gallons * r.paintPerGallonCents * share),
    basis: `Based on a typical ${list(areas)} (${list(parts)}, two coats) and your rates.${assumed ? covered.length === 1 ? " They didn't name a room, so this assumes the one in the agreement." : " They didn't name a room, so this assumes every room in the agreement." : ""}${customerPaints ? " Paint isn't counted, because the agreement says the customer supplies it." : ""} Measure before you send it.`,
  };
}
