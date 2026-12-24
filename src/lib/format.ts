export type Region = { locale: string; currency: string; timezone: string };

export function money(cents: number, r: Pick<Region, "locale" | "currency">, opts?: { whole?: boolean }) {
  const whole = opts?.whole ?? false;
  return new Intl.NumberFormat(r.locale, {
    style: "currency", currency: r.currency, currencyDisplay: "narrowSymbol",
    minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2,
  }).format(cents / 100);
}

/** `value` is either a calendar date (YYYY-MM-DD, no time zone) or an instant. */
export function day(value: string | Date, r: Pick<Region, "locale" | "timezone">, opts?: Intl.DateTimeFormatOptions) {
  const isDate = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
  const d = isDate ? new Date(`${value}T12:00:00Z`) : new Date(value);
  return new Intl.DateTimeFormat(r.locale, {
    ...(opts ?? { year: "numeric", month: "short", day: "numeric" }), timeZone: isDate ? "UTC" : r.timezone,
  }).format(d);
}

export const dateTime = (value: Date | string, r: Pick<Region, "locale" | "timezone">) =>
  day(value, r, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" });

/** Today's calendar date where the business is, not where the server is. */
export const today = (timezone: string, now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

export function addDays(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const daysBetween = (from: Date, to = new Date()) => Math.floor((to.getTime() - from.getTime()) / 86_400_000);

export const docNumber = (kind: "quote" | "invoice" | "job" | "change_order", n: number) =>
  ({ quote: "Q", invoice: "INV", job: "J", change_order: "CO" })[kind] + "-" + (kind === "change_order" ? n : 1000 + n);

export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

export function ago(d: Date, now = new Date()) {
  const mins = Math.round((now.getTime() - d.getTime()) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  if (mins < 60 * 24) return `${plural(Math.round(mins / 60), "hour")} ago`;
  return `${plural(Math.round(mins / 1440), "day")} ago`;
}

/** Zoned wall-clock time (as typed into a datetime input) to an instant. */
export function zonedToUtc(local: string, timezone: string): Date {
  const guess = new Date(`${local}${local.length === 16 ? ":00" : ""}Z`);
  const offset = (d: Date) => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", {
        timeZone: timezone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", second: "2-digit",
      }).formatToParts(d).map((x) => [x.type, x.value]),
    );
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - d.getTime();
  };
  const first = new Date(guess.getTime() - offset(guess));
  return new Date(guess.getTime() - offset(first));
}
