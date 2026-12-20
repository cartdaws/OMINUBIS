# Shared architecture and milestones
Genesis ships first. TypeScript, Vite, Three.js. All simulation mutations are synchronous on plain World data in src/model.ts, independent of render frames. Pass World as w, import interfaces from ./model. Increment terrainVersion for edits to elevation or forests (batch!), structuresVersion for building/road changes. tile(w,point) rounds coordinates. Use random(w) in ticks, no Date/Math.random. Events newest first. No DOM in game logic. IDs start at 1.
- src/world.ts generate(w:World):void sets tiles and initial villages including at least one camp at center on buildable flat land, even if empty. Scene contract separate.
- src/people.ts spawn(w:World,count:number,point?:Point):void, peopleDay(w:World):void. Includes newborns, foraging, human deaths/archive. 
- src/civ.ts found(w:World):void fills initial village stocks & buildings for established start after spawning, civDay(w:World):void, construct(w:World,kind:Building['kind'],point:Point):Building|undefined.
- src/sim.ts createWorld(config:Config):World initializes fields, generate, spawn, found. advance(w:World,days:number):void loops increment day, expire rules, climate, peopleDay, civDay, history. src/storage.ts IndexedDB.
- src/divine.ts plan(w:World,input:string,target:Selection):Plan, enact(w:World,plan:Plan):void, forecast(w:World,plan:Plan):... Plan is serializable. 
- Three.js scene + instanced miniature assets read state. UI owns scheduling, selection, timeline interactions and audio.
## Roadmap
1. Genesis integrates seeded terrain, camera, survival, settlement, intervention previews and saves.
2. Life expands social networks, family records, species traits, inheritance and demographic fidelity.
3. Civilization adds differentiated cultures, industry, trade networks, conflict and political transitions.
4. Divinity expands language, religious institutions, genetic interventions, manifestations and physical embodiment.
5. Eternity adds persistent alternate histories, replay, metaphysical rules and parallel experiments.
6. The Living Universe targets measured scale with hierarchical cohorts, workers, chunk streaming, mobile profiles, spatial audio and long-run QA.
