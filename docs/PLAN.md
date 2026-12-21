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
| src/biology.ts | The premises of an experiment: appetite, unlimited food, flight and amphibious life, for the whole world or one species. Exposes capability functions (mouths, reserves, movement, passable, reachable, carriers). Work, travel, trade, settlement and prices ask these functions instead of assuming a human who walks and eats. |
| src/adaptation.ts | Each resident's lived experience of eight needs, the factions that share a complaint, one-year trials of institutions, the vote that keeps or drops them, and what neighbors borrow. Contains no rule linking a condition to a response. |
| src/eras.ts | Inventions with prerequisites, inquiry from people with free time, research priorities, building styles and engine output. |
| src/society.ts | Language, art, households, firms, coinage and their powers. Coins only move between purses, firms and treasuries here. |
| src/territory.ts | Claims, contested land, war wounds and border changes, contact routes, renovation, abandonment and ruins. |
| src/politics.ts, markets.ts, culture.ts, migration.ts | Government and treaties, laws and wages, schools and belief, household travel. Each exports its simulation step, its powers and an HTML report. |
| src/edict.ts, powers.ts | The Power contract and the catalog of all domains. The catalog is built on first use because the simulation modules import one another. |
| src/civilizationUI.ts | Powers browser, town reports, personal circumstances and laws of nature. |
| src/divine.ts | plan(w, text, selection) validates and emits a typed operation or an explanation. forecast(w, plan) executes on two detached copies. enact(w, plan) checks tick, revision, target and rank, commits one operation and records witnesses. Extend all three paths with the same operation schema. |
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
- Further Life work includes sensory traits, anatomy, introducing additional founder groups into existing species, household movement, wider kinship rules and richer social conduct. Existing islands preserve legacy personal behavior.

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

- Amphibious people travel through and forage the sea, but every building still stands on land. Underwater cities need seabed plots, construction and rendering.
- Institutions converge. Progressive taxes, shorter days and schools were kept under every premise tested. A wider set of practices, and costs that depend on the premise, would make outcomes more distinct.
- Wars rarely start without divine help, because stores are usually ample.
- Other bodily needs, such as light, water, warmth or company, need their own capability functions.

### 4. Divinity

- Expand operation schemas to regions, durations and species. Add a server-only optional language interpreter that can propose validated operations. Keep confirmation, scope checks and the local parser.
- Build persistent teachings, ritual, competing interpretations and institutions. Prophets need influence networks, ambiguity and incentives to reinterpret a teaching.
- Add a visible divine presence and a controllable avatar. Model recognition, anonymity and mortal embodiment with the same physical needs, movement and relationship records as residents. Distinguish a physical appearance from the existing revelation command.
- Extend the architect beyond placing completed designs to editing structures and infrastructure with collision and route validation.

### 5. Eternity

- Build a persistent event journal with hashed snapshots, arbitrary-date replay, branching lineage, pruning and independently accelerated comparison experiments. Add historical investigations that report observed inputs and competing explanations.
- Extend soul retention to optional player-defined realms, judgment, communication and reincarnation. Preserve the distinction between the actual universe rules and residents' beliefs about death.
- Test restoration over schema changes, intervention expiry, local stasis, soul identity and many independently evolving branches.

### 6. The Living Universe

- Use spatially partitioned regions and population cohorts, preserving observed individuals and households across transitions. Move routine ticks and preview workloads to workers with incremental state transfer. Benchmark each scale before expanding.
- Improve globe-to-surface projection continuity. Add atmospheric transport, political borders, population density and trade overlays to the planet view. Keep the scope to one world.
- Extend the soundscape with local work, ceremony, market, conversation and industrial sources. Improve animation, mobile navigation, accessibility and adaptive settings. Add optional, nonbinding challenges and experiment notebooks.
- Require measured frame times on discrete and integrated desktop GPUs and real phones, bounded history growth, memory profiling, long-run simulations and touch playtests before release.
