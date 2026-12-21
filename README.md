# OMINUBIS · Life 0.2

*Every decision creates a different history.*

[![Aetheria from orbit](screenshots/planet.jpg)](screenshots/planet.jpg)

**Aetheria** is a seeded planet with four founding communities on separate landmasses. Watch it evolve, descend to a village and follow a family through generations. Time runs until you pause or open a dialog. Every person and building you inspect belongs to the same world you see from orbit.

## Play

Use a current desktop browser with WebGL 2, hardware acceleration and local storage enabled. Touch controls are also available. The single-file build, **OMINUBIS.html**, contains the fonts, renderer, game and worker. If local file access is restricted, use the hosted game or the static server below. Browser save data is tied to the origin and browser profile.

### Play from the ZIP

Extract the full archive. Open a terminal in the extracted OMINUBIS directory. With Python 3.9 or later, run `python3 play.py` on macOS or Linux, or `py play.py` on Windows. It serves only the dist directory on this computer and opens [the game](http://127.0.0.1:3000/). Keep the terminal open. Press Ctrl+C when done. Choose the same address and port each time to keep your saves visible.

Alternatively, open `release/OMINUBIS.html` in a browser that permits local HTML, WebGL and workers. The managed test browser restricts file URLs.

### Serve the included build manually

Extract the combined archive. From the extracted project directory, run

```sh
python3 -m http.server 3000 --bind 127.0.0.1 --directory dist
```

Open [the loopback address on port 3000](http://127.0.0.1:3000/). Keep the command running while playing. Opening dist/index.html directly will omit the HTTP origin needed for its modules.

### Build from source

Use Node.js 24 and npm. All required packages are pinned by the lockfile.

```sh
npm ci
npm run dev
```

Open the URL Vite prints. To regenerate the production files and the standalone HTML, run

```sh
npm run build
npm run standalone
npm run preview -- --host 127.0.0.1 --port 3000 --strictPort
```

## First experiments

### Explore a whole planet

Drag to rotate. Tap a village label to land, or choose a tile and select **Explore surface**. Tap the globe icon or press **G** to go back. The **World** panel lists settlements even on the far side. To establish an outpost, select remote land, use **Spawn two humans**, review the location and local conditions, and confirm. Give the new settlement provisions if needed.

### Create and follow a lineage

1. Select a landing area or leave the first settlement as the default. Open **People → Species** or type **Create a new species**. Set appearance, body traits, founder count and inherited gene means. Watch estimated adult ration needs change as you adjust speed, sleep, stature and temperature adaptation.
2. Choose **Preview creation** to compare two simulated futures. Confirm to meet a founder. Use **Genes** to inspect their actual values, which may differ from your founder means.
3. Choose **Track**. Return through **People → Tracked lives** and select **Family tree**. Choose relatives to navigate between generations and select the gold card to inspect someone. Tracking is stored with that timeline. Search also accepts species names.
4. A species needs an unrelated pair of its own kind to reproduce. This build can introduce each new species once. Choose several founders for a longer experiment. All species share human developmental stages.


### Watch a family found a settlement

1. Click **Aetheria** in the upper left, choose **New world**, then **Empty**. Enter the seed **Elysium** and keep the other defaults. Choose **Create world**.
2. Pause with **Space**. Type **Spawn two humans**, review the forecast, then choose **Confirm**. The **First pair** creation preset is another way to start, with a small reserve of provisions.
3. Press **3** for 25× speed, or tap the date to advance a year. Check **History** for partnerships, discoveries, construction and births. Click an event or use **People** to follow one resident.
4. As the children grow up, introduce unrelated people. Siblings, half siblings and parents cannot become partners in this model. Without newcomers the lineage can end.

### Compare two histories

1. Pause a world and save it under **Worlds & timelines** by clicking its name. Give the save a distinctive label such as *Before drought*.
2. Tap the date, advance one year, then save *Control*. Reload *Before drought*.
3. Enter **Stop rainfall for one year** and confirm. Advance one year. Click the history icon beside *Control* in the save list to compare outcomes. Select the settlement name to examine foraging, harvest, consumption, spoilage, trade and the effect of water on crops.
4. For a different experiment, give the settlement food, raise oxygen or change lifespan. Rainfall changes wet-day probability. The oxygen rule affects fire and survival. Freezing a village leaves its surrounding weather running.

## Controls

| Action | Input |
| --- | --- |
| Planet view | G toggles the globe. Drag to turn, scroll or pinch to zoom, double-click to land. |
| Surface camera | Drag, right-drag, wheel. On touch, drag or use a two-finger pinch and rotation. Q/E rotate and +/− zoom. |
| Recenter | Compass at lower right |
| Inspect or target | Click land, buildings, people or village labels. Use People to search by name, species, occupation or temperament. |
| Follow a resident | Select a person and choose Follow. Drag to stop following. |
| Issue a command | Press / or use the bottom text field. Powers lists examples. Edit, confirm or cancel each preview. |
| Pause or change speed | Space toggles pause. 1, 2 and 3 select normal, 5× and 25×. Tap the date for skips and rewind. |
| Close a panel and clear focus | Esc closes the panel. A second Esc clears the selection. |
| Maps and statistics | Layers shows wild food, moisture and fertility. World includes trend charts and settlement navigation. |
| Settings | Gear for rendering quality, day/night lighting, names and sound. Audio is opt-in. |
| Preserve a branch | Click the world name, enter a label and save. Each manual save creates a new IndexedDB entry. |

The last selected target stays active when a panel closes. With no selection, local actions aim near the center of the view. An empty planet in orbit defaults to its founding site. The species editor uses the first settlement as its default orbital target. A command can also name a unique resident or town, or specify a tile, such as **Create a mountain at 22, 18**. For a message, select a resident and try **Tell this person: Share your harvest**. A teaching changes memories and opinions. The text does not force an action.

## What is modeled

- Spherical planets with 256×128, 384×192 or 512×256 grids, continental terrain, seven land biomes, forests, rivers, soil water, forage, seasonal temperature, oxygen, drought and wildfire risk. Rivers act as water sources. Mountains and water affect trade costs.
- Up to 2,000 living people with identity, relationships, inherited quantitative traits, activities, health, hunger, energy, opinions and memories. Fertility, lifespan, metabolism, strength and resistance can be edited. Skills, personal preferences and directed friendships affect behavior. Residents can teach, care for one another, grieve and disagree.
- Shared settlement stores, food prices, labor, construction, roads, markets, eight building types, seven contextual discoveries, leadership changes, belief shifts and inter-settlement trade. Larger starting populations can produce multiple settlements if the map has suitable land.
- Unlimited powers or progression through one and five births. Examples include prophecy, revelation, private teachings, afterlife retention, immortality, local stasis, architecture, provisioning, terrain and climate.
- Forecasts simulate 30 days with and without the command, or seven days above 600 people. Only rain, temperature and oxygen accept timed overrides. Unsupported commands give an explanation. No AI service, account or API key is needed.
- Chunked geometry, instanced miniatures, adaptive detail, weather, optional day/night lighting and a synthesized soundscape. An accelerated skip uses a worker and can be canceled. One year is 120 simulation days.

## Current boundaries

- The world has finite resolution. Orbital relief and the local isometric grid use different projections, with a visible transition. Distances and body sizes are stylized. The surface wraps east and west and stops at the polar rows. The largest grid has 131,072 cells. There is no historical era generator, arbitrary anatomy, first-person incarnation, deep political diplomacy or modern industrial simulation. The eight building designs are procedural variants with fixed functions.
- People are software agents. Opinions and thoughts are generated from rules. Disease is a health risk without a transmission network. Income, religion, technology and genetics are simplified. The afterlife retains records of future deaths without judgment or reincarnation. The optional 80-second lighting cycle is visual.
- Live ticks and forecasts use the main thread. The simulation tracks all living residents individually. Population capacity and sustainable population differ. Even on a large planet, a settlement with too little farmland can starve. Individual simulation is capped at 2,000 living people. There is no household or million-person cohort simulation.
- Save manually before leaving. Reloading starts Aetheria again, with saved branches available from the world name menu. Creating or loading a world replaces a rotating previous-world backup. Rewind saves the current branch before restoring a recent in-memory checkpoint. The maximum is 10 checkpoints, reduced to 5 in larger worlds. A skip checkpoints its starting point. Legacy Genesis island saves retain their original geography and simpler behavior. New planets use the full Life model. There is no arbitrary-day rewind or cloud sync.
- Stored history is bounded to 300 events, 720 trend samples and 12 memories per person. Graphs display the latest 180 samples. Family and afterlife archives can still grow in long runs.
- The game is an exploratory model with fictional rules. Its results are not empirical forecasts. Hardware GPU and physical phone testing remain outstanding.

## Project files

- [Architecture and roadmap](docs/PLAN.md)
- [Model assumptions, scientific references and measurements](docs/Simulation.md)
- [QA and test instructions](docs/QA.md)
- [Twenty-project toolkit review](docs/Toolkit.md) and [third-party license notices](public/THIRD_PARTY.txt)
- [Village](screenshots/village.jpg) · [Inhabitant](screenshots/inhabitant.jpg) · [Command preview](screenshots/forecast.jpg) · [World creation](screenshots/creation.jpg) · [Mobile](screenshots/mobile.jpg)
