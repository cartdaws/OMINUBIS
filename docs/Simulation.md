# World simulation and measurements

## Reproduction and timing

Run `npm test` for logic tests and `npm run test:storage` for an isolated browser run. The latter uses the system Chromium at `/usr/bin/chromium` or the executable in `CHROMIUM_PATH`. It exercises call-time snapshot capture, reload, branching, overwriting, deletion, and four years of dedicated worker play after a reload. It compares the entire resulting world with a fresh uninterrupted run. The test serves the actual bundled code from memory in a separate browser profile.

`createWorld(config)` seeds the random stream and generates geography, inhabitants, settlement assets and baseline history. The RNG state, active temporary laws, current weather, and IDs travel with the snapshot. Replaying the same operations requires the same game version and tick boundaries. Simulation time advances by integer days, independent of rendering. One year has 120 days. `advance(world, days)` mutates its argument in place. The order of a day is

1. Increment day, apply weather and update soil, vegetation and fire.
2. Process individual work, meals, health, age, social decisions, deaths and births.
3. Update farms, construction and trade. On planets, continue with wages and laws, culture, politics, migration, society, adaptation and territory. Most of these act every ten days.
4. Expire laws ending that day. A ten-day intervention affects ten complete ticks.
5. Every five days, sample population, total stored village food and mean faith.

The history retains its last 720 samples and the chronicle its latest 300 events. Snapshots in IndexedDB are local to the current browser profile and origin. Each write stores a structured clone and a small catalog entry in one transaction. A schema version check rejects incompatible versions. Removing site data deletes local histories. The skip worker runs the same scheduler on a clone and sends progress about every 150 ms. Only the final message carries a changed world. Cancellation by worker termination leaves the source snapshot untouched.

## How the environment works

These are gameplay approximations. Coefficients and thresholds are tuned for short game years. No real-world prediction is implied.

- **Root-zone water.** [FAO Irrigation and Drainage Paper 56, chapter 8](https://www.fao.org/4/x0490e/x0490e0e.htm) describes a water balance and increasing plant stress as soil dries. Here each cell holds 0–1 soil water. Wet days and adjacent rivers replenish it. Water is lost faster on warmer days and when the soil is wet. Excess drains away. Temperature and moisture limit local forage production, uneaten food spoils under severe stress, and dry farms yield less. Wells and irrigation partially offset crop stress. Neither aquifers nor river discharge are depleted.
- **Planetary geography.** The generator samples seeded 3D noise on unit-sphere directions. Latitude-weighted sea level determines ocean area. A breadth-first coast distance guides drainage and lake formation. Camps score sites on connected landmasses, terrace nearby land and try to reserve plots. A suitable central point does not guarantee enough buildable plots for every starting population. Grid cells shrink toward the poles in orbit. The local diorama uses square cells everywhere. Transport uses great-circle length with terrain sampled along an interpolated, longitude-wrapped route.
- **Weather.** The baseline varies with elevation, latitude and the season. Seasonal departures reverse sign across the equator. The calendar is northern. Temperature falls 0.9 °C per land tier. Rain combines regional wet days with broad wet spells. Regions of 8×8 cells around settlements get daily water and forage updates. Distant regions integrate eight days at a time on staggered schedules, with mean precipitation for skipped days. Local weather and forecasts follow world time independently of camera position. The older island model retains a single seasonal band. Atmospheric circulation and ocean currents are outside this model.
- **Fire.** The [US National Park Service](https://www.nps.gov/articles/wildland-fire-behavior.htm) describes the effects of heat, moisture and contiguous fuels. [OSHA](https://www.osha.gov/etools/shipyard/ship-repair/confined-spaces/oxygen-deficient) identifies oxygen enrichment as a fire risk. In the game heat and oxygen influence ignition, soil water acts as a proxy for fuel moisture, and a bounded neighbor search burns adjacent dry woodland. A fire consumes local trees and forage, reducing the timber available for settlement work. The spread radius and oxygen response are stylized. Smoke, wind-borne embers and fire damage to structures are outside this model.

## Performance

Run `npm run bench` for generation and simulation measurements. The table records one run under Node 26.13.1 on an AMD Ryzen 3 5300G desktop. Timings include garbage collection and may reflect concurrent work on this host. Other hardware and seeds will vary. The script first warms up with a default year. Each row then starts fresh with seed Elysium, wild starts for 0 and 2, village starts otherwise. State size is the byte length of a V8 serialization at the end of the run. Total browser memory also includes live objects, rendering, copies and caches.

| Planet grid | Start | Years | Generate ms | Advance ms | ms/day | End | Births | Deaths | Buildings | Final KiB |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|384×192|0|1|76.6|32|0.267|0|0|0|0|7571|
|384×192|2|1|63|48|0.402|3|1|0|2|7575|
|384×192|144|1|86.9|148|1.236|144|0|0|72|7817|
|384×192|500|1|134.3|602|5.017|506|6|0|223|8434|
|384×192|1000|1|243.9|1067|8.892|1013|13|0|345|9197|
|384×192|2000|1|384.2|1659|13.826|2000|0|0|438|10590|
|512×256|2000|1|495.2|1649|13.744|1857|0|143|468|16329|
|384×192|2|100|63.7|4649|0.387|1|4|5|5|7636|
|384×192|144|100|70.6|71022|5.919|1885|2020|279|255|10981|

A long simulation ran on another core at the same time. In a separate comparison at about 1,360 residents, version 0.3 took 12–14% longer per day than 0.2. Differences among short runs are noisy. The two founders established a settlement during year one. Their descendants lacked unrelated partners and that population eventually died out. Introducing newcomers can help. On the largest grid, one crowded settlement ran out of provisions. See [the branch experiment](QA.md#the-mirren-famine).

The current limit is 2,000 living people. Live simulation updates each resident daily. The initial performance budgets for normal speed are 8 ms per day on desktop and 15 ms on mobile. The stress cases exceed those budgets on the test host. Longer skips run on a worker with cancellation. Family and afterlife archives can accumulate beyond the living population cap. The next scaling steps are household and cohort updates with identity-preserving transitions, worker forecasts and direct testing on physical devices.

## Experiments with human nature

`npm run lab` starts identical worlds under different premises and reports averages. These come from 60 years, four seeds each, on the 256×128 grid.

| Premise | People | Towns | Food work | Farms | Buildings | Routes | Over water |
|---|---:|---:|---:|---:|---:|---:|---:|
| Baseline | 505 | 5.0 | 4% | 33 | 91 | 1.8 | 0 |
| No hunger | 547 | 4.0 | 0% | 0 | 69 | 0 | 0 |
| Unlimited food | 510 | 4.3 | 0% | 0 | 67 | 0 | 0 |
| Double appetite | 451 | 6.3 | 19% | 57 | 116 | 2.8 | 0 |
| Flight | 530 | 3.5 | 5% | 31 | 84 | 1.3 | 12 |
| Amphibious | 555 | 6.0 | 6% | 36 | 101 | 2.8 | 11 |

Food work is the share of sampled adult days spent farming or gathering in the last quarter of the run. In this model hunger is what spreads people out. Without it they stayed in the founding towns and opened no routes. With doubled appetites they founded the most towns.

**Do towns learn, or just drift?** `npm run placebo` offers six 50-year worlds an institution that does nothing. Towns kept it 0 times in 19 trials. They kept shorter days 31 times in 34, progressive taxes 29 in 38 and longer days 0 in 16. An earlier, looser threshold kept the placebo 6 times in 27, so the bar was raised and then checked on new seeds. The other institutions were kept between 0% and 13% of the time. At this sample size none of them can be told apart from chance.

**How far to trust this.** Four seeds show direction, not precise size. The same three habits (progressive taxes, shorter days, schools) won under every premise, so differences appear in settlement, work and trade more than in institutions. No war started on its own in these runs. Coefficients are invented, so results describe this model and not real humanity.

### How adaptation works

Every ten days each adult's experience of food, health, rest, shelter, safety, belonging, means and purpose moves toward their present condition. Adults whose worst need is the same form a faction. In open governments the largest faction sets the agenda. Other rulers act on what they lack themselves. A town tries one change at a time for a year. Each adult compares their life with the day it began, with their worst need counting for half. A new institution must win by a clear margin, and a repeal is undone only after clear harm. Towns remember effects by need and discount what neighbors say by how well they understand the language.

### Knowledge, society and land

Inquiry comes from curious adults, most of all scholars, and least from those busy finding food. Engineering, medicine, chemistry, steam power, mechanized farming and electricity each need earlier knowledge. Engines burn timber and stop without it. Tools wear out and raise each worker's yield. Languages are six sounds that drift yearly and are borrowed from partners. Shared sounds ease teaching and trust. Works of art comfort and connect people nearby. Claims grow with population, and overlap strains relations more when food is short. War stops trade, teaching and migration between the two sides and wounds individual adults. Empty towns fall to ruin after about three years and vanish after twenty more.

## Biology and social systems

Newly designed species share a body template and vary in five numerical genes. For a baseline adult, demand is metabolism multiplied by 1 + 0.55 × (stature − 1) + 0.22 × (speed − 1) + 0.2 × (1 − sleep need) + 0.003 × absolute thermal shift. The editor reports this before individual variation, childhood or pregnancy adjustments. The traits and coefficients are invented gameplay rules. Positive thermal shift favors warmth. The template remains fixed after creation. Genetic commands can change inherited values for current individuals.

Each planet resident has seeded preferences, an ambition, empathy, curiosity and sociability. Work practice has diminishing returns. A more experienced neighbor can teach a skill. Social contacts use four-tile spatial bins and a bounded candidate search. A directed list keeps up to twelve social ties per person. A close loss can change faith, memories, grief and activity. Family links use IDs outside this list, so losing a contact does not remove a relative. Kinship prevents parent-child and sibling pairings. More distant ancestry is visible in the family tree but does not currently bar a pairing. The model has no individual consciousness.

The following sources inform qualitative relationships. They do not validate the game coefficients. Physiology, collective behavior and institutional choices are compressed into a small number of rules.

- [NHGRI on polygenic traits](https://www.genome.gov/genetics-glossary/Polygenic-Trait) describes characteristics with contributions from multiple genes. Offspring inherit a parental midpoint with bounded random variation in five quantitative traits. There are no loci, chromosomes or molecular mechanisms. Metabolism affects food demand and strength affects movement and work.
- [WHO on malnutrition](https://www.who.int/news-room/fact-sheets/detail/malnutrition) describes the health implications of inadequate nutrition. Hunger raises health loss and the chance of illness. [NHLBI on sleep deficiency](https://www.nhlbi.nih.gov/health/sleep-deprivation/health-effects) discusses impaired functioning. Here a person with low energy rests instead of working. Illness and fatigue are simple state transitions. There is no clinical model or contagion network.
- [Smithsonian Human Origins](https://humanorigins.si.edu/human-characteristics/humans-change-world) discusses farming, herding and the development of settlements. Local stocks, weather, illness and buildings alter research chances. The system can discover irrigation under drought pressure, and prolonged hardship can make a town forget a practice.
- [Federal Reserve Education on supply](https://www.stlouisfed.org/education/economic-lowdown-podcast-series/episode-7-supply) provides economic background. Food price adjusts gradually to stored rations per resident. Inter-settlement exchange must cover distance, relief and water costs. Households and firms hold their own coins. The economy lacks a market-clearing auction.
- [Elinor Ostrom's work on the commons](https://www.nobelprize.org/prizes/economic-sciences/2009/ostrom/facts/) motivates attention to local resource governance. The game gives settlements shared stores and accounts for ration, labor and stability feedback. Elections, popular reactions and changes in rites are speculative gameplay models. A person can respond differently to a single event according to temperament and prior opinion. None of these response probabilities are survey estimates.

Divine stasis, immortality, sleep removal and the afterlife are fictional overrides. Stored souls are snapshots of deceased residents. Thoughts and memories describe program state and imply no consciousness.
