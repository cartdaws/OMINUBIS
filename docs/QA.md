# OMINUBIS · Life verification

These checks use the 0.2.0 code in commit `400e579` on a shared two-vCPU Linux cloud host with Node 24.22.3, TypeScript, Vite, Playwright and Chromium. The [Genesis island capture](../screenshots/island.jpg) is retained for comparison. All other screenshots show the new version.

## Reproduce the checks

Run `npm ci` and `npm run build` from the source directory. For the browser and rendering suites, leave `npm run preview -- --host 127.0.0.1 --port 3000 --strictPort` running in another terminal. Set CHROMIUM_PATH to your Chromium binary if it is outside /usr/bin/chromium. Set GAME_URL to override the server URL. The visual suites write JPEGs to screenshots. Live simulation during page load can change the opening day, weather and first events.

| Check | Result |
| --- | --- |
| `npm run build` | Passed strict source type checking and production bundling. |
| `npm test` | 59 passed, zero failed. Includes generation, geometry and picking around the longitude seam, climate replay, colonization, social behavior, inheritance, forecasting, construction, food accounting, trading and invalid commands. |
| `npm run test:browser` | Passed on the production build. Started in orbit at 1440×900 and finished at 390×844 with touch input. No uncaught page errors. |
| `npm run test:life` | Passed at 1180×820 and 390×844. Checked rejected names, live food costs, editing and confirming a species preview, saved identities, movement around the globe, landing, returning to space and mobile editor width. |
| `npm run test:storage` | Passed in isolated Chromium. Legacy island and planetary snapshots matched uninterrupted play after 480 and 240 worker days respectively. The planet included a custom species and tracking list. Also tested save timing, branching, overwrite, list, deletion and a missing key. |
| `npm run standalone` then `npm run test:standalone` | Passed. The browser received the single HTML file on an isolated test origin with networking offline. It advanced a year in its embedded worker and saved to IndexedDB with no external asset requests. |
| `LOCAL_FILE=1 npm run test:standalone` | Direct file navigation blocked by the managed Chromium policy, ERR_BLOCKED_BY_ADMINISTRATOR. Double-click launch and file-origin persistence remain unverified here. |
| `python3 play.py --no-browser --port 0` | Passed. The launcher bound to loopback and served HTML and referenced assets byte-for-byte from dist. The optional system browser auto-open was not exercised. |
| `npm run bench` | Nine planet runs. See [measurements and model details](Simulation.md). |

## From orbit to one family

The production playthrough picked a surface tile from the globe, landed, returned to orbit, previewed and canceled a drought, and tried an unsupported command. It found Elva Wilde, tracked her, changed her strength and saved a timeline. In a separate empty Elysium planet, two spawned humans formed a family. After 1,200 days the browser displayed four people. The tracked founder's family tree showed two children. The test verified the housing and food report, rewound to two residents, compared timelines and restored the 144-resident save with its tracking list intact.

A separate playthrough designed a new species named Nerine. Moving twice as fast, eliminating the need for sleep and shifting thermal preference by −30 °C raised baseline food demand to 151%. The test verified that editing the preview preserved the choices. After confirmation it searched for the two new residents, pinned a founder, saved, advanced a year, restored the branch and visited the tracked founder.

[Orbit](../screenshots/planet.jpg) · [Village](../screenshots/village.jpg) · [Inhabitant](../screenshots/inhabitant.jpg) · [Family](../screenshots/family.jpg) · [Species](../screenshots/species.jpg) · [Founder](../screenshots/founder.jpg) · [Drought preview](../screenshots/forecast.jpg) · [Creation](../screenshots/creation.jpg) · [Phone](../screenshots/mobile.jpg) · [Phone editor](../screenshots/mobile-species.jpg)

## One thousand years

Run `npm run test:history`. Ten empty worlds with different seeds each received two humans. Within three years all ten produced a child and completed a house. A separate default Elysium planet with 144 starting residents ran for 120,000 days without interventions. It passed checks on population accounting, death records, resource bounds, living health, memory length and history limits at every century. This run took 642 seconds of wall time on the shared host. The checks cover the retained state, while the event feed shows only the last 300 records.

| Years elapsed | Living | Births | Deaths | Buildings | State KiB |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 575 | 1,249 | 818 | 133 | 8,556 |
| 200 | 388 | 1,763 | 1,519 | 133 | 8,335 |
| 300 | 368 | 2,209 | 1,985 | 133 | 8,323 |
| 400 | 355 | 2,657 | 2,446 | 133 | 8,327 |
| 500 | 366 | 3,102 | 2,880 | 133 | 8,367 |
| 600 | 341 | 3,525 | 3,328 | 133 | 8,350 |
| 700 | 287 | 3,863 | 3,720 | 133 | 8,282 |
| 800 | 324 | 4,260 | 4,080 | 133 | 8,359 |
| 900 | 389 | 4,714 | 4,469 | 133 | 8,479 |
| 1,000 | 393 | 5,173 | 4,924 | 133 | 8,506 |

Population peaked at 575 among the sampled centuries. Building count stayed at 133 from the first century onward. The current plot and development rules bound growth around the original sites. Long-term settlement expansion and migration are priorities for Civilization.

## The Mirren famine

Run `node --import tsx tests/crowding.ts` and `node --import tsx tests/rescue.ts`. With 2,000 starting people the 384×192 Elysium planet sustained every resident for the first year. The 512×256 world lost 143 people in Mirren. The generator had found a tropical island with just 242 land cells among the nearest 33×33 cells. Only 15 centers passed basic terrain checks before accounting for building overlap and access. Mirren began with a well, a workshop and two houses. It had no farms.

| Elapsed day | Living | Stored food | Gathered | Meals consumed | Mean hunger |
|---:|---:|---:|---:|---:|---:|
| 1 | 143 | 2,018 | 0 | 115 | 11 |
| 41 | 143 | 804 | 157 | 137 | 11 |
| 61 | 143 | 497 | 95 | 137 | 11 |
| 71 | 143 | 0 | 52 | 52 | 40 |
| 81 | 143 | 0 | 63 | 63 | 97 |
| 91 | 53 | 0 | 19 | 19 | 100 |
| 111 | 0 | 0 | 0 | 0 | — |

Two branches began at day 60. By day 120, the control had no survivors. **Give 10000 food to Mirren** kept all 143 people alive with 330 rations left. A request for a farm at the center failed site validation. The gift buys time. The model does not yet move households to better land. Equal distribution of starting residents and shared rationing can exaggerate this risk. No special case for Mirren was added.

## Rendering and memory

The available renderer was ANGLE Vulkan SwiftShader, which runs WebGL on the CPU. `npm run test:render` measured the live game at 1120×680, two warmup and twelve sample frames per mode. A background simulation shared CPU time. The heap column excludes native GPU allocations.

| View | Setting | FPS | JS heap sample |
| --- | --- | ---: | ---: |
| Orbit | Auto | 1.78 | 51.3 MiB |
| Orbit | Performance | 2.31 | 30.5 MiB |
| Surface | Performance | 1.37 | 44.2 MiB |
| Surface | Auto | 1.01 | 36.6 MiB |

Software rendering was slow enough to impede camera motion. Hardware acceleration is recommended. The targets of 60 FPS at 1080p on midrange desktop GPUs and 30 FPS on mobile remain unverified. Mobile tests used touch emulation. Physical devices, Safari, sustained audio and long-session memory still need testing.
