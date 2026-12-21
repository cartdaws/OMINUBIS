# OMINUBIS · Divinity verification

These checks use the 0.4.2 code on a Windows 11 desktop (AMD Ryzen 3 5300G, 8 threads) with Node 26.13.1 and Chrome in headless software rendering. The [Genesis island capture](../screenshots/island.jpg) is retained for comparison.

## Reproduce the checks

Run `npm ci` and `npm run build` from the source directory. For the browser and rendering suites, leave `npm run preview -- --host 127.0.0.1 --port 3000 --strictPort` running in another terminal. Set CHROMIUM_PATH to your browser if it is outside /usr/bin/chromium. Set GAME_URL to override the server URL. The visual suites write JPEGs to screenshots.

| Check | Result |
| --- | --- |
| `npm run build` | Passed strict type checking and production bundling. |
| `npm test` | 204 passed, zero failed. |
| `npm run test:society` | Passed. Counts every catalog power in the Powers panel, searches and enacts one, reads all four town reports and a resident's needs, grants flight, ends hunger, declares war and creates a world with changed human nature. |
| `npm run test:divinity` | Passed. Lifts a regional decree, proclaims a teaching, reads a doctrine, takes a mortal body, speaks, manifests, and checks that all six tools fit five screen sizes. |
| `npm run test:phrasing` | Passed at 390×780 and 1440×900. Types “place a town”, a misspelled command and one that makes no sense, follows a suggestion, and skips a year in words. |
| `npm run test:browser` | Passed from orbit at 1440×900 to touch input at 390×844. No uncaught page errors. |
| `npm run test:life` | Passed at 1180×820 and 390×844. |
| `npm run test:storage` | Passed. Legacy island and planetary snapshots matched uninterrupted play after worker time skips. |
| `npm run standalone` then `npm run test:standalone` | Passed offline with no external requests. |
| `npm run test:render` | Passed at about 5 FPS on software rendering. |
| `npm run bench` | See [measurements](Simulation.md#performance). |
| `npm run lab`, `npm run placebo` | See [experiments](Simulation.md#experiments-with-human-nature). |
| `crowding.ts`, `rescue.ts` | Both completed with the outcome described below. |
| `npm run test:history` | Passed on 0.4.0 code: ten founding pairs and 1,000 years of one planet. Not repeated since. |

## Every power, end to end

`tests/powers.test.ts` prepares the circumstances each of the 223 catalog powers needs, then types its name as a player would. Each must plan, commit, change the world beyond the announcement, and leave a valid world after twelve more days. The 138 powers from before version 0.3 are counted separately so none can quietly disappear. Previews are checked for purity and against real ticks. Every available town power is also aimed at a town by name.

## Everyday wording

`tests/phrasing.test.ts` covers how loose wording becomes a command. Every entry in the word lists must lead to an exact command that exists. Spelling slips, politeness, names, numbers, places and durations are checked, and so is what must not be guessed: refusals (“do not kill anyone”), two wishes at once, unknown places (“feed Atlantis”), durations of zero, and wishes about one person or town that would otherwise change the whole world. On a list of 117 phrases a new player might type, 22 were understood in 0.4.0. In 0.4.1, 104 lead to a preview or menu, 11 give the specific reason they cannot happen in that world, and 2 offer alternatives.

`tests/creation.test.ts` covers founded towns, disasters, deaths and children. New towns keep 18 tiles between centers and still have most of their people two years later. Deaths are counted, distant people are unharmed and immortals survive.

Testing these found and fixed several misreadings: “let there be light” was corrected to “fight” and offered a war, “end all wars” offered to declare one, “make this person fly” gave everyone wings, and a duration of zero days was dropped.

## Divinity behavior

`tests/divinity.test.ts` covers scope, belief, embodiment and building.

- **Scope.** A regional drought and warming change only their region, end on time and replay exactly after a save. Acts reach one species, town or region and leave everyone else unchanged.
- **Endings.** Timed laws restore what they changed. A law that people repealed first is not brought back.
- **Interpretation.** The same vague saying means sharing to someone hungry and rest to someone exhausted. Plain sayings divide them far less.
- **Doctrine.** Leaders shift spoken doctrine more than written doctrine. Schisms and mergers lose no one, and offerings keep the total of coins constant.
- **Embodiment.** An avatar walks at a resident's pace, sleeps on the way, starves, dies and is buried as a stranger. A quiet stranger is not recognized in a year. Wonders are, and rumors reach people who saw nothing.
- **Building.** Moves onto the sea or other buildings are refused. A road bridges a seven-tile strait, the avatar crosses it on foot, and a line of cliffs cannot be crossed.

`tests/nature.test.ts` covers seabed towns, company, sunlight and water.

Testing also found and fixed faults: rites changed almost every season, everyone in a faith came to believe the same thing so no schism could happen, travelers standing in a doorway could not leave, a duration of zero days was ignored instead of refused, new avatars had no beliefs, and the presence was too bright to see the town behind it.

Two older tests changed on purpose. One expected a timed end to disease to be refused, which is now supported. The famine comparison used a single seed that could go either way, so it now totals four worlds.

## War, hunger and regional air

`tests/war.test.ts` covers how towns decide to fight.

- **Reasons.** A hungry town beside a full granary wants war over food. Remove the surplus, the rivalry over land and the grievance, and support falls below half.
- **Restraint.** Peaceful beliefs, kin and friends in the other town, a stronger enemy and a bad last war each lower support.
- **Who decides.** A council needs a majority. A sole ruler needs their own conviction and a quarter of adults.
- **Consequences.** Deaths are counted, spoils move stores without creating any, the harmed side holds a grudge, and distance limits who can be reached. Immortals are wounded and survive.
- **Lean seasons.** A town that went hungry plants and stores more afterward.

`tests/divinity.test.ts` also checks that thin air over one region harms only the people there and ends on time, and that founders can join an existing species.

Two faults behind the earlier peace were found and fixed: trust between towns rose forever, so no quarrel could last, and storehouses ignored how much people eat. Famine used to kill whole towns within days of each other because everyone received an identical ration. The scarcity test was rewritten on purpose, because people now work their way out of a shortage that used to be fatal.

## Civilization behavior

`tests/civilization.test.ts` covers biology, learning, knowledge, money, language, politics and land.

- **Cooperation and conflict.** One world is copied. Both copies get bare land and the same failed harvest in the same town, beside the same well-stocked neighbor. The allied town imports food and keeps more people alive than the town at war. Total stability is also higher.
- **No hunger.** Farming and gathering stop, fields fall to ruin and some residents take up study.
- **Learning.** A town keeps an institution when residents' lives improved and drops it when they worsened.
- **Money.** Coins held by treasuries, purses and firms stay constant through 600 days of society steps.
- **Replay.** A world saved to JSON and resumed in different step sizes matches uninterrupted play exactly.

Testing also found and fixed faults: towns at war still shared discoveries and accepted each other's migrants, towns voted on a single night's sleep, powers containing words such as "to" could not be aimed by name, and new war or trade arcs did not appear while paused.

[Orbit](../screenshots/planet.jpg) · [Powers](../screenshots/powers.jpg) · [Society](../screenshots/society.jpg) · [Faith](../screenshots/faith.jpg) · [Doctrine](../screenshots/doctrine.jpg) · [Avatar](../screenshots/avatar.jpg) · [Presence](../screenshots/presence.jpg) · [Human nature](../screenshots/premises.jpg) · [Village](../screenshots/village.jpg) · [Inhabitant](../screenshots/inhabitant.jpg) · [Family](../screenshots/family.jpg) · [Species](../screenshots/species.jpg) · [Founder](../screenshots/founder.jpg) · [Drought preview](../screenshots/forecast.jpg) · [Creation](../screenshots/creation.jpg) · [Phone](../screenshots/mobile.jpg) · [Phone editor](../screenshots/mobile-species.jpg)

## Long horizon

Ten empty worlds each received two people. Within three years all ten had a child and a finished house. A default planet with 144 residents then ran without intervention. Population accounting, death records, resource bounds, health, memory length and history limits were checked every century.

| Years | Living | Births | Deaths | Buildings | State KiB |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 1,705 | 1,838 | 277 | 273 | 10,824 |
| 200 | 2,000 | 4,426 | 2,570 | 305 | 11,539 |
| 300 | 1,995 | 6,596 | 4,745 | 322 | 12,045 |
| 400 | 2,000 | 8,879 | 7,023 | 333 | 12,115 |
| 500 | 2,000 | 11,459 | 9,603 | 322 | 12,216 |
| 600 | 1,994 | 13,918 | 12,068 | 322 | 12,245 |
| 700 | 2,000 | 16,321 | 14,465 | 319 | 12,384 |
| 800 | 2,000 | 18,618 | 16,762 | 307 | 12,603 |
| 900 | 2,000 | 21,014 | 19,158 | 306 | 12,643 |
| 1,000 | 2,000 | 23,545 | 21,689 | 302 | 12,800 |

The population reaches the 2,000-person limit during the second century and stays there. From then on that limit, not food or land, bounds growth, so experiments longer than about a century should start with fewer people. The run took 65 minutes.

## The Mirren famine

With 2,000 starting people on the 512×256 Elysium planet, all 143 residents of Mirren used to starve in the first year. Since 0.4.2 nobody does. The generator placed them on a tropical island with 242 land cells among the nearest 33×33 and only 15 eligible building centers. The town began with a well, a workshop and two houses, and no farms. Once the land nearby is taken, people now walk farther to build, and Mirren had 17 farms by the end of the year. In the control branch all 143 lived, with 2,033 rations left. No special case for Mirren was added. Later years were not checked.

## Not verified

Hardware GPU frame rates, physical phones, Safari, sustained audio, long-session memory and opening the standalone file by double-click.
