/** Everyday words and the exact commands they most plainly ask for. Data only. */
export type Say = string | ((single: boolean) => string)
export type Table = [RegExp, Say][]

/** Things that can simply be asked for by name. */
export const things: Table = [
  [/^(?:town|settlement|colony|community|outpost|tribe|camp|new home|base)s?$/, 'Found a town here'],
  [/^(?:village|hamlet)s?$/, 'Found a village here'],
  [/^(?:city|cities|metropolis|capital|civili[sz]ation|empire|country|nation)$/, 'Found a city here'],
  [/^(?:rain|rains|raining|storm|rainstorm|thunderstorm|wet weather)$/, 'Make it rain'],
  [/^(?:snow|snowing|snowfall|winter|blizzard|ice age)$/, 'Set temperature to -5'],
  [/^(?:sun|sunshine|summer|sunny weather|heat|heat ?wave|warmth)$/, 'Raise temperature by 8'],
  [/^(?:drought|dry weather|dry spell)$/, 'Stop rainfall'],
  [
    /^(?:person|people|humans?|villagers?|citizens?|settlers?|population|folks|men|women|man|woman|residents?|life)$/,
    'Spawn 10 humans',
  ],
  [/^(?:adam and eve|couple|first humans)$/, 'Spawn two humans'],
  [/^(?:food|bread|meals?|supplies|crops|grain|rations|harvest)$/, 'Give 500 food'],
  [/^(?:wood|logs|timber|lumber)$/, 'Give 200 wood'],
  [/^(?:stones?|rocks?|materials|resources)$/, 'Give 200 stone'],
  [/^(?:money|coins?|gold|cash|riches|wealth)$/, 'Mint coins'],
  [/^(?:trees?|forests?|woods|jungle|plants|nature|vegetation)$/, 'Plant a forest here'],
  [/^(?:mountains?|hills?)$/, 'Create a mountain here'],
  [/^(?:volcano|volcanoes|islands?)$/, 'Raise a volcanic island here'],
  [/^(?:lakes?|pond|water|pool)$/, 'Create a lake here'],
  [/^(?:rivers?|stream)$/, 'Carve a river here'],
  [/^(?:desert|sand)$/, 'Create a desert here'],
  [/^(?:beach|land)$/, 'Reclaim the coast here'],
  [/^(?:floods?|tsunami|tidal wave)$/, 'Flood the lowlands here'],
  [/^(?:wildfires?|fires?)$/, 'Start a wildfire here'],
  [/^(?:earthquakes?|quakes?|tremor)$/, 'Shake the earth here'],
  [/^(?:lightning|lightning bolt|thunder|thunderbolt|lightning strike)$/, 'Strike lightning here'],
  [/^(?:meteors?|asteroids?|comet|meteor strike|crater)$/, 'Drop a meteor here'],
  [/^(?:plague|disease|sickness|illness|virus|pandemic|epidemic)$/, 'Send a plague'],
  [/^(?:famine|crop failure|locusts)$/, 'Blight the crops here'],
  [/^(?:wars?|battle|fight|conflict|fighting)$/, 'Declare war'],
  [/^(?:peace|truce)$/, 'Negotiate a truce'],
  [/^(?:alliance|allies)$/, 'Form an alliance'],
  [/^(?:church|churches|temples?|shrine|cathedral|mosque|altar)$/, 'Build a temple here'],
  [/^(?:houses?|homes?|huts?|cabin|housing|shelter|buildings?|place to live)$/, 'Build a house here'],
  [/^(?:farms?|fields?)$/, 'Build a farm here'],
  [/^(?:market|shops?|stores?|marketplace)$/, 'Build a market here'],
  [/^(?:workshop|factory|factories|smithy|forge)$/, 'Build a workshop here'],
  [/^(?:tower|castle|wall|fort|watchtower)$/, 'Build a tower here'],
  [/^wells?$/, 'Build a well here'],
  [/^(?:windmill|mill)$/, 'Build a windmill here'],
  [/^(?:schools?|university|college)$/, 'Open a school'],
  [/^(?:library|archive|books)$/, 'Build an archive'],
  [/^(?:business|company|companies|firm)$/, 'Charter a business'],
  [/^(?:roads?|bridges?|path|street|highway)$/, 'Build a road here'],
  [/^(?:religion|faith|cult|belief)$/, 'Found a religion'],
  [/^(?:prophet|messenger|messiah)$/, 'Make this person a prophet'],
  [/^(?:bible|scripture|holy book|commandments)$/, 'Write a sacred text'],
  [/^(?:king|queen|kingdom|monarch|ruler|royal family)$/, 'Establish a monarchy'],
  [/^(?:leader|president|elections?|vote|mayor)$/, 'Hold an election'],
  [/^(?:democracy|republic)$/, 'Proclaim a republic'],
  [/^(?:dictator|dictatorship)$/, 'Install a dictator'],
  [/^(?:revolution|revolt|rebellion|riot|uprising)$/, 'Inspire a revolution'],
  [/^(?:army|soldiers|guns?|weapons?|swords|military|warriors|guards)$/, 'Raise a militia'],
  [/^(?:animals?|cows?|sheep|livestock|cattle|pigs?|chickens?)$/, 'Domesticate livestock'],
  [
    /^(?:baby|babies|child|children|kids?)$/,
    (single) => (single ? 'Grant them a child' : 'Set fertility to 2×'),
  ],
  [/^(?:wings|flight|power of flight|ability to fly)$/, 'Let humanity fly'],
  [/^(?:gills|fins|mermaids?|underwater cities)$/, 'Let humanity live from the sea'],
  [
    /^(?:immortality|eternal life)$/,
    (single) => (single ? 'Make this person immortal' : 'Make everyone immortal'),
  ],
  [/^(?:festival|party|feast|celebration|holiday)$/, 'Establish a harvest feast'],
  [/^(?:art|music|paintings?|culture)$/, 'Inspire a masterpiece'],
  [/^(?:technology|tech|science|engineering|machines)$/, 'Reveal engineering'],
  [/^(?:electric power|lights)$/, 'Reveal electricity'],
  [/^(?:medicine|doctors?|hospitals?)$/, 'Reveal medicine'],
  [/^(?:explorers?|expedition|exploration)$/, 'Start an expedition'],
  [/^(?:oxygen|air)$/, 'Set oxygen to 30%'],
  [/^(?:miracle|wonder|sign)$/, 'Manifest here'],
]

/** Things that can be stopped or taken away. */
export const endings: Table = [
  [/^(?:rain|raining|rainfall|storm|snow|snowing)$/, 'Stop rainfall'],
  [/^drought$/, 'Restore rainfall'],
  [/^(?:wars?|fighting|battle|conflict|violence)$/, 'Negotiate a truce'],
  [/^(?:diseases?|sickness|illness|plague|virus|being sick|getting sick)$/, 'Eliminate disease'],
  [/^(?:death|dying|aging|getting old)$/, 'Make everyone immortal'],
  [/^(?:hunger|famine|starvation|starving|eating|need to eat)$/, 'Remove the need for food'],
  [/^(?:sleep|sleeping|need to sleep)$/, 'Make everyone sleepless'],
  [/^(?:taxes|tax|taxation)$/, 'Abolish income tax'],
  [/^(?:trees?|forest|woods)$/, 'Clear the forest here'],
  [/^(?:river|lake|flood|water)$/, 'Dry up the river here'],
  [/^(?:roads?|bridge)$/, 'Remove the roads here'],
  [
    /^(?:this |that )?(?:building|house|temple|farm|market|workshop|tower|windmill|church|home)s?$/,
    'Demolish this building',
  ],
  [/^(?:this |that )?(?:town|city|village|settlement)s?$/, 'Reduce this place to ruins'],
  [/^(?:king|leader|ruler|dictator|queen)$/, 'Depose the ruler'],
  [/^prophet$/, 'Release this prophet'],
  [/^(?:poverty|inequality)$/, 'Redistribute wealth'],
  [/^(?:mountains?|hills?)$/, 'Level the ground here'],
]

/** What people, or one person, can be made to be or do. */
export const states: Table = [
  [/^(?:fly|flying|able to fly|birds?)$/, 'Let humanity fly'],
  [
    /^(?:swim|live underwater|live in (?:water|sea|ocean)|breathe underwater|amphibious|fish|aquatic)$/,
    'Let humanity live from the sea',
  ],
  [
    /^(?:immortal|live forever|never die|invincible|not die|unable to die)$/,
    (single) => (single ? 'Make this person immortal' : 'Make everyone immortal'),
  ],
  [/^mortal$/, (single) => (single ? 'Make this person mortal' : 'Make everyone mortal')],
  [/^(?:die|dead|drop dead)$/, (single) => (single ? 'Take this life' : 'End every life in this town')],
  [
    /^(?:happy|happier|joyful|cheerful|feel (?:good|better)|blessed|content)$/,
    (single) => (single ? 'Bless this person' : 'Bless everyone'),
  ],
  [
    /^(?:healthy|healthier|better|well|healed)$/,
    (single) => (single ? 'Heal this person' : 'Heal everyone'),
  ],
  [/^(?:sick|ill|diseased)$/, (single) => (single ? 'Smite this person' : 'Send a plague')],
  [
    /^(?:suffer|hurt|punished|miserable|sad|cursed)$/,
    (single) => (single ? 'Smite this person' : 'Smite everyone'),
  ],
  [
    /^(?:smart|smarter|intelligent|clever|genius|wise|wiser|educated)$/,
    (single) => (single ? 'Spark curiosity' : 'Open a school'),
  ],
  [
    /^(?:strong|stronger|powerful|muscular)$/,
    (single) => (single ? 'Set strength of this person to 2×' : 'Set strength to 1.5×'),
  ],
  [
    /^(?:fertile|(?:have|make) (?:babies|kids|children|baby|child)|breed|reproduce|multiply|pregnant)$/,
    (single) => (single ? 'Grant them a child' : 'Set fertility to 2×'),
  ],
  [
    /^(?:fight|fighting|go to war|attack|attack each other|fight each other|hate each other|hate|angry|violent)$/,
    (single) => (single ? 'Start a feud' : 'Declare war'),
  ],
  [
    /^(?:peaceful|friendly|friends|get along|be friends|nice|kind|kinder|love each other)$/,
    (single) => (single ? 'Forge a friendship' : 'Negotiate a truce'),
  ],
  [/^(?:rich|richer|wealthy)$/, 'Mint coins'],
  [/^(?:equal|fair)$/, 'Redistribute wealth'],
  [
    /^(?:love me|worship me|worship|believe in me|believe|religious|pray|pray to me|respect me|fear me|faithful|devout|know me|see me)$/,
    (single) => (single ? 'Kindle devotion' : 'Reveal myself'),
  ],
  [
    /^(?:sleepless|never sleep|not sleep|not need sleep|stop sleeping)$/,
    (single) => (single ? 'Make this person sleepless' : 'Make everyone sleepless'),
  ],
  [/^(?:hungry|hungrier|starve)$/, (single) => (single ? 'Induce hunger' : 'Double every appetite')],
  [
    /^(?:not hungry|not need food|never eat|never (?:be )?hungry|stop eating)$/,
    'Remove the need for food',
  ],
  [/^(?:young|younger|young again)$/, 'Restore youth'],
  [/^(?:sleep|asleep|sleepy|go to sleep)$/, 'Give sweet dreams'],
  [/^(?:brave|braver|bold|courageous)$/, 'Inspire courage'],
  [
    /^(?:hardworking|work harder|work|productive)$/,
    (single) => (single ? 'Inspire diligence' : 'Fund public works'),
  ],
  [/^(?:king|queen|leader|ruler|boss|president|mayor|in charge)$/, 'Make this person leader'],
  [/^(?:prophet|messenger|holy)$/, 'Make this person a prophet'],
  [/^(?:free|vote|democratic)$/, 'Proclaim a republic'],
  [/^(?:lonely|solitary|antisocial|alone|loners)$/, 'Make humanity solitary'],
  [/^(?:social|sociable|closer)$/, 'Make humanity crave company'],
  [
    /^(?:live longer|longer lives|live long)$/,
    (single) => (single ? 'Set lifespan of this person to 150 years' : 'Set lifespan to 150 years'),
  ],
  [/^(?:move|leave|explore|travel|migrate|spread out|expand)$/, 'Start an expedition'],
  [/^(?:eat sunlight|photosynthesi[sz]e)$/, 'Let bodies feed on sunlight'],
  [/^(?:speak different languages|confused)$/, 'Confuse their speech'],
]

/** How the weather, or the world, can be. */
export const skies: Table = [
  [/^(?:hot|hotter|warm|warmer|heat up|summer|sunny)$/, 'Raise temperature by 8'],
  [/^(?:scorching|boiling|burning|burn)$/, 'Set temperature to 45'],
  [/^(?:cold|colder|cool|cooler|chilly)$/, 'Lower temperature by 8'],
  [/^(?:snow|snowy|snowing|freezing|freeze|winter|icy|frozen)$/, 'Set temperature to -5'],
  [/^(?:wet|wetter|rainy|rain|raining|storm|stormy)$/, 'Make it rain'],
  [/^(?:dry|drier|stop raining)$/, 'Stop rainfall'],
  [/^(?:normal|normal temperature)$/, 'Reset temperature'],
  [/^(?:green|greener|fertile)$/, 'Fertilize the soil here'],
  [/^(?:flat|flatter)$/, 'Level the ground here'],
]

/** Whole sayings that fit no pattern above. */
export const sayings: Table = [
  [
    /^(?:turn|crank) (?:up|on) (?:heat|temperature)$|^(?:warm|heat)(?: up)?(?: (?:planet|world|it|things|up))*$/,
    'Raise temperature by 8',
  ],
  [
    /^(?:turn|crank) (?:down|off) (?:heat|temperature)$|^(?:cool|chill)(?: (?:planet|world|it|things|down))*$/,
    'Lower temperature by 8',
  ],
  [/^(?:let|make) it stop raining$/, 'Stop rainfall'],
  [
    /^feed(?: (?:him|her|them|everyone|everybody|people|humans|humanity|villagers|population|this (?:person|guy|man|woman|human|villager|one)|that (?:person|guy|man|woman))| this town)?$/,
    'Give 500 food',
  ],
  [
    /^(?:help|save|bless|protect|love)(?: this| that)? (?:town|city|village|place|world|people|everyone|them|humanity)$/,
    (single) => (single ? 'Bless this person' : 'Bless everyone'),
  ],
  [/^(?:help|save|bless|love) (?:him|her|this person)$/, 'Bless this person'],
  [/^(?:curse|punish|hurt|harm|smite) this (?:town|city|village|settlement)$/, 'Send a plague'],
  [
    /^(?:heal|cure) (?:him|her|them|everyone|everybody|people|humans|humanity|villagers|population|this (?:person|guy|man|woman|human|villager|one)|that (?:person|guy|man|woman))$/,
    (single) => (single ? 'Heal this person' : 'Heal everyone'),
  ],
  [
    /^(?:curse|punish|hurt|harm|smite|torture) (?:him|her|them|everyone|everybody|people|humans|humanity|villagers|population|this (?:person|guy|man|woman|human|villager|one)|that (?:person|guy|man|woman))$/,
    (single) => (single ? 'Smite this person' : 'Smite everyone'),
  ],
  [
    /^(?:kill|murder|slay|wipe out|exterminate|eliminate|destroy|end) (?:everyone|everybody|people|them|humans|humanity|villagers|all of them|life|population)$|^(?:genocide|apocalypse|armageddon|doomsday)$/,
    (single) => (single ? 'Take this life' : 'End every life in this town'),
  ],
  [
    /^(?:kill|murder|slay|execute) (?:him|her|this (?:person|guy|man|woman|human|villager|one)|that (?:person|guy|man|woman))$/,
    'Take this life',
  ],
  [
    /^(?:flood|drown) (?:this |that )?(?:town|city|village|place|land|area|them|everyone|people)$/,
    'Flood the lowlands here',
  ],
  [
    /^(?:burn|set fire to|ignite)(?: down)? (?:this |that )?(?:town|city|village|place|land|area|them|everyone|people|forest|trees|woods|it|everything)(?: down)?$/,
    'Start a wildfire here',
  ],
  [
    /^(?:zap|electrocute|strike)(?: (?:him|her|them|everyone|everybody|people|humans|humanity|villagers|population|this (?:person|guy|man|woman|human|villager|one)|that (?:person|guy|man|woman))| here)?(?: with lightning)?$/,
    'Strike lightning here',
  ],
  [/^shake(?: (?:ground|land|earth|world|planet))?$/, 'Shake the earth here'],
  [
    /^(?:destroy|ruin|wreck|crush|flatten|nuke|bomb|smash|blow up|annihilate|raze)(?: down)?(?: this| that)? (?:town|city|village|settlement|place|everything)$/,
    'Reduce this place to ruins',
  ],
  [
    /^(?:destroy|demolish|remove|delete|tear down|knock down|smash|break|blow up)(?: this| that| it| selected)*(?: (?:building|house|temple|church|farm|market|workshop|tower|windmill|one))?$/,
    'Demolish this building',
  ],
  [/^(?:repair|rebuild|fix)(?: this| that)? (?:town|city|village|ruins)$/, 'Restore the ruins'],
  [
    /^(?:improve|upgrade|modernize|beautify)(?: this| that)? (?:town|city|village|place)$/,
    'Renovate the settlement',
  ],
  [/^(?:cut|chop)(?: down)? (?:trees?|forest|woods)$/, 'Clear the forest here'],
  [/^(?:raise|lift)(?: up)? (?:land|ground|earth|terrain)$/, 'Create a mountain here'],
  [
    /^(?:lower|flatten|level|smooth)(?: out)? (?:land|ground|earth|terrain|this|area)$/,
    'Level the ground here',
  ],
  [/^dig(?: (?:hole|canyon|valley))?$/, 'Carve a canyon here'],
  [
    /^(?:make |help |let )?(?:crops|plants|farms|harvest|food) (?:grow|better|faster|grow faster)$/,
    'Fertilize the soil here',
  ],
  [
    /^(?:make |help |let )?(?:this )?(?:town|city|village|settlement|population) (?:bigger|larger|grow|grow faster)$|^(?:grow|expand) (?:this )?(?:town|city|village|settlement|population)$/,
    'Spawn 10 humans',
  ],
  [/^water (?:crops|land|plants|farms|soil)$/, 'Irrigate the land here'],
  [/^(?:show|reveal) (?:me|myself|yourself|god|you)(?: to .*)?$/, 'Manifest here'],
  [/^(?:hide|go away|vanish)$/, 'Withdraw my presence'],
  [
    /^(?:walk|walk around|walk with them|walk among (?:people|humans)|go down|visit|come down|live among them|explore|(?:be|become|play|play as|control|possess|live as|turn into)(?: as)? (?:human|person|mortal|villager|one of them|citizen|them|character|man|woman|someone|people))$/,
    'Walk among them',
  ],
  [/^(?:unite|merge) (?:religions?|faiths?|churches)$/, 'Unite the faiths'],
  [/^(?:connect|link|join) (?:towns|cities|villages)$/, 'Build a road here'],
  [/^(?:trade|help trade)$/, 'Organize trade caravans'],
  [/^tax(?: (?:people|them|everyone|rich|wealthy))?$/, 'Tax the rich'],
  [/^(?:crown|coronate) (?:him|her|this (?:person|guy|man|woman))$/, 'Make this person leader'],
]

export const lores: [RegExp, string][] = [
  [/farm|agricultur|plant|crops/, 'Teach agriculture'],
  [/\bread|writ|alphabet/, 'Invent writing'],
  [/print/, 'Invent the printing press'],
  [/electric|computer|internet/, 'Reveal electricity'],
  [/steam|engine\b|train/, 'Reveal steam power'],
  [/metal|iron|bronze|smith|tools?/, 'Reveal metallurgy'],
  [/engineer|machine|technolog/, 'Reveal engineering'],
  [/medicine|doctor/, 'Reveal medicine'],
  [/herb/, 'Reveal medicinal herbs'],
  [/chemi|gunpowder|explosive/, 'Reveal chemistry'],
  [/build|mason|brick/, 'Teach masonry'],
  [/irrigat/, 'Teach irrigation'],
  [/\bmaps?\b|sail|navigat/, 'Teach cartography'],
  [/clean|hygiene|sanit|wash/, 'Teach sanitation'],
  [/livestock|herding/, 'Domesticate livestock'],
  [/mill|bak/, 'Teach grain milling'],
]

/** Requests about the game itself, such as time and menus, rather than the world. */
export const errands: [RegExp, string][] = [
  [
    /^(?:talk|speak|preach)(?: (?:to|with) (?:them|people|everyone|humans|humanity|villagers))?$/,
    'proclaim',
  ],
  [/^(?:pause|stop time|freeze time|stop|pause time|pause game|wait)$/, 'speed:0'],
  [/^(?:play|resume|unpause|start time|continue|resume time|normal speed)$/, 'speed:1'],
  [
    /^(?:speed up|faster|go faster|speed up time|speed time up|fast forward|make time (?:go )?faster)$/,
    'speed:5',
  ],
  [/^(?:fastest|max speed|super fast|full speed|maximum speed)$/, 'speed:25'],
  [/^(?:slow down|slower|slow time|slow down time)$/, 'speed:1'],
  [
    /^(?:help|commands|powers|what do|what do you do|what do i do|show powers|menu|list|ideas|how play|how do play|what now)$/,
    'powers',
  ],
  [/^(?:save|save game|save world|load|load game|saves)$/, 'worlds'],
  [/^(?:restart|reset world|start over|(?:(?:create|make|start) )?new (?:world|game|planet))$/, 'new'],
  [/^(?:settings|options|sound|graphics)$/, 'settings'],
  [/^(?:show planet|globe|zoom out|planet view|see planet|space)$/, 'globe'],
  [
    /^(?:(?:create|make|design|add|spawn|invent) )?(?:(?:some|new|my own) )*(?:species|aliens?|creatures?|race|monsters?|elves|dwarves|orcs)$/,
    'species',
  ],
  [/^(?:(?:show|see|view|open) )?(?:history|timeline|what happened|events)$/, 'history'],
  [/^(?:(?:show|see|view|open) )?(?:religions|faiths|beliefs)$/, 'faith'],
  [/^(?:go back|undo|rewind|go back in time|undo that|time travel)$/, 'time'],
  [
    /^(?:(?:make|turn|change)(?: it)? )?(?:night|day|nighttime|daytime|dark)$|^let there be light$/,
    'settings',
  ],
]
