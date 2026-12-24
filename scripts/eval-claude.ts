import { analyseRequest } from "@/lib/scope/analyse";
import { DEFAULT_RATES } from "@/lib/settings";
import * as sets from "../tests/scope-cases";

/** Scores the live Claude engine on the labelled messages. Billed: one API call per message. */
if (!process.env.ANTHROPIC_API_KEY) throw new Error("Set ANTHROPIC_API_KEY first.");
const only = process.argv[2];
for (const name of ["DEVELOPMENT", "HELD_OUT", "FINAL_CHECK", "SECOND_CHECK"] as const) {
  if (only && only !== name) continue;
  const cases = sets[name];
  let ok = 0, costly = 0, failed = 0;
  const queue = [...cases];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let c = queue.shift(); c; c = queue.shift()) {
      const r = await analyseRequest({ message: c.say, agreement: c.on, trade: "painting", rates: DEFAULT_RATES, customerName: "Sam Lee", businessName: "Test Painting" });
      if (r.engine !== "claude") { failed++; console.log(`FAILED ${r.run.error}`); continue; }
      const got = r.findings.map((f) => f.classification);
      const pass = got.length === c.want.length && got.every((g, i) => sets.matches(g, c.want[i]));
      if (pass) ok++; else console.log(`MISS ${c.say}\n     want ${c.want}\n     got  ${got}`);
      if (got.some((g, i) => g === "included" && !sets.matches("included", c.want[i] ?? ""))) costly++;
    }
  }));
  console.log(`${name}: ${ok}/${cases.length} right, ${costly} costly, ${failed} API failures`);
}
