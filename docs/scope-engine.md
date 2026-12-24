# The scope engine

Two engines give the same kind of answer. Claude is used when `ANTHROPIC_API_KEY` is set. The built-in
rules are used when it isn't, or when a Claude call fails. The screen always says which one answered.

## What keeps it honest

- **An agreement term can't be invented.** Engines return line ids. The wording on screen is copied from the
  agreement. Unknown ids are dropped (`src/lib/scope/guard.ts`).
- **"Included" needs a supporting line.** Without one it becomes "Unclear".
- **"Extra work" needs a supporting line too.** Without one it drops to "Possibly extra".
- **Quoted words must exist** in the agreement or the message, or the explanation is replaced.
- **Nothing is decided automatically.** Every item waits for the contractor.
- **No engine sets a price.** They suggest hours and materials; prices come from the contractor's own rates.

## Measured accuracy of the built-in rules

A message counts as right only if every piece of work in it was found and put in an acceptable class.
"Costly" means extra work was called included, the mistake that loses money.

| Set | Messages | Score before any tuning on it | Costly | Now |
|---|--:|--:|--:|--:|
| Development (tuned against) | 27 | not meaningful | | 27/27 |
| Held-out | 40 | **26/40 (65%)** | 5 | 40/40 |
| Final check, written after those fixes | 30 | **26/30 (87%)** | 0 | 30/30 |
| Second check, written after the last rule change | 30 | **26/30 (87%)** | 0 | not tuned against |

Expect something like the 87% figure on new messages, not the last column: once a set has been used to fix
the rules it stops being a fair test. The second check scored 25/30 with one wrong label of mine: "paint the kitchen walls" was marked extra on a job
that includes them. Its four real misses are left unfixed so it stays a fair measure:
`npx tsx scripts/eval-rules.ts SECOND_CHECK`. One label in the held-out set was also corrected after the first run
("take the old rods down and put up the new ones" is one request, not two). All 127 messages were written for
this project. **None came from real customers.** Collecting real ones is the most useful next step.

Known limits: painting vocabulary only, English only, and it reads words rather than meaning. Unusual
phrasing tends to come back as "Unclear", or not be picked up at all. The screen lets you add an item by hand.

## Claude

The request format, error handling and guardrails are tested against a local stand-in server. **It has not been
run against the real API**, because no key was available during the build. Before relying on it:

```bash
ANTHROPIC_API_KEY=... npm run eval:claude
```

That scores Claude on the same messages. It makes about 127 billed API calls.
