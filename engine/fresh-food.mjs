// Stock totals serve the existing stores and menus. Batches keep the origins and age of each portion.
import { commodities, wildFoodCommodities } from './commodities.mjs';
import { customFood, CUSTOM_PREFIX } from './custom-commodities.mjs';

export { FRESH_LIFE } from './commodities.mjs';
const produce = ['peas', 'apples', ...Object.keys(wildFoodCommodities).filter(id => commodities[id].hungerRelief != null)];
export const produceFoods = Object.fromEntries(produce.map(id => [id, commodities[id].portion]));
export const forageNames = Object.fromEntries(Object.keys(wildFoodCommodities).sort().map(id => [id, wildFoodCommodities[id].name]));
export const hallFoodNames = { ...Object.fromEntries(['cooked', 'fish', 'peas', 'apples'].map(id => [id, commodities[id].name])), ...forageNames };
const LIFE = Object.fromEntries(['fish', 'game', 'meat', 'mutton', ...produce].map(id => [id, commodities[id].freshMinutes]));
const TRACKED = [...Object.keys(LIFE), 'cooked', 'preserved'];
export const larderFoods = [...Object.keys(produceFoods), 'preserved'];
// Include crops already brought home, even after a change to the collection policy.
export function cottageFoods(cottage) {
  if (!cottage?.produce) return larderFoods;
  const extra = Object.keys(cottage.produce).filter(item => item.startsWith(CUSTOM_PREFIX));
  return extra.length ? [...larderFoods, ...extra] : larderFoods;
}
const UNKNOWN = { unknown: 1 };

export const batchTotal = batches => (batches || []).reduce((total, batch) => total + batch.quantity, 0);

export function cottageBatches(cottage, item, create = false) {
  if (!create) return item === 'preserved' ? cottage?.preservedFood : cottage?.produce?.[item];
  if (item === 'preserved') return cottage.preservedFood ??= [];
  return (cottage.produce ??= {})[item] ??= [];
}

export function larderFoodStock(cottage) {
  return Object.fromEntries(cottageFoods(cottage).map(item => [item, batchTotal(cottageBatches(cottage, item))])
    .filter(([, total]) => total > 0));
}

export function larderFoodWords(item, count) {
  if (item.startsWith(CUSTOM_PREFIX)) item = item.slice(CUSTOM_PREFIX.length).replaceAll('-', ' ');
  if (item === 'apples') return count + (count === 1 ? ' apple' : ' apples');
  const measure = Object.hasOwn(forageNames, item) ? 'handful' : 'portion';
  return count + ' ' + measure + (count === 1 ? '' : 's') + ' of ' + (item === 'preserved' ? 'preserved food' : item);
}

const expiry = (world, item) => {
  const life = LIFE[item] ?? customFood(world, item)?.freshMinutes;
  return life ? world.minute + life : undefined;
};

export function foodMix(amounts) {
  const sources = Object.keys(amounts).sort();
  const total = sources.reduce((sum, source) => sum + amounts[source], 0);
  if (total) return Object.fromEntries(sources.map(source => [source, amounts[source] / total]));
}

function sameMix(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  return Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([source, share]) => b[source] === share);
}

export function putFoodBatch(batches, quantity, origins, expires, recipe) {
  if (!quantity) return;
  const last = batches.at(-1);
  if (last && last.recipe === recipe && last.expires === expires && sameMix(last.origins, origins)) {
    last.quantity += quantity;
  } else {
    batches.push({ quantity, ...(expires != null && { expires }), ...(origins && { origins }), ...(recipe && { recipe }) });
  }
}

export function takeFoodBatches(batches, quantity, destination, extraLife = 0) {
  const amounts = {};
  let remaining = quantity;
  while (remaining > 0 && batches.length) {
    const batch = batches[0], taken = Math.min(remaining, batch.quantity);
    for (const [source, share] of Object.entries(batch.origins ?? UNKNOWN)) {
      amounts[source] = (amounts[source] || 0) + share * taken;
    }
    if (destination) putFoodBatch(destination, taken, batch.origins, batch.expires == null ? undefined : batch.expires + extraLife);
    remaining -= taken;
    batch.quantity -= taken;
    if (batch.quantity === 0) batches.shift();
  }
  if (remaining > 0) {
    amounts.unknown = (amounts.unknown || 0) + remaining;
    if (destination) putFoodBatch(destination, remaining);
  }
  return amounts;
}

export function addStock(world, item, quantity, origins, recipe) {
  world.supplies[item] += quantity;
  const batches = world.freshFood?.[item];
  if (batches) putFoodBatch(batches, quantity, origins, expiry(world, item), recipe);
}

export function takeStock(world, item, quantity, destination, extraLife = 0) {
  world.supplies[item] -= quantity;
  const batches = world.freshFood?.[item];
  if (batches) return takeFoodBatches(batches, quantity, destination, extraLife);
  return item === 'bread' ? { bread: quantity } : {};
}

export function normalizeFreshFood(world) {
  const food = world.freshFood ??= {};
  for (const item of [...TRACKED, ...Object.keys(world.customCommodities ?? {})]) {
    const batches = food[item] ??= [];
    const difference = world.supplies[item] - batchTotal(batches);
    // A rollback release can receive a custom delivery without assigning its shelf life.
    if (customFood(world, item)) for (const batch of batches) batch.expires ??= expiry(world, item);
    // Existing portions keep their recorded expiry. Only unrecorded raw stock gets a new one.
    if (difference > 0) putFoodBatch(batches, difference, undefined, expiry(world, item));
    if (difference < 0) takeFoodBatches(batches, -difference);
  }
}

export function nextFreshExpiry(world, item) {
  return world.freshFood?.[item]?.[0]?.expires;
}

export function spoilFreshFood(world) {
  const spoiled = {};
  for (const item of [...Object.keys(LIFE), ...Object.keys(world.customCommodities ?? {})]) {
    const loss = expireBatches(world.freshFood[item], world.minute);
    if (loss) {
      world.supplies[item] -= loss;
      spoiled[item] = loss;
    }
  }
  return spoiled;
}

function expireBatches(batches, minute) {
  let loss = 0;
  for (let i = batches.length - 1; i >= 0; i--) {
    if (!(batches[i].expires <= minute)) continue;
    loss += batches[i].quantity;
    batches.splice(i, 1);
  }
  return loss;
}

export function spoilCottageProduce(world) {
  const spoiled = {};
  for (const cottage of Object.values(world.cottages || {})) {
    if (!cottage.produce) continue;
    for (const [item, batches] of Object.entries(cottage.produce)) {
      const loss = expireBatches(batches, world.minute);
      if (loss) spoiled[item] = (spoiled[item] || 0) + loss;
      if (!batches.length) delete cottage.produce[item];
    }
    if (!Object.keys(cottage.produce).length) delete cottage.produce;
  }
  return spoiled;
}
