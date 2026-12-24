import type { Classification } from "@/db/schema";
import type { Agreement } from "@/lib/scope/types";

const lines = (inc: string[], exc: string[] = [], cond: string[] = []): Agreement["lines"] => [
  ...inc.map((text, i) => ({ id: `i${i}`, kind: "included" as const, text })),
  ...exc.map((text, i) => ({ id: `e${i}`, kind: "excluded" as const, text })),
  ...cond.map((text, i) => ({ id: `c${i}`, kind: "condition" as const, text })),
];

export const LIVING: Agreement = {
  jobName: "Living room painting",
  lines: lines(
    ["Prepare living room walls", "Fill three small holes", "Apply primer where required", "Apply two coats of paint", "Paint baseboards"],
    ["Ceiling painting", "Hallway painting", "Major drywall repairs", "Furniture moving"],
  ),
};
/** Same job, but nobody wrote down the exclusions. */
export const BARE: Agreement = { jobName: "Smith house", lines: lines(["Paint living room walls and baseboards"]) };
export const HOUSE: Agreement = {
  jobName: "1,500 sq ft interior repaint",
  lines: lines(
    ["Paint walls in three bedrooms, two bathrooms, kitchen and living room", "Two coats of eggshell on all walls", "Fill nail holes and minor dents"],
    ["Ceilings", "Trim, baseboards and door casings", "Wallpaper removal"],
    ["Customer supplies paint", "Customer clears small items from each room"],
  ),
};

/** `want` lists the acceptable class for each separate piece of work, in order. "a|b" means either is right. */
export type Case = { on: Agreement; say: string; want: string[] };
export const matches = (got: Classification, want: string) => want.split("|").includes(got);

/** Written with the engine. Tuned against. */
export const DEVELOPMENT: Case[] = [
  { on: LIVING, say: "Can you also paint the hallway and repair the large hole near the entrance?", want: ["additional", "additional"] },
  { on: BARE, say: "Can you also paint the hallway and repair the large hole near the entrance?", want: ["additional", "additional"] },
  { on: LIVING, say: "Can you paint the ceiling?", want: ["additional"] },
  { on: LIVING, say: "Can you come back and do another room?", want: ["additional"] },
  { on: LIVING, say: "Can you repair these additional holes?", want: ["additional"] },
  { on: LIVING, say: "Please make sure you do the baseboards", want: ["included"] },
  { on: LIVING, say: "Could you fill the small holes before painting the walls?", want: ["included|potential"] },
  { on: LIVING, say: "The living room looks great! What time are you coming tomorrow?", want: [] },
  { on: LIVING, say: "Thanks so much. Can you send me the invoice?", want: [] },
  { on: LIVING, say: "Can you move the couch and the piano?", want: ["additional", "additional"] },
  { on: LIVING, say: "While you're here could you take care of that other thing too?", want: ["unclear"] },
  { on: LIVING, say: "I think it needs a third coat", want: ["additional"] },
  { on: LIVING, say: "We changed our minds on the colour, can we go with a different shade?", want: ["potential"] },
  { on: LIVING, say: "You missed a spot by the window", want: ["unclear"] },
  { on: LIVING, say: "Can you do the doors as well?", want: ["potential"] },
  { on: LIVING, say: "Would you be able to paint the kitchen cabinets?", want: ["additional"] },
  { on: BARE, say: "Can you paint the ceiling too?", want: ["potential"] },
  { on: BARE, say: "Can you paint the living room walls first?", want: ["included"] },
  { on: BARE, say: "Actually skip the baseboards", want: ["potential"] },
  { on: HOUSE, say: "Can you do the ceilings and trim in the kitchen?", want: ["additional", "additional"] },
  { on: HOUSE, say: "Don't forget the bathroom walls", want: ["included"] },
  { on: HOUSE, say: "Also the basement please", want: ["additional"] },
  { on: HOUSE, say: "Could you strip the wallpaper in the bedroom", want: ["additional"] },
  { on: HOUSE, say: "Can you pick up the paint for us?", want: ["additional"] },
  { on: HOUSE, say: "Could you hang the TV in the living room?", want: ["additional"] },
  { on: HOUSE, say: "Can you stain the deck and paint the fence?", want: ["additional", "additional"] },
  { on: { jobName: "Job", lines: [] }, say: "Paint the hallway", want: ["unclear"] },
];

export const KITCHEN: Agreement = {
  jobName: "Kitchen and dining room refresh",
  lines: lines(
    ["Paint kitchen and dining room walls, two coats", "Paint window and door casings in both rooms", "Patch up to five small holes", "Protect floors and counters"],
    ["Kitchen cabinets", "Any other rooms"],
    ["One colour per room"],
  ),
};
export const EXTERIOR: Agreement = {
  jobName: "Exterior trim repaint",
  lines: lines(
    ["Scrape and sand loose paint on exterior trim", "Prime bare wood", "Paint soffits, fascia and window frames, two coats"],
    ["Siding", "Replacing rotten wood", "Garage door"],
  ),
};

/** Written after the engine, to test it on phrasing it had not seen. First-run scores are recorded in docs/scope-engine.md. */
export const HELD_OUT: Case[] = [
  { on: KITCHEN, say: "Hey! Quick one, my wife was wondering if you could throw a coat on the powder room while you've got the stuff out", want: ["additional"] },
  { on: KITCHEN, say: "how much would it cost to get the cabinets done too", want: ["additional"] },
  { on: KITCHEN, say: "The dining room is coming along nicely. Are the window casings included?", want: ["included"] },
  { on: KITCHEN, say: "Could you do the dining room ceiling as well? It's looking pretty yellow next to the new walls", want: ["potential|additional"] },
  { on: KITCHEN, say: "we'd like the feature wall in a different colour", want: ["potential|additional"] },
  { on: KITCHEN, say: "There's about 12 holes in the dining room where the shelves were, can you patch them all?", want: ["additional"] },
  { on: KITCHEN, say: "Can you make sure the counters are covered up please", want: ["included|unclear"] },
  { on: KITCHEN, say: "Hi, just checking if you're still good for 8am. I'll leave the key under the mat.", want: [] },
  { on: KITCHEN, say: "Do you have a card for a good electrician?", want: [] },
  { on: KITCHEN, say: "Would you mind painting the inside of the pantry", want: ["additional"] },
  { on: KITCHEN, say: "can u paint kitchen walls and the hallway ceiling", want: ["included", "additional"] },
  { on: KITCHEN, say: "Since you're already set up, the stairwell could really use it too", want: ["additional"] },
  { on: KITCHEN, say: "We found some water damage behind the fridge, could you fix that before you paint?", want: ["potential|additional"] },
  { on: KITCHEN, say: "Paint is dripping on the casing by the sink, can you clean that up?", want: ["unclear"] },
  { on: EXTERIOR, say: "Could you hit the garage door while you're at it?", want: ["additional"] },
  { on: EXTERIOR, say: "One of the window frames is rotten, can you replace it?", want: ["additional"] },
  { on: EXTERIOR, say: "Are you doing the soffits at the back as well?", want: ["included|potential"] },
  { on: EXTERIOR, say: "My neighbour liked it, could you paint the shed and the front porch railing?", want: ["additional", "additional"] },
  { on: EXTERIOR, say: "Can you pressure wash the driveway?", want: ["additional"] },
  { on: EXTERIOR, say: "please prime the bare spots on the trim", want: ["included"] },
  { on: EXTERIOR, say: "Can the siding get a coat too?", want: ["additional"] },
  { on: LIVING, say: "Any chance you could also get the closet in the living room", want: ["additional|potential"] },
  { on: LIVING, say: "can you touch up the front door it's all scuffed", want: ["potential|additional|unclear"] },
  { on: LIVING, say: "I'd love the crown moulding done in white", want: ["potential|additional"] },
  { on: LIVING, say: "Is patching the big crack over the window part of the price?", want: ["additional"] },
  { on: LIVING, say: "Could you guys prime the walls first? They're pretty dark", want: ["included"] },
  { on: LIVING, say: "Please take the old curtain rods down and put up the new ones", want: ["additional|potential"] },
  { on: LIVING, say: "My mother in law is visiting Friday so could you do the guest room before then", want: ["additional"] },
  { on: LIVING, say: "ok sounds good see you then", want: [] },
  { on: LIVING, say: "just the walls and baseboards right?", want: ["included", "included"] },
  { on: HOUSE, say: "We decided to leave the kitchen as is, no need to paint it", want: ["potential"] },
  { on: HOUSE, say: "can you do the inside of the closets in the bedrooms", want: ["additional|potential"] },
  { on: HOUSE, say: "the baseboards look awful beside the fresh walls, can you do those", want: ["additional"] },
  { on: HOUSE, say: "Paint the fourth bedroom as well please", want: ["additional"] },
  { on: HOUSE, say: "Can you put the furniture back when you're done?", want: ["potential|additional"] },
  { on: HOUSE, say: "Can we go with semi-gloss in the bathrooms instead of eggshell?", want: ["potential"] },
  { on: BARE, say: "Could you do something about the fireplace?", want: ["potential|additional"] },
  { on: BARE, say: "Need the upstairs done too", want: ["additional"] },
  { on: BARE, say: "can you sand the walls before you start", want: ["included|potential"] },
  { on: BARE, say: "Got a minute to look at the garage? Needs a fresh coat", want: ["additional"] },
];

/** A fresh set, scored once after the engine's last change. This is the honest number. */
export const FINAL_CHECK: Case[] = [
  { on: LIVING, say: "Could we get you to do the front hall while you have the ladder here", want: ["additional"] },
  { on: LIVING, say: "The kids drew on the dining room wall, any way you could roll over that?", want: ["additional"] },
  { on: LIVING, say: "Can you make sure the primer goes on before the paint", want: ["included"] },
  { on: LIVING, say: "We noticed a crack in the ceiling, could you take care of it", want: ["additional|potential"] },
  { on: LIVING, say: "would you be able to shift the sectional and tv unit", want: ["additional|unclear"] },
  { on: LIVING, say: "Is the trim around the window included?", want: ["potential"] },
  { on: LIVING, say: "I noticed drips on the baseboard near the door", want: ["unclear"] },
  { on: LIVING, say: "Do two coats on the walls please", want: ["included"] },
  { on: LIVING, say: "Also my sister wants a quote for her condo", want: ["additional|unclear"] },
  { on: LIVING, say: "Morning! The colour looks lovely. Quick question, could you do the staircase spindles too?", want: ["additional|potential"] },
  { on: HOUSE, say: "please patch the nail holes in the living room", want: ["included"] },
  { on: HOUSE, say: "Can you add an accent wall in the office", want: ["additional"] },
  { on: HOUSE, say: "Would it be possible to include the ceilings after all?", want: ["additional"] },
  { on: HOUSE, say: "The master bedroom has old wallpaper under the paint, it needs to come off", want: ["additional"] },
  { on: HOUSE, say: "can you do the closets too", want: ["additional|potential"] },
  { on: HOUSE, say: "Could you give the kitchen a quick clean when you're done", want: ["additional|potential|unclear"] },
  { on: HOUSE, say: "One more bathroom in the basement needs doing", want: ["additional"] },
  { on: HOUSE, say: "I'll be home after 5 if you need anything", want: [] },
  { on: KITCHEN, say: "Can you do the dining room window frames as well?", want: ["included"] },
  { on: KITCHEN, say: "Mind painting the back door while you're at it?", want: ["potential|additional"] },
  { on: KITCHEN, say: "could you repair the drywall in the laundry room and paint it", want: ["additional"] },
  { on: KITCHEN, say: "We're thinking of going darker, can we switch the kitchen to navy?", want: ["potential"] },
  { on: KITCHEN, say: "Please cover the floors", want: ["included|unclear"] },
  { on: KITCHEN, say: "The kitchen needs an extra coat I think, the old red is coming through", want: ["additional"] },
  { on: EXTERIOR, say: "Can you replace the rotten board under the window?", want: ["additional"] },
  { on: EXTERIOR, say: "Could you paint the fascia on the garage as well?", want: ["additional|potential"] },
  { on: EXTERIOR, say: "The deck could use some stain", want: ["additional"] },
  { on: BARE, say: "Also, the ceiling in there and the closet door", want: ["potential", "additional|potential"] },
  { on: BARE, say: "Would you guys do the kitchen for a bit extra?", want: ["additional"] },
  { on: BARE, say: "can you fix up the drywall by the outlet", want: ["potential|additional"] },
];

/** Written after the last engine change, labelled before the first run, scored once. Never tuned against. */
export const SECOND_CHECK: Case[] = [
  { on: LIVING, say: "Are you painting the ceiling or is that separate?", want: ["additional"] },
  { on: LIVING, say: "Is the hallway part of the price?", want: ["additional"] },
  { on: LIVING, say: "Quick question, are the baseboards getting done?", want: ["included"] },
  { on: LIVING, say: "My wife was hoping you could do the stairwell too", want: ["additional|potential"] },
  { on: LIVING, say: "Hey we decided to go with a darker grey, hope that's ok", want: ["potential"] },
  { on: LIVING, say: "Could you put up some crown moulding while you've got the ladder out?", want: ["additional|potential"] },
  { on: LIVING, say: "Running 10 minutes late, key is under the mat", want: [] },
  { on: LIVING, say: "The dining room is looking tired next to this. What would you charge to freshen it up?", want: ["additional"] },
  { on: LIVING, say: "Can you help us shift the sofa and the bookcase before you start?", want: ["additional|potential", "additional|potential"] },
  { on: LIVING, say: "There's a spot by the light switch where the old colour is showing through", want: ["unclear"] },
  { on: LIVING, say: "Actually forget the baseboards, we're replacing them", want: ["potential|unclear"] },
  { on: LIVING, say: "Do two coats on the walls please", want: ["included"] },
  { on: LIVING, say: "Would you be able to paint inside the closet and touch up the trim?", want: ["additional|potential", "included|potential|unclear"] },
  { on: LIVING, say: "Invoice received, thank you! I'll e-transfer tonight", want: [] },
  { on: BARE, say: "Can you do the ceiling as well?", want: ["additional|potential"] },
  { on: BARE, say: "The kids' room needs doing too, same white", want: ["additional"] },
  { on: BARE, say: "Will the walls get primed first?", want: ["included|potential|unclear"] },
  { on: HOUSE, say: "Are the ceilings included?", want: ["additional"] },
  { on: HOUSE, say: "Can you do the baseboards in the bedrooms?", want: ["additional"] },
  { on: HOUSE, say: "Just confirming you're doing both bathrooms", want: ["included"] },
  { on: HOUSE, say: "Could you strip the wallpaper in the small bathroom and then paint it?", want: ["additional", "included|potential"] },
  { on: HOUSE, say: "Can you pick up the paint for us? We didn't get a chance", want: ["additional|potential"] },
  { on: HOUSE, say: "The garage could use a coat too, how much would that be?", want: ["additional"] },
  { on: HOUSE, say: "Can you do the kitchen first?", want: ["included|unclear"] },
  { on: KITCHEN, say: "Would you mind doing the insides of the cabinets?", want: ["additional|potential"] },
  { on: KITCHEN, say: "Could you paint the kitchen walls while everything is taped off?", want: ["included"] }, // First labelled as extra by mistake: the agreement covers these walls.
  { on: EXTERIOR, say: "Can you do the shed at the back as well?", want: ["additional"] },
  { on: EXTERIOR, say: "Are you doing the garage door?", want: ["additional|potential"] },
  { on: EXTERIOR, say: "Is rain going to be a problem on Thursday?", want: [] },
  { on: LIVING, say: "Can you paint the radiator and the window frames?", want: ["additional|potential", "additional|potential"] },
];
