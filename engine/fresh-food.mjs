// Stock totals serve the existing stores and menus. Batches keep the origins and age of each portion.
import { commodities, commodityJobs, wildFoodCommodities } from './commodities.mjs';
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

// Old saves call the freshness date "expires". It still dates a delivery for
// preservation choices, crop holds and the salmon basket. It never removes food.
const freshUntil = (world, item) => {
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
  if (batches) putFoodBatch(batches, quantity, origins, freshUntil(world, item), recipe);
}

export function takeStock(world, item, quantity, destination, extraLife = 0) {
  world.supplies[item] -= quantity;
  const batches = world.freshFood?.[item];
  if (!batches) return item === 'bread' ? { bread: quantity } : {};
  const amounts = takeFoodBatches(batches, quantity, destination, extraLife);
  // Replace only the space just vacated, even between two children's breakfasts.
  if (world.foodRecovery?.remaining[item]) refill(world, item, quantity);
  return amounts;
}

export function normalizeFreshFood(world) {
  const food = world.freshFood ??= {};
  for (const item of [...TRACKED, ...Object.keys(world.customCommodities ?? {})]) {
    const batches = food[item] ??= [];
    const difference = world.supplies[item] - batchTotal(batches);
    // A rollback release can receive a custom delivery without assigning its freshness date.
    if (customFood(world, item)) for (const batch of batches) batch.expires ??= freshUntil(world, item);
    // Existing portions keep their recorded date. Only unrecorded raw stock gets a new one.
    if (difference > 0) putFoodBatch(batches, difference, undefined, freshUntil(world, item));
    if (difference < 0) takeFoodBatches(batches, -difference);
  }
}

export function nextFreshnessDate(world, item) {
  return world.freshFood?.[item]?.[0]?.expires;
}

// The one-off refund belongs to the hall. Only goods on its shelves are
// available for an action. Planning counts the waiting balance as well.
export function sharedFood(world) {
  const remaining = world.foodRecovery?.remaining;
  if (!remaining) return world.supplies;
  const totals = { ...world.supplies };
  for (const [item, n] of Object.entries(remaining)) totals[item] += n;
  return totals;
}

// The grain delivery goes straight to the barn. Other restored foods
// share their shelves with the village's continuing work.
const refillTarget = (world, item) => item === 'grain' ? world.capacity.grain : Math.ceil(world.capacity[item] / 2);

function refill(world, item, room) {
  const { remaining } = world.foodRecovery;
  const target = refillTarget(world, item);
  const n = Math.min(remaining[item], target - world.supplies[item], room);
  if (!(n > 0)) return;
  // Historic cooked portions have no ingredient breakdown. Keep those sources
  // unknown. Raw game meat came from dressing hunted game.
  const source = Object.hasOwn(wildFoodCommodities, item) ? item :
    ({ fish: 'fish', meat: 'game', game: 'game', mutton: 'livestock' }[item] ?? 'produce');
  const origins = item === 'cooked' ? undefined : { [source]: 1 };
  addStock(world, item, n, origins);
  const balance = world.commodityBalances?.at(-1);
  if (balance && balance.day === Math.floor(world.minute / 1440)) {
    const recovered = balance.recovered ??= {};
    recovered[item] = (recovered[item] ?? 0) + n;
  }
  remaining[item] -= n;
  if (!remaining[item]) delete remaining[item];
}

// Leave space for work already underway when the reserve first arrives.
// If a delivery is cancelled the next minute can use the released space.
export function refillRecoveredFood({ world, actors }) {
  if (!world.foodRecovery) return;
  for (const item of Object.keys(world.foodRecovery.remaining)) {
    if (world.supplies[item] >= refillTarget(world, item)) continue;
    let room = world.capacity[item] - world.supplies[item];
    for (const { action: a } of actors) {
      if (a?.carrying) room -= a.carrying[item] ?? 0;
      else if (a?.remaining > 0) {
        if (a.kind === 'skillWork' && a.benefit?.output === item) room -= a.benefit.quantity * (a.batches ?? 1);
        if (a.kind === 'work') {
          if (item === 'fish' && a.salmonNet) room = 0;
          else {
            const job = a.farm?.spec ?? commodityJobs[a.job];
            room -= job?.maximumOutput?.[item] ?? job?.actualOutput?.[item] ?? job?.makes?.[item] ?? 0;
          }
        }
      }
    }
    refill(world, item, room);
  }
}
