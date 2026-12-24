/** Job descriptions the way painters type them, with the facts any draft has to get right. "Today" is Thursday, December 24, 2026. */
export type DraftCase = {
  d: string;
  /** Each must appear in the included work. */ inc: RegExp[];
  /** None may appear in the included work. */ not?: RegExp[];
  exc?: RegExp[];
  /** Does the contractor supply, and charge for, the paint? */ paint?: boolean;
  start?: string | null;
  /** Total charged for labour or materials, when the description states it. */ labour?: number; materials?: number; total?: number;
};
export const DRAFT_CASES: DraftCase[] = [
  { d: "Master bedroom and hallway walls, 2 coats, customer has paint. Patch a few dings. Not doing ceilings or trim. Start next Tuesday.", inc: [/walls.*hallway/, /walls.*bedroom/, /two coats/, /wall damage|holes/], not: [/ceiling|trim/], exc: [/ceiling/i, /trim/i], paint: false, start: "2026-12-29" },
  { d: "Living room, dining room and kitchen walls and ceilings, two coats, we supply paint", inc: [/walls.*living room/, /walls.*dining room/, /walls.*kitchen/, /ceilings.*living room/, /ceilings.*kitchen/], paint: true, start: null },
  { d: "3 bedrooms walls only, one coat, start Jan 11", inc: [/walls.*three bedrooms/, /one coat/], not: [/ceiling|trim|door/], exc: [/ceiling/i, /trim/i, /doors/i], start: "2027-01-11" },
  { d: "Paint bathroom. Homeowner is providing the paint. $450 total", inc: [/walls.*bathroom/], paint: false, total: 45000 },
  { d: "Repaint living room walls and baseboards. Labour $900, materials $200", inc: [/walls.*living room/, /baseboards.*living room/], labour: 90000, materials: 20000 },
  { d: "Kitchen cabinets and hallway ceiling", inc: [/cabinets.*kitchen/, /ceilings?.*hallway/], not: [/ceilings?.*kitchen/, /walls/] },
  { d: "2 bedrooms, bathroom, hallway. Walls and trim. No closets, no ceilings.", inc: [/walls.*two bedrooms/, /walls.*bathroom/, /walls.*hallway/, /trim.*bedroom/], not: [/ceiling|closet/], exc: [/closet/i, /ceiling/i] },
  { d: "whole house interior 1800 sq ft, walls 2 coats, clients moving furniture themselves", inc: [/walls/, /two coats/], not: [/furniture/] },
  { d: "Basement walls & ceiling, primer plus 2 coats, start Monday", inc: [/walls.*basement/, /ceiling.*basement/, /prim/, /two coats/], start: "2026-12-28" },
  { d: "Paint 6 interior doors and all the trim on the main floor", inc: [/6 doors|six doors/, /trim.*main floor/], not: [/walls/] },
  { d: "stairwell and upstairs hallway, walls, customer already bought the paint", inc: [/walls.*stairs/, /walls.*hallway/], paint: false },
  { d: "Accent wall in the living room, navy, 2 coats", inc: [/(one|1|accent) (accent )?wall.*living room/], not: [/walls/] },
  { d: "Exterior: deck stain and fence, start May 3", inc: [/deck/, /fence/], not: [/walls/], start: "2027-05-03" },
  { d: "Nursery and guest room. Walls, ceiling. She wants zero VOC paint, we buy it.", inc: [/walls.*(bedroom|nursery)/, /ceilings?.*(bedroom|nursery)/], paint: true },
  { d: "Entry, hall and stairs - walls. Fix 4 holes from old TV mount. Don't touch the banister", inc: [/walls.*entry/, /walls.*hallway/, /walls.*stairs/, /four .*holes/], not: [/railing|banister/], exc: [/railing|banister/i] },
  { d: "Painting the garage, walls 750 sq ft, 1 coat. Price 1200 all in", inc: [/walls.*garage/, /one coat/], total: 120000 },
  { d: "Living room walls, bedroom ceiling, bathroom trim", inc: [/walls.*living room/, /ceilings?.*bedroom/, /trim.*bathroom/], not: [/walls.*bedroom/, /ceilings?.*living/] },
  { d: "Paint office and den. Client buying paint, we bring everything else", inc: [/walls.*office/, /walls.*family room|walls.*den/], paint: false },
  { d: "Remove wallpaper in dining room then prime and paint walls", inc: [/wallpaper.*dining room/, /walls.*dining room/, /prim/], exc: [] },
  { d: "Condo repaint, all rooms, walls ceilings trim and 5 doors, 900 sq ft, start 01/18", inc: [/walls/, /ceilings/, /trim/, /(5|five) doors/], start: "2027-01-18" },
  { d: "Kitchen and living room walls. Bathroom ceiling too.", inc: [/walls.*kitchen/, /walls.*living room/, /ceilings?.*bathroom/], not: [/ceilings?.*kitchen/] },
  { d: "Bedroom walls 12x14, 8 ft ceilings, 2 coats", inc: [/walls.*bedroom/, /two coats/], not: [/ceiling/] },
  { d: "Paint fireplace brick white and living room walls", inc: [/fireplace|brick/, /walls.*living room/] },
  { d: "Popcorn ceiling removal in the family room and repaint ceiling", inc: [/(popcorn|texture).*family room/, /ceilings?.*family room/], not: [/walls/] },
];

/** Written after the reader was finished, and scored before anything was changed for them. */
export const DRAFT_CHECK: DraftCase[] = [
  { d: "hallway + stairwell walls 2 coats sherwin williams, ceiling white. fix nail pops. client's paint", inc: [/walls.*hallway/, /walls.*stairs/, /ceilings?/, /damage|holes/], paint: false },
  { d: "Quote for Mrs. Lee: powder room and ensuite, walls and ceilings, 2 coats. $1,150 all in. Starting January 6th.", inc: [/walls.*powder room/, /walls.*ensuite/, /ceilings.*powder room/, /ceilings.*ensuite/], total: 115000, start: "2027-01-06" },
  { d: "Four bedrooms and two baths upstairs. Everything except the closets. Trim too.", inc: [/walls.*four bedrooms/, /walls.*two bathrooms/, /trim.*bedroom/], not: [/closet/], exc: [/closet/i] },
  { d: "Main floor repaint, walls only, 1200 sqft, 2 coats. They will supply paint", inc: [/walls.*main floor/, /two coats/], not: [/ceiling|trim/], paint: false },
  { d: "Paint the front door and 2 garage doors", inc: [/door/], not: [/walls/] },
  { d: "Kids room blue, 2 coats, plus baseboards. No ceiling.", inc: [/walls.*kids room/, /baseboards.*kids room/], not: [/ceiling/], exc: [/ceiling/i] },
  { d: "living rm & dining rm walls, 1 coat refresh same colour", inc: [/walls.*living room/, /walls.*dining room/, /one coat/] },
  { d: "Touch up hallway walls and paint kitchen ceiling, water stain needs primer where required", inc: [/walls.*hallway/, /ceilings?.*kitchen/], not: [/prime walls/] },
  { d: "Family room feature wall. Rest of the room stays as is.", inc: [/accent wall.*family room/], not: [/paint walls/] },
  { d: "Bedroom: walls, ceiling, trim, closet. 3 coats because going from red to white", inc: [/walls.*bedroom/, /ceilings?.*bedroom/, /trim.*bedroom/, /closet/, /three coats/] },
  { d: "Kitchen 10x12 walls and ceiling, 9 foot ceilings. About 14 hours.", inc: [/walls.*kitchen/, /ceilings?.*kitchen/], labour: 14 * 6500 },
  { d: "Install nothing, just paint: office walls two coats, start tomorrow", inc: [/walls.*office/], start: "2026-12-25" },
  { d: "Laundry room and mudroom, walls and trim, no doors, no ceilings, customer moves appliances", inc: [/walls.*laundry/, /walls.*mudroom/, /trim.*laundry/], not: [/ceiling|door/], exc: [/doors/i, /ceiling/i] },
  { d: "Stain the deck and railings, $2.4k for everything, begin the 15th of May", inc: [/deck/, /railing/], not: [/walls/], total: 240000, start: "2027-05-15" },
  { d: "Repaint dining room including the ceiling and crown moulding", inc: [/walls.*dining room/, /ceilings?.*dining room/, /crown.*dining room/] },
  { d: "patch 2 large holes in basement and paint that wall", inc: [/two large holes/, /wall/] },
];
