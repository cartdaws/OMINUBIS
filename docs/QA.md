# OMINUBIS · Divinity verification

These checks use the 0.4.4 code on a Windows 11 desktop (AMD Ryzen 3 5300G, 8 threads) with Node 26.13.1 and Chrome in headless software rendering. The [Genesis island capture](../screenshots/island.jpg) is retained for comparison.

## Reproduce the checks

Run `npm ci` and `npm run build` from the source directory. For the browser and rendering suites, leave `npm run preview -- --host 127.0.0.1 --port 3000 --strictPort` running in another terminal. Set CHROMIUM_PATH to your browser if it is outside /usr/bin/chromium. Set GAME_URL to override the server URL. The visual suites write JPEGs to screenshots. Run the browser suites one at a time on a software renderer. Two at once can starve the worker, so a long time skip runs past its 60-second limit.

| Check | Result |
| --- | --- |
| `npm run build` | Passed strict type checking and production bundling. |
| `npm test` | 212 passed, zero failed. |
| `npm run test:society` | Passed. Counts every catalog power in the Powers panel, searches and enacts one, reads all four town reports and a resident's needs, grants flight, ends hunger, declares war and creates a world with changed human nature. |
| `npm run test:divinity` | Passed. Lifts a regional decree, proclaims a teaching, reads a doctrine, takes a mortal body, speaks, manifests, and checks that all six tools fit five screen sizes. |
| `npm run test:phrasing` | Passed at 390×780 and 1440×900. Types “place a town”, a misspelled command and one that makes no sense, follows a suggestion, and skips a year in words. |
| `npm run test:browser` | Passed from orbit at 1440×900 to touch input at 390×844. No uncaught page errors. |
| `npm run test:life` | Passed at 1180×820 and 390×844. |
| `npm run test:storage` | Passed. Legacy island and planetary snapshots matched uninterrupted play after worker time skips. |
| `npm run standalone` then `npm run test:standalone` | Passed offline with no external requests. |
| `npm run test:render` | Passed at 3.4–5.5 FPS on software rendering, depending on view and quality. Zoomed into a town, 0.4.4 drew 2.5 frames a second against 2.6–3.0 for 0.4.3; the light circling the command bar costs about 8% of that. |
| `npm run bench` | See [measurements](Simulation.md#performance). |
| `npm run lab`, `npm run placebo` | See [experiments](Simulation.md#experiments-with-human-nature). |
| `crowding.ts`, `rescue.ts` | Both completed with the outcome described below. |
| `npm run test:history` | Passed on 0.4.0 code: ten founding pairs and 1,000 years of one planet. Not repeated since. |

## Every power, end to end

`tests/powers.test.ts` prepares the circumstances each of the 265 catalog powers needs, then types its name as a player would. Each must plan, commit, change the world beyond the announcement, and leave a valid world after twelve more days. The 138 powers from before version 0.3 are counted separately so none can quietly disappear. Previews are checked for purity and against real ticks. Every available town power is also aimed at a town by name.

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
- **Steering.** A steered body goes exactly where it is stepped. Nobody remembers the step and the chronicle does not change. The step replays identically. A step without control, onto an occupied tile or more than eight tiles away is refused. A browser check walked a body through a town in first person and over the shoulder, met a neighbour, and let go with Esc. It found no page errors. On a phone layout the thumb pad walked the body and the controls stayed clear of the clock. Figures are now culled by where they are drawn, not by where the simulation last left them. Before this fix, a steered body could vanish once it walked past its recorded spot.
- **Experiments and investigations.** A browser run compared unlimited food and a blessing with doing nothing, over 9 histories of a month. It left the world unchanged, kept one history as a branch at the right day, then investigated a rise in opinion over a year. The rerun reproduced the record exactly before testing luck and conditions. A unit test checks that a kept history replays from its branch to the same fingerprint.
- **Death.** Unit tests send souls to the realm their lives earned while living beliefs stay untouched. A soul is reborn remembering, keeps its identity through a second death, and the same moment replays to an identical world. Dreams reach the bereaved and shift their beliefs toward the truth. A frozen town gets no rebirths or dreams until it resumes, and then gets both. The 100-year world was run on three seeds against the previous release: one diverged after 40 years by chance and the other two ended within 3% of it.
- **Models and camera.** Version 0.5.0 replaced the cubes with rounded shapes, and 0.5.1 restores the originals. The default planet view draws 319,000 triangles again, the same as before the change. The shoulder camera used to check only the ground, so overhanging roofs could swallow it. It now traces the line from the head to the camera against the blocks themselves. In 26 looks around a town, turning and walking, the camera was never inside a block. Unit tests cover the tracing.
- **Ten visual rounds.** Each round was judged on the same fixed set of views: town, close, wide, coast, dusk, night and globe. Faults found this way were speckled leaves from an unstable hash, sky colours that skipped colour conversion, a seam in the starfield, and a globe that did not redraw when only the hour changed. The default view draws 424,000 triangles in 86 calls, against 319,000 in 84 before. In the software renderer it runs about 19% slower, and about 9% slower at low quality, which leaves out the pixel textures. On a Radeon integrated GPU both versions ran at hundreds of frames per second. It has not been measured on a phone.
- **Playtest before Milestone 6.** On a Radeon integrated GPU the game held 60 frames per second while panning, zooming and running a week each second, also in a town 60 years old. The first landing froze for 485 ms while shaders compiled. They now compile during the globe view, and the worst frame of a landing was 67 to 84 ms. Zooming in from the globe did nothing while the pointer rested on a town label, and now lands in 3 notches. In a town of 190, overlapping people fell from 117 to 42, a count that includes people hidden indoors. Every biome, season, era, ruins, rain, an underwater town, an island world and phone screens in both directions were looked over. A random player made 683 taps, drags, keys and commands on desktop and phone layouts without an error. Ninety seconds at a week per second kept 60 frames per second and steady memory. Entering a command can still pause for about 0.2 seconds and a year's skip for about 0.25. No real phone has been measured.
- **World generation.** Measured on the opening world before and after: one-tile specks of land fell from 153 to 0, puddles from 95 to 0, bumps and pits from 3.4% of land to 0.01%, river tiles beside sheer walls from 94% to 2.5%, one-tile-wide river from 79% to 17%, and towns with water within six tiles from 3 of 4 to none. Other seeds measured alike, and a unit test holds four worlds of three sizes to this. Generating the opening world takes about 0.26 seconds, up from 0.11. Over 100 years on three seeds, population ended higher on each (1,734, 1,765 and 1,519 against 1,458, 1,432 and 1,252) and starvation deaths fell from 215 to 57.
- **Tests changed with the maps.** Five tests relied on accidents of the old land, such as a weak neighbour or a child who had not learned farming, and now set up what they need. One was weakened: it held that a starving town with an ally ends healthier than one at war. Across nine seeds an ally always brought more food, but health went either way, in the old worlds as well as the new, so only the food is checked. In that famine fewer people also survived than on the old maps, about 19 against 25 on average over seven or fewer seeds each.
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

Two faults behind the earlier peace were found and fixed: trust between towns rose forever, so no quarrel could last, and storehouses ignored how much people eat. Famine used to kill whole towns within days of each other because everyone received an identical ration. The scarcity test was rewritten on purpose, because people now work their way out of a shortage that used to be fatal. Since 0.4.3 it holds the average number of survivors to at least 15 and every single town to at least 8. Before gatherers learned to choose patches they can reach, one world at war kept only 11 people and the mean over eight worlds fell to 22. With that fixed, the eight worlds average 25.3 survivors at war and 26.5 with an ally, against 24.8 and 26.1 in 0.4.2. Single worlds range from 13 to 40.

## Time and motion

`tests/clock.test.ts` checks how the clock reads, that new worlds wake at 07:00 and older saves at 08:00, and that the hour of day never changes the simulation. Screenshots of one town a moment apart, at real time and at one hour and one day per second, showed figures in new places each time and lit windows at night. These were checked by eye. No test measures the motion on screen.

## Walking

`tests/walking.test.ts` covers how people find their way. Walkers go around a house, take a ramp instead of a cliff and keep to a road when one runs nearby. Nobody walks to an island ringed by open water, but a swimmer does, and so does anyone once a bridge is built. Someone caught inside a lot walks out, and someone shut in by a new house squeezes past its corner only when no other way exists. In a living town over 20 days, under 1% of moves end inside a building and nobody awake stands still for 8 days.

A separate measure followed every waking move for 40 days in three default worlds of 144 people, comparing 0.4.1 with 0.4.3. Moves that crossed a building fell from 0.89–1.32% to 0.02–0.04%. Moves up a cliff fell from 0–0.19% to 0–0.02%, and moves across open water from 0–0.38% to 0–0.02%. People standing still for five days or more fell from 3–7 to 0–1. Someone working in one place, such as a priest at prayer, also counts as standing still.

Three faults were found along the way. A builder sent to a site across water stood still forever, so unreachable goals are now given up for somewhere nearby. A child pushed into a neighbouring lot could not leave it, so people may now walk out through the walls of a lot they stand in. An avatar sent to a spot where a house later went up never arrived, so its doorstep now counts as arriving.

The most serious fault showed only over a century. In the benchmark world, 460 people starved in two famines in years 81–94 that 0.4.2 never had. Gatherers kept choosing the richest patch within four tiles even when it lay across water, up a cliff or under a house. 0.4.2 walked them straight there and let them graze inside buildings. With real paths they ended up on bare ground nearby. Big towns gathered about 8% less food a day, and one gathered 0.4 food per gatherer instead of 2.4. Gatherers now choose only open patches they can walk to. With 600 people, food per gatherer a day went from 3.05 in 0.4.2 and 2.82 before the fix to 2.99 after it. The century world now ends with 1,764 people and nobody starving.

Two tests were adjusted because towns now feed themselves differently, not because anything broke. The normal world in the no-hunger test does food work in 95 sampled moments instead of 200, so it must now exceed 40, against zero without hunger. The test world for “Share knowledge with an ally” is prepared with sanitation, because every town there already knows cartography.

## Civilization behavior

`tests/civilization.test.ts` covers biology, learning, knowledge, money, language, politics and land.

- **Cooperation and conflict.** One world is copied. Both copies get bare land and the same failed harvest in the same town, beside the same well-stocked neighbor. The allied town imports food and keeps more people alive than the town at war. Total stability is also higher.
- **No hunger.** Farming and gathering stop, fields fall to ruin and some residents take up study.
- **Learning.** A town keeps an institution when residents' lives improved and drops it when they worsened.
- **Money.** Coins held by treasuries, purses and firms stay constant through 600 days of society steps.
- **Replay.** A world saved to JSON and resumed in different step sizes matches uninterrupted play exactly.

Testing also found and fixed faults: towns at war still shared discoveries and accepted each other's migrants, towns voted on a single night's sleep, powers containing words such as "to" could not be aimed by name, and new war or trade arcs did not appear while paused.

[First person](../screenshots/first-person.png) · [Timelines](../screenshots/timelines.jpg) · [Comparison](../screenshots/lab.jpg) · [Investigation](../screenshots/inquiry.jpg) · [Death](../screenshots/beyond.jpg) · [Orbit](../screenshots/planet.jpg) · [Powers](../screenshots/powers.jpg) · [Society](../screenshots/society.jpg) · [Faith](../screenshots/faith.jpg) · [Doctrine](../screenshots/doctrine.jpg) · [Avatar](../screenshots/avatar.jpg) · [Presence](../screenshots/presence.jpg) · [Human nature](../screenshots/premises.jpg) · [Village](../screenshots/village.jpg) · [Inhabitant](../screenshots/inhabitant.jpg) · [Family](../screenshots/family.jpg) · [Species](../screenshots/species.jpg) · [Founder](../screenshots/founder.jpg) · [Drought preview](../screenshots/forecast.jpg) · [Creation](../screenshots/creation.jpg) · [Phone](../screenshots/mobile.jpg) · [Phone editor](../screenshots/mobile-species.jpg)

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

## Disasters

Checked on 0.6.0, where all 225 unit tests, 18 power checks and 11 browser suites passed. `tests/disasters.test.ts` has twelve tests: reading ordinary words, places and lengths, calming one disaster by name, volcano cones and later fertility, how far a tsunami reaches, running and sheltering, distrust that fades with memory, spreading fire, kind things falling, exact replay without touching the world's luck, natural rates, and worlds saved before disasters existed. `npm run test:disasters` drives the preview, warnings, disasters page, calming and settings in a browser at two sizes.

A hundred years on four seeds, with ordinary natural disasters, against 0.5.4 without them:

| Seed | People after 100 years, 0.6.0 | 0.5.4 | Deaths from disasters |
| --- | --- | --- | --- |
| alpha | 1,695 | 1,765 | 37 drowned |
| beta | 1,556 | 1,519 | 19 drowned, 1 of cold |
| gamma | 1,242 | 1,669 | 28 meteors, 4 burned, 3 of heat or exposure |
| delta | 1,666 | 1,933 | 2 drowned, 1 of heat |

Starvation also changed, from 0 to 351 in delta and from 247 to 186 in gamma. Four seeds are too few to say how much of that comes from disasters.

On Radeon integrated graphics at 1366×768, the median frame stayed at 16.7 ms with twelve disasters around one town. The 95th percentile was 17.0 ms and the worst frame 67 ms. Three random players with disasters among their commands made 507 actions without an error. A preview now opens in 4 to 19 ms and its estimate follows within 0.3 seconds. The whole wait used to come before anything appeared.

Pictures found faults the tests did not: wildfires died after two or three trees, an eclipse barely darkened the day, locusts were too small to see, and storm clouds hid the town up close. All four are fixed. The sounds of disasters have not been listened to.

## The Mirren famine

With 2,000 starting people on the 512×256 Elysium planet, all 143 residents of Mirren used to starve in the first year. Since 0.4.2 nobody does. The generator placed them on a tropical island with 242 land cells among the nearest 33×33 and only 15 eligible building centers. The town began with a well, a workshop and two houses, and no farms. Once the land nearby is taken, people now walk farther to build, and Mirren had 17 farms by the end of the year. In the control branch all 143 lived, with 2,033 rations left in 0.4.2 and 2,024 in 0.4.3. No special case for Mirren was added. Later years were not checked.

## Not verified

Hardware GPU frame rates, physical phones, Safari, sustained audio, long-session memory and opening the standalone file by double-click.
