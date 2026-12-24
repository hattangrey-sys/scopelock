import type { TradePack } from "./painting";

export type Concepts = {
  areas: string[];
  surfaces: string[];
  actions: string[];
  quantity: number | null;
  size: "small" | "large" | null;
  /** "another", "more", "extra": the customer is describing something beyond what exists. */
  more: boolean;
  coats: number | null;
  wholeHome: boolean;
  otherRoom: boolean;
  /** Which one, when a home has several: "guest", "ensuite". */
  which: string[];
  /** "three bedrooms" in an agreement, or "the fourth bedroom" in a request. */
  roomCount: number | null;
};

const NUMBER_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, couple: 2, three: 3, few: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12,
};
const NUM = "(\\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)";
export const toNumber = (w: string) => NUMBER_WORDS[w] ?? Number(w);

const ORDINAL_COAT: Record<string, number> = { second: 2, third: 3, "3rd": 3, "2nd": 2, fourth: 4, "4th": 4 };

export const normalize = (s: string) =>
  s.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, ", ").replace(/\bw\/o\b/g, "without").replace(/\bw\/ ?/g, "with ")
    .replace(/\b(bd ?rm|bed ?rm)(s?)\b\.?/g, "bedroom$2").replace(/\bbath ?rm(s?)\b\.?/g, "bathroom$1").replace(/\brm(s?)\b\.?/g, "room$1").replace(/\s+/g, " ").trim()
    // "The master bath" and "the master", the way painters say them.
    .replace(/\bbath(s?)\b(?! ?-?(?:rooms?|tubs?|mats?|towels?|fans?|vanit))/g, "bathroom$1")
    .replace(/\b(?:(master|guest)|((?:the|our|my) )(primary))(?: suite)?(?=$| ?[.,;:&+?!]| (?:and|or|too|as|also|plus|walls?|ceilings?|trim|baseboards?|doors?|two|with|in|is|on|for|only|included|part|painted|done|needs?)\b)/g, "$2$1$3 bedroom");

const matches = (dict: Record<string, RegExp>, s: string) => Object.keys(dict).filter((k) => dict[k].test(s));

/** "the crack over the window" is about the crack: drop the landmark when something else is named. */
const LANDMARK = /\b(next to|beside|by|over|above|below|under|underneath|behind|near|around|between|(from )?where) (the |my |our |your |those |all the )?((new|fresh|freshly painted|old|front|back|side|big|small|main|kitchen|bathroom|bedroom|closet|garage|hallway|pantry|living room|left|right|other) ){0,2}[\w-]+/g;
/** "The ensuite" isn't "the powder room", though both are bathrooms. */
const WHICH: Record<string, RegExp> = {
  master: /\b(master|primary|principal)\b/, guest: /\b(guest|spare)\b/, kids: /\b(kids?'?s?|child(ren)?'?s?|sons?'?s?|daughters?'?s?|boys?'?s?|girls?'?s?)\b(?= (bed|bath|wash)?rooms?)/, nursery: /\b(nursery|baby'?s? room)\b/,
  ensuite: /\ben-?suites?\b/, powder: /\bpowder rooms?\b/, basement: /\bbasement (bed|bath|wash)rooms?\b/,
};
const ORDINALS: Record<string, number> = { second: 2, "2nd": 2, third: 3, "3rd": 3, fourth: 4, "4th": 4, fifth: 5, "5th": 5 };

export function concepts(raw: string, pack: TradePack): Concepts {
  const s = normalize(raw);
  const main = matches(pack.surfaces, s.replace(LANDMARK, " "));
  let surfaces = main.length ? main : matches(pack.surfaces, s);
  // "door frames" is casing, "crown moulding" is crown: the specific surface wins over the general word.
  if (surfaces.includes("crown") || surfaces.includes("casings")) {
    const rest = s.replace(pack.surfaces.crown ?? /$^/, "").replace(pack.surfaces.casings ?? /$^/, "");
    surfaces = surfaces.filter((x) => x !== "trim" || pack.surfaces.trim.test(rest));
  }
  if (surfaces.includes("texture") && surfaces.includes("ceiling")) surfaces = surfaces.filter((x) => x !== "ceiling");
  if (/\bwater (damage|stains?)\b/.test(s)) surfaces = surfaces.filter((x) => x !== "ceiling" && x !== "walls");
  let areas = matches(pack.areas, s);
  // "The crack over the closet door" is in the room, not in the closet.
  if (/\b(over|above|by|beside|next to|behind|near|around|under|below) (the |my |our |that )?(\w+ )?(closet|pantry)\b/.test(s)) areas = areas.filter((a) => a !== "closet");
  // "the bedroom closet" is the closet; "bathroom vanity" stays a cabinet in the bathroom.
  if (areas.includes("closet") && areas.length > 1 && /\b\w+ closets?\b/.test(s)) areas = ["closet"];
  // "hole near the entrance" locates the hole; it isn't a request to do the entrance.
  let actions = matches(pack.actions, s);
  if (/\b(coats?)\b/.test(s) && !actions.includes("paint")) actions.push("paint");
  if (surfaces.includes("damage") && actions.includes("repair")) actions = actions.filter((a) => a !== "stain");
  if (/\bwater stains?\b/.test(s)) actions = actions.filter((a) => a !== "stain");
  const qty = new RegExp(`\\b${NUM}\\b(?! ?(coats?|sq|square|ft|feet|inch|hours?|days?|am|pm|o'clock|years?|weeks?))`).exec(s);
  const coat = new RegExp(`\\b(?:${NUM}|(second|third|fourth|2nd|3rd|4th)) (?:\\w+ )?coats?\\b`).exec(s);
  const rooms = new RegExp(`\\b(?:${NUM}|(second|2nd|third|3rd|fourth|4th|fifth|5th)) (?:\\w+ )?(?:bed ?-?rooms?|bath ?-?rooms?|washrooms?|closets?)\\b`).exec(s);
  return {
    areas, surfaces, actions, which: matches(WHICH, s),
    roomCount: rooms ? (rooms[1] ? toNumber(rooms[1]) : ORDINALS[rooms[2]]) : null,
    quantity: qty ? toNumber(qty[1]) : /\b(a|the|that|this) (\w+ )?(hole|crack|dent|door|closet|wall|window)\b/.test(s) ? 1 : null,
    size: /\b(large|big|huge|major|major-ish|fist-sized|massive|significant|sizeable|extensive)\b/.test(s) ? "large"
      : /\b(small|tiny|little|minor|nail|screw)\b/.test(s) ? "small" : null,
    more: /\b(another|additional|extra|more|other|second|rest of|remaining|as well|too)\b/.test(s),
    coats: coat ? (coat[1] ? toNumber(coat[1]) : ORDINAL_COAT[coat[2]]) : null,
    wholeHome: /\b((whole|entire|rest of the|full) (house|home|condo|apartment|place|unit|main floor|upstairs|floor)|all (the )?(rooms|bedrooms and)|every room|throughout)\b/.test(s),
    otherRoom: /\b(another|other|additional|extra|more|second|next|one more) (bed)?rooms?\b/.test(s),
  };
}

export type Ask = { text: string; concepts: Concepts; vague: boolean };

const CUE =
  /\b(can|could|would|will) (you|u|we|i)\b|\b(please|pls|needs?|want|wanted|wondering|how about|what about|would like|i'?d (like|love)|we'?d (like|love)|would love|mind|might as well|is it possible|any chance|while (you'?re|ur|you are)|also|let'?s|decided|thinking|hoping|should we|go ahead and|don'?t forget|how much|included|part of (the|this)|cover(ed)?|add|too|as well|forgot to (mention|ask|tell))\b/;
const ADMIN =
  /\b(if you need|be home|call me|text me|email me|send (me|over|us)|let me know|confirm|invoice|receipt|e-?transfer|deposit|what time|when (are|will|can|do|would)|arriv(e|ing)|running late|parking|alarm|key|lock ?box|the dog|wifi|password|start (on|at|tomorrow|monday|tuesday|wednesday|thursday|friday)|come (at|by|over|tomorrow|earlier|later))\b/;
const QUESTION = /^(what|when|where|who|which|did|have|has|are|was|were|why|is that|is it|do you (think|know|recommend))\b/;
const ASSUMES = /^((so|and|wait|hey|hi|just checking)[, ]+)*(are|r|were) (you|u|we|they)\b.*\b(\w+ing|gonna)\b/;
const PRAISE = /\b(looks?|looking|turned out|love|loving) (so |really |very |absolutely )?(great|good|amazing|fantastic|beautiful|nice|perfect|it|awesome)\b|^(thanks|thank you|great job|awesome|perfect|ok|okay|sounds good)\b/;
const FINISH = /\b(you (guys )?missed|missed (a )?spots?|touch(ing)? ?-?ups?|streak(s|y)?|drip(s|ping|ped)?|uneven|patchy|show(s|ing)? through|peeling already|bubbl(e|es|ing)|roller marks?|lap marks?)\b/;
const DROP = /\b(skip|leave out|don'?t (need|bother|worry about)|no longer (need|want)|cancel|take .{1,30} off the (list|job|quote)|instead of|(?<!don'?t )forget (about )?the|hold off on|not do|no need to|leave (the |our )?.{1,25} (as is|as it is|alone|the way))\b/;
const COLOUR = /\b((different|another|new|change( of)?|switch|other|wrong) (the )?(paint )?(colou?rs?|shades?|sheens?|finish)|(change|changed|switch|switched|changing|switching) (\w+ ){0,4}(colou?rs?|shades?|sheen|finish|to (a )?(white|grey|gray|blue|green|beige|navy|black|darker|lighter)))\b/;
const EXTRA_COAT = /\b((another|extra|additional|one more|third|3rd|fourth|2nd|second) coats?|coat more)\b/;
const SUPPLY = /\b(buy|pick(ing)? up|supply|purchase|grab|bring|provide|order)\b.{0,25}\bpaint\b/;

export const isFinishIssue = (s: string) => FINISH.test(normalize(s));
export const isRemoval = (s: string) => DROP.test(normalize(s));
export const isColourChange = (s: string) => COLOUR.test(normalize(s));
export const isExtraCoat = (s: string) => EXTRA_COAT.test(normalize(s));
export const isSupply = (s: string) => SUPPLY.test(normalize(s));

/** "can you do those", "patch them all", "fix that": the subject is whatever was just mentioned. */
const PRONOUN = /\b(it|that|this|those|these|them|ones?)\b/;
/** "It's looking pretty yellow next to the new walls": a remark, not a request. */
const REMARK = /^(it|they|that|this|there|the .{1,40}?|my .{1,30}?|our .{1,30}?)(['\u2019]?(s|re)\b| (is|are|was|were|looks?|feels?|seems?|has|have)\b)/;
const has = (c: Concepts) => c.areas.length > 0 || c.surfaces.length > 0 || c.wholeHome || c.otherRoom;
const special = (s: string) => isFinishIssue(s) || isColourChange(s) || isExtraCoat(s) || isSupply(s);

const PAINTED = new Set(["walls", "ceiling", "trim", "baseboards", "crown", "casings", "doors", "cabinets", "railing", "siding", "shutters", "fireplace"]);

/** Splits a message into separate pieces of requested work, dropping thanks, scheduling and plain questions. */
export function splitAsks(message: string, pack: TradePack): Ask[] {
  const out: Ask[] = [];
  const sentences = message.replace(/\b(e\.g|i\.e|approx|sq|ft)\./gi, "$1").split(/(?<=[.!?])\s+|[\n;\u2022]+/).map((x) => x.trim()).filter(Boolean);
  let cueOpen = false;
  let remark: { text: string; c: Concepts } | null = null;
  let lastAction: string[] = [];
  let lastArea: string[] = [];
  for (const sentence of sentences) {
    const s = normalize(sentence).replace(/^[-*\d.)\s]+/, "");
    if (!s) continue;
    const c = concepts(s, pack);
    // "Are you painting the hallway?" asks whether it's covered. "Are you coming tomorrow?" doesn't.
    const cue = CUE.test(s) || (has(c) && ASSUMES.test(s) && (c.actions.length > 0 || /\b(doing|covering|including)\b/.test(s)));
    const asksWork = cue || special(s) || isRemoval(s) || (c.actions.length > 0 && !QUESTION.test(s)) || (cueOpen && has(c));
    if (PRAISE.test(s) && !cue && !special(s)) continue;
    if (ADMIN.test(s) && !has(c)) continue;
    if (QUESTION.test(s) && !cue && !special(s)) continue;
    if (!cue && !special(s) && !isRemoval(s) && REMARK.test(s) && !s.endsWith("?")) {
      remark = has(c) ? { text: sentence, c } : remark;
      continue;
    }
    if (!asksWork && !(has(c) && s.endsWith("?"))) continue;
    cueOpen = true;

    if (special(s) || isRemoval(s)) {
      out.push({ text: tidy(sentence), concepts: c, vague: false });
      continue;
    }

    const parts = sentence
      .split(/\s*,\s*(?:and\s+|then\s+|also\s+|plus\s+)*|\s+(?:and|plus|&|then|as well as|along with)\s+(?:also\s+|then\s+)?/i)
      .map((x) => x.trim()).filter(Boolean);
    const pieces: { text: string; c: Concepts }[] = [];
    for (const part of parts) {
      const pc = concepts(part, pack);
      // A fragment with no work in it ("while you're here") belongs with its neighbour.
      if (!pieces.length && remark && !has(pc) && PRONOUN.test(normalize(part))) pieces.push(remark);
      remark = null;
      const before = pieces.at(-1);
      if (!has(pc) && before && PRONOUN.test(normalize(part)) && (pc.actions.length || CUE.test(normalize(part)))) {
        // Take the verb from here and the subject from before: "the frame is rotten, can you replace it?"
        const actions = pc.actions.length ? pc.actions : before.c.actions.length ? before.c.actions : ["paint"];
        pieces[pieces.length - 1] = { text: `${before.text}, ${part}`, c: { ...before.c, actions, more: before.c.more || pc.more } };
        continue;
      }
      if (!has(pc) && !(pc.actions.length && pieces.length === 0 && parts.length === 1)) {
        if (pc.actions.length && !pieces.length) pieces.push({ text: part, c: pc });
        else if (pieces.length) pieces[pieces.length - 1].text += /^(near|by|in|on|at|for|with)\b/i.test(part) ? ` ${part}` : "";
        continue;
      }
      const prev = pieces.at(-1);
      if (prev && !has(prev.c) && prev.c.actions.length) {
        pieces[pieces.length - 1] = { text: `${prev.text} and ${part}`, c: { ...pc, actions: pc.actions.length ? pc.actions : prev.c.actions } };
      } else pieces.push({ text: part, c: pc });
    }
    if (!pieces.length || !pieces.some((p) => has(p.c))) {
      const before = out.at(-1);
      // "Got a minute to look at the garage? Needs a fresh coat." is one request, not two.
      if (before && !before.vague && c.actions.length && !/\b(can|could|would|also)\b/.test(s)) before.text += `. ${tidy(sentence)}`;
      else if (cue && !ADMIN.test(s) && s.split(" ").length > 2) out.push({ text: tidy(sentence), concepts: c, vague: true });
      continue;
    }

    pieces.forEach((p, i) => {
      const next = pieces[i + 1];
      // "the ceiling and trim in the hallway": the room named at the end applies to the surfaces before it.
      if (!p.c.areas.length && p.c.surfaces.length && next?.c.areas.length && /\b(in|of|for|inside) (the|my|our|both|all)?/i.test(next.text) && next.c.surfaces.length)
        p.c.areas = next.c.areas;
      if (!p.c.areas.length && /\b(there|in there|same room)\b/i.test(p.text)) p.c.areas = lastArea;
      if (!p.c.actions.length) p.c.actions = p.c.surfaces.map((x) => pack.impliedAction[x]).filter(Boolean).slice(0, 1);
      if (!p.c.actions.length) p.c.actions = lastAction.length && i > 0 ? lastAction : ["paint"];
      if (i > 0 || p.c.actions.length) lastAction = p.c.actions;
      if (p.c.areas.length) lastArea = p.c.areas;
      // "walls baseboards" style lists inside one fragment stay together; the engine reports the least-covered one.
      const text = tidy(p.text);
      // "...and the ceilings" becomes a title that makes sense on its own.
      out.push({ text: p.c.actions[0] === "paint" && p.c.surfaces.every((x) => PAINTED.has(x)) && /^(the|my|our) [\w -]{3,40}$/i.test(text) && !concepts(text, pack).actions.length ? `Paint ${text[0].toLowerCase()}${text.slice(1)}` : text, concepts: p.c, vague: false });
    });
  }
  // "There's a big hole behind the door", and nothing else, is still asking about the hole.
  if (!out.length && remark && ["damage", "rot"].some((x) => remark!.c.surfaces.includes(x))) out.push({ text: tidy(remark.text), concepts: { ...remark.c, actions: ["repair"] }, vague: false });
  return out;
}

function tidy(s: string) {
  const t = s
    .replace(/^\s*[-*\u2022]\s*/, "")
    .replace(/^(hi|hey|hello)(( there)?|( \w+)(?=[,!.]))[,!.]?\s+/i, "")
    .replace(/^(and|also|then|plus|so|oh|ok|okay|btw|by the way)[, ]+/i, "")
    .replace(/^(while you'?re (here|there|at it),?\s*)/i, "")
    .replace(/^((can|could|would|will) (you|u|ya|we)( guys)?( please| maybe| possibly)?( also| just)?\s+(be )?)/i, "")
    .replace(/^((are|were) (you|we|they)|(you|we)['\u2019]?re)( guys)?( also| still| just)?( (going to|gonna)( be)?)?\s+/i, "")
    .replace(/^(do you think you (can|could)|i was wondering if you could|is it possible to|would it be possible to|we'?d (also )?like( you)? to|i'?d (also )?like( you)? to|please|also)\s+/i, "")
    .replace(/^there['\u2019]?s (also )?(an? |some )?/i, "").replace(/^do (?=(the|my|our) )/i, "Paint ")
    .replace(/[\s?.!,]+$/, "")
    .replace(/^(?:is|are) (.+?) (?:also )?included$/i, "$1").replace(/^does (?:this|that|it|the (?:price|quote|job)) (?:also )?(?:include|cover) /i, "")
    .replace(/^mind /i, "").replace(/,? while you['\u2019]?re (here|there|at it)$/i, "").replace(/,? (too|as well)$/i, "").trim();
  return t ? t[0].toUpperCase() + t.slice(1) : s.trim();
}
