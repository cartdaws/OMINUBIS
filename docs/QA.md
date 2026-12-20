# Genesis verification

Build 0.1.0 was checked with Node 24.22.3, TypeScript, Vite, Playwright and the system Chromium on a shared Linux cloud machine. All commands below run from the project directory after npm ci. Set CHROMIUM_PATH when Chromium lives somewhere other than /usr/bin/chromium.

## Results

| Check | Result |
| --- | --- |
| npm run build | Passed strict source type checking and production bundling. Separate game, Three.js core, WebGL and worker chunks. |
| npm test | 30 tests passed. Covers determinism, terrain constraints, forecast parity and cancellation, parser rejection, intervention scope, nutrition, reproduction, inheritance, kinship, stasis, death, architecture, trade, farm yield, fire and food conservation. |
| npm run test:storage | Passed in a temporary Chromium profile. Saved, reloaded, branched, overwrote, deleted and rejected missing keys. A 480-day worker result matched uninterrupted simulation. |
| npm run test:browser | Passed a production playthrough at 1440×900 and touch emulation at 390×844. No uncaught page errors. See the six captures below. |
| npm run standalone and npm run test:standalone | Passed. The browser received the one HTML document from an in-memory test origin with the network offline. It advanced a year in the embedded worker and saved locally with no external asset requests. The managed browser blocks navigation to file URLs, so double-click launch and storage from file URLs remain unverified. |
| npm run bench | Nine generation and aging cases, from empty through 2,000 living residents. [Recorded table](Simulation.md). |
| npm run test:history | Ten seeds tested with two spawned humans. All ten produced a birth and a completed house within three years. A separate 120,000-day simulation passed population, bounds, archive and resource checks after each century. |
| node --import tsx tests/experiment.ts | Replayed four branches from a single century checkpoint. Results below. |

For browser and rendering checks, first serve the build in another terminal using npm run preview -- --host 127.0.0.1 --port 3000 --strictPort. Override GAME_URL to test another running build. The browser suite rewrites the screenshots. Simulation time runs during the opening view, so capture timing and the first events visible can vary.

### What the playthrough did

After pausing the initial 48-person village, the test previewed a year of drought, canceled and checked the original rainfall. It tried an unsupported command, searched for Alba, inspected a resident, edited her strength, confirmed and saved the branch. It created an empty Elysium island, spawned a pair and skipped ten years. The browser showed four residents and a house. It verified the food report, rewound to two residents, compared saved and current worlds and reloaded Aetheria with 48 residents. Touch input opened the people list, selected a resident, zoomed and selected the wild pair preset.

[Island](../screenshots/island.jpg) · [Village](../screenshots/village.jpg) · [Inhabitant](../screenshots/inhabitant.jpg) · [Drought preview](../screenshots/forecast.jpg) · [Creation](../screenshots/creation.jpg) · [Phone](../screenshots/mobile.jpg)

## Investigating the long-run collapse

The untouched Elysium village grew from 48 to 374 people in the first 100 years. Construction had reached 33 buildings including 14 farms. At elapsed day 12,820, stores were down to 51.7 rations for 405 people. Ten days later all 406 inhabitants exceeded 50 hunger. At day 12,840 only one worker still met the age and health threshold for farm labor. Total harvest was five rations. Ten days later harvest was zero. The last death occurred on elapsed day 12,858. All 516 people ever alive were accounted for, including 468 births. The remaining centuries simulated an uninhabited ecosystem. Completing the millennium took 22.3 seconds in this run.

The shortage and loss of labor follow the model. Universal proportional rationing and the single farm labor threshold may synchronize the health collapse too strongly. More varied reserves, household responses and migration are research and gameplay priorities. The outcome remains reproducible for investigation.

| Intervention at day 12,000 | Living at day 13,200 | Food at day 13,200 |
| --- | ---: | ---: |
| None | 0 | 0 |
| Give 10000 food | 0 | 0 |
| Set fertility to 0.6 | 0 | 0 |
| Set metabolism to 0.65 | 425 | 2,626.5 |

These are four specific game histories. The lower metabolism branch still experienced extinction in a separate run to 200 years. A short-term benefit does not establish long-run stability. Branches begin with identical state but changes to behavior can alter later random draws. The model does not isolate one variable in a statistical sense.

## Rendering and memory

The target is 60 frames per second on a midrange desktop GPU at 1080p and 30 on a representative mobile GPU. Both remain unverified. The available Chromium renderer was ANGLE Vulkan SwiftShader, which executes graphics in software on the CPU. The following short samples include page work and graphics at 1120×680, with normal simulation speed. Run npm run test:render to repeat. Two warmup frames precede each twelve-frame sample. Heap samples exclude native graphics allocations.

| Setting | Frames per second | JS heap sample |
| --- | ---: | ---: |
| Auto | 0.91 | 10.9 MiB |
| Performance | 2.73 | 14.9 MiB |

Software rendering was slow enough to impede camera movement. Hardware acceleration is recommended. Performance mode reduces pixel ratio, disables shadows and simplifies vegetation. The renderer uses instancing, chunk updates, lower-detail figures, crowded-scene frustum culling and paused-frame reuse. The current sample does not establish sustained performance or bound long-session memory use. Physical phones, hardware GPUs, Safari, other browsers and sustained audio playback still need testing.
