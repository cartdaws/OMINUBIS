# World simulation and measurements

## Reproduction and timing

Run `npm test` for logic tests and `npm run test:storage` for an isolated browser run. The latter uses the system Chromium at `/usr/bin/chromium` or the executable in `CHROMIUM_PATH`. It exercises call-time snapshot capture, reload, branching, overwriting, deletion, and four years of dedicated worker play after a reload. It compares the entire resulting world with a fresh uninterrupted run. The test serves the actual bundled code from memory in a separate browser profile.

`createWorld(config)` seeds the random stream and generates geography, inhabitants, settlement assets and baseline history. The RNG state, active temporary laws, current weather, and IDs travel with the snapshot. Replaying the same operations requires the same game version and tick boundaries. Simulation time advances by integer days, independent of rendering. One year has 120 days. `advance(world, days)` mutates its argument in place. The order of a day is

1. Increment day, apply weather and update soil, vegetation and fire.
2. Process individual work, meals, health, age, social decisions, deaths and births.
3. Update farms, markets, learning, politics, construction and trade.
4. Expire laws ending that day. A ten-day intervention affects ten complete ticks.
5. Every five days, sample population, total stored village food and mean faith.

The history retains its last 720 samples and the chronicle its latest 300 events. Snapshots in IndexedDB are local to the current browser profile and origin. Each write stores a structured clone and a small catalog entry in one transaction. A schema version check rejects incompatible versions. Removing site data deletes local histories. The skip worker runs the same scheduler on a clone and sends progress about every 150 ms. Only the final message carries a changed world. Cancellation by worker termination leaves the source snapshot untouched.

## How the environment works

These are gameplay approximations. Coefficients and thresholds are tuned for short game years. No real-world prediction is implied.

- **Root-zone water.** [FAO Irrigation and Drainage Paper 56, chapter 8](https://www.fao.org/4/x0490e/x0490e0e.htm) describes a water balance and increasing plant stress as soil dries. Here each cell holds 0–1 soil water. Wet days and adjacent rivers replenish it. Water is lost faster on warmer days and when the soil is wet. Excess drains away. Temperature and moisture limit local forage production, uneaten food spoils under severe stress, and dry farms yield less. Wells and irrigation partially offset crop stress. Neither aquifers nor river discharge are depleted.
- **Weather.** A single seasonal band applies to the whole map. Temperature varies sinusoidally by ±9 °C and drops 0.9 °C per tile elevation above the first land tier. Each day has a 69% chance of a fresh wet/dry draw. A baseline draw has an 18% chance of rain. Doubling rainfall doubles that probability. Zero rainfall always dries the weather. There is no atmospheric circulation model.
- **Fire.** The [US National Park Service](https://www.nps.gov/articles/wildland-fire-behavior.htm) describes the effects of heat, moisture and contiguous fuels. [OSHA](https://www.osha.gov/etools/shipyard/ship-repair/confined-spaces/oxygen-deficient) identifies oxygen enrichment as a fire risk. In the game heat and oxygen influence ignition, soil water acts as a proxy for fuel moisture, and a bounded neighbor search burns adjacent dry woodland. A fire consumes local trees and forage, reducing the timber available for settlement work. The spread radius and oxygen response are stylized. Smoke, wind-borne embers and fire damage to structures are outside this model.

## Performance

Run `npm run bench` for generation and simulation measurements. The table records one run under Node v24.22.3 on a shared AMD EPYC 9V74 cloud VM. Timings include garbage collection and may reflect concurrent work on this host. Other hardware and seeds will vary. The script first warms up with a default year. Each row then starts fresh with seed Elysium, wild starts for 0 and 2, village starts otherwise. State size is the byte length of a V8 serialization at the end of the run. Total browser memory also includes live objects, rendering, copies and caches.

| Side in tiles | Start | Years | Generate ms | Advance ms | ms/day | End | Births | Deaths | Buildings | Final KiB |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|64|0|1|12.2|9|0.073|0|0|0|0|386|
|64|2|1|3.8|22|0.186|3|1|0|2|389|
|64|48|1|8.9|33|0.277|49|1|0|22|417|
|64|500|1|41.8|187|1.56|504|4|0|96|666|
|64|1000|1|78.2|219|1.822|1007|7|0|96|917|
|64|2000|1|44.6|370|3.087|514|0|1486|96|742|
|96|2000|1|110.9|415|3.458|2000|0|0|253|1895|
|64|2|100|4.4|1030|0.086|0|5|7|4|431|
|64|48|100|7.5|4587|0.382|374|421|95|33|735|

Two founders established a settlement during their first year. Their descendants lacked unrelated partners and the family eventually died out. Introducing newcomers can help. The default settlement sustained multiple generations. At 2,000 on the smaller map, building plots and forage became scarce and famine followed. Try the 96×96 map for that start. These examples show outcomes of particular configurations. Long-term viability depends on local resources, weather, available land and human choices.

The current limit is 2,000 living people. The engine updates each person and land tile daily. It does not model a million inhabitants, and large skips can be slow. Initial performance budgets for normal speed are under 8 ms per simulation day on desktop and 15 ms on mobile. Real device validation, long-run heap profiling, and higher population scaling remain future work. The next steps are indexing resources spatially, splitting the map into active regions, and comparing lower-frequency household and cohort updates with full individual runs. Family records and persistent souls can accumulate beyond the living population cap.

## Biology and social systems

The following sources inform qualitative relationships. They do not validate the game coefficients. Physiology, collective behavior and institutional choices are compressed into a small number of rules.

- [NHGRI on polygenic traits](https://www.genome.gov/genetics-glossary/Polygenic-Trait) describes characteristics with contributions from multiple genes. Offspring inherit a parental midpoint with bounded random variation in five quantitative traits. There are no loci, chromosomes or molecular mechanisms. Metabolism affects food demand and strength affects movement and work.
- [WHO on malnutrition](https://www.who.int/news-room/fact-sheets/detail/malnutrition) describes the health implications of inadequate nutrition. Hunger raises health loss and the chance of illness. [NHLBI on sleep deficiency](https://www.nhlbi.nih.gov/health/sleep-deprivation/health-effects) discusses impaired functioning. Here a person with low energy rests instead of working. Illness and fatigue are simple state transitions. There is no clinical model or contagion network.
- [Smithsonian Human Origins](https://humanorigins.si.edu/human-characteristics/humans-change-world) discusses farming, herding and the development of settlements. Local stocks, weather, illness and buildings alter research chances. The system can discover irrigation under drought pressure, but it cannot currently lose knowledge.
- [Federal Reserve Education on supply](https://www.stlouisfed.org/education/economic-lowdown-podcast-series/episode-7-supply) provides economic background. Food price adjusts gradually to stored rations per resident. Inter-settlement exchange must cover distance, relief and water costs. The economy lacks a market-clearing auction and private balance sheets.
- [Elinor Ostrom's work on the commons](https://www.nobelprize.org/prizes/economic-sciences/2009/ostrom/facts/) motivates attention to local resource governance. The game gives settlements shared stores and accounts for ration, labor and stability feedback. Elections, popular reactions and changes in rites are speculative gameplay models. A person can respond differently to a single event according to temperament and prior opinion. None of these response probabilities are survey estimates.

Divine stasis, immortality, sleep removal and the afterlife are fictional overrides. Stored souls are snapshots of deceased residents. Thoughts and memories describe program state and imply no consciousness.
