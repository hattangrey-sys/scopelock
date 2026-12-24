/**
 * Trade pack for painters: the words, room sizes and usual exclusions the built-in engine knows.
 * Adding another trade means adding another file with this shape and registering it in packs.ts.
 */
export type TradePack = {
  id: string;
  areas: Record<string, RegExp>;
  surfaces: Record<string, RegExp>;
  /** A broad surface word covers narrower ones: "trim" includes baseboards, never the reverse. */
  covers: Record<string, string[]>;
  actions: Record<string, RegExp>;
  /** Actions close enough that agreeing to one covers a request phrased as the other. */
  sameWork: string[][];
  /** The action a surface implies when no verb is given: "that big hole too" means repair it. */
  impliedAction: Record<string, string>;
  typicalSize: Record<string, { walls: number; ceiling: number; trim: number; doors: number }>;
  usualExclusions: { surface?: string; action?: string; text: string }[];
};

export const painting: TradePack = {
  id: "painting",
  areas: {
    "living room": /\b(living ?-?rooms?|lounge|front room|great room)\b/,
    "family room": /\b(family ?-?room|rec ?-?room|recreation room|den|tv room|playroom)\b/,
    "dining room": /\b(dining ?-?(room|area)|dinette)\b/,
    kitchen: /\bkitchens?\b/,
    hallway: /\b(hall ?-?ways?|halls?|corridors?|landing)\b(?! (?:bath|wash|closet))/,
    entrance: /\b(entrance|entry(?: ?-?ways?)?|foyer|front entry|vestibule|mud ?-?room)\b/,
    bathroom: /\b(bath ?-?rooms?|baths|washrooms?|powder rooms?|en-?suites?)\b/,
    bedroom: /\b(bed ?-?rooms?|nursery|(kids?'?s?|son'?s|daughter'?s|guest|master|primary|spare|baby'?s) rooms?)\b/,
    office: /\b(home office|office|study)\b/,
    basement: /\bbasements?\b/,
    laundry: /\b(laundry( ?-?room)?|utility room)\b/,
    stairs: /\b(stair ?-?(s|case|well|wells|way)?|stairs)\b/,
    closet: /\b(closets?|pantry|wardrobes?)\b/,
    garage: /\bgarages?\b/,
    attic: /\battic\b/,
    sunroom: /\b(sun ?-?room|solarium)\b/,
    exterior: /\b(exterior|outside( of the house)?|outdoors?|back ?yard)\b/,
    driveway: /\b(drive ?-?way|patio|walk ?-?way|sidewalk|interlock)\b/,
    upstairs: /\b(up ?-?stairs|second floor|top floor)\b/,
    "main floor": /\b(main floor|ground floor|down ?-?stairs)\b/,
    porch: /\b(porch|veranda|balcony)\b/,
    shed: /\bshed\b/,
  },
  surfaces: {
    walls: /\b(?<!dry)walls?\b(?! ?paper)/,
    ceiling: /\bceilings?\b/,
    baseboards: /\bbase ?-?boards?\b/,
    crown: /\b(crown|cornice)( ?mou?ldings?)?\b/,
    casings: /\b(casings?|(door|window) (trim|frames?)|frames?|jambs?|(window )?sills?)\b/,
    trim: /\b(trim( ?work)?|wood ?work|(?<!crown )mou?ldings?|wainscot(t?ing)?)\b/,
    doors: /\bdoors?\b(?! (trim|frame|casing|jamb))/,
    windows: /\bwindows?\b(?! (trim|frame|casing|sill))/,
    cabinets: /\b(cabinets?|cupboards?|vanity|vanities|built-?ins?|bookshel(f|ves)|shelving unit)\b/,
    floor: /\b(floors?(?! plan)|flooring|hardwood|carpets?)\b/,
    railing: /\b(railings?|banisters?|spindles?|handrails?|newels?)\b/,
    fireplace: /\b(fire ?-?place|mantel(piece)?|mantle|brick)\b/,
    texture: /\b(popcorn|stucco|stipple|textured?)\b/,
    wallpaper: /\bwall ?-?paper\b/,
    damage: /\b(holes?|cracks?|dents?|dings?|gouges?|nail pops?|(water|wall) damage|water stains?|drywall|plaster|(?:a|the|drywall|wall) patch|patches)\b/,
    rot: /\b(rot|rotten|rotted|rotting)\b/,
    furniture: /\b(furniture|couch(es)?|sofas?|bed(s| frame)?|dressers?|tables?|piano|desks?|tv stand|bookcases?|appliances?|fridge|stove)\b/,
    fixtures: /\b((light|lighting) ?(fixtures?|switch(es)?)?|chandelier|outlets?|switch plates?|cover plates?|faucets?|ceiling fan|curtain rods?|blinds?|curtains?|shelf|shelves|tv|pictures?|mirrors?)\b/,
    deck: /\bdecks?\b/,
    fence: /\bfenc(e|es|ing)\b/,
    siding: /\bsiding\b/,
    eaves: /\b(soffits?|fascia|eaves|gutters?)\b/,
    shutters: /\b(shutters?|trellis)\b/,
    radiator: /\b(radiators?|vents?|registers?)\b/,
    supplies: /\b(paint (supplies|cans?)|primer cans?)\b/,
  },
  covers: { trim: ["baseboards", "crown", "casings"], walls: [], damage: [] },
  actions: {
    move: /\b(mov(e|ing)|shift(ing)?|relocat(e|ing)|rearrang(e|ing)|put(ting)? back)\b/,
    remove: /\b(remov(e|al|ing)|strip(ping)?|tak(e|ing) (down|out|off)|com(e|ing) (off|down)|tear(ing)? (down|out|off)|scrap(e|ing) off|haul(ing)?|dispos(e|al|ing)|get rid of|dump)\b/,
    install: /\b(install(ing|ation)?|hang(ing)?|mount(ing)?|put(ting)? up|replac(e|ing|ement)|assembl(e|ing)|build(ing)?|swap(ping)? out)\b/,
    clean: /\b(clean(ing)?|wash(ing)?|(pressure|power) ?-?wash(ing)?|vacuum(ing)?|declutter)\b/,
    stain: /\b(stain(ing)?(?! ?blocker)|varnish(ing)?|refinish(ing)?|re-?finish|seal(ing)?|epoxy)\b/,
    caulk: /\bcaulk(ing)?\b/,
    repair: /\b(repair(s|ing)?|fix(ing)?|patch(ing)?|fill(ing)?|mend(ing)?|skim ?-?coat(ing)?|spackl(e|ing)|mud(ding)?|re-?plaster(ing)?)\b/,
    prime: /\b(prim(e|ing|er))\b/,
    prep: /\b(prep(are|ping|aration)?|sand(ing)?|mask(ing)?|tap(e|ing) off)\b/,
    paint: /\b((re-?)?paint(s|ed|ing)?|(re-?)?coat(s|ing)?|roll(ing)?|spray(ing)?|freshen(ing)? up)\b/,
    wrap: /\bcover(ing)? up\b/,
  },
  sameWork: [["paint", "prime"], ["repair", "prep", "caulk"], ["prep", "paint"]],
  impliedAction: { damage: "repair", rot: "repair", wallpaper: "remove", furniture: "move", texture: "remove", fixtures: "install", supplies: "supply" },
  typicalSize: {
    "living room": { walls: 480, ceiling: 240, trim: 64, doors: 1 }, "family room": { walls: 480, ceiling: 240, trim: 64, doors: 1 },
    "dining room": { walls: 380, ceiling: 150, trim: 50, doors: 1 }, kitchen: { walls: 260, ceiling: 160, trim: 40, doors: 1 },
    hallway: { walls: 320, ceiling: 80, trim: 60, doors: 4 }, entrance: { walls: 220, ceiling: 60, trim: 30, doors: 2 },
    bathroom: { walls: 220, ceiling: 50, trim: 24, doors: 1 }, bedroom: { walls: 380, ceiling: 140, trim: 48, doors: 2 },
    office: { walls: 340, ceiling: 120, trim: 44, doors: 1 }, basement: { walls: 900, ceiling: 700, trim: 130, doors: 3 },
    laundry: { walls: 200, ceiling: 50, trim: 26, doors: 1 }, stairs: { walls: 360, ceiling: 60, trim: 40, doors: 0 },
    closet: { walls: 120, ceiling: 20, trim: 16, doors: 1 }, garage: { walls: 750, ceiling: 440, trim: 0, doors: 1 },
    sunroom: { walls: 240, ceiling: 140, trim: 50, doors: 1 }, attic: { walls: 500, ceiling: 400, trim: 80, doors: 1 },
  },
  usualExclusions: [
    { surface: "ceiling", text: "Ceiling painting" },
    { surface: "trim", text: "Trim, baseboards and door casings" },
    { surface: "doors", text: "Painting doors" },
    { surface: "damage", text: "Major drywall repairs (larger than 2 inches)" },
    { surface: "wallpaper", text: "Wallpaper removal" },
    { surface: "furniture", text: "Moving large furniture" },
  ],
};
