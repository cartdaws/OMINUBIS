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
- **Planetary geography.** The generator samples seeded 3D noise on unit-sphere directions. Latitude-weighted sea level determines ocean area. No field varies faster than a few tiles, since finer noise is static on a grid. Shores are then cleaned: islets, puddles and one-tile spits and inlets go, and sea level is aimed again so that ocean area stays on target. Land rises from the beach to meadows, hills and inland ranges, and slopes are smoothed before they are rounded to whole steps. Rivers follow the cheapest way to the sea found by Dijkstra's algorithm, where low ground is cheap and slow waves in the cost make them wander. They are smoothed, meander, widen from a spring to about three tiles, and lie in valleys that open out from the water. Camps score sites on connected landmasses with dry ground on all sides and fresh water within a walk, terrace nearby land and try to reserve plots. A suitable central point does not guarantee enough buildable plots for every starting population. Grid cells shrink toward the poles in orbit. The local diorama uses square cells everywhere. Transport uses great-circle length with terrain sampled along an interpolated, longitude-wrapped route.
- **Weather.** The baseline varies with elevation, latitude and the season. Seasonal departures reverse sign across the equator. The calendar is northern. Temperature falls 0.9 °C per land tier. Rain combines regional wet days with broad wet spells. Regions of 8×8 cells around settlements get daily water and forage updates. Distant regions integrate eight days at a time on staggered schedules, with mean precipitation for skipped days. Local weather and forecasts follow world time independently of camera position. The older island model retains a single seasonal band. Atmospheric circulation and ocean currents are outside this model.
- **Walking.** Buildings other than farms fill their 3×3 lots, and a well fills its centre cell. People walk straight across open ground and plan a route only when something is in the way or a road is near. Routes use A* over eight neighbours with no corner cutting. Steps cost more through forest and uphill, and less on roads and bridges. Nobody climbs more than two tiers in a step or enters open water without swimming or a bridge. Someone with no other way may scramble up to four tiers, at a high cost. A route is kept until it is walked, blocked or the goal changes, and fliers always go straight. A goal inside a building is replaced by its doorstep. People caught inside a lot may walk out through its walls. Someone who can reach fewer than 16 cells, because houses were finished around them on a spit of land, squeezes out past the corner of a house as a last resort. Connected stretches of walkable land are labelled once per terrain change, and gatherers only choose patches on their own stretch that no building covers. The land is cached per terrain version, and buildings and roads are cached by a key that reads all of them. The renderer walks each figure along the points it passed during the day, so it no longer cuts corners between daily positions.
- **Time of day.** The world keeps a clock in seconds since midnight. Speeds run 1 second, 1 minute, 1 hour, 1 day or 1 week of game time per real second, and the simulation takes its daily step at each midnight. The hour never changes what the simulation does; a test runs one world at 07:00 and a copy at 23:00 and finds them identical after 20 days. On screen, each person has an anchor that walks the day's route at an even pace, so a day's distance takes a day. The figure runs errands within about one to two tiles of the anchor, depending on what the person is doing. It walks only to open ground on the same level, at 0.55 tiles per game second (about 1.3 m/s), capped at 3.2 tiles per real second when time runs fast. Figures lie down from 22:00 to 06:00 unless their body never sleeps. From one day per second upward, errands and sleep are not drawn and the light holds at noon, because a day-night cycle several times a second would flicker. Errands are drawn, not simulated: they change nothing in the world.
- **Fire.** The [US National Park Service](https://www.nps.gov/articles/wildland-fire-behavior.htm) describes the effects of heat, moisture and contiguous fuels. [OSHA](https://www.osha.gov/etools/shipyard/ship-repair/confined-spaces/oxygen-deficient) identifies oxygen enrichment as a fire risk. In the game heat and oxygen influence ignition, soil water acts as a proxy for fuel moisture, and a bounded neighbor search burns adjacent dry woodland. A fire consumes local trees and forage, reducing the timber available for settlement work. The spread radius and oxygen response are stylized. This is the older background model. Fires sent as disasters also carry embers and burn buildings, as described under [Disasters](#disasters).

## Performance

Run `npm run bench` for generation and simulation measurements. The table records one run of version 0.4.3 under Node 26.13.1 on an AMD Ryzen 3 5300G desktop. Timings include garbage collection and may reflect concurrent work on this host. Other hardware and seeds will vary. The script first warms up with a default year. Each row then starts fresh with seed Elysium, wild starts for 0 and 2, village starts otherwise. State size is the byte length of a V8 serialization at the end of the run. Total browser memory also includes live objects, rendering, copies and caches.

| Planet grid | Start | Years | Generate ms | Advance ms | ms/day | End | Births | Deaths | Buildings | Final KiB |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|384×192|0|1|75.7|29|0.244|0|0|0|0|7571|
|384×192|2|1|61.9|61|0.511|3|1|0|2|7576|
|384×192|144|1|77.6|249|2.072|144|0|0|74|7847|
|384×192|500|1|124.1|1005|8.377|507|7|0|232|8539|
|384×192|1000|1|219|2276|18.968|1009|9|0|380|9407|
|384×192|2000|1|380.7|4156|34.632|2000|0|0|482|11067|
|512×256|2000|1|511.1|4250|35.415|2000|0|0|518|17019|
|384×192|2|100|73.1|4729|0.394|1|6|7|4|7641|
|384×192|144|100|66.9|101621|8.468|1764|1886|266|286|11091|

Nothing else heavy ran at the same time. Walking around obstacles roughly doubled the cost per day at 1,000 and 2,000 people, from 9.4 and 15.3 ms in 0.4.2 to 19.0 and 34.6 ms, and added about a third at 144 people. Route searches skip superseded entries, and most people still walk straight while nothing is in the way. The century from 144 founders ended with 1,764 people, against 1,958 in 0.4.2. In a separate comparison over 15 years of three worlds with 150 to 260 residents, version 0.4 took 25–31% longer per resident per day than 0.3. Differences among short runs are noisy. The two founders established a settlement during year one. Their descendants lacked unrelated partners and that population eventually died out. Introducing newcomers can help. One crowded settlement on the largest grid used to run out of provisions. See [what changed](QA.md#the-mirren-famine).

The current limit is 2,000 living people. Live simulation updates each resident daily. The initial performance budgets for normal speed are 8 ms per day on desktop and 15 ms on mobile. The stress cases exceed those budgets on the test host. Longer skips run on a worker with cancellation. Family and afterlife archives can accumulate beyond the living population cap. The next scaling steps are household and cohort updates with identity-preserving transitions, worker forecasts and direct testing on physical devices.

## Experiments with human nature

`npm run lab` starts identical worlds under different premises and reports averages. These come from 60 years, four seeds each, on the 256×128 grid.

| Premise | People | Towns | Food work | Farms | Buildings | Routes | Wars | Killed in war | Over water |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Baseline | 513 | 3.8 | 6% | 38 | 97 | 1.0 | 4.5 | 7.5 | 0 |
| No hunger | 661 | 4.0 | 0% | 0 | 77 | 0 | 0.3 | 0.8 | 0 |
| Unlimited food | 625 | 4.0 | 0% | 0 | 76 | 0 | 0 | 0 | 0 |
| Double appetite | 362 | 6.0 | 11% | 62 | 127 | 2.3 | 9.3 | 11 | 0 |
| Flight | 591 | 4.3 | 6% | 46 | 116 | 0.5 | 0.5 | 1.8 | 17 |
| Amphibious | 626 | 4.0 | 6% | 50 | 123 | 2.5 | 0 | 0 | 39 |
| Little need for company | 532 | 8.0 | 3% | 47 | 136 | 3.3 | 0.5 | 1.5 | 0 |
| Strong need for company | 547 | 5.8 | 7% | 44 | 110 | 1.3 | 5.5 | 5.0 | 0 |
| Fed by sunlight | 659 | 4.0 | 1% | 9 | 84 | 0.3 | 0.8 | 2.8 | 0.3 |
| Dependent on water | 339 | 3.3 | 6% | 28 | 79 | 0.3 | 0.5 | 1.3 | 0 |
| Sleepless | 546 | 4.0 | 7% | 40 | 101 | 1.3 | 1.5 | 1.5 | 0 |

Wars counts every declaration in 60 years. Food work is the share of sampled adult days spent farming or gathering in the last quarter of the run. Most premises stayed near the four founding towns. With little need for company people founded twice as many, and with doubled appetites half as many again. Without hunger they opened no routes. Amphibious people settled the seabed. People who need water nearby, or eat twice as much, grew the least. Baseline worlds ended with 513 people, against 574 in 0.4.2, now that walkers go around buildings instead of through them. Premises without gathering, such as no hunger and unlimited food, ended exactly where they did before the gathering fix described in [QA](QA.md#walking).

**War.** Doubled appetites and a strong need for company still had the most wars. Nobody fought under two premises: unlimited food and amphibious life. Of 93 wars across all runs, 39 were over old wrongs, 34 over faith, 14 over food and 6 over wealth. Baseline worlds, which had no wars in 0.4.2, had 18, 15 of them over old wrongs. War is sensitive to small changes in who meets whom.

**Do towns learn, or just drift?** `npm run placebo -- 30` offers six 30-year worlds an institution that does nothing. Towns kept it 3 times in 18, against 4 in 23 in 0.4.2 and once in 16 in 0.4.0. These samples are too small to say whether the rate changed. They kept shorter days 29 times in 31 and progressive taxes 7 in 19, and longer days 0 in 12. Shorter days are clearly learned. Progressive taxes probably are. No other institution was kept often enough to tell apart from chance, so do not read meaning into a single town's other laws.

**How far to trust this.** Four seeds show direction, not precise size. The mix of institutions differed little more between premises than between two seeds of one premise. The clearest gap is among the sleepless, who never lack rest: 6% of their towns had shorter days, against 94% of baseline towns. Differences show up in settlement, war, work and population more reliably than in law. Coefficients are invented, so results describe this model and not real humanity.

### How adaptation works

Every ten days each adult's experience of food, health, rest, shelter, safety, belonging, means and purpose moves toward their present condition. Adults whose worst need is the same form a faction. In open governments the largest faction sets the agenda. Other rulers act on what they lack themselves. A town tries one change at a time for a year. Each adult compares their life with the day it began, with their worst need counting for half. A new institution must win by a clear margin, and a repeal is undone only after clear harm. Towns remember effects by need and discount what neighbors say by how well they understand the language.

### War and hunger

Every ten days each adult in a town within reach of another weighs a war: what they lack and the other town has, contested land, old wrongs and a rift of faith, against the danger, kin and friends on the other side, a peaceful creed and how the last war went. Councils need a majority. A sole ruler needs their own conviction and a quarter of adults. The strongest reason is recorded as the cause. Fighting wounds and kills individuals. When it ends, the losing side hands over 5–35% of its stores and remembers. Trust depends on trade, shared language and grievances, and drifts toward indifference when nothing sustains it.

In a shortage, those who gather food, farm or have savings eat first, and parents feed their children. Towns under common ownership or free meals share equally, which can save everyone or starve everyone together. Hungry bodies slow down. A town remembers its leanest reserves and plants more after a bad season. Households leave towns that remember going hungry. The weights are invented.

### Belief and doctrine

Every adult holds a position between eight pairs of ideas: mercy and severity, sharing and private gain, obedience and freedom, toil and rest, inquiry and mystery, fellowship and solitude, peace and struggle, restraint and celebration. Character sets a starting point and keeps pulling on it.

**Hearing.** A teaching is scored against a vocabulary for each idea. Clear words are heard much as spoken. The vaguer they are, the more a listener fills in from what they lack: the hungry hope to hear of sharing, the exhausted of rest. That table describes minds and is an assumption of the model. It does not say what a society will do, because which needs go unmet depends on the world.

**Congregations.** Faiths begin in towns and gain or lose members by conversation, trust and closeness of belief. Leaders compare the present doctrine with alternatives that please followers, donors or themselves, and shift it when that pays. Written doctrine resists. Rites are repeated when members felt better afterward. When a large enough group stands far enough from its doctrine, it breaks away under a new leader. Followers give the leader coins from their purses. Leaders whose doctrine favors sharing pass part of it to the poorest. No coins appear or vanish.

**Effect on law.** Convictions lean on which institution is proposed and slightly on the vote. Measured experience still decides.

In six 30-year worlds, congregations split, displaced their parents and died out in different orders each time. In two worlds that began with 1,200 people and reached the 2,000-person limit, 40 and 41 faiths shared 16 and 18 towns after 30 years, and the number had been steady since year six. The dissent threshold was set at about twice the usual distance between followers and their doctrine, measured in the first three of those worlds. Followers usually stand about 0.16 from it.

### Presence and the avatar

A presence is seen within nine tiles. Its effect on each witness fades with repetition. The avatar is an ordinary resident who follows your orders between the needs of its body. After **Take control of this body**, it does nothing on its own. It stays where you walked it and tires as anyone does. The player's walking on screen is written into the world as **Step here**, a move of at most eight tiles to an open tile. Nobody witnesses it and the chronicle does not mention it, because it is an ordinary act. Witnesses of a wonder suspect it in proportion to what they saw. They repeat it to friends, who believe them according to trust. When a known avatar dies, some of those who knew lose faith and others hold more tightly.

### What follows death

Death has two separate layers. The first is the universe's rules, which you set. With the afterlife open, every death keeps a soul with its own identity. Realms you open decide where each soul goes. A realm for the faithful takes those whose opinion of you was 30 or more. One for the faithless takes those at −10 or below, and the merciful and the cruel are read from the first conviction. The most particular matching realm wins. When the dead return, a waiting soul is born in a newborn after a year. If it returns remembering, the child gets a memory of the past life, takes three fifths of its convictions and a share of its best skill. When the dead speak, a recent soul sometimes reaches someone who loved them in a dream, or reaches a priest who tells the town.

The second layer is what residents believe. Each person holds three beliefs: that something survives death, that the dead are judged, and that they return. They start from temperament and faith. They change only through experience: a dream, a priest's account, a child who speaks of a past life, and talk with others, which spreads them at the same rate as faith. Children start near their parents' beliefs. Believing that something survives softens grief by up to 45%. Draws in this layer use hashes, so the world's own luck is not consumed. A frozen town receives no souls and no dreams. Its waiting souls stay queued until time resumes.

### Timelines, experiments and investigations

Every act is recorded with the day, the state of luck and the next id at that moment. Compressed frames of the world are kept with fingerprints: all frames for the last two years, then one a year to twenty years, one a decade to two hundred and one a century after that. Going to any date replays from the nearest frame and checks each frame it passes. An act in the past starts a branch. A comparison runs each act and a control under the same rerolled luck, then compares them pair by pair with a sign test. An investigation reruns a period from the frame before it with history's own luck, with rerolled luck, without each act and without all of them. Up to four workers share the runs.

### What you see

Every model is made of cubes. Textures are worked out in the shader from the position on each face, so they add no geometry or downloads, and they fade out before pixels get finer than the screen. Lanterns, clothes, wind, cloud shadows, petals and fireflies are drawn only. Nothing in the simulation reads them. People who have a bed under the town's housing count are not drawn while they sleep. The rest lie on bedrolls.

### Disasters

A disaster is a recipe: one of fifteen shapes (such as rain, storm, whirl, wave, eruption, strike or swarm), what it is made of, a strength, a place and a length. The matter decides whom it hurts, how well a roof keeps it out, and what it does to crops, trees, soil, warmth and buildings. A word the game does not know becomes heavy objects that keep their own name. Reading the words is in `calamity.ts`, and what follows is in `disasters.ts`.

- **Land.** Waves and floods spread from the water over connected low ground, losing depth as they go. A volcano raises a cone anywhere, even at sea. Its lava seeks the lowest neighbor, buries what it covers, cools within weeks and weathers over years into the most fertile soil in the world. Salt and scorched ground also recover. A quake or strike at sea sends a tsunami, and a great hurricane pushes a surge ahead of it.
- **Fire.** A wildfire begins at the nearest real wood. It spreads daily to neighboring trees, more easily where the soil is dry. Embers can cross a gap, and roofs near the flames may catch. It ends when nothing near it will burn.
- **People.** Someone near a danger compares how bad it looks with their own nerve. They run for open ground, take shelter if a roof would help and one is free, or stay. The dead are mourned by those who knew them. Safety falls while danger is near and for a year after. Towns avoid building on scarred ground in proportion to how many living residents remember.
- **Nature.** With natural disasters on, each kind has a yearly rate and strikes only where the land suits it: quakes in mountains and at shallow sea, hurricanes over warm seas, blizzards toward the poles, fires in dry woods. Violent worlds have five times as many. Small planets have fewer.

All chance comes from hashes of the seed, the day and the disaster, never from the world's own luck, so replays and branches stay exact. The strengths and rates are tuned for play and are not predictions. The simulation settles a blow at once. The picture holds the old scene for up to three seconds, so that the wave or fireball is seen to arrive.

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
