import { dateOf } from './calendar.mjs';
import { VILLAGE_DAY_MINUTES as DAY } from './commodities.mjs';
import { place, route } from './roads.mjs';

export const CUSTOM_PREFIX = 'custom-';
const sourceKinds = new Set(['garden', 'orchard', 'wood', 'pasture']);
const harvest = 'harvestCatalogFood', preserve = 'preserveCatalogFood';
const workJob = 'gatherWild';

const catalogTask = action => action.job === workJob && (action.catalogTask === harvest || action.catalogTask === preserve);
export const customFoods = world => Object.values(world.customCommodities ?? {});
export const customFood = (world, item) => Object.hasOwn(world.customCommodities ?? {}, item)
  ? world.customCommodities[item] : undefined;

export function catalogSource(map, id) {
  const site = place(map, id);
  return site?.stage === 2 && sourceKinds.has(site.kind) && route(map, site.at, 'hall') ? site : null;
}

export const catalogSources = map => map.places.filter(site => catalogSource(map, site.id));

export function catalogInSeason(food, minute) {
  const { month } = dateOf(minute), { firstMonth: first, lastMonth: last } = food;
  if (food.agriculture) return food.harvestMonths.includes(month);
  return first <= last ? month >= first && month <= last : month >= first || month <= last;
}

export const catalogWork = (world, action) => catalogTask(action) ? customFood(world, action.commodity) : null;

export function catalogRecipe(food, job) {
  const name = food.name.toLowerCase();
  return job === harvest
    ? { label: 'Gathering ' + name, task: 'gathering ' + name, duration: food.duration, makes: { [food.id]: food.harvest },
      delivery: 'hall', foodSource: 'produce', result: 'gathered ' + food.harvest + ' portions of ' + name }
    : { label: 'Preserving ' + name, task: 'preserving ' + name, duration: 55,
      takes: { [food.id]: 2, wood: 1 }, makes: { preserved: 2 }, indoors: true,
      result: 'preserved two portions of ' + name };
}

export function catalogRecipes(world) {
  return customFoods(world).filter(food => food.active).flatMap(food => [
    ...(food.agriculture ? [] : [{ id: harvest + '-' + food.id, site: food.site, ...catalogRecipe(food, harvest) }]),
    ...(food.preserve ? [{ id: preserve + '-' + food.id, site: 'hall', ...catalogRecipe(food, preserve) }] : []),
  ]);
}

// Published definitions give one resident a seasonal crop with time to regrow and an
// optional preservation recipe. Finished food uses the normal Hall and Storehouse paths.
export function offerCatalogWork(actor, { world, map }, offer, weary, daylight) {
  for (const food of customFoods(world)) {
    if (!food.active || (food.agriculture ? !food.preserve || actor.child : food.worker !== actor.id)) continue;
    const { label: harvestLabel } = catalogRecipe(food, harvest);
    const { label: preserveLabel } = catalogRecipe(food, preserve);
    if (!food.agriculture && daylight && catalogInSeason(food, world.minute) && catalogSource(map, food.site)
        && world.minute >= (world.catalogHarvests?.[food.id] ?? -Infinity) + food.regrowDays * DAY) {
      // An earlier release can finish a saved delivery. Before pickup it treats a
      // gather at this non-wild site as an empty outing.
      offer(workJob, food.site, 58 - weary, 'The crop is ready to gather and take to the hall.',
        { label: harvestLabel, commodity: food.id, catalogTask: harvest });
    }
    if (food.preserve && place(map, 'hall')?.stage === 2) {
      offer(workJob, 'hall', 54 - weary, 'I can preserve this crop with a bundle of firewood.',
        { label: preserveLabel, commodity: food.id, catalogTask: preserve });
    }
  }
}

export function catalogObstacle(actor, { world, map }, food) {
  if (actor.action.catalogTask === preserve) return actor.action.target === 'hall' && place(map, 'hall')?.stage === 2
    ? null : 'the hall was unavailable';
  if (actor.action.target !== food.site || !catalogSource(map, food.site)) return 'the crop site was unavailable';
  if (!catalogInSeason(food, world.minute)
      || world.minute < (world.catalogHarvests?.[food.id] ?? -Infinity) + food.regrowDays * DAY) return 'the crop was not ready';
  return null;
}

export function finishCatalogWork(world, job, food) {
  if (job === harvest) (world.catalogHarvests ??= {})[food.id] = world.minute;
}
