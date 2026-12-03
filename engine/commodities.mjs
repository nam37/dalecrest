// These keys are also the keys in saved stock, work records and resident observations.
export const breadCommodities = {
  grain: { name: 'Barley', unit: 'measures', storage: 'barn', initial: 12, capacity: 160, granaryCapacity: 120, low: 6 },
  flour: { name: 'Flour', unit: 'measures', storage: 'oven', initial: 7, capacity: 34, granaryCapacity: 20, low: 3 },
  bread: { name: 'Bread', unit: 'loaves', storage: 'storehouse', initial: 12, capacity: 32, hungerRelief: 53, low: 6 },
  wood: { name: 'Firewood', unit: 'bundles', storage: 'oven', initial: 11, capacity: 32, low: 3 }
};

export const breadJobs = {
  harvest: { at: 'field', label: 'Gathering barley', duration: 80, makes: { grain: 3 } },
  mill: { at: 'mill', label: 'Grinding barley', duration: 69, takes: { grain: 2 }, makes: { flour: 3 } },
  bake: { at: 'oven', label: 'Baking bread', duration: 58, takes: { flour: 2, wood: 1 }, makes: { bread: 5 } }
};

export const leatherCommodities = {
  game: { name: 'Undressed game', unit: 'animals', storage: 'hall', initial: 0, capacity: 4 },
  meat: { name: 'Game meat', unit: 'portions', storage: 'hall', initial: 0, capacity: 12 },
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
    capacity: 8, patchCapacity: 3, months: [7, 8, 9], portion: 'a handful of bilberries', freshMinutes: 2 * 1440, hungerRelief: 22 },
  hazelnuts: { name: 'Hazelnuts', forageName: 'hazelnuts', unit: 'handfuls', storage: 'hall', initial: 0,
    capacity: 10, patchCapacity: 3, months: [9, 10], portion: 'a handful of hazelnuts', freshMinutes: 120 * 1440, hungerRelief: 35 },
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

export const commodities = { ...breadCommodities, ...leatherCommodities, ...wildFoodCommodities, ...basketryCommodities };
export const commodityJobs = { ...breadJobs, ...leatherJobs, ...wildFoodJobs, ...basketryJobs };

const numberNames = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];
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
export const VILLAGE_DAY_MINUTES = 1440;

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
