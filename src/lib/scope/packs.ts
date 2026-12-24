import { painting, type TradePack } from "./painting";

const PACKS: Record<string, TradePack> = { painting };

/** Trades offered at onboarding. Only painting has its own pack so far, and the screen says so. */
export const TRADES = [
  { id: "painting", name: "Painting", ready: true },
  { id: "drywall", name: "Drywall", ready: false },
  { id: "flooring", name: "Flooring", ready: false },
  { id: "handyman", name: "Handyman", ready: false },
  { id: "renovation", name: "Renovation", ready: false },
  { id: "other", name: "Another trade", ready: false },
];

export const packFor = (trade: string): TradePack => PACKS[trade] ?? painting;
