import { batchTotal, cottageBatches, cottageFoods, produceFoods, sharedFood } from './fresh-food.mjs';
import { forageJobs } from './foraging.mjs';
import { eatingChildren } from './storehouse.mjs';
import { LOAVES } from './stores.mjs';
import { commodities, VILLAGE_DAY_MINUTES as DAY } from './commodities.mjs';
import { MAX_CHILL } from './seasons.mjs';
import { dateOf } from './calendar.mjs';
import { customFood, customFoods } from './custom-commodities.mjs';

export const HUNGER = Object.fromEntries(['bread', 'cooked', 'preserved', ...Object.keys(produceFoods)]
  .map(id => [id, commodities[id].hungerRelief]));
export const CHILD_NEED = HUNGER.preserved;
export const HUNGRY_AT_DAWN = 85;
export const hungerPerMinute = cold => 0.042 + 0.012 * cold;

// Plan space for every child, including those who will start drawing meals
// later in the year. Today's reserve still counts only those actually eating.
export function winterDailyNeed(world, actors) {
  const children = Object.values(world.cottages ?? {}).reduce((n, home) => n + (home.children?.length ?? 0), 0);
  return actors.length * DAY * hungerPerMinute(MAX_CHILL) + children * CHILD_NEED;
}

// Budget half the November–March diet as bread. Flour at the oven is
// working stock, so the target is for barley in the barn alone.
export function winterGrainTarget(world, actors) {
  const { year, month } = dateOf(world.minute);
  const february = month >= 4 ? year + 1 : year;
  const days = february % 4 === 0 ? 152 : 151;
  return Math.ceil(0.5 * days * winterDailyNeed(world, actors) / (LOAVES.grain * HUNGER.bread));
}

const yieldPer = (job, input, output) => forageJobs[job].makes[output] / forageJobs[job].takes[input];
const produceRelief = supplies => Object.keys(produceFoods).reduce((total, item) => total + (supplies[item] || 0) * HUNGER[item], 0);

// The ready food in the hall and the Storehouse, counted in loaves by how much hunger it relieves: bread,
// salt fish and smoked meat, cooked portions, peas and apples, and raw fish, meat, game and mutton as the
// portions they cook into. Grain and flour still wait on the mill and the oven, so they are not counted.
const customRelief = (world, supplies = world.supplies) => customFoods(world).reduce((total, food) => total + (supplies[food.id] || 0) * food.hungerRelief, 0);

export function readyLoaves(supplies, custom = undefined) {
  const meat = (supplies.meat || 0) + (supplies.game || 0) * yieldPer('dressGame', 'game', 'meat');
  const meals = (supplies.fish || 0) * yieldPer('cookFish', 'fish', 'cooked') + meat * yieldPer('cookMeat', 'meat', 'cooked')
    + (supplies.mutton || 0) * yieldPer('cookMutton', 'mutton', 'cooked');
  const relief = (supplies.bread || 0) * HUNGER.bread + (supplies.preserved || 0) * HUNGER.preserved
    + ((supplies.cooked || 0) + meals) * HUNGER.cooked + produceRelief(supplies) + customRelief({ supplies, customCommodities: custom });
  return relief / HUNGER.bread;
}

// A mixed portion divides its actual relief in the same proportions as its ingredients.
export function mealRecord(household, food, hungerRelieved, amounts, child) {
  const sources = amounts ?? { [food === 'bread' ? 'bread' : 'unknown']: 1 };
  return { household, food, portions: 1, hungerRelieved, ...(child && { child }), sources: Object.keys(sources).sort()
    .map(source => ({ source, portions: sources[source], hungerRelieved: hungerRelieved * sources[source] })) };
}

export function relieveHunger(actor, points) {
  const relief = Math.min(actor.needs.hunger, points);
  actor.needs.hunger -= relief;
  return relief;
}

export function foodReserve({ world, actors }, cold, extraAdults = 0) {
  const { minute } = world;
  const supplies = sharedFood(world);
  let larders = 0, children = 0;
  for (const cottage of Object.values(world.cottages || {})) {
    children += eatingChildren(cottage, minute);
    larders += (cottage.larder || 0) * HUNGER.bread;
    for (const item of cottageFoods(cottage)) {
      larders += batchTotal(cottageBatches(cottage, item)) * (HUNGER[item] ?? customFood(world, item)?.hungerRelief ?? 0);
    }
  }
  const hall = supplies.cooked * HUNGER.cooked + produceRelief(supplies) + customRelief(world, supplies);
  const storehouse = supplies.bread * HUNGER.bread + supplies.preserved * HUNGER.preserved;
  // A theoretical yield before labour, fuel and capacity limits. Each ingredient appears once.
  const meat = supplies.meat + supplies.game * yieldPer('dressGame', 'game', 'meat');
  const meals = supplies.fish * yieldPer('cookFish', 'fish', 'cooked') + meat * yieldPer('cookMeat', 'meat', 'cooked')
    + supplies.mutton * yieldPer('cookMutton', 'mutton', 'cooked');
  const unprepared = (supplies.grain * LOAVES.grain + supplies.flour * LOAVES.flour) * HUNGER.bread
    + meals * HUNGER.cooked;
  const dailyNeed = (actors.length + extraAdults) * 1440 * hungerPerMinute(cold) + children * CHILD_NEED;
  const days = points => dailyNeed ? points / dailyNeed : null;
  return { minute, dailyNeed, hallDays: days(hall), storehouseDays: days(storehouse), larderDays: days(larders),
    readyDays: days(hall + storehouse + larders), unpreparedDays: days(unprepared) };
}
