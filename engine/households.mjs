// Households. Each cottage keeps its own woodpile and larder, filled by its people carrying firewood home
// from the common woodpile and drawing the household's bread at the storehouse. A cottage hearth burns
// only from its own pile, so one household can wake to a cold house while the village's woodpile still
// stands. The hall, where lodgers sleep, is kept by the village and draws on the common store directly.
import { LARDER_HOLDS, drawable, eatingChildren, stockLarder, storehouseOf, STOREHOUSE } from './storehouse.mjs';
import { batchTotal, cottageBatches, cottageFoods, larderFoodStock } from './fresh-food.mjs';
import { customFood, customFoods } from './custom-commodities.mjs';
import { cropReserve } from './agriculture.mjs';
import { place } from './roads.mjs';
import { ageOf, dateOf } from './calendar.mjs';
import { catalogFor, skillsOn } from './skills.mjs';
import { growing } from './stores.mjs';
import { restDay } from './workday.mjs';
import { commodities, householdSupplyJobs, wildFoodJobs } from './commodities.mjs';

export { LARDER_HOLDS };
export const WOODPILE_HOLDS = 9;

export function sweepCottage(cottage, minute) {
  cottage.sweepDue = minute + 3 * 1440;
}

// How many loaves a bread draw takes is settled when the shift ends, by what is due to the household.
export const householdJobs = {
  ...householdSupplyJobs,
  fetchCrop: { ...householdSupplyJobs.fetchPeas, label: 'Fetching produce for the larder', task: 'fetching produce', takes: {} },
  fetchBilberries: wildFoodJobs.fetchBilberries,
  fetchHazelnuts: wildFoodJobs.fetchHazelnuts,
};
export const foodDrawJobs = { fetchPreserved: 'preserved', fetchPeas: 'peas', fetchApples: 'apples', fetchBilberries: 'bilberries', fetchHazelnuts: 'hazelnuts' };
const woodDraw = householdJobs.fetchWood.takes.wood;
// The loaves a bread draw would take now.
export const breadDraw = (actor, world) => ({ bread: Math.max(1, drawable(actor, world)) });

export const drawnItem = action => action.job === 'fetchCrop' ? action.commodity : foodDrawJobs[action.job];
const storedPortions = cottage => cottageFoods(cottage).reduce((sum, item) => sum + batchTotal(cottageBatches(cottage, item)), 0);

// A loaf already set aside for a child can stay in the larder when the adult
// has another meal available. Use the same head count as the morning meal.
export function breakfastLoaves(cottage, minute) {
  const kids = eatingChildren(cottage, minute);
  return kids ? Math.max(0, kids - storedPortions(cottage)) : 0;
}

// Missing breakfast is a memory for the day. The need for another trip
// ends as soon as someone brings home enough for tomorrow.
export const breakfastStillShort = (cottage, minute) =>
  cottage?.hungry > 0 && (cottage.larder ?? 0) < breakfastLoaves(cottage, minute);

// A short hold applies only to routine trips to fill a cottage larder.
// Count recently delivered batches by their existing freshness date, so reloading
// or bringing in another crop cannot reset an earlier batch's clock.
export function heldForPreserving(world, item) {
  if (!world.supplies[item] || !skillsOn(world) || !world.skillDefinitions) return 0;
  const life = commodities[item]?.freshMinutes ?? customFood(world, item)?.freshMinutes;
  if (!life) return 0;
  let held = 0;
  for (const spec of catalogFor(world).values()) for (const node of spec.nodes) {
    const reservation = node.benefit?.reservation, hold = reservation?.hold;
    if (hold?.crop !== item || !reservation.months.includes(dateOf(world.minute).month)) continue;
    let recent = 0;
    for (const batch of world.freshFood?.[item] ?? []) {
      const arrived = batch.expires - life;
      if (arrived <= world.minute && world.minute - arrived < hold.minutes) recent += batch.quantity;
    }
    held = Math.max(held, Math.min(recent, hold.portions));
  }
  return held;
}

export function foodDraw(actor, world, item) {
  const cottage = world.cottages?.[actor.home];
  if (!cottage) return 0;
  const children = eatingChildren(cottage, world.minute);
  const need = item === 'preserved' ? children - cottage.larder : Math.min(8, Math.max(2, children + 1));
  const stored = storedPortions(cottage);
  const held = Math.max(heldForPreserving(world, item), cropReserve(world, item));
  const breakfast = held && drawable(actor, world) < 1 ? children - cottage.larder - stored : 0;
  const available = Math.max(world.supplies[item] - held, breakfast);
  return Math.max(0, Math.min(need - stored, available, world.supplies[item]));
}

export function spareFood(cottage, item, minute) {
  const breakfast = Math.max(0, eatingChildren(cottage, minute) - (cottage?.larder || 0));
  return Math.min(batchTotal(cottageBatches(cottage, item)), Math.max(0, storedPortions(cottage) - breakfast));
}

export function prepareHousehold(cottage) {
  cottage.woodpile ??= 2;
  cottage.larder ??= 0;
  cottage.burnOwed ??= 0;
}

// Who lives in a cottage: its residents and their children.
export function householdOf(world, actors, home) {
  const cottage = world.cottages?.[home];
  return { cottage, people: actors.filter(a => a.home === home), children: cottage?.children || [] };
}

export function vacantCottages({ world, actors, map }) {
  return map.places.filter(site => site.kind === 'cottage' && site.stage === 2 && !actors.some(actor => actor.home === site.id)
    && !(world.projects || []).some(project => project.id === site.id));
}

export const isLodger = (actor, map) => place(map, actor.home)?.kind !== 'cottage';

// One application per couple even when one lodges at the storehouse.
export function householdHead(actor, { actors, map }) {
  if (!isLodger(actor, map)) return null;
  const spouse = actor.spouse && actors.find(a => a.id === actor.spouse && isLodger(a, map));
  return spouse && spouse.id < actor.id ? spouse : actor;
}

export function waitingLodgers(state) {
  // Arriving families move their children and larder together in settleLodgingFamilies.
  return state.actors.filter(a => householdHead(a, state) === a &&
    !state.world.familyArrivals?.some(f => f.lodging && f.parents.includes(a.id)));
}

// Days a woodpile lasts at a day's burn. A pile in mild weather lasts as long as it likes.
export const pileDays = (cottage, rate) => rate > 0 ? cottage.woodpile / rate : Infinity;

// What a resident can do for their own household. `rate` is what a hearth burns today.
export function householdChoices(actor, { world, map }, offer, weary, rate) {
  const cottage = world.cottages?.[actor.home];
  if (!cottage) return;
  const days = pileDays(cottage, rate);
  // Whether the village woodpile or the oven has enough is the caller's to judge, by what this resident knows.
  // Winter hearths often use their third bundle on the very same dawn.
  // On days the coppice is closed, leave the common pile for cooking.
  // A family with less than a load at home can still make the trip.
  const topUp = cottage.woodpile < woodDraw || growing(world.minute) || !restDay(world.minute);
  if (topUp && !cottage.lodging && cottage.woodpile <= WOODPILE_HOLDS - woodDraw) {
    const want = rate > 0 ? (days < 1 ? 62 : days < 3 ? 46 : 24) : 12;
    offer('fetchWood', 'wood', want - weary,
      rate > 0 ? 'The woodpile at home holds ' + count(cottage.woodpile) + ', about ' + Math.floor(days) + ' days at this cold.'
        : 'The woodpile at home holds ' + count(cottage.woodpile) + '. A pile laid in now will see the house into the cold.');
  }
  // A household with children lays in their bread before morning. Anyone else draws it when they eat.
  const kids = eatingChildren(cottage, world.minute);
  if (map && storehouseOf(map) && cottage.larder < kids + 1 && drawable(actor, world) >= 1) {
    const needed = cottage.larder < breakfastLoaves(cottage, world.minute);
    offer('fetchBread', STOREHOUSE, (needed ? 57 : 30) + kids * 8 - weary,
      needed ? 'The children need bread for breakfast. Our loaves are due at the storehouse.'
        : 'There ' + (cottage.larder === 1 ? 'is one loaf' : 'are ' + cottage.larder + ' loaves')
          + ' in the larder at home, and the household’s bread is due at the storehouse.',
      needed ? { householdBreakfast: true, label: 'Bringing home bread for the children’s breakfast' } : {});
  }
  if (map && storehouseOf(map) && drawable(actor, world) < 1 && foodDraw(actor, world, 'preserved') >= 1) {
    offer('fetchPreserved', STOREHOUSE, 34 + kids * 8 - weary, 'The children need breakfast, and there is preserved food at the storehouse.');
  }
  if (place(map, 'hall')?.stage === 2) {
    for (const [job, item] of Object.entries(foodDrawJobs)) {
      if (item === 'preserved') continue;
      if (foodDraw(actor, world, item) < 1) continue;
      const needed = kids > cottage.larder + storedPortions(cottage) && drawable(actor, world) < 1;
      offer(job, 'hall', (needed ? 39 + kids * 8 : 34) - weary, 'There are ' + item + ' at the hall that I can take home to eat.',
        { householdBreakfast: needed });
    }
    for (const food of customFoods(world)) {
      if (!food.agriculture || !food.cottages || !food.active || foodDraw(actor, world, food.id) < 1) continue;
      const needed = kids > cottage.larder + storedPortions(cottage) && drawable(actor, world) < 1;
      const name = food.name.toLowerCase();
      offer('fetchCrop', 'hall', (needed ? 39 + kids * 8 : 34) - weary,
        'There is a portion of ' + name + ' at the hall that I can take home to eat.',
        { householdBreakfast: needed, commodity: food.id, label: 'Fetching ' + name + ' for the larder' });
    }
  }
}

const count = n => n === 1 ? 'one bundle' : (Math.floor(n * 10) / 10) + ' bundles';

export function householdObstacle(actor, world) {
  const { job } = actor.action, cottage = world.cottages?.[actor.home];
  if (!cottage) return 'there was no house of their own to carry it to';
  if (job === 'fetchWood' && cottage.woodpile > WOODPILE_HOLDS - woodDraw) return 'the woodpile at home was already full';
  if (job === 'fetchBread') {
    if (cottage.larder >= LARDER_HOLDS) return 'the larder at home was already full';
    if (drawable(actor, world) < 1) return world.supplies.bread < 1 ? 'the shelves at the storehouse were bare' : 'nothing more was due to the household today';
  }
  const food = drawnItem(actor.action);
  if (job === 'fetchCrop' && !customFood(world, food)?.agriculture) return 'the crop was no longer available';
  if (food && foodDraw(actor, world, food) < 1) {
    if (cropReserve(world, food)) return 'the crop was set aside for later meals';
    if (heldForPreserving(world, food)) return 'the fresh crop was set aside for preserving';
    return world.supplies[food] < 1 ? 'there was no food of that kind left' : 'the household already had enough for the larder';
  }
  return null;
}

export function finishHousehold(actor, world, taken) {
  const { job } = actor.action, cottage = world.cottages[actor.home];
  if (job === 'fetchWood') {
    cottage.woodpile += taken.wood;
    return 'carried three bundles of firewood home from the village woodpile';
  }
  if (job === 'fetchBread') {
    // The loaves left the shelves with the shift's stock change. They go into the larder here.
    const n = actor.action.drawn || 0;
    stockLarder(actor, world, n);
    return 'drew ' + (n === 1 ? 'the household’s loaf' : n + ' loaves') + ' at the storehouse for the larder at home';
  }
  const food = drawnItem(actor.action);
  if (food) {
    const portion = food === 'preserved' ? 'preserved food' : customFood(world, food)?.name.toLowerCase() ?? food;
    return 'brought ' + taken[food] + (taken[food] === 1 ? ' portion of ' : ' portions of ') + portion + ' home for the larder';
  }
}

// At dawn on a cold day every hearth burns its day's firewood: a cottage from its own pile, owing any
// fraction of a bundle to tomorrow, and the hall from the common store. Returns the hearths that went cold.
export function burnHearths(world, homes, rate) {
  const cold = [];
  let hallTaken = 0;
  for (const home of homes) {
    const cottage = world.cottages?.[home];
    if (!cottage || cottage.lodging) {
      // The hall, and a family lodging in the barn or the alehouse loft, keep their fire from the common store.
      const want = rate + (world.fuelCarry || 0), whole = Math.floor(want + 1e-9);
      if (whole <= world.supplies.wood) {
        world.supplies.wood -= whole;
        hallTaken += whole;
        world.fuelCarry = Math.round((want - whole) * 100) / 100;
      } else {
        cold.push(home);
        world.fuelCarry = 0;
      }
      continue;
    }
    prepareHousehold(cottage);
    const want = rate + cottage.burnOwed, whole = Math.floor(want + 1e-9);
    if (whole <= cottage.woodpile) {
      cottage.woodpile -= whole;
      cottage.burnOwed = Math.round((want - whole) * 100) / 100;
    } else {
      cold.push(home);
      cottage.burnOwed = 0;
    }
  }
  return { cold: cold.sort(), hallTaken };
}

// What a resident knows of their own household, for the action model.
export function householdContext(actor, world, rate) {
  const cottage = world.cottages?.[actor.home];
  if (!cottage) return {};
  const larderFood = larderFoodStock(cottage);
  const day = Math.floor(world.minute / 1440);
  const today = minute => Math.floor(minute / 1440) === day;
  const chores = { sweep: 'swept the cottage floor', kindling: 'brought home a bundle of kindling', draw: 'drew a pail for the common water reserve' };
  return { ownHousehold: {
    woodpile: Math.floor(cottage.woodpile * 10) / 10 + ' bundles' + (rate > 0 ? ', about ' + Math.floor(pileDays(cottage, rate)) + ' days at today’s cold' : ''),
    larder: cottage.larder + ' loaves',
    ...(Object.keys(larderFood).length && { larderFood }),
    ...(cottage.children?.length && { children: cottage.children.map(child => {
      const activity = child.lastChoreDay === day ? chores[child.lastChore] : undefined;
      return { name: child.name, age: ageOf(child, world.minute),
        ...(today(child.missedBreakfastAt) && { breakfast: 'missed breakfast this morning' }),
        ...((activity || today(child.lastLessonAt)) && { activity: activity || 'attended a letters lesson at the hall' }) };
    }) }),
  } };
}
