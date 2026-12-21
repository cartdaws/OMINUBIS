# OMINUBIS · Civilization verification

These checks use the 0.3.0 code on a Windows 11 desktop (AMD Ryzen 3 5300G, 8 threads) with Node 26.13.1 and Chrome in headless software rendering. The [Genesis island capture](../screenshots/island.jpg) is retained for comparison.

## Reproduce the checks

Run `npm ci` and `npm run build` from the source directory. For the browser and rendering suites, leave `npm run preview -- --host 127.0.0.1 --port 3000 --strictPort` running in another terminal. Set CHROMIUM_PATH to your browser if it is outside /usr/bin/chromium. Set GAME_URL to override the server URL. The visual suites write JPEGs to screenshots.

| Check | Result |
| --- | --- |
| `npm run build` | Passed strict type checking and production bundling. |
| `npm test` | 147 passed, zero failed. |
| `npm run test:society` | Passed. Counts every catalog power in the Powers panel, searches and enacts one, reads all four town reports and a resident's needs, grants flight, ends hunger, declares war and creates a world with changed human nature. |
| `npm run test:browser` | Passed from orbit at 1440×900 to touch input at 390×844. No uncaught page errors. |
| `npm run test:life` | Passed at 1180×820 and 390×844. |
| `npm run test:storage` | Passed. Legacy island and planetary snapshots matched uninterrupted play after worker time skips. |
| `npm run standalone` then `npm run test:standalone` | Passed offline with no external requests. |
| `npm run test:render` | Passed at about 5 FPS on software rendering. |
| `npm run bench` | See [measurements](Simulation.md#performance). |
| `npm run lab`, `npm run placebo` | See [experiments](Simulation.md#experiments-with-human-nature). |
| `crowding.ts`, `rescue.ts` | Both completed with the outcome described below. |
| `npm run test:history` | Passed. Ten founding pairs and 1,000 years of one planet. |

## Every power, end to end

`tests/powers.test.ts` prepares the circumstances each of the 168 catalog powers needs, then types its name as a player would. Each must plan, commit, change the world beyond the announcement, and leave a valid world after twelve more days. The 138 powers from before this milestone are counted separately so none can quietly disappear. Previews are checked for purity and against real ticks. Every available town power is also aimed at a town by name.

## Civilization behavior

`tests/civilization.test.ts` covers biology, learning, knowledge, money, language, politics and land.

- **Cooperation and conflict.** One world is copied. Both copies get bare land and the same failed harvest in the same town, beside the same well-stocked neighbor. The allied town imports food and keeps more people alive than the town at war. Total stability is also higher.
- **No hunger.** Farming and gathering stop, fields fall to ruin and some residents take up study.
- **Learning.** A town keeps an institution when residents' lives improved and drops it when they worsened.
- **Money.** Coins held by treasuries, purses and firms stay constant through 600 days of society steps.
- **Replay.** A world saved to JSON and resumed in different step sizes matches uninterrupted play exactly.

Testing also found and fixed faults: towns at war still shared discoveries and accepted each other's migrants, towns voted on a single night's sleep, powers containing words such as "to" could not be aimed by name, and new war or trade arcs did not appear while paused.

[Orbit](../screenshots/planet.jpg) · [Powers](../screenshots/powers.jpg) · [Society](../screenshots/society.jpg) · [Human nature](../screenshots/premises.jpg) · [Village](../screenshots/village.jpg) · [Inhabitant](../screenshots/inhabitant.jpg) · [Family](../screenshots/family.jpg) · [Species](../screenshots/species.jpg) · [Founder](../screenshots/founder.jpg) · [Drought preview](../screenshots/forecast.jpg) · [Creation](../screenshots/creation.jpg) · [Phone](../screenshots/mobile.jpg) · [Phone editor](../screenshots/mobile-species.jpg)

## Long horizon

Ten empty worlds each received two people. Within three years all ten had a child and a finished house. A default planet with 144 residents then ran without intervention. Population accounting, death records, resource bounds, health, memory length and history limits were checked every century.

| Years | Living | Births | Deaths | Buildings | State KiB |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 1,885 | 2,020 | 279 | 255 | 10,981 |
| 200 | 2,000 | 4,343 | 2,487 | 291 | 11,562 |
| 300 | 2,000 | 6,616 | 4,760 | 311 | 11,763 |
| 400 | 2,000 | 8,918 | 7,062 | 319 | 11,859 |
| 500 | 1,996 | 11,338 | 9,486 | 319 | 11,850 |
| 600 | 2,000 | 13,834 | 11,978 | 325 | 11,983 |
| 700 | 2,000 | 16,316 | 14,460 | 325 | 12,175 |
| 800 | 2,000 | 18,610 | 16,754 | 320 | 12,430 |
| 900 | 2,000 | 20,887 | 19,031 | 323 | 12,572 |
| 1,000 | 2,000 | 23,231 | 21,375 | 313 | 12,555 |

The population reaches the 2,000-person limit during the second century and stays there. From then on that limit, not food or land, bounds growth, so experiments longer than about a century should start with fewer people. The run took 39 minutes.

## The Mirren famine

With 2,000 starting people the 512×256 Elysium planet still loses all 143 residents of Mirren in the first year. The generator placed them on a tropical island with 242 land cells among the nearest 33×33 and only 15 eligible building centers. The town began with a well, a workshop and two houses, and no farms. In the control branch nobody survived. **Give 10000 food to Mirren** kept all 143 alive with 435 rations left. Migration does not save them, since walkers cannot leave the island. No special case for Mirren was added.

## Not verified

Hardware GPU frame rates, physical phones, Safari, sustained audio, long-session memory and opening the standalone file by double-click.
