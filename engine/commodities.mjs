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

export const BREAD_REPORT_DAYS = 7;
export const VILLAGE_DAY_MINUTES = 1440;

// Older releases can advance the saved clock without recording these movements.
export function coverBreadReport(world, first) {
  const through = world.minute;
  if (first > through) return;
  const cutoff = (Math.floor(through / VILLAGE_DAY_MINUTES) - BREAD_REPORT_DAYS + 1) * VILLAGE_DAY_MINUTES;
  const coverage = world.breadReportCoverage ??= [];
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
