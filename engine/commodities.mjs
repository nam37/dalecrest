// These keys are also the keys in saved stock, work records and resident observations.
export const VILLAGE_DAY_MINUTES = 1440;
export const FRESH_LIFE = 30 * 60;

export const breadCommodities = {
  grain: { name: 'Barley', unit: 'measures', storage: 'barn', initial: 12, capacity: 160, granaryCapacity: 120, low: 6 },
  flour: { name: 'Flour', unit: 'measures', storage: 'oven', initial: 7, capacity: 34, granaryCapacity: 20, low: 3 },
  bread: { name: 'Bread', unit: 'loaves', storage: 'storehouse', initial: 12, capacity: 32, hungerRelief: 53, low: 6 },
  wood: { name: 'Firewood', unit: 'bundles', storage: 'oven', initial: 11, capacity: 64, low: 3 }
};

// The oven is fired once per shift even when several batches fit.
export const BATCHES_PER_SHIFT = 4;
export const HARVEST_LOADS = 2;
export const breadJobs = {
  harvest: { at: 'field', label: 'Gathering barley', duration: 80, makes: { grain: 3 } },
  mill: { at: 'mill', label: 'Grinding barley', duration: 69, takes: { grain: 2 }, makes: { flour: 3 } },
  bake: { at: 'oven', label: 'Baking bread', duration: 58, takes: { flour: 2, wood: 1 }, makes: { bread: 5 } }
};

breadJobs.harvest.maximumOutput = { grain: HARVEST_LOADS * breadJobs.harvest.makes.grain };
breadJobs.harvest.variableOutput = true;
for (const job of [breadJobs.mill, breadJobs.bake]) {
  job.variableInputs = true;
  job.maximumOutput = Object.fromEntries(Object.entries(job.makes).map(([key, count]) => [key, count * BATCHES_PER_SHIFT]));
}

export const leatherCommodities = {
  game: { name: 'Undressed game', unit: 'animals', storage: 'hall', initial: 0, capacity: 4, freshMinutes: FRESH_LIFE },
  meat: { name: 'Game meat', unit: 'portions', storage: 'hall', initial: 0, capacity: 12, freshMinutes: FRESH_LIFE },
  hide: { name: 'Raw hides', unit: 'hides', storage: 'hall', initial: 0, capacity: 6 },
  leather: { name: 'Leather', unit: 'pieces', storage: 'storehouse', initial: 0, capacity: 12 },
  water: { name: 'Water', unit: 'buckets', storage: 'well', initial: 12, capacity: 28 },
};

const soleMaterials = { leather: 1 };
export const leatherJobs = {
  hunt: { site: 'wood', label: 'Looking for game', task: 'hunt', duration: 62, makes: { game: 1 }, foodSource: 'game' },
  dressGame: { site: 'hall', label: 'Skinning and dressing game', task: 'dressing', duration: 42,
    takes: { game: 1 }, makes: { meat: 3, hide: 1 }, result: 'dressed the game and brought meat and a raw hide to the common stores' },
  tanHide: { site: 'hall', label: 'Tanning a hide', task: 'tanning', duration: 92,
    takes: { hide: 1, water: 2 }, makes: { leather: 1 }, result: 'finished a piece of leather from a game hide' },
  repairShoes: { site: 'storehouse', label: 'Mending my shoes', task: 'shoe repair', duration: 36,
    takes: soleMaterials, makes: {}, indoors: true },
  cobbleShoes: { site: 'cobbler', label: 'Re-soling shoes at the bench', task: 'cobbling', duration: 28,
    takes: soleMaterials, makes: {} },
};

export const wildFoodCommodities = {
  juniper: { name: 'Juniper berries', forageName: 'juniper', unit: 'handfuls', storage: 'hall', initial: 0,
    capacity: 6, patchCapacity: 2, portion: 'a handful of juniper berries' },
  bilberries: { name: 'Bilberries', forageName: 'bilberries', unit: 'handfuls', storage: 'hall', initial: 0,
    capacity: 8, patchCapacity: 3, months: [7, 8, 9], portion: 'a handful of bilberries', freshMinutes: 2 * VILLAGE_DAY_MINUTES, hungerRelief: 22 },
  hazelnuts: { name: 'Hazelnuts', forageName: 'hazelnuts', unit: 'handfuls', storage: 'hall', initial: 0,
    capacity: 10, patchCapacity: 3, months: [9, 10], portion: 'a handful of hazelnuts', freshMinutes: 120 * VILLAGE_DAY_MINUTES, hungerRelief: 35 },
};

export const wildFoodJobs = {
  gatherWild: { site: 'wildPatch', label: 'Foraging', task: 'foraging', duration: 24, makes: {},
    possibleOutputs: Object.keys(wildFoodCommodities) },
  fetchBilberries: { site: 'hall', label: 'Fetching bilberries for the larder', task: 'fetching bilberries', duration: 12,
    takes: { bilberries: 1 }, makes: {}, variableInputs: true },
  fetchHazelnuts: { site: 'hall', label: 'Fetching hazelnuts for the larder', task: 'fetching hazelnuts', duration: 12,
    takes: { hazelnuts: 1 }, makes: {}, variableInputs: true },
};

export const juniperSeasoning = { jobs: ['cookMeat', 'cookMutton'], quantity: 1 };

export const basketryCommodities = {
  willow: { name: 'Willow rods', unit: 'bundles', storage: 'storehouse', initial: 0, capacity: 2 },
};
export const basketBenefit = { uses: 3, extraHandfuls: 1 };
export const basketryJobs = {
  cutWillow: { site: 'east-bank-willows', label: 'Cutting willow rods', task: 'willow cutting', duration: 22,
    makes: { willow: 1 }, result: 'cut a bundle of willow rods on the east bank' },
  weaveBasket: { site: 'basketmaker', label: 'Weaving a basket', task: 'basketmaking', duration: 32,
    takes: { willow: 1 }, makes: {}, indoors: true, householdOutput: 'Foraging basket' },
};

export const provisionCommodities = {
  fish: { name: 'Fresh fish', unit: 'fish', storage: 'hall', initial: 0, capacity: 12, freshMinutes: FRESH_LIFE },
  cooked: { name: 'Prepared portions', unit: 'portions', storage: 'hall', initial: 0, capacity: 16,
    hungerRelief: 58, loafEquivalent: 1.1 },
  preserved: { name: 'Preserved food', unit: 'portions', storage: 'storehouse', initial: 0, capacity: 20, hungerRelief: 48, loafEquivalent: 0.9 },
};

export const farmCommodities = {
  peas: { name: 'Peas', unit: 'portions', storage: 'hall', initial: 0, capacity: 16,
    portion: 'a bowl of peas', freshMinutes: 3 * VILLAGE_DAY_MINUTES, hungerRelief: 48 },
  apples: { name: 'Apples', unit: 'apples', storage: 'hall', initial: 0, capacity: 22,
    portion: 'an apple', freshMinutes: 45 * VILLAGE_DAY_MINUTES, hungerRelief: 32 },
  mutton: { name: 'Raw mutton', unit: 'portions', storage: 'hall', initial: 0, capacity: 12, freshMinutes: FRESH_LIFE },
  hay: { name: 'Hay', unit: 'bundles', storage: 'barn', initial: 0, capacity: 184, sheepDaily: 0.25, oxDaily: 0.1 },
};

export const materialCommodities = {
  cloth: { name: 'Linen', unit: 'lengths', storage: 'storehouse', initial: 4, capacity: 12, lowFraction: 0.25 },
  repair: { name: 'Repair reserve', unit: 'units', storage: 'village', initial: 5, capacity: 14, lowFraction: 0.25 },
};

// A trial's batch belongs to the alehouse. It uses the existing batch and cup records.
export const aleCommodity = { id: 'ale', name: 'Ale', unit: 'cups', storage: 'alehouse', batchCups: 8, readyAfter: VILLAGE_DAY_MINUTES };
export const brewAle = { site: 'alehouse', label: 'Brewing a small batch of ale', duration: 60,
  takes: { grain: 1, water: 1, wood: 1 }, makes: {},
  localOutput: { [aleCommodity.id]: aleCommodity.batchCups }, indoors: true };

export const materialJobs = {
  cut: { at: 'wood', label: 'Stacking firewood', duration: 78, makes: { wood: 6 }, variableOutput: true, result: 'stacked six bundles of dry wood' },
  weave: { at: 'home', label: 'Weaving linen', duration: 99, makes: { cloth: 1 }, result: 'finished a length of linen for the village' },
  mend: { at: 'hall', label: 'Mending the hall', duration: 84, makes: { repair: 2 }, result: 'repaired another section of the hall' },
  draw: { at: 'well', label: 'Drawing water', duration: 39, makes: { water: 4 }, result: 'filled four buckets at the well' },
  waterBarley: { site: 'field', label: 'Watering the barley strip', task: 'watering', duration: 29, takes: { water: 2 }, makes: {} },
  repairBed: { site: 'cottage', label: 'Repairing the bed', task: 'bed repair', duration: 68,
    takes: { wood: 2 }, makes: {}, indoors: true, variableInputs: true },
  repairFloor: { site: 'cottage', label: 'Replacing a rotten floorboard', task: 'floor repair', duration: 47,
    takes: { wood: 1 }, makes: {}, indoors: true },
};

export const householdSupplyJobs = {
  fetchWood: { site: 'wood', label: 'Carrying firewood home', task: 'carrying firewood', duration: 26, takes: { wood: 3 }, makes: {}, variableInputs: true },
  deliverWood: { site: 'wood', label: 'Taking firewood to a neighbour', task: 'delivering firewood', duration: 26,
    takes: { wood: 3 }, makes: {}, variableInputs: true },
  fetchBread: { site: 'storehouse', label: 'Drawing the household’s bread', task: 'drawing bread', duration: 12,
    takes: {}, makes: {}, reportInputs: { bread: 1 }, variableInputs: true },
  fetchPreserved: { site: 'storehouse', label: 'Bringing preserved food home', task: 'bringing food home', duration: 12,
    takes: { preserved: 1 }, makes: {}, variableInputs: true },
  fetchPeas: { site: 'hall', label: 'Fetching peas for the larder', task: 'fetching peas', duration: 12,
    takes: { peas: 1 }, makes: {}, variableInputs: true },
  fetchApples: { site: 'hall', label: 'Fetching apples for the larder', task: 'fetching apples', duration: 12,
    takes: { apples: 1 }, makes: {}, variableInputs: true },
};

export const peddlerTrade = { site: 'green', label: 'Trading linen with the peddler', task: 'trading with the peddler',
  duration: 20, takes: { cloth: 1 }, makes: { preserved: 3 }, foodSource: 'tradedFish' };

export const farmJobs = {
  sowPeas: { site: 'garden', label: 'Sowing peas', task: 'sowing peas', duration: 36, takes: { water: 1 }, makes: {},
    score: 57, reason: 'This is the season to sow peas for the summer.' },
  tendPeas: { site: 'garden', label: 'Tending the pea plot', task: 'tending peas', duration: 25, takes: { water: 1 }, makes: {},
    score: 50, reason: 'Weeding and watering the pea rows will improve the harvest.' },
  harvestPeas: { site: 'garden', label: 'Picking peas for the hall', task: 'picking peas', duration: 29, makes: { peas: 1 },
    delivery: farmCommodities.peas.storage, maximumOutput: { peas: 8 }, foodSource: 'produce', score: 69, reason: 'There are ripe peas to pick and take to the hall.' },
  plantApple: { site: 'orchard', label: 'Planting an apple sapling', task: 'planting an apple tree', duration: 48, takes: { water: 1 }, makes: {},
    score: 48, reason: 'One more apple tree can go in while the sap is low.' },
  pruneApples: { site: 'orchard', label: 'Pruning the apple trees', task: 'pruning apples', duration: 38, makes: {},
    score: 51, reason: 'Pruning the trees before blossom will give us more fruit.' },
  harvestApples: { site: 'orchard', label: 'Picking apples for the hall', task: 'picking apples', duration: 36, makes: { apples: 1 },
    delivery: farmCommodities.apples.storage, maximumOutput: { apples: 6 }, foodSource: 'produce', score: 66, reason: 'The apples are ripe and can keep in the hall for weeks.' },
  tendSheep: { site: 'pasture', label: 'Tending the sheep', task: 'tending the flock', duration: 31, makes: {},
    score: 53, reason: 'The flock is due for a check and the pasture needs tending.' },
  cutHay: { site: 'pasture', label: 'Cutting hay for winter', task: 'cutting hay', duration: 52, makes: { hay: 1 }, maximumOutput: { hay: 24 },
    score: 60, reason: 'The flock will need hay when the pasture stops growing.' },
  takeMutton: { site: 'pasture', label: 'Preparing mutton for the hall', task: 'preparing mutton', duration: 55, makes: { mutton: 1 },
    delivery: farmCommodities.mutton.storage, actualOutput: { mutton: 4 }, foodSource: 'livestock', score: 55, reason: 'The flock has a grown sheep to spare for meat.' },
};

// A salmon run lets one curer salt a double load on the same fire.
export const salmonCure = {
  label: 'Salting four fish for winter', duration: 76,
  takes: { fish: 4, wood: 1 }, makes: { preserved: 8 }, result: 'salted eight portions of fish for winter',
};

export const provisionJobs = {
  cookMeat: { site: 'hall', label: 'Cooking game for supper', task: 'cooking', duration: 36, takes: { meat: 2, wood: 1 }, makes: { cooked: 5 }, indoors: true, hallFire: true, variableInputs: true,
    result: 'made five portions of game pottage for the hall' },
  smokeMeat: { site: 'hall', label: 'Smoking game for later', task: 'smoking', duration: 76, takes: { meat: 3, wood: 1 }, makes: { preserved: 6 }, indoors: true, hallFire: true, variableInputs: true,
    result: 'smoked six portions of game to keep' },
  cookMutton: { site: 'hall', label: 'Cooking mutton for supper', task: 'cooking', duration: 36, takes: { mutton: 2, wood: 1 }, makes: { cooked: 5 }, indoors: true, hallFire: true, variableInputs: true,
    result: 'made five portions of mutton pottage for the hall' },
  smokeMutton: { site: 'hall', label: 'Smoking mutton for later', task: 'smoking', duration: 76, takes: { mutton: 3, wood: 1 }, makes: { preserved: 6 }, indoors: true, hallFire: true, variableInputs: true,
    result: 'smoked six portions of mutton to keep' },
  fish: { site: 'fishing', label: 'Fishing for supper', task: 'fishing', duration: 55, makes: { fish: 2 }, variableOutput: true, foodSource: 'fish' },
  mendPole: { site: 'cottage', label: 'Mending the fishing pole', task: 'pole repair', duration: 31, takes: { repair: 1 }, makes: {}, indoors: true,
    result: 'mended the fishing pole and can cast again' },
  cookFish: { site: 'hall', label: 'Cooking the river catch', task: 'cooking', duration: 27, takes: { fish: 2, wood: 1 }, makes: { cooked: 5 }, indoors: true, hallFire: true, variableInputs: true,
    result: 'made five portions of fish pottage for the hall' },
  cureFish: { site: 'hall', label: 'Curing fish for later', task: 'curing', duration: 62, takes: { fish: 2, wood: 1 }, makes: { preserved: 4 }, indoors: true, hallFire: true, variableInputs: true, maximumOutput: salmonCure.makes,
    result: 'cured four portions of fish to keep' }
};

export const craftCommodities = {
  fleece: { name: 'Fleece', unit: 'bundles', storage: 'hall', initial: 0, capacity: 10 },
  yarn: { name: 'Woollen yarn', unit: 'skeins', storage: 'hall', initial: 0, capacity: 4 },
  honey: { name: 'Honey', unit: 'pots', storage: 'hall', initial: 0, capacity: 6 },
  wax: { name: 'Beeswax', unit: 'cakes', storage: 'hall', initial: 0, capacity: 4 },
  candles: { name: 'Beeswax candles', unit: 'candles', storage: 'hall', initial: 0, capacity: 8 },
  clay: { name: 'River clay', unit: 'lumps', storage: 'hall', initial: 0, capacity: 3 },
};

export const craftJobs = {
  shearSheep: { site: 'sheep-pasture', label: 'Shearing the grown sheep', task: 'shearing', duration: 78,
    makes: { fleece: 1 }, maximumOutput: { fleece: 8 }, delivery: 'hall' },
  gatherWool: { site: 'sheep-pasture', label: 'Collecting loose wool from the hedges', task: 'gathering wool', duration: 35,
    makes: { fleece: 1 }, delivery: 'hall', result: 'gathered a bundle of wool caught on the pasture hedges' },
  spinWool: { site: 'cottage', label: 'Spinning wool for blankets', task: 'spinning', duration: 57, indoors: true,
    takes: { fleece: 1 }, makes: { yarn: 1 }, delivery: 'hall', result: 'spun a bundle of fleece into yarn' },
  weaveBlanket: { site: 'cottage', label: 'Weaving a woollen blanket', task: 'weaving a blanket', duration: 93, indoors: true,
    takes: { yarn: 2 }, makes: {}, householdOutput: 'blanket', result: 'wove a woollen blanket' },
  setHives: { site: 'apple-orchard', label: 'Setting two straw hives in the orchard', task: 'setting hives', duration: 64,
    takes: { wood: 1 }, makes: {}, localOutput: 'hives', result: 'made a wooden stand and set two straw hives among the apple trees' },
  gatherHoney: { site: 'apple-orchard', label: 'Taking honey and wax from the hives', task: 'taking honey', duration: 48,
    makes: { honey: 3, wax: 2 }, delivery: 'hall', result: 'took honey and wax from the orchard hives, leaving stores for winter' },
  dipCandles: { site: 'cottage', label: 'Dipping beeswax candles for the hall', task: 'candle dipping', duration: 40, indoors: true,
    takes: { wax: 1 }, makes: { candles: 4 }, delivery: 'hall', result: 'dipped four candles in beeswax' },
  digClay: { site: 'fishing-bank', label: 'Digging clay on the riverbank', task: 'digging clay', duration: 33,
    makes: { clay: 2 }, delivery: 'hall', result: 'dug two lumps of river clay' },
  fireJar: { site: 'oven', label: 'Firing a larder jar', task: 'firing a jar', duration: 62, indoors: true,
    takes: { clay: 1, wood: 1 }, makes: {}, householdOutput: 'jar', result: 'fired a larder jar' },
  fireJug: { site: 'oven', label: 'Firing a serving jug', task: 'firing a jug', duration: 62, indoors: true,
    takes: { clay: 1, wood: 1 }, makes: {}, localOutput: 'jug', result: 'fired a serving jug' },
};

export const remainingCommonCommodities = { ...provisionCommodities, ...farmCommodities, ...materialCommodities, ...craftCommodities };
export const commodities = { ...breadCommodities, ...leatherCommodities, ...wildFoodCommodities, ...basketryCommodities,
  ...remainingCommonCommodities };
export const commodityJobs = { ...breadJobs, ...leatherJobs, ...wildFoodJobs, ...basketryJobs,
  ...provisionJobs, ...farmJobs, ...materialJobs, ...householdSupplyJobs, ...craftJobs, trade: peddlerTrade, brewAle };

const numberNames = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen',
  'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
export const numberWords = quantity => numberNames[quantity] ?? String(quantity);

export function breadQuantity(item, quantity) {
  if (item === 'bread') return numberWords(quantity) + (quantity === 1 ? ' loaf' : ' loaves');
  const unit = quantity === 1 ? 'measure' : 'measures';
  return numberWords(quantity) + ' ' + unit + ' of ' + breadCommodities[item].name.toLowerCase();
}

export function breadWorkResult(key, { takes, makes }) {
  if (key === 'harvest') return 'brought ' + breadQuantity('grain', makes.grain) + ' in from the fields';
  if (key === 'mill') return 'ground ' + breadQuantity('grain', takes.grain) + ' into ' + numberWords(makes.flour) + ' of flour';
  return 'drew ' + breadQuantity('bread', makes.bread) + ' from the oven';
}

export const COMMODITY_REPORT_DAYS = 7;

// Older releases can advance the saved clock without recording these movements.
export function coverCommodityReport(world, first, field) {
  const through = world.minute;
  if (first > through) return;
  const cutoff = (Math.floor(through / VILLAGE_DAY_MINUTES) - COMMODITY_REPORT_DAYS + 1) * VILLAGE_DAY_MINUTES;
  const coverage = world[field] ??= [];
  while (coverage.at(-1)?.from >= first) coverage.pop();
  const previous = coverage.at(-1);
  if (previous?.through >= first - 1) previous.through = through;
  else coverage.push({ from: first, through });
  while (coverage[0].through < cutoff) coverage.shift();
  coverage[0].from = Math.max(cutoff, coverage[0].from);
}

export const breadCapacity = Object.fromEntries(Object.entries(breadCommodities).map(([id, item]) => [id, item.capacity]));
export const breadStartingStock = Object.fromEntries(Object.entries(breadCommodities).map(([id, item]) => [id, item.initial]));

// Nominal yield before building wear, labour, fuel or shelf space limits production.
const loavesPerFlour = breadJobs.bake.makes.bread / breadJobs.bake.takes.flour;
export const breadEquivalents = { grain: breadJobs.mill.makes.flour / breadJobs.mill.takes.grain * loavesPerFlour, flour: loavesPerFlour, bread: 1 };
