# Architecture and roadmap

## Runtime contract

The authoritative state is one serializable World. A tile is one horizontal render unit. Positive z points south. Tile height h is integral, sea level is zero and rendering multiplies elevation by RISE. Tiles are stored in row-major order. A person can move between tile centers. Entity IDs are monotonically assigned within a timeline. Names need not be unique.

The day counter begins at zero. The UI labels that state Year 1, Day 1. Four 30-day seasons make a simulation year. Game-affecting draws use the saved random stream or a deterministic hash. Wall clock time schedules ticks and presentation only. Camera movement does not change the result of a simulated day.

| File | Owner and public interface |
| --- | --- |
| src/model.ts | Config, World, Person, Tile, Village, Building, FoodFlow, Selection and event records. The helpers tile, random, hash and log are shared. |
| src/planet.ts | generatePlanet(w) creates a size × size/2 spherical map. Sample seeded 3D fields at unit directions, choose a latitude-weighted sea level, route water, classify biomes and find founding sites. |
| src/orbit.ts, globeArt.ts | Orbit.enter and Orbit.land switch the same WebGL renderer between a radial globe mesh and local terrain. Face ownership maps clicks back to tile indices. Geometry is rebuilt when elevation changes. Color changes reuse buffers. |
| src/life.ts | beginLife, practice, receiveNews and socialCircle update personal state. A local neighbor index bounds searches. Child and parent IDs remain independent of the bounded contact list. |
| src/species.ts, speciesUI.ts | design checks rank, traits, capacity and landing. createSpecies appends an immutable founder template and gives each founder a separate genome. The same operation runs in the preview branch. |
| src/lineage.ts | details, family and tracked render from living records, dead archives, souls and the save-local tracked ID list. |
| src/world.ts | generate(w) creates deterministic land, water, climate fields and eligible camp locations. Even empty worlds keep a logical home location for later spawning. |
| src/sim.ts | createWorld(config) assembles the state, then calls generate, spawn and found. advance(w, days) accepts whole, nonnegative days and updates state in place. Climate and food growth precede people and village accounting. Temporary laws expire after their final tick. |
| src/people.ts | spawn(w, count, point?) and peopleDay(w) handle work, needs, household ties, death archives and inheritance. Current people are full records. Work targets use local samples and building footprints use a tile index. |
| src/civ.ts | found(w), construct(w, kind, point) and civDay(w) own plot reservation, shared resources, roads, learning, governance and exchange. FoodFlow captures direct changes to storage in a tick. |
| src/biology.ts | The premises of an experiment: appetite, unlimited food, flight, amphibious life, company, sunlight and water, for the whole world or one species. Exposes capability functions (mouths, reserves, movement, passable, reachable, carriers). Work, travel, trade, settlement and prices ask these functions instead of assuming a human who walks and eats. |
| src/adaptation.ts | Each resident's lived experience of eight needs, the factions that share a complaint, one-year trials of institutions, the vote that keeps or drops them, and what neighbors borrow. Contains no rule linking a condition to a response. |
| src/eras.ts | Inventions with prerequisites, inquiry from people with free time, research priorities, building styles and engine output. |
| src/society.ts | Language, art, households, firms, coinage and their powers. Coins only move between purses, firms and treasuries here. |
| src/territory.ts | Claims, contested land, war wounds and border changes, contact routes, renovation, abandonment and ruins. |
| src/war.ts | council() asks each adult whether to fight and returns support, motive and the decision. begin() and learn() record what a war did to the lives of those who fought it. wounds() picks casualties. politics.ts and territory.ts call these. |
| src/politics.ts, markets.ts, culture.ts, migration.ts | Government and treaties, laws and wages, schools and belief, household travel. Each exports its simulation step, its powers and an HTML report. |
| src/decree.ts | Regions, audiences and time limits. zone() changes climate in an area. schedule() records exactly what a timed act changed, so lapse() restores only values nobody has altered since. |
| src/doctrine.ts | Eight convictions, how a listener interprets words, teachings, faiths, leaders, rites, offerings and schisms. Contains no rule linking a condition to a belief beyond what a person hopes to hear. |
| src/presence.ts | The visible presence and the avatar. The avatar is an ordinary Person with an order attached. Recognition is stored per witness. |
| src/architect.ts | Moving, converting and removing buildings, route surveys, roads and bridges. |
| src/divinityUI.ts, radiance.ts | The Faith panel, personal beliefs, avatar controls and the light of a presence. |
| src/edict.ts, powers.ts | The Power contract and the catalog of all domains. The catalog is built on first use because the simulation modules import one another. |
| src/civilizationUI.ts | Powers browser, town reports, personal circumstances and laws of nature. |
| src/divine.ts | plan(w, text, selection) validates and emits a typed operation or an explanation. forecast(w, plan) executes on two detached copies. enact(w, plan) checks tick, revision, target and rank, commits one operation and records witnesses. Extend all three paths with the same operation schema. |
| src/phrasing.ts, wording.ts | Turns loose wording into exact commands, corrects spelling, finds named people and towns, and suggests alternatives. Proposes only. It never bypasses plan or enact. |
| src/creation.ts | Founding towns, disasters, births and deaths at the player's word. |
| src/worker.ts | A skip receives a cloned world and duration. Progress messages report done and total. The final message carries a replacement world. Canceling discards the worker and leaves the starting state intact. |
| src/storage.ts | IndexedDB schema 1 keeps a lightweight catalog and full snapshots together in one transaction. save, load, list and remove are asynchronous. A future schema requires explicit migration and replay fixtures. |
| src/scene.ts, terrain.ts, sea.ts, sky.ts, props.ts | Read-only Three.js presentation, picking, camera, chunk caches, instances and weather. Increment terrainVersion when changing tree cover or elevation, structuresVersion when changing roads or construction. |
| src/main.ts, panels.ts, hud.ts, ui.ts, style.css | Session loop, interaction routing and view functions. A modal suspends play. Inspectors stay live. Manual saves and automatic rewind points are separate. |
| src/sound.ts | Synthesized audio is opt-in and uses a separate random source. Event cues do not feed back into simulation state. |

The iteration order is part of deterministic behavior. The model, simulation, people and settlement modules are independent of the DOM and reused by the skip worker and Node tests. A small module cycle between the scheduler and local temperature consumers is safe while initialization occurs inside functions. Keep regional climate caches derived from the current world. Further simulation expansion should separate climate and command policy from the scheduler. Renderer caches, timers and camera poses stay outside persisted state.

## Development sequence

### 1. Genesis · delivered

Seeded island worlds, empty or established starts, survival, family formation, agriculture, construction, inspection, commands with previews, time controls and local saves are integrated. Selected foundations for later milestones are in use, including progressive unlocks, genetic multipliers, stored souls and timeline comparison. The evidence is in [QA](QA.md).

### 2. Life · playable in 0.2

- Planets use wrapped longitudes and a bounded north–south grid. Distant towns remain live between visits. Gameplay state is independent of visibility. Remote weather regions update on staggered schedules. Local terrain and props stream around the camera.
- Species design, physical adaptations, heritable gene means, skill learning, directed social contacts, family decisions, grief, care and personal memories are integrated. The family browser and tracking list work across saves, branches and worker time skips.
- The current scaling strategy uses regional updates, spatial bins, bounded sampling and individual records up to 2,000 living people. Household aggregation needs identity and replay tests before any cap increase.
- Further Life work includes sensory traits, anatomy, household movement, wider kinship rules and richer social conduct. Existing islands preserve legacy personal behavior.

### 3. Civilization · delivered in 0.3

OMINUBIS exists to run experiments on hypothetical civilizations. This milestone therefore separates what bodies need and can do from how societies respond.

- **Premises are data.** Appetite, food supply, flight and amphibious life can be set for a world, a species or mid-game. To add another premise, extend Nature in biology.ts and answer it through a capability function.
- **Responses are learned.** Residents judge institutions by changes in their own lives. Towns remember results and borrow from neighbors they understand. Institutions are entries in a practices table, so new ones need no change to the learning code.
- **Expansion and land.** Settlement founding, supplied migration, travel times, claims, contested land, routes, renovation by era, abandonment, ruins and rebuilding.
- **Economy.** Households pool savings and inherit, residents found firms that hire and can fail, towns strike coins with exchange costs, and laws tax and redistribute.
- **Society.** Languages that drift and borrow, art by named residents, schools, factions, succession, elections, revolt, alliances, war with individual wounds, and exhaustion into truce.
- **Knowledge.** Prerequisites, priorities, diffusion, loss and five building styles from timber to electric.
- **Powers.** All 138 catalog powers that previously could not be reached now work from the command line and the Powers panel, with forecasts. Thirty more cover the new systems.

Known gaps to consider before or during later milestones:

- Institutions still converge. Version 0.4 added nine practices with costs that depend on circumstances, yet shorter days, common savings and schools remain the usual result. In the placebo check only shorter days, and probably progressive taxes, were kept clearly more often than an institution that does nothing (4 in 23). Differences between premises are clearer in settlement, war, work and population than in law.
- Wars start without divine help since 0.4.2, but not under every premise. In 0.4.3, four baseline worlds had 18 in 60 years, most over old wrongs, and none began under unlimited food or amphibious life.

### 4. Divinity · delivered in 0.4

- **Decrees.** Commands accept regions, towns, species and durations. Forecasts, confirmation and checks cover all of them.
- **Doctrine.** Teachings persist and are understood differently by different listeners. They spread by conversation. Leaders reinterpret doctrine for followers, donors and their own convictions. Writing it down slows this. Rites are chosen by results. Dissent divides congregations.
- **Presence and avatar.** A manifestation is witnessed only nearby. The avatar uses the same body, movement, relationships and mortality as any resident, and each person decides for themselves who it is.
- **Architect.** Buildings can be moved, converted, restyled, restored and removed. Roads and bridges are surveyed against cliffs, buildings and open water.
- **Foundations finished first.** Seabed towns, three more bodily needs and nine more institutions.

Left out or still limited:

- The optional language interpreter needs a server, and OMINUBIS runs entirely in the browser. The local parser remains the only interpreter.
- Words are read by matching a vocabulary to eight convictions. Irony, metaphor and languages other than English are not understood.
- Bridges cross water but do not span valleys.
- Faiths have no buildings, clergy or budgets of their own beyond a leader and offerings.

Version 0.4.1 added everyday wording for commands, suggestions while typing, and nine powers for founding towns, disasters, births and deaths. The word lists live in `src/wording.ts` as data. `src/phrasing.ts` only proposes exact commands, which are then compiled, checked and previewed like typed ones.

Version 0.4.2 closed gaps left in earlier milestones. Adults now weigh whether to go to war, and towns remember what the last war cost. Towns prepare for hunger after living through it. Rations are uneven in a shortage, and groups leave towns that keep going hungry. Oxygen can differ by region, and founders can be added to a species that already exists.

Version 0.4.4 puts time on a real clock. At the slowest speed one game second passes each real second, and the faster speeds run a minute, an hour, a day or a week each second. The simulation still steps once a day, at midnight. Between steps each figure walks the day's route at an even pace and runs errands near it at walking speed, sleeps at night, and day and night follow the clock. The interface was redrawn again as a night instrument, with engraved hairlines, starlight accents and a day dial, after the paper look was found dull.

Version 0.4.3 gives people real pathfinding. They walk around buildings, cliffs and open water, prefer roads and bridges, and walk out of lots that were built around them. The interface was redrawn in ink on paper with one lapis accent, line icons in place of the painted tool pictures, and Instrument Sans and Instrument Serif in place of Inter and Cinzel. Element ids and actions are unchanged.

### 5. Eternity

- Build a persistent event journal with hashed snapshots, arbitrary-date replay, branching lineage, pruning and independently accelerated comparison experiments. Add historical investigations that report observed inputs and competing explanations.
- Extend soul retention to optional player-defined realms, judgment, communication and reincarnation. Preserve the distinction between the actual universe rules and residents' beliefs about death.
- Test restoration over schema changes, intervention expiry, local stasis, soul identity and many independently evolving branches.

Progress so far:

- The journal is done. Timelines record every act and keep fingerprinted, compressed frames. History replays to any year, and an act in the past starts a branch. Divergence and pruning are handled, and the timeline tree is shown on the Worlds page. Saves carry a schema number and older saves are upgraded. A 0.4.4 fixture checks restoration and intervention expiry.
- At the player's request, the avatar can be steered directly in first person or over the shoulder. Rounded models were tried in 0.5.0 and rejected. The world stays made of cubes.
- The experiment and investigation panels are done. They are under History: **Compare possible acts** and **Ask why something changed**. Runs are shared across up to four workers, and any history can be kept as a branch.
- Realms, judgment, reincarnation and the voices of the dead are done, under the Beyond powers and **Faith → Death: rules and beliefs**. The true rules are kept apart from residents' beliefs, which change only through dreams, priests, children who remember and talk. Tests cover realms, soul identity across rebirths and replay, dreams, and local stasis.

Version 0.5.0 completes this milestone. Version 0.5.1 returns to the cube models and stops the shoulder camera from passing through roofs, trees and hills.

Version 0.5.2 improves the look in ten rounds while keeping every model a cube. Faces wear square pixels, turf hangs over soil, and corners are shaded. Grass, flowers, reeds, mushrooms, cacti, birches and blossom trees grow where the climate allows. Lanterns and doorways light the streets at night, and people with a bed go indoors to sleep. Trades have their own clothes. Clouds drop moving shadows, dusk turns golden, and towns glow on the dark side of the globe.

Version 0.5.3 comes from a long playtest before Milestone 6. Landing on a town no longer freezes, scrolling works over town labels, and the view buttons stay beside an open panel. People keep out of one another's way and use the whole town. Blossom waits for spring, the opening morning is clearer, and seabeds fade into deep water.

Version 0.5.4 rebuilds world generation. Coasts and hills are smooth instead of ragged, rivers wind down through valleys instead of cutting straight trenches, and no town has water running through it. Mountains have clean snow lines. A new world opens facing its first town, lit by the hour on the clock. The same seed now makes a different world. Saved worlds and timelines keep the land they were made with.

Version 0.6.0 adds disasters, asked for before Milestone 6. Any disaster that can be named can be sent anywhere, and nature brings its own where the land makes them likely. People respond by their own judgment. It also opens previews at once and fills in the estimate a moment later.

### 6. The Living Universe

- Use spatially partitioned regions and population cohorts, preserving observed individuals and households across transitions. Move routine ticks and preview workloads to workers with incremental state transfer. Benchmark each scale before expanding.
- Improve globe-to-surface projection continuity. Add atmospheric transport, political borders, population density and trade overlays to the planet view. Keep the scope to one world.
- Extend the soundscape with local work, ceremony, market, conversation and industrial sources. Improve animation, mobile navigation, accessibility and adaptive settings. Add optional, nonbinding challenges and experiment notebooks.
- Require measured frame times on discrete and integrated desktop GPUs and real phones, bounded history growth, memory profiling, long-run simulations and touch playtests before release.
