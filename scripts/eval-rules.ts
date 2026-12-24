import { analyseWithRules } from "@/lib/scope/engine";
import { painting } from "@/lib/scope/painting";
import { DEFAULT_RATES } from "@/lib/settings";
import * as sets from "../tests/scope-cases";

const pick = process.argv[2] ?? "DEVELOPMENT";
const cases = (sets as unknown as Record<string, sets.Case[]>)[pick];
let ok = 0, costly = 0;
for (const c of cases) {
  const got = analyseWithRules(c.say, c.on, painting, DEFAULT_RATES);
  const pass = got.length === c.want.length && got.every((g, i) => sets.matches(g.classification, c.want[i]));
  if (pass) ok++;
  if (got.some((g, i) => g.classification === "included" && !sets.matches("included", c.want[i] ?? ""))) costly++;
  if (!pass || process.argv[3]) console.log(`${pass ? "ok  " : "MISS"} ${c.say}\n     want ${JSON.stringify(c.want)}\n     got  ${got.map((g) => `${g.classification}(${g.confidence}) [${g.text}] ${g.reason}`).join("\n          ") || "nothing"}`);
}
console.log(`${pick}: ${ok}/${cases.length} messages fully right; ${costly} called extra work "included".`);
