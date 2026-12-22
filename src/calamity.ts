// What a disaster can be. Nothing here is a finished disaster: there are things a calamity can
// be made of, and shapes it can take. A volcano is lava and ash in the shape of an eruption, a
// blizzard is ice and wind in the shape of a storm, and a tornado of fire is exactly that. Words
// this module has never heard of still work, as heavy objects under the name they were given.

export type Form =
  | 'rain'
  | 'storm'
  | 'whirl'
  | 'wave'
  | 'flood'
  | 'cloud'
  | 'swarm'
  | 'quake'
  | 'eruption'
  | 'strike'
  | 'shower'
  | 'slide'
  | 'pit'
  | 'blaze'
  | 'spell'

/** What one day of full exposure does, at ordinary strength. */
export type Matter = {
  /** Harm to a body in the open, and how much a roof keeps out, from 0 to 1. */
  harm: number
  roof: number
  /** Chance that a building gives way, or that a tree dies. */
  build?: number
  tree?: number
  /** Change to wild food, fertility and soil water. */
  food?: number
  soil?: number
  wet?: number
  /** Degrees added to the air. */
  heat?: number
  /** Chance to set trees and roofs alight. */
  burn?: number
  /** Coins that people pick up. */
  coins?: number
  /** What a death is put down to. */
  cause: string
  color: number
  glow?: boolean
  /** Size of one falling piece, in tiles: width, height. */
  piece: [number, number]
}

export const matters = {
  water: {
    harm: 0.6,
    roof: 1,
    build: 0.003,
    food: -1,
    wet: 0.3,
    cause: 'the storm',
    color: 0x9fd4ff,
    piece: [0.035, 0.5],
  },
  fire: {
    harm: 20,
    roof: 0.45,
    build: 0.08,
    tree: 0.22,
    food: -22,
    soil: -0.01,
    wet: -0.2,
    heat: 9,
    burn: 0.3,
    cause: 'burning',
    color: 0xff7a1f,
    glow: true,
    piece: [0.12, 0.2],
  },
  lava: {
    harm: 55,
    roof: 0.1,
    build: 0.4,
    tree: 0.7,
    food: -60,
    soil: -0.05,
    wet: -0.3,
    heat: 12,
    burn: 0.6,
    cause: 'lava',
    color: 0xff5a14,
    glow: true,
    piece: [0.22, 0.22],
  },
  ice: {
    harm: 7,
    roof: 0.85,
    build: 0.006,
    tree: 0.008,
    food: -8,
    heat: -14,
    cause: 'the cold',
    color: 0xeaf7ff,
    piece: [0.1, 0.09],
  },
  hail: {
    harm: 8,
    roof: 0.92,
    build: 0.014,
    tree: 0.02,
    food: -16,
    wet: 0.05,
    heat: -4,
    cause: 'hailstones',
    color: 0xdff2ff,
    piece: [0.1, 0.1],
  },
  acid: {
    harm: 6,
    roof: 0.9,
    build: 0.012,
    tree: 0.05,
    food: -14,
    soil: -0.016,
    cause: 'acid burns',
    color: 0xa6f03c,
    glow: true,
    piece: [0.04, 0.42],
  },
  poison: {
    harm: 17,
    roof: 0.35,
    tree: 0.03,
    food: -9,
    soil: -0.006,
    cause: 'poisoned air',
    color: 0x8fd14a,
    piece: [0.09, 0.09],
  },
  ash: {
    harm: 4,
    roof: 0.7,
    build: 0.01,
    tree: 0.012,
    food: -10,
    soil: 0.004,
    heat: -4,
    cause: 'choking ash',
    color: 0x6d6a6c,
    piece: [0.07, 0.05],
  },
  sand: {
    harm: 4.5,
    roof: 0.82,
    build: 0.004,
    tree: 0.008,
    food: -8,
    soil: -0.004,
    wet: -0.06,
    heat: 3,
    cause: 'the sandstorm',
    color: 0xe0b56a,
    piece: [0.09, 0.04],
  },
  stone: {
    harm: 15,
    roof: 0.7,
    build: 0.05,
    tree: 0.05,
    food: -5,
    cause: 'falling stones',
    color: 0x8b8078,
    piece: [0.2, 0.2],
  },
  lightning: {
    harm: 2.4,
    roof: 0.75,
    build: 0.012,
    tree: 0.012,
    burn: 0.015,
    cause: 'lightning',
    color: 0xf6f3c4,
    glow: true,
    piece: [0.05, 0.6],
  },
  wind: {
    harm: 4,
    roof: 0.85,
    build: 0.022,
    tree: 0.04,
    food: -3,
    cause: 'the wind',
    color: 0xdfe9ee,
    piece: [0.5, 0.02],
  },
  insects: {
    harm: 1,
    roof: 0.9,
    tree: 0.004,
    food: -38,
    soil: -0.001,
    cause: 'the swarm',
    color: 0x6f7a2a,
    piece: [0.07, 0.05],
  },
  beasts: { harm: 3, roof: 0.8, food: -7, cause: 'the creatures', color: 0x5aa04a, piece: [0.14, 0.1] },
  blood: {
    harm: 1.4,
    roof: 0.95,
    food: -7,
    wet: 0.08,
    soil: -0.003,
    cause: 'sickness',
    color: 0xb3121f,
    piece: [0.04, 0.4],
  },
  dark: { harm: 0, roof: 1, food: -7, heat: -7, cause: 'the dark', color: 0x15131f, piece: [0.1, 0.1] },
  heat: {
    harm: 2.2,
    roof: 0.5,
    tree: 0.003,
    food: -6,
    wet: -0.09,
    heat: 13,
    cause: 'the heat',
    color: 0xffb35a,
    piece: [0.03, 0.03],
  },
  drought: {
    harm: 0,
    roof: 1,
    food: -5,
    wet: -0.12,
    heat: 4,
    cause: 'the drought',
    color: 0xd8a860,
    piece: [0.03, 0.03],
  },
  plenty: {
    harm: 0.2,
    roof: 1,
    food: 32,
    soil: 0.001,
    cause: 'the crush',
    color: 0xe9c07a,
    piece: [0.15, 0.1],
  },
  beauty: { harm: 0, roof: 1, food: 1, cause: 'wonder', color: 0xf7a8cc, piece: [0.09, 0.03] },
  coins: {
    harm: 3,
    roof: 0.95,
    coins: 1.5,
    cause: 'falling gold',
    color: 0xffcf3f,
    glow: true,
    piece: [0.09, 0.04],
  },
  objects: {
    harm: 9,
    roof: 0.85,
    build: 0.012,
    tree: 0.01,
    food: -3,
    cause: 'falling objects',
    color: 0xc9b8a4,
    piece: [0.17, 0.15],
  },
} satisfies Record<string, Matter>
export type MatterName = keyof typeof matters
export const matter = (name: MatterName): Matter => matters[name]

/** The words people use for each thing. The first word is how it is written back to them. */
const nouns: [MatterName, RegExp][] = [
  ['hail', /^(?:hail|hailstones?|ice balls?)$/],
  ['lava', /^(?:lava|magma|molten (?:rock|metal|iron|gold)|hellfire)$/],
  ['fire', /^(?:fire|fires|flames?|fiery|burning|embers?|fireballs?|flaming|inferno|brimstone|napalm)$/],
  ['ice', /^(?:ice|icy|snow|snowy|frost|frozen|freezing|sleet|icicles?|snowballs?|cold)$/],
  ['acid', /^(?:acid|acidic|corrosive|vitriol|bleach)$/],
  [
    'poison',
    /^(?:poison|poisonous|toxic|toxins?|poisoned|chemicals?|radiation|radioactive|nuclear|smog|chlorine|venom|deadly gas|nerve gas|gas|plague|disease|spores?|fallout)$/,
  ],
  ['ash', /^(?:ash|ashes|ashen|soot|cinders?|smoke|volcanic ash)$/],
  ['sand', /^(?:sand|sandy|dust|dusty|dirt|desert|salt)$/],
  ['lightning', /^(?:lightning|thunder|electric|electrical|electricity|thunderbolts?|plasma|lasers?)$/],
  ['wind', /^(?:wind|winds|windy|air|gale|gales)$/],
  [
    'insects',
    /^(?:locusts?|insects?|bugs?|flies|fly|bees|wasps|hornets|ants?|beetles|mosquitoe?s?|gnats|lice|crickets|grasshoppers|moths|caterpillars|maggots|termites|cockroaches|roaches)$/,
  ],
  [
    'beasts',
    /^(?:frogs?|toads?|rats?|mice|spiders?|snakes?|scorpions?|birds?|crows?|ravens?|bats?|cats?|dogs?|wolves|crabs?|lizards?|worms?|sharks?|dragons?|monsters?|zombies?|demons?|sheep|cows?|chickens?|ducks?|geese|squirrels|pigs?|goats?|bears?|creatures?|animals|beasts?|dinosaurs?)$/,
  ],
  ['blood', /^(?:blood|bloody|gore|slime|sewage|filth|mud|oil|tar)$/],
  ['dark', /^(?:darkness|dark|shadows?|night|gloom|nothingness|void)$/],
  ['heat', /^(?:heat|hot|scorching)$/],
  ['drought', /^(?:drought|dry|dryness)$/],
  [
    'plenty',
    /^(?:food|bread|manna|fish|fishes|fruit|fruits|apples?|berries|cheese|meat|pizzas?|cakes?|candy|sweets|chocolate|honey|milk|rice|wheat|grain|corn|soup|pancakes|doughnuts|donuts|cookies|burgers|tacos|vegetables|carrots|potatoes|eggs|meatballs|spaghetti)$/,
  ],
  [
    'beauty',
    /^(?:flowers?|petals?|blossoms?|feathers?|leaves|confetti|glitter|bubbles?|butterflies|hearts?|love|kisses|music|stars?|stardust|light|rainbows?|glowing|fireflies|cotton|joy|hope)$/,
  ],
  ['coins', /^(?:gold|golden|coins?|money|silver|cash|treasure|jewels?|diamonds?|gems?|riches)$/],
  [
    'stone',
    /^(?:stones?|rocks?|rocky|boulders?|meteors?|meteorites?|asteroids?|comets?|bricks?|gravel|debris|metal|iron|steel|knives|swords|needles|nails|glass|spikes|arrows|daggers|blades|anvils?|cannonballs?|bullets|shards)$/,
  ],
  ['water', /^(?:water|watery|rain|sea|ocean|river|tears|wet)$/],
]
/** What a word is made of. Anything unknown is an object, and keeps its own name. */
export function substance(word: string): { matter: MatterName; known: boolean } {
  const s = word.toLowerCase().trim()
  for (const [name, pattern] of nouns) if (pattern.test(s)) return { matter: name, known: true }
  return { matter: 'objects', known: false }
}

export type Recipe = {
  form: Form
  matter: MatterName
  /** Other things that come with it. */
  also?: MatterName[]
  /** How it is spoken of, such as “acid rain” or “tornado of teapots”. */
  label: string
  /** What falls or flies, when it is something without a matter of its own. */
  noun?: string
  /** 1 is ordinary. */
  power: number
  /** Days, when the player chose them. */
  days?: number
}

/** How each shape behaves: its reach in tiles, how long it lasts, and tiles moved in a day. */
export const forms: Record<
  Form,
  { radius: number; days: number; pace: number; force: number; sky: boolean }
> = {
  rain: { radius: 13, days: 10, pace: 0.6, force: 1, sky: true },
  storm: { radius: 15, days: 5, pace: 4, force: 1.6, sky: true },
  whirl: { radius: 2.6, days: 2, pace: 12, force: 26, sky: false },
  wave: { radius: 32, days: 1, pace: 0, force: 1, sky: false },
  flood: { radius: 13, days: 1, pace: 0, force: 0.7, sky: false },
  cloud: { radius: 8, days: 8, pace: 1.1, force: 1, sky: false },
  swarm: { radius: 7, days: 14, pace: 2.6, force: 1, sky: false },
  quake: { radius: 11, days: 5, pace: 0, force: 1, sky: false },
  eruption: { radius: 6.4, days: 40, pace: 0, force: 1, sky: false },
  strike: { radius: 4.5, days: 1, pace: 0, force: 1, sky: false },
  shower: { radius: 13, days: 3, pace: 1, force: 1, sky: true },
  slide: { radius: 7, days: 1, pace: 0, force: 1, sky: false },
  pit: { radius: 3, days: 1, pace: 0, force: 1, sky: false },
  blaze: { radius: 3, days: 14, pace: 0, force: 1, sky: false },
  spell: { radius: 26, days: 24, pace: 0.5, force: 1, sky: true },
}

export type Named = {
  /** The catalog command. */
  phrase: string
  aliases: string[]
  /** Everyday names for it. */
  words: RegExp
  make: Omit<Recipe, 'power'> & { power?: number }
  about: string
}
/** Disasters people know by name. Each is only a recipe. */
export const known: Named[] = [
  {
    phrase: 'Erupt a volcano here',
    aliases: ['Spawn a volcano here', 'Make a volcano erupt here'],
    words: /^(?:super ?volcano|volcano(?:e?s)?|(?:volcanic )?eruption|volcano eruption)$/,
    make: { form: 'eruption', matter: 'lava', also: ['ash'], label: 'volcano' },
    about:
      'A cone rises, lava runs downhill for weeks and ash falls around it. In time the soil there is the richest in the world.',
  },
  {
    phrase: 'Send a tsunami here',
    aliases: ['Cause a tsunami here'],
    words: /^(?:tsunami|tidal wave|mega ?tsunami|giant wave|wall of water)$/,
    make: { form: 'wave', matter: 'water', label: 'tsunami', power: 1.5 },
    about: 'The nearest sea rises and runs inland over low ground.',
  },
  {
    phrase: 'Bring acid rain here',
    aliases: ['Rain acid here'],
    words: /^acid rain$/,
    make: { form: 'rain', matter: 'acid', label: 'acid rain' },
    about: 'Burns whoever is caught outside, strips leaves and sours the soil.',
  },
  {
    phrase: 'Strike with an earthquake here',
    aliases: ['Split the ground here'],
    words: /^(?:mega ?quake|great earthquake|seismic (?:event|activity))$/,
    make: { form: 'quake', matter: 'stone', label: 'earthquake' },
    about: 'Buildings fall, cliffs give way and aftershocks follow. Under the sea it raises a wave.',
  },
  {
    phrase: 'Send a tornado here',
    aliases: ['Spin a tornado here'],
    words: /^(?:tornado(?:e?s)?|twisters?|cyclone funnel|whirlwinds?)$/,
    make: { form: 'whirl', matter: 'wind', label: 'tornado' },
    about: 'A narrow track of ruin that wanders across the land.',
  },
  {
    phrase: 'Send a hurricane here',
    aliases: ['Send a cyclone here', 'Send a typhoon here'],
    words: /^(?:hurricanes?|cyclones?|typhoons?|superstorm)$/,
    make: { form: 'storm', matter: 'water', also: ['wind'], label: 'hurricane', power: 1.5 },
    about: 'Days of wind and rain over a wide area, with the sea pushed onto the coast.',
  },
  {
    phrase: 'Send a thunderstorm here',
    aliases: ['Bring a thunderstorm here'],
    words: /^(?:thunder ?storms?|lightning storms?|electrical storm|storms?)$/,
    make: { form: 'storm', matter: 'water', also: ['lightning'], label: 'thunderstorm', power: 0.8 },
    about: 'Rain and lightning. Dry trees may catch fire.',
  },
  {
    phrase: 'Send a blizzard here',
    aliases: ['Send a snowstorm here'],
    words: /^(?:blizzards?|snow ?storms?|ice storms?|whiteout)$/,
    make: { form: 'storm', matter: 'ice', also: ['wind'], label: 'blizzard' },
    about: 'Deadly cold for anyone without a roof.',
  },
  {
    phrase: 'Bring hail here',
    aliases: ['Send a hailstorm here'],
    words: /^(?:hail|hail ?storms?|hailstones)$/,
    make: { form: 'rain', matter: 'hail', label: 'hailstorm', days: 3 },
    about: 'Ice stones flatten crops and bruise anyone outside.',
  },
  {
    phrase: 'Send a sandstorm here',
    aliases: ['Send a dust storm here'],
    words: /^(?:sand ?storms?|dust ?storms?|haboob)$/,
    make: { form: 'storm', matter: 'sand', also: ['wind'], label: 'sandstorm' },
    about: 'Scours the land dry and fills lungs with dust.',
  },
  {
    phrase: 'Set the land ablaze here',
    aliases: ['Start a firestorm here'],
    words: /^(?:mega ?fire|bush ?fires?|forest fires?|spreading fire|firestorms?|inferno)$/,
    make: { form: 'blaze', matter: 'fire', label: 'great fire' },
    about: 'Spreads from tree to tree and roof to roof, faster where it is dry.',
  },
  {
    phrase: 'Call down a meteor here',
    aliases: ['Hurl a meteor here'],
    words: /^(?:meteor impact|asteroid impact|asteroid|comet|falling star|extinction(?: event)?)$/,
    make: { form: 'strike', matter: 'stone', also: ['fire'], label: 'meteor', power: 1.3 },
    about: 'A crater wherever you choose, town or sea.',
  },
  {
    phrase: 'Bring a meteor shower here',
    aliases: ['Rain meteors here'],
    words: /^(?:meteor (?:shower|storm|rain)|meteors|asteroid shower|shooting stars)$/,
    make: { form: 'shower', matter: 'stone', also: ['fire'], label: 'meteor shower' },
    about: 'Many small impacts over a few days.',
  },
  {
    phrase: 'Send a flash flood here',
    aliases: ['Burst a flood here'],
    words: /^(?:flash floods?|floods?|flooding|deluge|great flood)$/,
    make: { form: 'flood', matter: 'water', label: 'flood' },
    about: 'Water bursts from the ground here and fills everything lower. It leaves rich silt.',
  },
  {
    phrase: 'Bring down a landslide here',
    aliases: ['Cause a landslide here', 'Cause an avalanche here'],
    words: /^(?:landslides?|mud ?slides?|avalanches?|rock ?slides?|rockfall)$/,
    make: { form: 'slide', matter: 'stone', label: 'landslide' },
    about: 'Steep ground lets go and buries what lies below.',
  },
  {
    phrase: 'Open a sinkhole here',
    aliases: ['Open a pit here'],
    words: /^(?:sink ?holes?|pit|chasm|abyss|hole)$/,
    make: { form: 'pit', matter: 'stone', label: 'sinkhole' },
    about: 'The ground falls in and takes what stood on it.',
  },
  {
    phrase: 'Bring a heat wave here',
    aliases: ['Send a heat wave here'],
    words: /^(?:heat ?waves?|scorching heat|heat dome|solar (?:flare|storm))$/,
    make: { form: 'spell', matter: 'heat', label: 'heat wave' },
    about: 'Weeks of dangerous heat over a region.',
  },
  {
    phrase: 'Bring a cold snap here',
    aliases: ['Send a cold wave here'],
    words: /^(?:cold (?:snaps?|waves?|spells?)|deep freeze|polar vortex|big freeze)$/,
    make: { form: 'spell', matter: 'ice', label: 'cold snap' },
    about: 'Weeks of bitter cold over a region.',
  },
  {
    phrase: 'Bring a drought here',
    aliases: ['Dry out this region here'],
    words: /^(?:mega ?drought|regional drought|dust bowl)$/,
    make: { form: 'spell', matter: 'drought', label: 'drought', days: 90 },
    about: 'No rain falls and the soil dries out.',
  },
  {
    phrase: 'Darken the sun here',
    aliases: ['Block out the sun here'],
    words: /^(?:eclipse|solar eclipse|darkness|eternal night|endless night|blackout)$/,
    make: { form: 'spell', matter: 'dark', label: 'darkness' },
    about: 'The light fails, the air cools and little grows.',
  },
  {
    phrase: 'Send a plague of locusts here',
    aliases: ['Send locusts here'],
    words: /^(?:locusts?|locust swarm|(?:plague|swarm) of locusts|insects|insect plague)$/,
    make: { form: 'swarm', matter: 'insects', label: 'plague of locusts' },
    about: 'They follow the greenest land and eat it bare.',
  },
  {
    phrase: 'Release a toxic cloud here',
    aliases: ['Release poison gas here'],
    words:
      /^(?:toxic (?:cloud|gas|fog|waste|spill)|poison (?:gas|cloud|fog)|deadly gas|smog|nerve gas|gas leak|miasma|radiation|nuclear fallout|fallout)$/,
    make: { form: 'cloud', matter: 'poison', label: 'toxic cloud' },
    about: 'Drifts on the wind. Walls keep out only some of it.',
  },
  {
    phrase: 'Bring ashfall here',
    aliases: ['Rain ash here'],
    words: /^(?:ash ?fall|ash rain|volcanic winter|ash cloud)$/,
    make: { form: 'rain', matter: 'ash', label: 'ashfall' },
    about: 'Dims the light and chokes crops, then feeds the soil.',
  },
]

const sizes: [RegExp, number][] = [
  [/\b(?:tiny|mini|little|small|minor|weak|light|mild|gentle)\b/, 0.55],
  [
    /\b(?:world[- ]ending|apocalyptic|cataclysmic|biblical|unstoppable|godlike|extinction[- ]level|ultimate)\b/,
    3.5,
  ],
  [
    /\b(?:giant|gigantic|colossal|enormous|catastrophic|monstrous|super|mega|insane|epic|category 5)\b/,
    2.4,
  ],
  [
    /\b(?:big|large|huge|great|massive|strong|severe|violent|powerful|heavy|major|terrible|devastating|deadly)\b/,
    1.6,
  ],
]
const verbs =
  /^(?:(?:i (?:want|wish|need)(?: to)?|can (?:you|i)|could you|let there be|let|please|now|just|go ahead and) )*(?:(?:spawn|create|make|summon|unleash|send|start|cause|bring(?: down| on)?|call(?: down| in| forth)?|trigger|drop|conjure|set off|erupt|release|throw|hurl|cast|have|give (?:them|me|us)|do|place|put|add|generate|begin|open|hit (?:them|it|this town|this place|everyone) with|strike (?:them|it|this town|everyone) with|strike with|hit with|destroy (?:them|it|this town|everyone) with|wipe (?:them|it|this town|everyone) out with|it|occur) )*/
const tail =
  /(?: (?:right |over |out |up |down )?(?:here|there|now|please|down|on them|on it|(?:on )?(?:this|the) (?:town|place|spot|city|village|land|area)|at this (?:spot|place)|upon them|everywhere|on everyone|from the sky|from above|happens?|occurs?|hits?|strikes?))+$/
const shapes: [Form, string][] = [
  ['rain', 'rain|rains|raining|downpour|drizzle|fall'],
  ['shower', 'shower|showers|barrage|bombardment'],
  ['storm', 'storm|storms|tempest|hurricane|cyclone|typhoon|blizzard|gale'],
  [
    'whirl',
    'tornado|tornadoes|tornados|twister|whirlwind|whirlpool|maelstrom|vortex|cyclone funnel|spiral|sharknado',
  ],
  ['wave', 'wave|waves|tsunami|tidal wave|surge'],
  ['flood', 'flood|floods|deluge'],
  ['cloud', 'cloud|clouds|fog|mist|gas|smoke|haze|fumes|aura'],
  [
    'swarm',
    'swarm|swarms|plague|infestation|invasion|army|horde|stampede|flock|herd|pack|attack|apocalypse',
  ],
  ['quake', 'earthquake|quake|tremor'],
  ['eruption', 'volcano|volcanoes|eruption|geyser|fountain'],
  ['strike', 'meteor|comet|asteroid|bomb|missile|explosion|blast|nuke|strike|beam|ball|orb'],
  ['slide', 'landslide|avalanche|mudslide|slide'],
  ['pit', 'pit|sinkhole|hole|chasm|abyss'],
  ['blaze', 'fire|wildfire|blaze|inferno'],
  ['spell', 'winter|summer|age|era|spell|season|heatwave'],
]
/** The shape a word names, if it names one. */
export const shapeOf = (word: string) =>
  shapes.find(([, s]) => new RegExp(`^(?:${s})$`).test(word.toLowerCase()))?.[0]
/** Creatures that are a disaster merely by turning up. Others need to be giant. */
const terrors =
  /^(?:dragons?|monsters?|zombies?|demons?|aliens?|ufos?|kaiju|godzilla|krakens?|dinosaurs?|killer \w+)$/
const every = shapes.map(([, s]) => s).join('|')
const formOf = (word: string) => shapes.find(([, s]) => new RegExp(`^(?:${s})$`).test(word))![0]
/** Shapes that say what they are made of when nothing else is said. */
const natural: Partial<Record<Form, MatterName>> = {
  wave: 'water',
  flood: 'water',
  whirl: 'wind',
  storm: 'water',
  quake: 'stone',
  eruption: 'lava',
  strike: 'stone',
  shower: 'stone',
  slide: 'stone',
  pit: 'stone',
  blaze: 'fire',
}

/** Read a disaster from ordinary words, or nothing if these words do not describe one. */
export function readCalamity(input: string): Recipe | undefined {
  let s = input
    .toLowerCase()
    .replace(/[.!?,“”"]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  let days: number | undefined
  let power = 1,
    sized = false
  for (let last = ''; last !== s;) {
    last = s
    s = s
      .replace(verbs, '')
      .replace(tail, '')
      .replace(/^(?:an?|the|some|more|another|of|to) /, '')
      .trim()
  }
  for (const [pattern, value] of sizes)
    if (pattern.test(s)) {
      // “Super volcano” and “tidal wave” are names of their own only without a size.
      power = value
      sized = true
      s = s.replace(pattern, ' ').replace(/\s+/g, ' ').trim()
      break
    }
  s = s.replace(/^(?:an?|the|natural|sudden|raging|swirling|terrifying) /, '').trim()
  if (!s) return
  const named = known.find((k) => k.words.test(s))
  if (named) {
    const { make } = named
    return { ...make, power: (make.power ?? 1) * power, days: days ?? make.days }
  }
  if (terrors.test(s) || (power > 1 && ['beasts', 'insects'].includes(substance(s).matter)))
    return {
      form: 'swarm',
      matter: substance(s).matter === 'insects' ? 'insects' : 'beasts',
      label: s,
      power,
      days,
    }
  if (/^(?:lava|magma)$/.test(s))
    return { form: 'flood', matter: 'lava', label: 'lava flood', power, days }
  // “rain of X”, “it rains X”, or “X rain”.
  const of = s.match(
      new RegExp(`^(?:it )?(${every})(?:s|ing)?(?: (?:of|made of|full of|with|from))? (.+)$`)
    ),
    before = s.match(new RegExp(`^(.+?)[ -](${every})$`)),
    alone = s.match(new RegExp(`^(${every})$`))
  let form: Form, thing: string
  const explicit = of && new RegExp(`^(?:it )?(?:${every})(?:s|ing)? of `).test(s)
  if (of && (explicit || !before)) {
    form = formOf(of[1])
    thing = of[2]
  } else if (before) {
    form = formOf(before[2])
    thing = before[1]
  } else if (of) {
    form = formOf(of[1])
    thing = of[2]
  } else if (alone) {
    form = formOf(alone[1])
    thing = ''
  } else return
  thing = thing.replace(/^(?:an?|the|some|lots of|pure|falling|deadly|giant) /, '').trim()
  // Two things may come together: “fire and ice storm”.
  const parts = thing.split(/ and | & |, /).filter(Boolean)
  if (
    parts.length > 3 ||
    thing.length > 40 ||
    /\b(?:everyone|people|them|him|her|town|world)\b/.test(thing)
  )
    return
  const made = parts.map(substance)
  // A shape needs something to be made of. “A wave” is water, but “a swarm” of nothing is nothing.
  const matter =
    made[0]?.matter ??
    natural[form] ??
    (form === 'swarm' ? 'insects' : form === 'spell' ? undefined : 'water')
  if (!matter) return
  const also = made.slice(1).map((m) => m.matter)
  if ((form === 'storm' || form === 'whirl') && matter !== 'wind') also.push('wind')
  if (form === 'eruption' && matter === 'lava') also.push('ash')
  const strange = form === 'pit' || form === 'quake' ? -1 : made.findIndex((m) => !m.known)
  if (form === 'rain' && matter === 'water' && !sized) return
  const spoken = !thing
    ? alone![1]
    : of && (explicit || !before)
      ? `${of[1]} of ${thing}`
      : `${thing} ${before![2]}`
  return {
    form: matter === 'stone' && form === 'rain' && /meteor|asteroid|comet/.test(thing) ? 'shower' : form,
    matter,
    ...(also.length ? { also: [...new Set(also)].filter((x) => x !== matter) } : {}),
    label: spoken,
    ...(strange >= 0 ? { noun: parts[strange] } : {}),
    power: form === 'wave' ? power * 1.4 : power,
    days,
  }
}
