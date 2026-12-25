import type { TradePack } from "./painting";
import { concepts, normalize, toNumber } from "./parse";

/** What a contractor's own description says, before anything is priced. */
export type Described = {
  /** Rooms in the order they were mentioned. `label` is the contractor's own word for it. */
  rooms: { area: string; n: number; label: string }[];
  /** Which rooms each surface was named with. An empty set means "everywhere". */
  work: Map<string, Set<string>>;
  /** Things that were mentioned and have no place in the draft. The contractor is told, so nothing drops out silently. */
  missed: string[];
  outSurfaces: Set<string>;
  outAreas: Set<string>;
  coats: number;
  floorArea: number | null;
  wallArea: number | null;
  /** One room's measurements in feet. */
  dims: { a: number; b: number; h: number } | null;
  wholeHome: boolean;
  accentWalls: number;
  prime: boolean;
  bigDamage: boolean;
  doors: number | null;
  holes: number | null;
  customerPaints: boolean;
  customerMoves: boolean;
  start: string | null;
  hours: number | null;
  labourCents: number | null;
  materialsCents: number | null;
  totalCents: number | null;
};

const NUM = "(\\d[\\d,]*|one|two|three|four|five|six|seven|eight|nine|ten)";
const num = (w: string) => toNumber(w.replace(/,/g, ""));
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const WHO = "(?:customers?|clients?|home ?-?owners?|owners?|they|he|she)";
/** Rooms where the exact name matters, because a home has several: "the ensuite" isn't "the powder room". */
const NAMED = new Set(["bedroom", "bathroom", "family room", "entrance"]);
/** "Upstairs hallway" is a hallway. On its own, "the upstairs" is a place. */
const FLOORS = new Set(["upstairs", "main floor", "exterior"]);

const UNPRICED: Record<string, string> = {
  floor: "floors", windows: "windows", furniture: "furniture", fixtures: "fixtures or hanging items", shutters: "shutters", radiator: "radiators or vents", rot: "rotten wood",
};

/** "Start next Tuesday", "starting Jan 11". Null when no start is given, or when 03/04 could be read two ways. */
export function startDate(s: string, today: string): string | null {
  const now = new Date(`${today}T00:00:00Z`);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const plus = (n: number) => iso(new Date(now.getTime() + n * 86_400_000));
  const m = /\b(?:start(?:s|ing)?|begin(?:s|ning)?|booked(?: in)?)\b(?: date)?:?(?: (?:on|for|the|work|by|around|this|is))* ?((?:next )?[a-z0-9][^.;,\n]{0,24})/.exec(s);
  if (!m) return null;
  const w = m[1];
  if (/^today\b/.test(w)) return today;
  if (/^tomorrow\b/.test(w)) return plus(1);
  const full = /^(\d{4})-(\d{2})-(\d{2})\b/.exec(w);
  if (full) return full[0];
  const onDay = (month: number, date: number) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), month, date));
    if (d.getUTCMonth() !== month || date < 1) return null;
    return iso(d < now ? new Date(Date.UTC(now.getUTCFullYear() + 1, month, date)) : d);
  };
  const named = new RegExp(`^(${MONTHS.join("|")})[a-z]*\\.? (\\d{1,2})(?:st|nd|rd|th)?\\b`).exec(w), flipped = new RegExp(`^(\\d{1,2})(?:st|nd|rd|th)? (?:of )?(${MONTHS.join("|")})`).exec(w);
  if (named) return onDay(MONTHS.indexOf(named[1]), Number(named[2]));
  if (flipped) return onDay(MONTHS.indexOf(flipped[2]), Number(flipped[1]));
  const slash = /^(\d{1,2})\/(\d{1,2})\b/.exec(w);
  if (slash) {
    const [a, b] = [Number(slash[1]), Number(slash[2])];
    return a === b || b > 12 ? onDay(a - 1, b) : a > 12 ? onDay(b - 1, a) : null;
  }
  const day = new RegExp(`^(next )?(${DAYS.join("|")})[a-z]*\\b`).exec(w);
  if (!day) return /^next week\b/.test(w) ? plus(((8 - now.getUTCDay()) % 7) || 7) : null;
  const target = DAYS.indexOf(day[2]);
  // "Next Tuesday" is the one in the week after this one, with weeks running Monday to Sunday.
  if (day[1]) return plus(7 - ((now.getUTCDay() + 6) % 7) + ((target + 6) % 7));
  return plus(((target - now.getUTCDay() + 7) % 7) || 7);
}

const MONEY = "\\$ ?(\\d[\\d,]*(?:\\.\\d{1,2})?)(k\\b)?";
const cents = (n: string, k?: string) => Math.round(Number(n.replace(/,/g, "")) * (k ? 1000 : 1) * 100);

function prices(s: string) {
  const near = (word: string) => {
    const before = new RegExp(`${word}\\w*(?: \\w+)?:? ?(?:is |at |of |about |= ?)?${MONEY}`).exec(s), after = new RegExp(`${MONEY}(?: (?:for|in|of))?(?: the)? ${word}`).exec(s);
    // "Labour $900 materials $200": whichever comes first sets how the rest of the line reads.
    const first = /\$|labou?r|materials?/.exec(s)?.[0];
    const m = first === "$" ? after ?? before : before ?? after;
    return m ? cents(m[1], m[2]) : null;
  };
  const labour = near("labou?r"), materials = near("materials?");
  let total: number | null = null;
  if (labour == null) {
    const said = new RegExp(`(?:\\b(?:price|total|quot(?:e|ed|ing)|charg(?:e|ing)|asking)\\b[^\\d$.;\\n]{0,14})\\$? ?(\\d[\\d,]*(?:\\.\\d{1,2})?)(k\\b)?(?! ?(?:sq|sf|ft|feet|coats?|rooms?|doors?|hours?|hrs?|days?|per|an?\\b|\\/))`).exec(s)
      ?? /\$? ?(\d[\d,]*(?:\.\d{1,2})?)(k\b)? (?:total|all[ -]in|all[ -]inclusive|flat|for (?:the (?:whole )?job|everything|it all))\b/.exec(s);
    const all = [...s.matchAll(new RegExp(MONEY, "g"))];
    const lone = all.length === 1 && materials == null && !/\b(deposit|budget|per|an hour|hourly|gallons?|gal)\b|\/ ?(hr|h|gal)/.test(s.slice(Math.max(0, all[0].index - 24), all[0].index + all[0][0].length + 14)) ? all[0] : null;
    const m = said ?? lone;
    if (m && cents(m[1], m[2]) >= 5000) total = cents(m[1], m[2]);
  }
  return { labour, materials, total };
}

export function describe(description: string, pack: TradePack, today: string): Described {
  const s = normalize(description);
  const outSurfaces = new Set<string>(), outAreas = new Set<string>();
  let kept = s;
  const cut = (re: RegExp) => { const hit = re.test(kept); kept = kept.replace(new RegExp(re.source, "g"), " , "); return hit; };

  const { labour, materials, total } = prices(s);
  const start = startDate(s, today);
  cut(/\b(?:start(?:s|ing)?|begin(?:s|ning)?) (?:on |the |next |this |date:? )*(?:\w+day\b|tomorrow|next week|\w{3,9}\.? \d{1,2}\w*|\d[\d/-]+)/);

  // Who brings the paint and who moves the furniture are terms, not work.
  const customerPaints = cut(new RegExp(`\\b${WHO}(?:'s|'ll|'re)?(?: (?:will|is|are|has|have|had|already|be|got))* ?(?:suppl(?:y|ies|ied|ying)|provid(?:e|es|ed|ing)|buy(?:s|ing)?|bought|purchas(?:e|es|ed|ing)|get(?:s|ting)?|got|has|have|bring(?:s|ing)?)?(?: (?:all|the|their|his|her|own|any))* paint\\b(?! ?ing)`))
    || cut(new RegExp(`\\bpaint (?:is |will be |being )?(?:already )?(?:supplied|provided|bought|purchased) by (?:the )?${WHO}\\b|\\busing (?:their|the customer's|the client's) (?:own )?paint\\b|\\bpaint (?:is )?(?:already )?on site\\b|\\blabou?r only\\b`));
  const customerMoves = cut(new RegExp(`\\b${WHO}(?:'s|'ll|'re)?(?: (?:will|is|are|be|has|have))* ?(?:mov|clear|empt)\\w*[^.;,\\n]*`));

  // Sizes that would otherwise read as work: "8 ft ceilings" isn't a request to paint them.
  const tall = /\b(\d{1,2})(?:\.\d)? ?(?:'|ft|foot|feet)(?: high)?[ -]?ceilings?\b|\bceilings? (?:are |is )?(\d{1,2}) ?(?:'|ft|foot|feet)/.exec(kept);
  if (tall) kept = kept.replace(tall[0], " ");
  const box = /\b(\d{1,2}) ?(?:'|ft|feet)? ?(?:x|by) ?(\d{1,2})\b ?(?:'|ft|feet)?/.exec(kept);
  if (box) kept = kept.replace(box[0], " ");
  const dims = box ? { a: Number(box[1]), b: Number(box[2]), h: Number(tall?.[1] ?? tall?.[2] ?? 8) } : null;

  // A garage door is a door, and the main floor isn't flooring.
  kept = kept.replace(/\b(garage|closet|front|back|entry|bedroom|bathroom|patio) (doors?)\b/g, "$2");

  // Pull out what is ruled out before reading what is in.
  const OUT = /\b(no|not( including| the| doing| painting)?|without|exclud(?:e|es|ing)|except( for)?|don'?t (?:do|paint|include|touch)( the)?|(?:is|are) not included:?)\s+([^.;\n]+)/;
  for (let from = 0, m; (m = OUT.exec(kept.slice(from))); ) {
    let phrase = m[5];
    if (/^(sure|yet|too|much|more|problem|rush|later|voc|zero)\b/.test(phrase)) { from += m.index + m[1].length; continue; }
    // "No ceilings, trim or doors" is one list. "No ceilings, two coats" isn't.
    const comma = phrase.indexOf(","), series = /^[^,]+(?:,[^,]+)*,? (?:or|nor|and) [^,]+/.exec(phrase);
    if (comma > 0 && !/not included|exclud|including/.test(m[1])) phrase = series && series[0].split(/,| or | nor | and /).every((x) => !x.trim() || (concepts(x, pack).surfaces.length + concepts(x, pack).areas.length > 0 && !/\d|coat|walls?\b/.test(x))) ? series[0] : phrase.slice(0, comma);
    for (const bit of phrase.split(/,|\bor\b|\band\b/)) {
      const c = concepts(bit, pack);
      c.surfaces.forEach((x) => outSurfaces.add(x));
      if (!c.surfaces.length) c.areas.forEach((x) => outAreas.add(x));
    }
    const start = from + m.index, end = start + m[0].length - m[5].length + phrase.length;
    kept = `${kept.slice(0, start)} , ${kept.slice(end)}`;
    from = start;
  }
  if (/\bwalls? only\b|\bonly (the )?walls\b|\bjust (the )?walls\b/.test(s)) ["ceiling", "trim", "doors"].forEach((x) => outSurfaces.add(x));

  const floor = new RegExp(`${NUM} ?-?(?:sq(?:uare)?\\.? ?-?(?:ft|foot|feet)|sf)\\b`).exec(kept);
  const size = floor ? num(floor[1]) : null, home = concepts(kept, pack).wholeHome;
  const ofWalls = floor && !(home && /, ?$/.test(kept.slice(0, floor.index))) && (/^[^.]{0,20}\bwalls?\b/.test(kept.slice(floor.index + floor[0].length)) || /\bwalls?( (area|space|surface))?[:,]?( (is|are|about|around|roughly|approx\w*)){0,2} ?$/.test(kept.slice(0, floor.index)));
  // "Whole house, walls, 1800 sq ft" gives the size of the house. "Living room walls, 900 sq ft" gives the walls.
  const accent = new RegExp(`\\b(?:${NUM} )?(?:accent|feature) walls?\\b`).exec(kept);
  const prime = /\bprim(e|er|ing)\b(?! (where|as|if|when))/.test(kept) && !/\bspot[ -]?prim/.test(kept);

  // Join each surface to the rooms it was said with, reading clause by clause.
  const work = new Map<string, Set<string>>();
  const order: string[] = [];
  const bind = (surfaces: string[], areas: string[]) => surfaces.forEach((x) => { const set = work.get(x) ?? new Set<string>(); areas.forEach((a) => set.add(a)); work.set(x, set); });
  let open: string[] = [], loose: string[] = [], recent: string[] = [];
  for (const sentence of kept.split(/[.;\n]/)) {
    let waiting: string[] = [], pending: string[] = [], last: string[] = [], done: string[] = [];
    for (const piece of sentence.split(/(,|&|\+|: | - |, |\band\b|\bplus\b|\bincl(?:uding|udes?)?\b|\bas well as\b|\bthen\b)/)) {
      // "Repaint the kitchen, plus the ceiling" still means the walls.
      if (/^(plus|incl\w*|as well as)$/.test(piece.trim())) { if (waiting.length && !outSurfaces.has("walls")) { bind(["walls"], waiting); last = waiting; waiting = []; } continue; }
      const k = concepts(piece, pack);
      if (!/\b(floors|flooring|hardwood|carpets?)\b/.test(piece)) k.surfaces = k.surfaces.filter((x) => x !== "floor");
      const areas = k.areas.filter((a) => !outAreas.has(a) && !(FLOORS.has(a) && k.areas.length > 1));
      let surfaces = k.surfaces.filter((x) => !outSurfaces.has(x) && x !== "supplies");
      if (accent && /\b(accent|feature) walls?\b/.test(piece)) surfaces = [...surfaces.filter((x) => x !== "walls"), "accent"];
      areas.forEach((a) => { if (!order.includes(a)) order.push(a); });
      // "Living room, new floors going in": the floors are noted, and the room still needs a surface.
      const priced = surfaces.filter((x) => !UNPRICED[x]);
      if (surfaces.length && !priced.length) bind(surfaces, areas);
      surfaces = priced;
      if (surfaces.length && areas.length) {
        const all = [...new Set([...waiting, ...areas])];
        bind(surfaces, all); bind(pending, areas);
        last = all; done = surfaces; waiting = []; pending = [];
      } else if (areas.length) {
        if (pending.length) { bind(pending, areas); done = pending; last = areas; pending = []; }
        else waiting = [...new Set([...waiting, ...areas])];
      } else if (surfaces.length) {
        const to = waiting.length ? waiting : last;
        if (to.length) { bind(surfaces, to); last = to; done = [...done, ...surfaces]; waiting = []; } else pending.push(...surfaces);
      }
    }
    if (waiting.length) { if (done.length && !open.length) bind(done.filter((x) => x !== "damage"), waiting); else open = [...open, ...waiting]; }
    if (pending.length && open.length && !outSurfaces.has("walls") && !pending.includes("walls") && /\b(too|also|as well)\b/.test(sentence)) bind(["walls"], open);
    if (pending.length) {
      const damageOnly = pending.every((x) => x === "damage");
      if (open.length && !damageOnly) { bind(pending, open); recent = open; open = []; }
      else if (recent.length) bind(pending, recent);
      else loose.push(...pending);
    }
    if (last.length) recent = last;
  }
  // "Walls and trim. Kitchen, den." names the surfaces first. A room with no surface at all means its walls.
  if (loose.length) { bind(loose, open.length ? open : []); if (loose.some((x) => x !== "damage")) open = []; }
  if (open.length && !outSurfaces.has("walls")) bind(["walls"], open);
  const wholeHome = home || (size != null && !order.length);
  if (!work.has("walls") && !outSurfaces.has("walls") && (/\b(only|just) (the )?walls\b|\bwalls only\b/.test(s) || (!order.length && ![...work.keys()].some((x) => x !== "damage") && (wholeHome || size != null)))) bind(["walls"], []);

  // Count rooms, and keep the names a home can have several of.
  const rooms = order.map((area) => {
    const re = new RegExp(`(?:\\b${NUM} )?((?:\\b(?:master|primary|principal|main|guest|spare|kids?'?s?|boys?'?|girls?'?|front|back|upstairs|downstairs|basement|small|big|large) )?)(${pack.areas[area].source})`, "g");
    const seen = new Map<string, number>();
    for (const m of kept.matchAll(re)) {
      const name = `${m[2]}${m[3]}`.replace(/s$/, "");
      seen.set(name, Math.max(seen.get(name) ?? 1, m[1] ? Math.min(30, num(m[1]) || 1) : 1));
    }
    const names = [...seen];
    const n = names.reduce((t, [, k]) => t + k, 0) || 1;
    const own = NAMED.has(area) && names.length > 0 && names.every(([, k]) => k === 1) && names.some(([x]) => x !== area);
    return { area, n, label: own ? names.map(([x]) => x).join(" and ") : area };
  });

  const placed = new Set([...work.values()].flatMap((x) => [...x]));
  const everywhere = [...work].some(([k, x]) => !x.size && k !== "damage");
  const missed = [...order.filter((a) => !placed.has(a) && !everywhere).map((a) => `the ${a}`), ...[...work.keys()].filter((x) => UNPRICED[x]).map((x) => UNPRICED[x])];

  // "The front door and 2 garage doors" is three.
  const doors = [...kept.matchAll(new RegExp(`\\b(?:${NUM}|the|a|an|and|both) (?:(?!one|two|three|four|five|six|seven|eight|nine|ten)[a-z]+ )?doors?\\b`, "g"))].reduce((t, m) => t + (m[1] ? num(m[1]) : /doors/.test(m[0]) ? (/^both/.test(m[0]) ? 2 : 0) : 1), 0);
  const holes = new RegExp(`\\b${NUM} (?:(?:small|large|big|tiny|nail|little) )?(?:holes?|cracks?|dents?|dings?)\\b`).exec(kept);
  const hours = /\b(\d+(?:\.\d+)?) ?(?:hours?|hrs?)\b/.exec(s);
  const c = concepts(kept, pack);
  // Nobody has a 600 sq ft living room to paint in a day or two: for one ordinary room, that's the walls.
  const oneRoom = !wholeHome && order.length === 1 && !FLOORS.has(order[0]);
  const walls = size != null && (ofWalls || (oneRoom && size >= 450));
  return {
    rooms, work, missed, outSurfaces, outAreas, coats: c.coats ?? 2, floorArea: size != null && !walls ? size : null, wallArea: walls ? size : null, dims, wholeHome,
    accentWalls: accent ? (accent[1] ? num(accent[1]) : 1) : 0, prime, bigDamage: c.size === "large", doors: doors || null, holes: holes ? num(holes[1]) : null,
    customerPaints, customerMoves, start, hours: hours ? Number(hours[1]) : null, labourCents: labour, materialsCents: materials, totalCents: total,
  };
}
