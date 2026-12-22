# OMINUBIS

A god sim that runs entirely in the browser. Its purpose is **scientific experimentation with hypothetical civilizations**: what would people become with unlimited food, wings, or a life underwater? It is not a base-building game with god powers on top.

TypeScript (strict), Vite 7, Three.js 0.180. No server and no framework. `docs/PLAN.md` holds the milestones, `docs/Simulation.md` explains how the world works, `docs/QA.md` records what was tested and measured, and `README.md` is the player's guide.

## Rules that shape every change

- **Never script how people respond.** A power changes a circumstance. Individuals feel it, decide and act, and the outcome emerges. If a feature only moves a statistic, it is not finished.
- **Everything hidden should be visible somewhere in the interface**, so a player can investigate why something happened.
- **The simulation is deterministic.** The same world and the same acts must give the same history, bit for bit. Timelines, branches, experiments and investigations all depend on it.
- **Everything visible is a cube.** Add detail with more or better-placed boxes, never spheres, cones or low-poly shapes. Textures come from the shader in `pixels.ts`.
- **Motion is continuous.** People walk at a steady pace on a real clock. They never hop once per day.
- Keep modules small and separate, and explain intent in short plain comments, as the existing code does.

## How it fits together

`model.ts` defines the serializable `World`. `advance(w, days)` in `sim.ts` steps whole days, at midnight, and calls each system in turn: people, towns, markets, culture, politics, migration, society, adaptation, doctrine, presence, afterlife. `w.clock` holds the seconds since midnight, for display only.

| Area | Files |
| --- | --- |
| World and daily step | `model`, `sim`, `world`, `planet`, `biology`, `species` |
| Individuals | `people` (needs, work, paths, birth, death), `life` (bonds, grief, memories), `lineage` |
| Societies | `civ`, `markets`, `culture`, `politics`, `war`, `migration`, `society`, `territory`, `adaptation`, `eras` |
| Belief and presence | `doctrine`, `presence` (manifestations and the mortal avatar), `beyond` (realms, rebirth, voices of the dead) |
| Disasters | `calamity` (words into a recipe of shape, matter and strength), `disasters` (what it does to land and people), `fury` (how it looks, and holding the old scene until the blow lands), `disasterUI` |
| Commands | `phrasing` and `wording` turn loose language into exact commands. `divine` compiles, checks and performs them. `powers` is the catalog, fed by each system's own list. `decree` handles place, people and duration |
| Time and science | `journal` and `timelines` (recorded acts, frames, branches), `annals` (yearly record), `trials`, `experiment`, `inquiry`, `schema`, `storage`, `worker` |
| Drawing | `scene` (cameras, light), `terrain`, `props` (buildings, people), `pixels` (textures, wind, cloud shadows), `sea`, `sky`, `dome`, `motes`, `orbit`, `globeArt`, `flight` |
| Interface | `main` (state, actions, frame loop), `hud`, `panels`, and the `*UI` files. Buttons carry `data-do="action:id"`, handled by `act()` in `main.ts` |

A typed command is previewed with `plan()`, recorded in the journal as an entry stamped with the day, luck and next id, then performed by `enact()`. Acting in the past starts a branch.

## Traps

- `random(w)` consumes the world's luck. Anything only drawn, or any optional rule, must use `hash()` or its own numbers, or every history changes.
- A new act must go through `plan` → `keeper.record` → `enact`, or replays will differ.
- New optional fields on `World` or `Person` are fine. Changing the meaning of a field needs a step in `schema.ts`. `tests/fixtures/worlds-0.4.4.json.gz` checks that old saves still open.
- `remember()` prefixes memories with "Year N · " and keeps only twelve. Match with `includes`, and look soon after the event.
- `w.events` keeps 300 entries, so its length is no sign of a new event.
- Figures are drawn away from their simulated spot, because they run errands on screen. Cull, pick and measure by the drawn position (`props.where(id)`).
- `scripts/standalone.mjs` looks for the exact text `new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })`. Keep it in one place.
- Disasters take all their chance from `draw()` in `disasters.ts`, never from `random(w)`. A new shape needs an entry in `forms`, a case in `act()`, and a picture and a sound in `fury.ts`.
- The preview's estimate arrives a moment after the dialog. In a browser test, wait for the word “Estimate” before reading it.
- A new power domain needs an entry in `powers.ts` (list and `about`), an emblem in `civilizationUI.ts`, and prerequisites in `tests/powers.test.ts`.
- Source files use CRLF. `npm run format` writes LF and marks every file as changed. Use `npx prettier --write --end-of-line crlf src tests`.
- In development builds, `window.scene` exposes the renderer and `window.scene.w` the world, for measuring scripts.

## Checking work

```
npx tsc --noEmit          # types
npm test                  # unit tests, including every power
npm run dev               # then the browser suites below, against GAME_URL
npm run standalone        # one-file build in release/OMINUBIS.html
```

Scripts in `tools/` do all this with less trouble, for Git Bash on Windows: `unit.sh`, `serve.sh`, `browser.sh`, `fmt.sh`, `maps.sh` for whole-world maps, and `visual/` for photo tours, frame times and a random player. They work in a copy outside the repository, so editing never disturbs a run.

Browser suites are `tests/*-browser.mjs`, `browser.mjs`, `standalone.mjs`, `render.mjs` and `storage.ts`. They need `CHROMIUM_PATH` and `GAME_URL`. Run them **one at a time**, because two at once starve the simulation worker and fail for no real reason.

- After changing behaviour, compare 100-year runs on several seeds with the previous commit. Faults such as famine have taken 80 years to appear, and one seed proves nothing, since any change alters the course of history.
- After changing visuals, look at screenshots by day, dusk and night, up close, from afar and on a phone-sized screen.
- The browser tests use a software renderer. Its frame rates are only good for comparing two builds.

## Finishing a change

Update the docs that describe it, record what was tested in `docs/QA.md` with real numbers, and state plainly what was not tested. A release bumps the version in `package.json`, `package-lock.json` (two places) and `src/main.ts` (`edition`, and the label in the menu), and refreshes the "New things to try" text in `panels.ts`.
