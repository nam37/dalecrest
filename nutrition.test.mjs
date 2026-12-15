import test from 'node:test';
import assert from 'node:assert/strict';
import { availableActions, createVillage, locationsOf, startChosen, stepVillage } from './sim.mjs';
import { actionBody } from './decisions.mjs';
import { addStock, batchTotal, larderFoodStock } from './engine/fresh-food.mjs';
import { PUBLIC } from './engine/chronicle.mjs';
import { householdContext } from './engine/households.mjs';
import { CHILD_NEED, HUNGER, foodReserve } from './engine/nutrition.mjs';
import { shapeActionMenu } from './engine/action-menu.mjs';
import { place } from './engine/roads.mjs';
import { consider, keep } from './engine/standing.mjs';

const step = (village, minutes = 1) => stepVillage(village, { minutes, externalActions: true });
function act(village, actor, site, prefix) {
  const { world, map } = village, [x, y] = place(map, site).at;
  actor.position = { x, y };
  actor.action = { kind: 'waiting', phase: 'waiting', target: site, remaining: 0, since: world.minute };
  const choice = [...availableActions(actor, village).keys()].find(id => id.startsWith(prefix));
  assert.ok(choice, prefix);
  const { action } = startChosen(actor, village, choice, { id: 'fixture' });
  return step(village, action.remaining);
}

function sitDown(village, actor, site, meal) {
  const [x, y] = place(village.map, site).at;
  actor.position = { x, y };
  actor.action = { kind: 'waiting', phase: 'waiting', target: site, remaining: 0, since: village.world.minute };
  Object.assign(actor.needs, { hunger: 70, loneliness: 20 });
  return startChosen(actor, village, 'food:' + meal + ':' + site, { id: actor.id }).action.remaining;
}

test('overlapping meals at the hall leave both diners a memory, even if their servings finish across a restart', () => {
  const v = createVillage(), [a, b] = v.actors;
  addStock(v.world, 'cooked', 2, { fish: 2 });
  const duration = sitDown(v, a, 'hall', 'cooked');
  step(v, duration - 5);
  sitDown(v, b, 'hall', 'cooked');
  const first = step(v, 5);
  assert.equal(first.filter(e => e.type === 'meal').length, 1);
  assert.ok(!first.some(e => e.outcome?.sharedMeal));
  const resumed = JSON.parse(JSON.stringify(v));
  const events = step(resumed, duration - 5);
  assert.deepEqual(events, step(v, duration - 5));
  assert.equal(resumed.world.supplies.cooked, 0);
  assert.equal(events.filter(e => e.type === 'meal').length, 1);
  const shared = events.filter(e => e.outcome?.sharedMeal);
  assert.equal(shared.length, 1);
  assert.equal(shared[0].place.id, 'hall');
  assert.ok(shared[0].salience < PUBLIC, 'a routine meal stays out of the public chronicle');
  for (const [diner, companion] of [[a, b], [b, a]]) {
    assert.ok(diner.memories.some(m => m.text === shared[0].text && m.place === 'hall'));
    assert.ok(diner.needs.loneliness < 20);
    assert.ok(diner.evidence.some(e => e.kind === 'warmth' && e.about === companion.id && e.text === shared[0].text));
  }
});

test('each serving pairs only once when a group eats at the hall together', () => {
  const v = createVillage(), diners = v.actors.slice(0, 4);
  addStock(v.world, 'cooked', 4, { fish: 4 });
  const durations = diners.map(diner => sitDown(v, diner, 'hall', 'cooked'));
  const events = step(v, Math.max(...durations));
  const shared = events.filter(e => e.outcome?.sharedMeal);
  assert.equal(shared.length, 2);
  assert.deepEqual(shared.flatMap(e => e.actorIds).sort(), diners.map(diner => diner.id).sort());
  assert.equal(v.world.supplies.cooked, 0);
});

test('two people at home need both portions and at least five minutes together to share a meal', () => {
  const original = createVillage();
  for (const [loaves, overlap, expected] of [[2, 15, 1], [1, 15, 0], [2, 4, 0]]) {
    const v = structuredClone(original), [a, b] = v.actors;
    b.home = a.home;
    v.world.cottages[a.home].larder = loaves;
    const duration = sitDown(v, a, a.home, 'larder');
    step(v, duration - overlap);
    sitDown(v, b, b.home, 'larder');
    const events = step(v, duration);
    assert.equal(events.filter(e => e.type === 'meal').length, loaves);
    assert.equal(events.filter(e => e.outcome?.sharedMeal).length, expected);
    assert.equal(v.world.cottages[a.home].larder, 0);
  }
});

test('a breadless family draws preserved portions for breakfast while another household goes hungry', () => {
  const village = createVillage(), { world, actors: [agnes, hugh] } = village;
  world.minute = 1200;
  world.supplies.bread = 0;
  const child = name => ({ name, sex: 'f', born: world.minute - 8 * 365.25 * 1440, parents: [] });
  const home = world.cottages[agnes.home], otherHome = world.cottages[hugh.home];
  home.children = [child('Ellen'), child('Joan')];
  otherHome.children = [child('Alice')];
  addStock(world, 'preserved', 1, { fish: 1 });
  addStock(world, 'preserved', 1, { game: 1 });
  addStock(world, 'preserved', 1, { tradedFish: 1 });

  const before = foodReserve(village, 0);
  const { audit } = shapeActionMenu(agnes, village, availableActions(agnes, village));
  assert.equal(audit.protected['work:fetchPreserved:storehouse'], 'household_breakfast');
  const drawn = act(village, agnes, 'storehouse', 'work:fetchPreserved:').find(event => event.outcome?.job === 'fetchPreserved');
  assert.deepEqual(drawn.outcome.stockDelta, { preserved: -2 });
  assert.equal(batchTotal(home.preservedFood), 2);
  assert.equal(world.supplies.preserved, 1);
  const after = foodReserve(village, 0);
  assert.equal(after.readyDays, before.readyDays);
  assert.ok(after.storehouseDays < before.storehouseDays);
  assert.ok(Math.abs(after.larderDays - 2 * HUNGER.preserved / after.dailyNeed) < 1e-12);

  agnes.needs.hunger = 75;
  const supper = act(village, agnes, 'hall', 'food:preserved:').find(e => e.type === 'meal');
  assert.deepEqual(supper.outcome.meal.sources, [{ source: 'tradedFish', portions: 1, hungerRelieved: HUNGER.preserved }]);
  assert.equal(supper.outcome.meal.household, agnes.home);
  assert.equal(world.supplies.preserved, 0);

  const resumed = JSON.parse(JSON.stringify(village));
  resumed.world.minute = 1799;
  const breakfast = step(resumed);
  assert.deepEqual(breakfast.filter(e => e.type === 'meal').map(e => e.outcome.meal.sources[0]), [
    { source: 'fish', portions: 1, hungerRelieved: CHILD_NEED }, { source: 'game', portions: 1, hungerRelieved: CHILD_NEED },
  ]);
  assert.equal(resumed.world.cottages[agnes.home].hungry, 0);
  assert.equal(resumed.world.cottages[hugh.home].hungry, 1);
  assert.equal(batchTotal(resumed.world.cottages[agnes.home].preservedFood), 0);
  const dawn = breakfast.find(e => e.outcome?.foodReserve).outcome;
  assert.equal(dawn.missedBreakfasts, 1);
  assert.equal(dawn.foodReserve.readyDays, 0);
  assert.ok(dawn.foodReserve.unpreparedDays > 0);
});

test('children exhaust the cottage first, then share real portions at the hall before missing breakfast', () => {
  const village = createVillage(), { world, actors: [parent] } = village;
  world.minute = 1799;
  const home = world.cottages[parent.home];
  home.children = ['Ann', 'Bea', 'Cat', 'Dora', 'Eve'].map(name => ({
    name, sex: 'f', born: world.minute - 6 * 365.25 * 1440, parents: [],
  }));
  home.larder = 1;
  home.ration = 0;
  world.supplies.bread = 1;
  addStock(world, 'cooked', 2, { game: 1 }); // One portion spoils overnight.
  addStock(world, 'preserved', 1, { fish: 1 });
  const events = step(village);
  const breakfasts = events.filter(e => e.outcome?.meal?.child);
  assert.deepEqual(breakfasts.map(e => e.outcome.meal.food), ['bread', 'cooked', 'bread', 'preserved']);
  assert.deepEqual(breakfasts.map(e => e.place.id), [parent.home, 'hall', 'hall', 'hall']);
  assert.deepEqual(breakfasts.map(e => e.outcome.meal.sources[0].source), ['bread', 'game', 'bread', 'fish']);
  assert.ok(breakfasts.every(e => e.outcome.meal.household === parent.home));
  assert.equal(home.ration, 5.25);
  assert.equal(home.larder + world.supplies.bread + world.supplies.cooked + world.supplies.preserved, 0);
  assert.equal(batchTotal(world.freshFood.preserved) + batchTotal(world.freshFood.cooked), 0);
  assert.equal(events.find(e => e.outcome?.foodReserve).outcome.missedBreakfasts, 1);
  assert.equal(home.children.at(-1).missedBreakfastAt, world.minute);
});

test('a mixed cooked batch preserves its source shares through spoilage and credits actual relief', () => {
  const village = createVillage(), { world, actors: [agnes] } = village;
  world.minute = 720;
  world.supplies.fish = 1;
  world.supplies.cooked = 1;
  step(village, 0);
  addStock(world, 'fish', 1, { fish: 1 });
  act(village, agnes, 'hall', 'work:cookFish:');
  assert.equal(world.supplies.cooked, 6);
  world.minute = 1799;
  step(village);
  assert.equal(world.supplies.cooked, 3);
  assert.equal(batchTotal(world.freshFood.cooked), 3);
  agnes.needs.hunger = 32;
  const { outcome: { meal } } = act(village, agnes, 'hall', 'food:cooked:').find(e => e.type === 'meal');
  assert.ok(meal.hungerRelieved >= 32 && meal.hungerRelieved < HUNGER.cooked);
  assert.equal(meal.portions, 1);
  assert.deepEqual(Object.fromEntries(meal.sources.map(s => [s.source, s.portions])), { unknown: 0.5, fish: 0.5 });
  assert.equal(meal.sources.reduce((relief, source) => relief + source.hungerRelieved, 0), meal.hungerRelieved);
});

test('a prepared portion near a hungry resident can interrupt an old bread routine', () => {
  const village = createVillage(), { world, actors: [agnes], map } = village;
  world.minute = 720;
  world.cottages[agnes.home].larder = 2;
  const { x, y } = place(map, 'hall');
  agnes.position = { x, y };
  agnes.action = { kind: 'waiting', phase: 'waiting', target: 'hall', remaining: 0, since: world.minute };
  agnes.needs.hunger = 40;
  addStock(world, 'cooked', 1, { fish: 1 });
  const cooked = 'food:cooked:hall', bread = 'food:larder:' + agnes.home;
  const available = availableActions(agnes, village);
  const { menu, audit } = shapeActionMenu(agnes, village, available);
  assert.equal(audit.protected[cooked], 'nearby_prepared_meal');
  const request = JSON.parse(actionBody(agnes, world, menu, locationsOf(map, village.actors)));
  assert.equal(request.input[0].content[0].data.preparedMealNearby, true);
  assert.match(request.questions[0].instructions, /favor the nearby prepared meal/);

  agnes.needs.hunger = 60;
  keep(agnes, village, available.get(bread), 'old-bread-routine');
  assert.equal(consider(agnes, village, available).fresh, 'a prepared meal is available nearby');
  assert.ok(startChosen(agnes, village, bread, { id: 'choose-bread' }));
  assert.equal(agnes.lastPreparedMealChoice, world.minute);
  assert.equal(consider(agnes, village, available).follow?.id, bread);
  world.minute += 360;
  assert.equal(consider(agnes, village, available).fresh, 'a prepared meal is available nearby');
});

test('foraged portions keep their origin through a household draw, and juniper seasons a meal', () => {
  const village = createVillage(), { world, actors: [agnes] } = village;
  const cottage = world.cottages[agnes.home];
  world.minute = 720;
  addStock(world, 'bilberries', 1, { bilberries: 1 });
  addStock(world, 'hazelnuts', 1, { hazelnuts: 1 });
  const before = foodReserve(village, 0);
  addStock(world, 'juniper', 1);
  assert.equal(foodReserve(village, 0).readyDays, before.readyDays);

  act(village, agnes, 'hall', 'work:fetchHazelnuts:');
  assert.equal(world.supplies.hazelnuts, 0);
  assert.deepEqual(larderFoodStock(cottage), { hazelnuts: 1 });
  assert.deepEqual(householdContext(agnes, world, 0).ownHousehold.larderFood, { hazelnuts: 1 });
  const after = foodReserve(village, 0);
  assert.ok(Math.abs(after.readyDays - before.readyDays) < 1e-12);
  assert.ok(after.larderDays > before.larderDays);

  agnes.needs.hunger = 65;
  const nuts = act(village, agnes, agnes.home, 'food:hazelnuts:').find(e => e.type === 'meal');
  assert.deepEqual(nuts.outcome.meal.sources, [{ source: 'hazelnuts', portions: 1, hungerRelieved: HUNGER.hazelnuts }]);
  const berries = act(village, agnes, 'hall', 'food:bilberries:').find(e => e.type === 'meal');
  assert.deepEqual(berries.outcome.meal.sources, [{ source: 'bilberries', portions: 1, hungerRelieved: HUNGER.bilberries }]);
  addStock(world, 'mutton', 2, { livestock: 1 });
  const stew = act(village, agnes, 'hall', 'work:cookMutton:').find(e => e.outcome?.job === 'cookMutton');
  assert.equal(stew.outcome.stockDelta.juniper, -1);
  assert.equal(world.supplies.juniper, 0);
  assert.match(stew.text, /seasoned it with juniper/);
});
