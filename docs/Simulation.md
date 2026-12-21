# World simulation and measurements

## Reproduction and timing

Run `npm test` for logic tests and `npm run test:storage` for an isolated browser run. The latter uses the system Chromium at `/usr/bin/chromium` or the executable in `CHROMIUM_PATH`. It exercises call-time snapshot capture, reload, branching, overwriting, deletion, and four years of dedicated worker play after a reload. It compares the entire resulting world with a fresh uninterrupted run. The test serves the actual bundled code from memory in a separate browser profile.

`createWorld(config)` seeds the random stream and generates geography, inhabitants, settlement assets and baseline history. The RNG state, active temporary laws, current weather, and IDs travel with the snapshot. Replaying the same operations requires the same game version and tick boundaries. Simulation time advances by integer days, independent of rendering. One year has 120 days. `advance(world, days)` mutates its argument in place. The order of a day is

1. Increment day, apply weather and update soil, vegetation and fire.
2. Process individual work, meals, health, age, social decisions, deaths and births.
3. Update farms, construction and trade. On planets, continue with wages and laws, culture, politics, migration, society, doctrine, adaptation and territory. Most of these act every ten days. A visible presence and rumors about the avatar follow.
4. Expire laws and decrees ending that day. A ten-day intervention affects ten complete ticks.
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
|384×192|0|1|106.4|55|0.455|0|0|0|0|7571|
|384×192|2|1|84.7|68|0.57|3|1|0|2|7576|
|384×192|144|1|89.3|240|1.996|148|4|0|72|7835|
|384×192|500|1|165.2|939|7.826|506|6|0|221|8491|
|384×192|1000|1|279.3|1415|11.791|1009|9|0|347|9308|
|384×192|2000|1|399.7|2310|19.254|2000|0|0|438|10802|
|512×256|2000|1|514.4|2339|19.495|1857|0|143|468|16545|
|384×192|2|100|70.6|5204|0.434|0|4|6|5|7638|
|384×192|144|100|73.7|78246|6.52|1705|1838|277|273|10824|

Two other simulations ran on other cores at the same time. In a separate comparison over 15 years of three worlds with 150 to 260 residents, version 0.4 took 25–31% longer per resident per day than 0.3. Differences among short runs are noisy. The two founders established a settlement during year one. Their descendants lacked unrelated partners and that population eventually died out. Introducing newcomers can help. On the largest grid, one crowded settlement ran out of provisions. See [the branch experiment](QA.md#the-mirren-famine).

The current limit is 2,000 living people. Live simulation updates each resident daily. The initial performance budgets for normal speed are 8 ms per day on desktop and 15 ms on mobile. The stress cases exceed those budgets on the test host. Longer skips run on a worker with cancellation. Family and afterlife archives can accumulate beyond the living population cap. The next scaling steps are household and cohort updates with identity-preserving transitions, worker forecasts and direct testing on physical devices.

## Experiments with human nature

`npm run lab` starts identical worlds under different premises and reports averages. These come from 60 years, four seeds each, on the 256×128 grid.

| Premise | People | Towns | Food work | Farms | Buildings | Routes | Over water |
|---|---:|---:|---:|---:|---:|---:|---:|
| Baseline | 519 | 5.0 | 5% | 36 | 95 | 1.8 | 0 |
| No hunger | 543 | 4.0 | 0% | 0 | 70 | 0 | 0 |
| Unlimited food | 577 | 4.3 | 0% | 0 | 71 | 0 | 0 |
| Double appetite | 462 | 6.5 | 15% | 58 | 118 | 2.3 | 0 |
| Flight | 554 | 4.0 | 6% | 35 | 93 | 0.8 | 7 |
| Amphibious | 631 | 4.8 | 5% | 47 | 121 | 2.3 | 44 |
| Little need for company | 504 | 8.3 | 5% | 42 | 122 | 2.8 | 0 |
| Strong need for company | 521 | 6.3 | 5% | 34 | 92 | 0.8 | 0 |
| Fed by sunlight | 541 | 4.3 | 1% | 9 | 75 | 0 | 0 |
| Dependent on water | 325 | 3.3 | 7% | 23 | 69 | 0.3 | 0 |
| Sleepless | 493 | 4.3 | 5% | 33 | 90 | 0 | 0 |

Food work is the share of sampled adult days spent farming or gathering in the last quarter of the run. In this model hunger and solitude spread people out. Without hunger they mostly stayed in the founding towns and opened no routes. With doubled appetites, or little need for company, they founded more. Amphibious people settled the seabed and grew the most. People who need water nearby grew the least. Sleepless towns had no reason to shorten the working day, and none did, while 78% of baseline towns had.

**Do towns learn, or just drift?** `npm run placebo -- 30` offers six 30-year worlds an institution that does nothing. Towns kept it once in 16 trials. They kept shorter days 24 times in 25 and progressive taxes 9 in 14, and longer days 0 in 12. Common savings were kept 7 times in 18, which is suggestive. Most others were kept too rarely, or tried too seldom, to tell apart from chance.

**How far to trust this.** Four seeds show direction, not precise size. The mix of institutions differed about as much between two seeds of one premise as between premises. Only the sleepless worlds stood further from the baseline than from each other by a clear margin. Differences therefore show up in settlement, work and population more reliably than in law. No war started on its own in these runs. Coefficients are invented, so results describe this model and not real humanity.

### How adaptation works

Every ten days each adult's experience of food, health, rest, shelter, safety, belonging, means and purpose moves toward their present condition. Adults whose worst need is the same form a faction. In open governments the largest faction sets the agenda. Other rulers act on what they lack themselves. A town tries one change at a time for a year. Each adult compares their life with the day it began, with their worst need counting for half. A new institution must win by a clear margin, and a repeal is undone only after clear harm. Towns remember effects by need and discount what neighbors say by how well they understand the language.

### Belief and doctrine

Every adult holds a position between eight pairs of ideas: mercy and severity, sharing and private gain, obedience and freedom, toil and rest, inquiry and mystery, fellowship and solitude, peace and struggle, restraint and celebration. Character sets a starting point and keeps pulling on it.

**Hearing.** A teaching is scored against a vocabulary for each idea. Clear words are heard much as spoken. The vaguer they are, the more a listener fills in from what they lack: the hungry hope to hear of sharing, the exhausted of rest. That table describes minds and is an assumption of the model. It does not say what a society will do, because which needs go unmet depends on the world.

**Congregations.** Faiths begin in towns and gain or lose members by conversation, trust and closeness of belief. Leaders compare the present doctrine with alternatives that please followers, donors or themselves, and shift it when that pays. Written doctrine resists. Rites are repeated when members felt better afterward. When a large enough group stands far enough from its doctrine, it breaks away under a new leader. Followers give the leader coins from their purses. Leaders whose doctrine favors sharing pass part of it to the poorest. No coins appear or vanish.

**Effect on law.** Convictions lean on which institution is proposed and slightly on the vote. Measured experience still decides.

In six 30-year worlds, congregations split, displaced their parents and died out in different orders each time. In two worlds that began with 1,200 people and reached the 2,000-person limit, 40 and 41 faiths shared 16 and 18 towns after 30 years, and the number had been steady since year six. The dissent threshold was set at about twice the usual distance between followers and their doctrine, measured in the first three of those worlds. Followers usually stand about 0.16 from it.

### Presence and the avatar

A presence is seen within nine tiles. Its effect on each witness fades with repetition. The avatar is an ordinary resident who follows your orders between the needs of its body. Witnesses of a wonder suspect it in proportion to what they saw. They repeat it to friends, who believe them according to trust. When a known avatar dies, some of those who knew lose faith and others hold more tightly.

### Decrees

A regional climate decree applies only to cells inside its area. Other timed acts save the values they change. At the end each value is restored only if it still holds what the act set, so a law that people repealed or replaced is left alone.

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
