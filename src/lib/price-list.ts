/** Reads a supplier's price list saved as CSV. Pure functions, so the preview on screen and the saved result can't differ. */
export const FIELDS = ["name", "cost", "code", "unit", "coverage"] as const;
export type Field = (typeof FIELDS)[number];
export type Mapping = Partial<Record<Field, number>>;
export type PriceRow = { name: string; code: string | null; unit: string; costCents: number; coverageSqft: number | null };
export type Read = { rows: PriceRow[]; skipped: { line: number; why: string }[] };
export const MAX_ROWS = 5000;

/** Handles quoted fields, doubled quotes, line breaks inside quotes, and comma, semicolon or tab separators. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const head = src.slice(0, src.search(/[\r\n]|$/));
  const sep = [",", ";", "\t"].map((s) => [s, head.split(s).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const out: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const endRow = () => { row.push(cell.trim()); cell = ""; if (row.some(Boolean)) out.push(row); row = []; };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) { if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ""; }
    else if (c === sep) { row.push(cell.trim()); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && src[i + 1] === "\n") i++; endRow(); }
    else cell += c;
  }
  endRow();
  return out;
}

// In order of preference. A contractor's own net price beats the shelf price when a list has both.
const HEADS: Record<Field, RegExp[]> = {
  cost: [/\b(net|your|my|contractor|pro|trade|account|dealer)\b.*\b(price|cost)\b|\b(net|cost)\b/i, /\bunit price\b|\bprice\b/i, /\b(amount|list|retail|msrp)\b/i],
  name: [/\b(description|desc|product|product name|item name)\b/i, /\b(name|item|material)\b/i],
  code: [/\b(sku|upc|item ?#|item no\.?|item number|product ?(code|no|number|#)|part ?(no|number|#)|code|model)(?!\w)/i],
  unit: [/\b(unit|uom|u\/m|size|pack|container)\b(?!.*price)/i],
  coverage: [/\bcover(age|s)?\b/i],
};
/** Looks for the row that holds the headings, because many lists open with the supplier's name and address. */
export function guessColumns(rows: string[][]): { header: number; map: Mapping } {
  let best = { header: 0, map: {} as Mapping, score: 0 };
  rows.slice(0, 15).forEach((r, header) => {
    const map: Mapping = {}, used = new Set<number>();
    for (const f of ["code", "cost", "name", "unit", "coverage"] as Field[])
      for (const re of HEADS[f]) { const i = r.findIndex((h, j) => !used.has(j) && h.length < 40 && re.test(h)); if (i >= 0) { map[f] = i; used.add(i); break; } }
    const score = Object.keys(map).length + (map.cost !== undefined ? 2 : 0) + (map.name !== undefined ? 2 : 0);
    if (score > best.score) best = { header, map, score };
  });
  return { header: best.header, map: best.map };
}

/** "$1,234.50", "1 234,50" and "54.99 CAD" all work. Returns null for anything that isn't clearly one amount. */
export function readMoney(s: string): number | null {
  let t = s.replace(/\s|\u00a0|CAD|USD|EUR|GBP|AUD|NZD|[$€£]/gi, "");
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, "");
  else if (/^\d+,\d{1,2}$/.test(t)) t = t.replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(t)) t = t.replace(/\./g, "").replace(",", ".");
  return /^\d+(\.\d+)?$|^\.\d+$/.test(t) ? Math.round(Number(t) * 100) : null;
}

export function readUnit(s: string): string {
  const t = s.trim().toLowerCase().replace(/\.$/, "");
  if (!t) return "ea";
  if (/^(ea|each|pc|pcs|piece|unit|un)$/.test(t)) return "ea";
  if (/^(1 ?)?(gal|gals|gallon|gallons|gl)$|^3[.,]7[89]? ?l(itres?|iters?)?$/.test(t)) return "gal";
  if (/^(5 ?(gal|gallons?)|pail|18[.,]9\d? ?l(itres?|iters?)?)$/.test(t)) return "pail";
  if (/^(1 ?)?(l|litre|litres|liter|liters)$/.test(t)) return "L";
  if (/^(qt|quart|quarts)$/.test(t)) return "qt";
  if (/^(sq\.? ?ft|sqft|sf|ft2)$/.test(t)) return "sqft";
  if (/^(ft|foot|feet|lf|lin\.? ?ft)$/.test(t)) return "ft";
  if (/^(hr|hrs|hour|hours)$/.test(t)) return "hr";
  if (/^(day|days)$/.test(t)) return "day";
  return t.slice(0, 12);
}

export function readRows(rows: string[][], header: number, map: Mapping): Read {
  const out: Read = { rows: [], skipped: [] };
  const seen = new Set<string>();
  const at = (r: string[], f: Field) => (map[f] === undefined ? "" : (r[map[f]!] ?? ""));
  rows.slice(header + 1).forEach((r, i) => {
    const line = header + i + 2, skip = (why: string) => out.skipped.push({ line, why });
    const name = at(r, "name").replace(/\s+/g, " ").slice(0, 200), costCents = readMoney(at(r, "cost"));
    if (!name && costCents === null) return;
    if (!name) return skip("No product name");
    if (costCents === null) return skip(`No price for “${name.slice(0, 60)}”`);
    if (costCents <= 0) return skip(`The price for “${name.slice(0, 60)}” is zero`);
    if (costCents > 100_000_000) return skip(`The price for “${name.slice(0, 60)}” is too large`);
    const code = at(r, "code").slice(0, 60) || null, unit = readUnit(at(r, "unit"));
    const key = keyOf("", { code, name, unit });
    if (seen.has(key)) return skip(`“${name.slice(0, 60)}” is in the list twice. The first one was used`);
    seen.add(key);
    const cover = Number(at(r, "coverage").replace(/[^\d.]/g, ""));
    out.rows.push({ name, code, unit, costCents, coverageSqft: cover > 0 && cover < 100_000 ? cover : null });
  });
  return out;
}

/** The same product from the same supplier always gets the same key, so a newer list updates it instead of adding a copy. */
export function keyOf(supplier: string, x: { code: string | null; name: string; unit: string }) {
  const t = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  return `${t(supplier)}|${x.code ? `#${t(x.code)}` : `${t(x.name)}|${t(x.unit)}`}`;
}

/** What one unit covers when the list doesn't say. Only paint containers with a known size have an answer. */
export function coverageOf(x: { unit: string; coverageSqft: number | null }, sqftPerGallon: number): number | null {
  if (x.coverageSqft) return x.coverageSqft;
  const gallons = ({ gal: 1, L: 1 / 3.78541, qt: 0.25, pail: 5 } as Record<string, number>)[x.unit];
  return gallons ? sqftPerGallon * gallons : null;
}
