# Market research and starting niche

December 2026. **How this was gathered:** web searches, read as search-result excerpts. The
source pages themselves could not be opened from the build environment, several sources are
competitors' own blogs, and published prices disagree with each other. Treat every number as
"check before you quote it". Nothing here is customer validation: no contractor was interviewed.

## What the market looks like

| Product | Reported entry price | What people like | What people complain about |
|---|---|---|---|
| Jobber | US$29-39/mo solo; $99-149 for higher solo tiers | Scheduling, quoting, polish; ~4.6/5 on G2 | Cost climbs with each user and add-on; reporting and automation sit in higher tiers |
| Housecall Pro | Sources conflict: US$29, $59, $79 | Dispatch and home-service workflow | Price per user band; no change-order feature confirmed in these results |
| Joist | US$8 / $15 / $32 | Cheap, quick estimates and invoices; 84% positive on Capterra | "Very poor on project management"; single user; features held back on lower tiers |
| JobTread | US$159/mo, first user (one source labels the period inconsistently) | Budgeting depth | Built for builders, priced for them too |
| Buildertrend | Not published | Complete for large residential builders | Repeated price rises ("Ours went up 65%"), "needlessly complicated features" |
| Contractor Foreman | US$49/mo | A lot of features for the price | "Laggy", weak support in one review |
| ServiceTitan, FieldPulse, QuickBooks | Not established here | | Not enough evidence gathered to characterise fairly |

## The gap

Joist, JobTread and Buildertrend can all *produce* a change order. In these results, none of them
starts from the moment money is lost: a text saying "while you're here, could you also...".

- A Procore/Dodge survey reports respondents losing **32% of project revenue** to unpaid change
  orders. It is self-reported and from much larger projects, so it shows direction, not size.
- A painter with 30+ years' experience on Jobber's community forum puts most awkward change-order
  conversations down to a **vague estimate**: the customer assumed "while you're here" work was
  included and nobody had wording to point back to. The advice: list inclusions *and* exclusions.
- The painting industry's own standard (PDCA/PCA P18) already covers how to price extra work, and
  says to proceed once a change order or written authorization is received. The practice exists;
  the paperwork is what gets skipped.
- In a BC Civil Resolution Tribunal case, a painter who did extras without agreeing a price had to
  prove the work was outside the scope *and* that the client agreed. The claim was then limited to
  a reasonable amount.
- "AI scope creep" search results are about consultants and agencies, or enterprise construction.
  No tool for small trades working from text messages turned up. Absence from one search is not
  proof that none exists.

## Is there an advantage?

A plausible one, and it is narrow. Quotes and invoices are a commodity at $8-15 a month. ScopeLock
should win on **the loop between a request and a signature**:

1. Paste or dictate the customer's message.
2. See each ask compared with the agreement, with the exact line quoted.
3. Price it, send it, and get a yes before picking up a brush.
4. See a running total of what was protected, what is at risk and what was given away.

The risk is that an incumbent adds step 2. The defence is being better at evidence and speed on a
phone, not having "AI".

## Choosing the first niche

Scored 1-5 by judgement, using the evidence above and general trade knowledge. It is a ranking
aid, not data.

| Trade | Frequent extras | Unpaid labour cost | Simple quoting | Need for approvals | Pays for software | Reachable | Total |
|---|--:|--:|--:|--:|--:|--:|--:|
| **Painters** | 5 | 5 | 5 | 4 | 3 | 5 | **27** |
| Handymen | 5 | 4 | 3 | 3 | 2 | 5 | 22 |
| Flooring | 3 | 4 | 5 | 4 | 3 | 3 | 22 |
| Landscapers | 4 | 4 | 3 | 3 | 3 | 4 | 21 |
| Deck builders | 3 | 4 | 3 | 5 | 3 | 3 | 21 |
| Renovation | 5 | 5 | 1 | 5 | 4 | 3 | 23 |
| General contractors | 5 | 5 | 1 | 5 | 4 | 3 | 23 |
| Electricians | 3 | 4 | 3 | 4 | 4 | 3 | 21 |
| Plumbers | 3 | 4 | 3 | 3 | 4 | 3 | 20 |
| Fencing | 2 | 3 | 5 | 4 | 3 | 3 | 20 |
| Roofing | 2 | 4 | 4 | 4 | 4 | 3 | 21 |
| Cleaning | 4 | 2 | 5 | 2 | 3 | 5 | 21 |

**Start with residential painters.** The work is nearly all labour, so every free extra is lost
wages. The painter is in the house for days, next to a customer looking at the *next* wall. And
scope breaks down cleanly into rooms, surfaces and coats, which makes comparison with an agreement
reliable. Canadian Industry Statistics lists about 13,400 businesses in painting and wall covering
(NAICS 23832, 2024).

Renovation loses more per job, but its quoting is far too complex for a first product. It is the
natural second step, with handymen and flooring in between.

**How this shapes the build:** trade knowledge (surfaces, rooms, production rates, usual
exclusions) lives in one "trade pack" file. Adding a trade means adding a pack.

## Pricing

The proposed $0 / $19 / $39 / $79 CAD sits between Joist and Jobber. It is untested. Limits live in
one config file and are **not enforced** by default, so early users can show what they would pay for.

## Canadian tax

BC treats house painting as a service to real property, where contractors generally pay PST on
materials instead of charging it to the customer. Saskatchewan taxes services to real property.
Manitoba was not confirmed. So onboarding suggests rates by province, explains why, and
asks the contractor to confirm them.

## Questions for the first ten painters

1. When did you last do extra work for free? What was it worth?
2. How did the request reach you: text, in person, phone?
3. Would you send a change order for $120? For $60? What stops you?
4. Show me your last quote. What does it say is *not* included?

## Sources

- [Procore: unbilled and unpaid change orders](https://www.procore.com/jobsite/unbilled-and-unpaid-change-orders-are-hurting-your-revenue)
- [Jobber community: clients who keep requesting changes](https://community.getjobber.com/discussions/contruction-and-home-improvement/how-do-contractors-handle-clients-who-keep-requesting-changes-after-the-job-is-d/10652/replies/15562)
- [PCA Industry Standard P18](https://www.pcapainted.org/wp-content/uploads/2019/11/PCA-Industry-Standard-P18.pdf)
- [BC Civil Resolution Tribunal decision](https://decisions.civilresolutionbc.ca/crt/crtd/en/522822/1/document.do)
- [Jobber reviews, OneCrew](https://www.getonecrew.com/post/jobber-reviews), [Jobber on G2](https://www.g2.com/products/jobber/pricing), [Jobber on Capterra](https://www.capterra.com/p/127994/Jobber/reviews/?page=2)
- [Jobber vs Joist, Jobber](https://getjobber.com/comparison/jobber-vs-joist/), [Jobber vs Joist, FieldPulse](https://www.fieldpulse.com/resources/blog/jobber-vs-joist)
- [Joist on Capterra](https://capterra.com/p/230138/Joist/)
- [JobTread on Capterra](https://capterra.com/p/218503/JobTread/), [Buildertrend alternatives, Projul](https://projul.com/blog/buildertrend-alternatives/)
- [Painting and wall covering, Canadian Industry Statistics](https://ised-isde.canada.ca/app/ixb/cis/performance/23832)
- [BC: PST for real property contractors](https://www2.gov.bc.ca/gov/content/taxes/sales-taxes/pst/charge-collect/pst-real-property-contractors), [Saskatchewan PST-12](https://publications.saskatchewan.ca/api/v1/products/7943/formats/11429/download)
