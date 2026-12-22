# OMINUBIS · Eternity 0.6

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

### Change human nature

1. Choose **New world** and find **Human nature**. Remove the need to eat, make food unlimited, grant flight or amphibious life, or change the need for company, sunlight or water. You can also change these during play under **World → Laws of nature**, or give them to one species in the species editor.
2. Advance a few decades. Open a town and choose **Society** to see what residents lack, which factions formed, what is on trial and what the town has learned. **Economy**, **Politics** and **Culture** show the rest.
3. To compare premises without the interface, run identical worlds side by side:

```sh
npm run lab -- --years 60 --seeds 4
npm run lab -- --years 100 --seeds 3 --only baseline,flight
```

No rule says how people should react. Use several seeds, since a single history can turn on luck. See [what the model found and how far to trust it](docs/Simulation.md#experiments-with-human-nature).

### Teach, appear and live among them

1. Open **Faith**. Type **Proclaim: Share the harvest under the quiet stars**. Return to the panel to see who remembers it and what each listener thought it meant. Plain words are understood alike. Vague words are filled in by what each person lacks.
2. Advance some years and open a faith. Its doctrine is shown beside what its followers believe. Leaders reinterpret it, and congregations that drift too far divide.
3. Select a town and type **Walk among them as Ilya Stone**. You get an ordinary body that tires, hungers, ages and can die. Select land and use **Walk here**, or type **Say: Learn to live in peace** to speak to those within earshot. Wonders raise suspicion about who you are.
4. In the avatar panel choose **Walk in first person** to steer the body yourself. Use W A S D to walk and Shift to run. Click the scene, then move the mouse to look around. F meets the person in front of you, V switches between first person and an over-the-shoulder view, and Esc lets go. On a phone, drag the left thumb pad to walk and drag anywhere else to look. Houses, cliffs and open water block you, and a tired body slows down. Where you walk is written into the world every few tiles and at midnight. These records are quiet **Step here** acts in the timeline, so replays and branches put the body where you walked it.
4. **Manifest here** shows a visible presence that only people nearby witness. **Withdraw my presence** ends it.

### Give a decree a place, a people or an end

Add a region, town or species, and a duration, to a command:

- **Stop rainfall in the tropics for 2 years**
- **Set temperature in the northern hemisphere to 5°C**
- **Set oxygen in the tropics to 12% for 1 year**
- **Tax the rich in Eldenwood for 3 years**
- **Heal every Avian** or **Spawn 10 Avians** (after creating a species of that name)
- **Let humanity fly for 10 years**

Decrees in force appear under **Faith** and can be lifted early. When one ends it undoes only what it changed, and leaves alone anything people have since changed themselves.

### Send a disaster

Select a place, then type what should happen to it. Named ones include **volcano**, **tsunami**, **earthquake**, **tornado**, **hurricane**, **meteor**, **wildfire**, **acid rain**, **locusts**, **sinkhole** and **eclipse**. Anything else you can name works too: **rain of frogs**, **tornado of teapots**, **chocolate volcano**.

- Give it a size, a place or a length: **giant tsunami**, **volcano in the sea**, **acid rain on Eldenwood for 20 days**.
- **Random disaster** leaves it to fate. **Stop the storm** ends the nearest one, and **Calm every disaster** ends them all.
- **Powers → Disasters** lists what is under way, who is in its way, what it has cost, and which places towns still avoid.
- New worlds bring disasters of their own. Choose **Never**, **Ordinary** or **Violent** there, or when creating a world. Worlds saved before 0.6 stay calm until you allow them.

Nobody is told how to respond. People who see danger weigh it against their nerve, then run, shelter or stay. Towns rebuild, and are wary of the spot for as long as anyone alive remembers.

### Rebuild a town

Select a building to move, convert, restyle, restore or demolish it. **Build a road from Vesper to Ashwatch**, using the names of two of your towns, finds a route around cliffs and buildings and bridges up to nine tiles of water at a time. Towns can be up to 120 tiles apart. Aetheria's four founding towns are on separate landmasses, so roads there come into use once a town founds another nearby. A refusal explains the reason. Towns joined by road trade more cheaply, and people can walk across bridges.

### Explore a whole planet

Drag to rotate. Tap a village label to land, or choose a tile and select **Explore surface**. Tap the globe icon or press **G** to go back. The **World** panel lists settlements even on the far side. To start a town, select land and type **place a town**. It appears on the nearest open ground with settlers, homes, farms and food. For a harder start, use **Spawn two humans** on remote land and give them provisions if needed.

### Create and follow a lineage

1. Select a landing area or leave the first settlement as the default. Open **People → Species** or type **Create a new species**. Set appearance, body traits, founder count and inherited gene means. Watch estimated adult ration needs change as you adjust speed, sleep, stature and temperature adaptation.
2. Choose **Preview creation** to compare two simulated futures. Confirm to meet a founder. Use **Genes** to inspect their actual values, which may differ from your founder means.
3. Choose **Track**. Return through **People → Tracked lives** and select **Family tree**. Choose relatives to navigate between generations and select the lit card to inspect someone. Tracking is stored with that timeline. Search also accepts species names.
4. A species needs an unrelated pair of its own kind to reproduce. This build can introduce each new species once. Choose several founders for a longer experiment. All species share human developmental stages.


### Watch a family found a settlement

1. Click **Aetheria** in the upper left, choose **New world**, then **Empty**. Enter the seed **Elysium** and keep the other defaults. Choose **Create world**.
2. Pause with **Space**. Type **Spawn two humans**, review the forecast, then choose **Confirm**. The **First pair** creation preset is another way to start, with a small reserve of provisions.
3. Press **4** for one day per second, or tap the date to advance a year. Check **History** for partnerships, discoveries, construction and births. Click an event or use **People** to follow one resident.
4. As the children grow up, introduce unrelated people. Siblings, half siblings and parents cannot become partners in this model. Without newcomers the lineage can end.

### Compare possible acts

1. Open **History** and choose **Compare possible acts**. Write up to three acts, such as **Give everyone unlimited food** and **Let everyone fly**. Choose how far ahead to run and how many histories each.
2. Choose **Run the comparison**. The world is run forward several times in the background: once doing nothing, and once for each act. Every act faces the same rerolls of luck, so each comparison is paired. Your own world does not change.
3. For each act, the table lists every measure that differed. **Clear** means every paired history agreed and chance is an unlikely explanation. **Likely** means most of them agreed, and **Unclear** means they did not. The range under **Doing nothing** shows what luck alone does.
4. **Keep this history as a branch** reruns one history and adds it to your timelines, branching from the moment the comparison began.

### Ask why something changed

1. Open **History** and choose **Ask why something changed**. The yearly record suggests its largest changes, such as a fall in population.
2. Choose one. You first see what the record shows for that period against the period before it: births, deaths by cause, discoveries and political, natural and divine events, plus your acts at the time.
3. The period is then rerun with history's own luck, with rerolled luck, without each of your acts, and without any of them. Each explanation is marked supported, partly supported or not supported, with the numbers behind it.

### Decide what follows death

1. Open **Faith** and choose **Death: rules and beliefs**. Type **Establish an afterlife**, then try **Open a paradise for the faithful**, **Open a place of torment for the faithless**, **Let the dead return remembering** or **Let the dead speak in dreams**.
2. The page shows the true rules beside what the living believe. Nobody is told the rules. Watch beliefs change in towns where people dream of the dead or children remember a past life. A dead person's page shows their realm, and a reborn child's page shows who they were before.

### Compare two histories by hand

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
| Issue a command | Press / or use the bottom text field. Write it your own way: **place a town**, **make it snow**, **kill everyone in Eldenwood** and **skip 10 years** all work, spelling slips included. The preview says how it was understood, and suggestions appear while you type. Powers lists every domain and can be searched. Add a place or person to aim, as in **Open a school in Eldenwood**. Edit, confirm or cancel each preview. |
| Pause or change speed | Space toggles pause. Keys 1 to 5, or the buttons beside the dial, run one second, minute, hour, day or week of game time each second. 1s is real time. Tap the date for skips and rewind. |
| Close a panel and clear focus | Esc closes the panel. A second Esc clears the selection. |
| Maps and statistics | Layers shows wild food, moisture and fertility. World includes trend charts and settlement navigation. |
| Settings | Gear for rendering quality, day/night lighting, names and sound. Audio is opt-in. |
| Preserve a branch | Click the world name, enter a label and save. Each manual save creates a new IndexedDB entry. |

The last selected target stays active when a panel closes. With no selection, local actions aim near the center of the view. An empty planet in orbit defaults to its founding site. The species editor uses the first settlement as its default orbital target. A command can also name a unique resident or town, or specify a tile, such as **Create a mountain at 22, 18**. For a message, select a resident and try **Tell this person: Share your harvest**. A teaching changes memories, opinions and convictions. The text does not force an action.

## What is modeled

- Spherical planets with 256×128, 384×192 or 512×256 grids, continental terrain, seven land biomes, forests, rivers, soil water, forage, seasonal temperature, oxygen, drought and wildfire risk. Rivers act as water sources. Mountains and water affect trade costs.
- Up to 2,000 living people with identity, relationships, inherited quantitative traits, activities, health, hunger, energy, opinions and memories. Fertility, lifespan, metabolism, strength and resistance can be edited. Skills, personal preferences and directed friendships affect behavior. Residents can teach, care for one another, grieve and disagree.
- Shared settlement stores, prices, wages, household savings, firms, coinage, taxes, construction in five styles, ruins, eight building types and trade. Eighteen discoveries with prerequisites, schools, art, languages, factions, elections, revolts, alliances, wars and migration. Towns try institutions and keep the ones residents find useful. Amphibious people also build towns on the shallow seabed.
- Convictions, faiths with doctrine, leaders, rites and offerings, reinterpretation, schisms and scripture. A visible presence and one mortal avatar at a time. Larger starting populations can produce multiple settlements if the map has suitable land.
- Unlimited powers or progression through one and five births. Examples include prophecy, revelation, private teachings, afterlife retention, immortality, local stasis, architecture, provisioning, terrain and climate.
- Disasters of any shape and matter, sent by you or by nature. Water runs over low ground, lava flows downhill and later becomes rich soil, fire follows dry woods, and storms drift.
- Forecasts simulate 30 days with and without the command, or seven days above 600 people. Climate can be set by region and most standing laws accept a duration. Everyday wording is matched to the nearest exact command, and what cannot be done comes with a reason and close alternatives. No AI service, account or API key is needed.
- Chunked geometry, instanced miniatures, adaptive detail, weather, optional day/night lighting and a synthesized soundscape. An accelerated skip uses a worker and can be canceled. One year is 120 simulation days.

## Current boundaries

- The world has finite resolution. Orbital relief and the local isometric grid use different projections, with a visible transition. Distances and body sizes are stylized. The surface wraps east and west and stops at the polar rows. The largest grid has 131,072 cells. There is no arbitrary anatomy or first-person view. Seabed towns stay on shallow shelves. Oxygen is always worldwide. Industry is a few production effects, not a supply chain. The eight building designs are procedural variants with fixed functions.
- People are software agents. Opinions and thoughts are generated from rules. Disease is a health risk without a transmission network. Income, religion, technology and genetics are simplified. The game reads a teaching by matching words to eight ideas. It does not understand language. Realms, judgment, reincarnation and the voices of the dead follow simple rules you choose. Residents believe only what they experience or are told. The optional 80-second lighting cycle is visual.
- Live ticks and forecasts use the main thread. The simulation tracks all living residents individually. Population capacity and sustainable population differ. Even on a large planet, a settlement with too little farmland can starve. Individual simulation is capped at 2,000 living people. There is no household or million-person cohort simulation.
- Save manually before leaving. Reloading starts Aetheria again, with saved branches available from the world name menu. Creating or loading a world replaces a rotating previous-world backup. Rewind saves the current branch before restoring a recent in-memory checkpoint. The maximum is 10 checkpoints, reduced to 5 in larger worlds. A skip checkpoints its starting point. Legacy Genesis island saves retain their original geography and simpler behavior. New planets use the full model. There is no arbitrary-day rewind or cloud sync.
- Stored history is bounded to 300 events, 720 trend samples and 12 memories per person. Graphs display the latest 180 samples. Family and afterlife archives can still grow in long runs.
- The game is an exploratory model with fictional rules. Its results are not empirical forecasts. Hardware GPU and physical phone testing remain outstanding.

## Project files

- [Architecture and roadmap](docs/PLAN.md)
- [Model assumptions, scientific references and measurements](docs/Simulation.md)
- [QA and test instructions](docs/QA.md)
- [Twenty-project toolkit review](docs/Toolkit.md) and [third-party license notices](public/THIRD_PARTY.txt)
- [Village](screenshots/village.jpg) · [Inhabitant](screenshots/inhabitant.jpg) · [Command preview](screenshots/forecast.jpg) · [World creation](screenshots/creation.jpg) · [Powers](screenshots/powers.jpg) · [Society](screenshots/society.jpg) · [Faith](screenshots/faith.jpg) · [Presence](screenshots/presence.jpg) · [Mobile](screenshots/mobile.jpg)
