import { guessJobType, JOB_TYPES, type JobType } from "@/lib/scope/job-type";
import type { JobFigures } from "./book";

/** Fewer finished jobs than this and a pattern could just be luck, so nothing is suggested. */
export const ENOUGH = 3;
const WORTH_SAYING = 8;

export type Drift = { jobs: number; over: number; /** The middle job's difference from its plan, in percent. */ pct: number };
export type TypeRecord = {
  type: JobType; name: string; jobs: number;
  hours: { planned: number; actual: number; jobs: number } | null;
  labour: Drift | null; material: Drift | null; subcontractor: Drift | null; equipment: Drift | null;
  revenueCents: number; profitCents: number; marginPct: number | null;
  /** Material cost as a share of the price, across jobs that recorded both. */
  materialSharePct: number | null;
};

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export const typeOf = (f: JobFigures): JobType => f.job.type ?? guessJobType(f.job.name, []);

function drift(pairs: { planned: number; actual: number }[]): Drift | null {
  const ok = pairs.filter((p) => p.planned > 0 && p.actual > 0);
  if (!ok.length) return null;
  const pct = ok.map((p) => (p.actual / p.planned - 1) * 100);
  return { jobs: ok.length, over: pct.filter((x) => x > 5).length, pct: Math.round(median(pct)) };
}

/**
 * Compares plans with what was recorded, using only finished jobs that have real costs entered. A drafted estimate or an
 * AI suggestion never counts as history.
 */
export function learn(book: JobFigures[]): TypeRecord[] {
  const done = book.filter((f) => f.job.status === "completed" && f.profit.actualCostCents > 0);
  const out: TypeRecord[] = [];
  for (const type of Object.keys(JOB_TYPES) as JobType[]) {
    const jobs = done.filter((f) => typeOf(f) === type).slice(0, 30);
    if (!jobs.length) continue;
    const timed = jobs.filter((f) => f.hours.planned && f.hours.actual);
    const kind = (k: "material" | "equipment" | "subcontractor") => drift(jobs.map((f) => ({ planned: f.estimated[k] ?? 0, actual: f.actual[k] ?? 0 })));
    // A job with no labour recorded would look far more profitable than it was.
    const whole = jobs.filter((f) => (f.actual.labour ?? 0) + (f.actual.subcontractor ?? 0) > 0 || !f.estimated.labour);
    const revenueCents = whole.reduce((t, f) => t + f.profit.revenueCents, 0), profitCents = whole.reduce((t, f) => t + f.profit.forecastProfitCents, 0);
    const mats = jobs.filter((f) => (f.actual.material ?? 0) > 0 && f.profit.revenueCents > 0);
    out.push({
      type, name: JOB_TYPES[type], jobs: jobs.length,
      hours: timed.length ? { planned: timed.reduce((t, f) => t + f.hours.planned!, 0), actual: timed.reduce((t, f) => t + f.hours.actual!, 0), jobs: timed.length } : null,
      // Hours are the honest comparison. Money is only used when a job has no hours, because pay rates change.
      labour: drift(jobs.map((f) => (f.hours.planned && f.hours.actual ? { planned: f.hours.planned, actual: f.hours.actual } : { planned: f.estimated.labour ?? 0, actual: f.actual.labour ?? 0 }))),
      material: kind("material"), subcontractor: kind("subcontractor"), equipment: kind("equipment"),
      revenueCents, profitCents, marginPct: revenueCents > 0 ? Math.round((profitCents / revenueCents) * 1000) / 10 : null,
      materialSharePct: mats.length ? Math.round((mats.reduce((t, f) => t + f.actual.material!, 0) / mats.reduce((t, f) => t + f.profit.revenueCents, 0)) * 100) : null,
    });
  }
  return out.sort((a, b) => b.jobs - a.jobs);
}

export type Suggestion = { kind: "labour" | "material" | "equipment" | "subcontractor"; pct: number; jobs: number; over: number; type: JobType; typeName: string };

/** What finished jobs suggest for the next quote of this type. The contractor chooses whether to use it. */
export function suggestionsFor(record: TypeRecord | undefined): Suggestion[] {
  if (!record) return [];
  return (["labour", "material", "equipment", "subcontractor"] as const).flatMap((kind) => {
    const d = record[kind];
    return d && d.jobs >= ENOUGH && d.pct >= WORTH_SAYING && d.over * 2 > d.jobs ? [{ kind, pct: Math.min(d.pct, 200), jobs: d.jobs, over: d.over, type: record.type, typeName: record.name }] : [];
  });
}
