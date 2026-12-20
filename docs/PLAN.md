# Architecture and roadmap

## Runtime contract

The authoritative state is one serializable World. A tile is one horizontal render unit. Positive z points south. Tile height h is integral, sea level is zero and rendering multiplies elevation by RISE. Tiles are stored in row-major order. A person can move between tile centers. Entity IDs are monotonically assigned within a timeline. Names need not be unique.

The day counter begins at zero. The UI labels that state Year 1, Day 1. Four 30-day seasons make a simulation year. Game-affecting draws use the saved random stream or a deterministic hash. Wall clock time schedules ticks and presentation only. Camera movement does not change the result of a simulated day.

| File | Owner and public interface |
| --- | --- |
| src/model.ts | Config, World, Person, Tile, Village, Building, FoodFlow, Selection and event records. The helpers tile, random, hash and log are shared. |
| src/world.ts | generate(w) creates deterministic land, water, climate fields and eligible camp locations. Even empty worlds keep a logical home location for later spawning. |
| src/sim.ts | createWorld(config) assembles the state, then calls generate, spawn and found. advance(w, days) accepts whole, nonnegative days and updates state in place. Climate and food growth precede people and village accounting. Temporary laws expire after their final tick. |
| src/people.ts | spawn(w, count, point?) and peopleDay(w) handle work, needs, household ties, death archives and inheritance. Current people are full records. Work targets use local samples and building footprints use a tile index. |
| src/civ.ts | found(w), construct(w, kind, point) and civDay(w) own plot reservation, shared resources, roads, learning, governance and exchange. FoodFlow captures direct changes to storage in a tick. |
| src/divine.ts | plan(w, text, selection) validates and emits a typed operation or an explanation. forecast(w, plan) executes on two structured clones. enact(w, plan) checks tick, revision, target and rank, commits one operation and records witnesses. Extend all three paths with the same operation schema. |
| src/worker.ts | A skip receives a cloned world and duration. Progress messages report done and total. The final message carries a replacement world. Canceling discards the worker and leaves the starting state intact. |
| src/storage.ts | IndexedDB schema 1 keeps a lightweight catalog and full snapshots together in one transaction. save, load, list and remove are asynchronous. A future schema requires explicit migration and replay fixtures. |
| src/scene.ts, terrain.ts, sea.ts, sky.ts, props.ts | Read-only Three.js presentation, picking, camera, chunk caches, instances and weather. Increment terrainVersion when changing tree cover or elevation, structuresVersion when changing roads or construction. |
| src/main.ts, panels.ts, hud.ts, ui.ts, style.css | Session loop, interaction routing and view functions. A modal suspends play. Inspectors stay live. Manual saves and automatic rewind points are separate. |
| src/sound.ts | Synthesized audio is opt-in and uses a separate random source. Event cues do not feed back into simulation state. |

The iteration order is part of deterministic behavior. The model, simulation, people and settlement modules are independent of the DOM and reused by the skip worker and Node tests. A small module cycle between the scheduler and local temperature consumers is safe while initialization occurs inside functions. Extract climate calculations into their own module before adding regional weather. Renderer caches, timers and camera poses stay outside persisted state.

## Development sequence

### 1. Genesis · playable

Seeded island worlds, empty or established starts, survival, family formation, agriculture, construction, inspection, commands with previews, time controls and local saves are integrated. Selected foundations for later milestones are in use, including progressive unlocks, genetic multipliers, stored souls and timeline comparison. The evidence is in [QA](QA.md).

### 2. Life · next

- Profile resource seeking, genetics and kinship separately. Introduce a household index, a persistent ancestry graph with relationship queries and an identifier-preserving transition between detailed and aggregated households.
- Add a species registry with editable appearance, sensory, environmental, energy and reproductive tradeoffs. Extend agents with durable social ties, ambitions, skills, preferences, grief, help and wrongdoing. Preserve earlier saves via migration.
- Improve food security by letting households leave exhausted regions and carry supplies to connected settlements. Validate migration, age distributions and kinship over many seeds. Maintain specific cases where extinction is possible.
- Require resource reconciliation, stable identity across detail changes, deterministic replay and comparisons against the individual model before raising the cap.

### 3. Civilization

- Model new settlement formation, travel times, contested land, visible trade routes, households with separate wealth, businesses, currencies, taxation and inequality. Connect land suitability and labor to construction, renovation, abandonment and ruins.
- Add local languages, art, schools, factions, succession, law, revolt, diplomacy, alliances, conflict and negotiated peace. Let institutions mediate belief and resources.
- Replace the limited discovery set with interdependent knowledge, research priorities, transmission, knowledge loss and multiple architectural eras through industry and beyond. Test cooperative and adversarial outcomes under identical resource pressure.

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
- Add a planet-wide view with continents, inland waters, variable ecosystems, atmospheric transport, borders and regional overlays. Keep the scope to one world. Use streaming terrain and progressive asset loading across zoom levels.
- Extend the soundscape with local work, ceremony, market, conversation and industrial sources. Improve animation, mobile navigation, accessibility and adaptive settings. Add optional, nonbinding challenges and experiment notebooks.
- Require measured frame times on discrete and integrated desktop GPUs and real phones, bounded history growth, memory profiling, long-run simulations and touch playtests before release.
