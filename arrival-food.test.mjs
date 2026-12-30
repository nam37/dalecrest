import test from 'node:test';
import assert from 'node:assert/strict';
import { createVillage, availableActions, startChosen, stepVillage, welcomeResidents } from './sim.mjs';
import { assessArrivalFood, recordArrivalFood } from './engine/arrival-food.mjs';
import { newcomerPlan, wantsNewcomer } from './engine/people.mjs';
import { foodDays, mouths } from './engine/stores.mjs';
import { HUNGER, foodReserve } from './engine/nutrition.mjs';
import { addStock } from './engine/fresh-food.mjs';
import { place } from './engine/roads.mjs';
import { publicVillage } from './village-feed.mjs';

const DAY = 1440;
const founding = createVillage();
function village(history, day = 20) {
  const state = structuredClone(founding), { world } = state;
  world.minute = day * DAY + 540;
  Object.assign(world.supplies, { bread: 26, wood: 30, preserved: 18, grain: 16, flour: 8 });
  if (history) world.arrivalFoodHistory = { start: (day - 14) * DAY, minute: world.minute,
    days: Array.from({ length: 14 }, (_, i) => ({ day: day - 14 + i, ...history })) };
  return state;
}

const deliveries = { wood: 10, fish: 2, casts: 1, game: 1 };
const work = (job, stockDelta, extra) => ({ type: 'work', outcome: { status: 'completed', job, stockDelta, ...extra } });

test('the rolling history follows actual deliveries across saves, counting quiet days and separating salmon from casts', () => {
  const state = village(), { world } = state;
  world.minute = DAY - 1;
  recordArrivalFood(world, [work('fish', { fish: 2 })]);
  for (let minute = DAY; minute < 8 * DAY; minute++) {
    world.minute = minute;
    recordArrivalFood(world, []);
  }
  assert.equal(assessArrivalFood(state).historyDays, 6, 'partial first and last days excluded');
  world.minute++;
  recordArrivalFood(world, [work('fish', {}), work('fish', { fish: 2 }), work('fish', { fish: 4 }, { salmonNet: true }),
    work('harvest', { grain: 3 }, { status: 'produced' }), work('harvest', { grain: 1 }, { delivery: { undelivered: { grain: 2 } } }),
    work('bake', { bread: 5, flour: -2, wood: -1 }), work('cut', { wood: 3 }),
    { type: 'village', outcome: { spoiled: { fish: 1 } } }]);
  assert.equal(assessArrivalFood(state).historyDays, 7);
  assert.deepEqual(world.arrivalFoodHistory.days.at(-1), { day: 8, casts: 2, fish: 2, salmon: 4, grain: 1, wood: 3, fishLost: 1 });
  assert.equal(publicVillage(state).world.arrivalFoodHistory, undefined);
  const saved = JSON.parse(JSON.stringify(world));
  for (let minute = saved.minute + 1; minute <= 25 * DAY; minute++) {
    saved.minute = minute;
    recordArrivalFood(saved, []);
  }
  assert.equal(saved.arrivalFoodHistory.days.length, 15);
  assert.equal(assessArrivalFood({ ...state, world: saved }).historyDays, 14);
  saved.minute += DAY;
  recordArrivalFood(saved, []);
  assert.equal(assessArrivalFood({ ...state, world: saved }).historyDays, 0);
});

test('a larder helps feed the household, while the hall still needs real food for a lodger', () => {
  const state = village({ ...deliveries, fish: 8, casts: 5 }), { world } = state;
  const before = assessArrivalFood(state);
  assert.ok(before.safe);
  const home = Object.values(world.cottages)[0];
  home.larder = (home.larder || 0) + 24;
  world.supplies.bread -= 24;
  const after = assessArrivalFood(state);
  assert.equal(after.readyDays, before.readyDays);
  assert.ok(after.commonDays < before.commonDays);
  world.supplies.preserved = 0;
  assert.equal(assessArrivalFood(state).reason, 'reserve');
  home.larder = 0;
  Object.assign(world.supplies, { bread: 12, grain: 160, flour: 34 });
  assert.equal(assessArrivalFood(state).reason, 'reserve');
});

test('recent missed breakfasts, hungry adults and depleted shelves veto a good outlook for three dawns', () => {
  for (const shortage of [{ missedBreakfasts: 1 }, { hungryAdults: 1 }, { foodReserve: { readyDays: 0.8 } }]) {
    const state = village(deliveries), { world } = state;
    assert.ok(wantsNewcomer(state));
    world.arrivalFoodHistory.minute--;
    recordArrivalFood(world, [{ type: 'village', outcome: { foodReserve: { readyDays: 4 }, ...shortage } }]);
    assert.equal(assessArrivalFood(state).reason, 'hunger');
    for (let i = 0; i < 3 * DAY; i++) {
      world.minute++;
      recordArrivalFood(world, []);
      if (i === 2 * DAY - 1) assert.equal(assessArrivalFood(state).reason, 'hunger');
    }
    assert.notEqual(assessArrivalFood(state).reason, 'hunger');
    state.actors[0].needs.hunger = 85;
    assert.equal(assessArrivalFood(state).reason, 'hunger');
  }
});

test('grain and flour need workers, working equipment, room and fuel before they become meals', () => {
  const state = village({ wood: 20 });
  Object.assign(state.world.supplies, { grain: 160, flour: 0 });
  state.world.capacity.bread = 52;
  assert.ok(foodDays(state.world, mouths(state) + 1) > 20);
  assert.ok(assessArrivalFood(state).safe);
  for (const disable of [
    s => { s.world.condition.oven = 19; },
    s => { s.world.condition.mill = 0; },
    s => { s.world.capacity.flour = 1; },
    s => { s.world.capacity.wood = s.world.supplies.wood = 0; },
    s => { for (const actor of s.actors) actor.illness = { severity: 2 }; delete s.world.arrivalFoodHistory; },
  ]) {
    const trial = structuredClone(state);
    disable(trial);
    const result = assessArrivalFood(trial);
    assert.equal(result.safe, false);
    assert.equal(result.points.bread, 0);
  }
  // Eating bread before dipping into the salted reserve leaves room for the
  // next bake. The founding shelf now covers rest days, but a smaller one cannot.
  state.world.capacity.bread = 32;
  assert.ok(assessArrivalFood(state).safe);
  state.world.capacity.bread = state.world.supplies.bread = 20;
  const limited = assessArrivalFood(state);
  assert.ok(limited.points.bread > 0);
  assert.equal(limited.reason, 'shortfall');
  assert.ok(limited.minimum < 1);
});

test('a busy bread shelf can turn over without counting the same reserves twice', () => {
  const state = village({ wood: 10, fish: 9, game: 1, casts: 7, grain: 9 });
  const { actors, world } = state;
  while (actors.length < 18) actors.push(structuredClone(actors[actors.length % 8]));
  Object.values(world.cottages)[0].children = Array.from({ length: 8 }, () => ({ born: -600000 }));
  Object.assign(world.capacity, { bread: 52, preserved: 72, flour: 114, grain: 640 });
  Object.assign(world.supplies, { grain: 220, flour: 108, bread: 5, preserved: 72, wood: 28 });
  const before = structuredClone(world.supplies);
  const fed = assessArrivalFood(state);
  assert.ok(fed.safe && fed.minimum >= 1);
  assert.ok(fed.points.bread > world.capacity.bread * HUNGER.bread);
  assert.deepEqual(world.supplies, before);

  // A failed crop with the same fishing and hunting still leaves a real shortage.
  world.supplies.grain = world.supplies.flour = 0;
  for (const row of world.arrivalFoodHistory.days) row.grain = 0;
  const shortage = assessArrivalFood(state);
  assert.equal(shortage.reason, 'shortfall');
  assert.equal(shortage.points.bread, 0);
  assert.ok(shortage.shortOnDay < shortage.days);
});

test('a missing baker, miller or woodcutter can contribute labour, never a free supply of food', () => {
  for (const trade of ['bake', 'mill', 'cut']) {
    const state = village({ wood: trade === 'cut' ? 0 : 14, fish: 2, casts: 1 });
    state.world.capacity.bread = 52;
    Object.assign(state.world.supplies, { grain: 160, flour: 0 });
    if (trade === 'cut') state.world.supplies.wood = 6;
    state.actors.find(a => a.trade === trade).illness = { severity: 2 };
    assert.equal(newcomerPlan(state)?.trade, trade);
    state.world.supplies.grain = 0;
    assert.equal(newcomerPlan(state), null);
  }
});

test('recent harvests and gathered food contribute in season and only with working sites', () => {
  const state = village({ wood: 12, grain: 6, bilberries: 2, hazelnuts: 2 }, 5);
  Object.assign(state.world.supplies, { grain: 0, flour: 0 });
  const result = assessArrivalFood(state);
  assert.ok(result.points.bread > 0);
  assert.equal(result.points.produce, result.days * HUNGER.bilberries);
  state.map.places = state.map.places.filter(p => p.kind !== 'wildPatch' && p.kind !== 'field');
  const empty = assessArrivalFood(state);
  assert.equal(empty.points.bread + empty.points.produce, 0);
});

test('a standing crop runs out and children eating from the larder also count in the forecast', () => {
  const state = village({ ...deliveries, peas: 4, apples: 6 }), { world } = state;
  Object.assign(world.smallholding.garden, { sownAt: world.minute - 60 * DAY, tended: true, picked: 5 });
  world.smallholding.orchard.fruit = { year: 1312, readyAt: world.minute, remaining: 2 };
  const initial = assessArrivalFood(state);
  assert.equal(initial.points.produce, 3 * HUNGER.peas + 2 * HUNGER.apples);
  const home = Object.values(world.cottages)[0];
  home.children = [{ born: world.minute }];
  assert.equal(assessArrivalFood(state).readyDays, initial.readyDays);
  home.children[0].born -= 400 * DAY;
  assert.ok(assessArrivalFood(state).readyDays < initial.readyDays);
});

test('no assumed deliveries on upgrade, out of season, or without cooking capacity', () => {
  const stored = village();
  assert.equal(assessArrivalFood(stored).safe, false);
  assert.equal(assessArrivalFood(stored).historyDays, 0);
  for (const row of [{ salmon: 6 }, { hazelnuts: 3 }]) {
    const state = village({ ...row, wood: 10 }, 5);
    const result = assessArrivalFood(state);
    assert.equal(result.points.provisions + result.points.produce, 0);
    assert.equal(result.safe, false);
  }
  const winter = village({ salmon: 6, grain: 9, wood: 32 }, 112);
  Object.assign(winter.world.supplies, { grain: 0, flour: 0 });
  assert.ok(assessArrivalFood(winter).points.provisions > 0);
  assert.equal(assessArrivalFood(winter).points.bread, 0);
  assert.equal(newcomerPlan(winter), null);
  const rich = village({ wood: 10, fish: 8, casts: 5 });
  const formerlyLost = village({ wood: 10, fish: 8, casts: 5, fishLost: 8, cookedLost: 8 });
  assert.deepEqual(assessArrivalFood(formerlyLost), assessArrivalFood(rich));
  rich.world.condition.hall = 0;
  assert.equal(assessArrivalFood(rich).points.provisions, 0);
  assert.equal(newcomerPlan(rich), null);
  const raw = village();
  Object.assign(raw.world.supplies, { fish: 3, game: 1, mutton: 1 });
  assert.equal(assessArrivalFood(raw).points.provisions, 10 * HUNGER.cooked);
});

test('regular food deliveries can support an ordinary arrival without waiving the road, bed, land or cooldown checks', () => {
  const state = village({ wood: 10, fish: 8, casts: 5, game: 1 });
  assert.ok(foodDays(state.world, mouths(state) + 1) < 20);
  assert.equal(newcomerPlan(state).reason, 'sufficient');
  for (const block of [
    s => { s.world.minute = 110 * DAY; },
    s => { s.actors[0].home = s.actors[1].home = 'hall'; },
    s => { s.map.places = s.map.places.filter(p => p.kind !== 'field'); },
    s => { s.world.lastArrival = s.world.minute - DAY; },
  ]) {
    const trial = structuredClone(state);
    block(trial);
    assert.equal(wantsNewcomer(trial), false);
  }
});

test('an isolated simulation can exclude both travellers and keepers without changing future steps', () => {
  const state = village({ wood: 10, fish: 8, casts: 5, game: 1 });
  addStock(state.world, 'cooked', 15, { fish: 15 });
  state.world.minute--;
  state.world.arrivalFoodHistory.minute--;
  const normal = structuredClone(state);
  const tick = (s, options) => stepVillage(s, { minutes: 1, externalActions: true, ...options });
  assert.ok(tick(normal).some(e => e.type === 'arrival' && normal.actors.at(-1).trade !== 'keep'));
  const ids = state.actors.map(a => a.id);
  const events = stepVillage(state, { minutes: 60, externalActions: true, allowImmigration: false });
  assert.ok(!events.some(e => e.type === 'arrival'));
  assert.deepEqual(state.actors.map(a => a.id), ids);
  assert.ok(tick(state).some(e => e.type === 'arrival'));
  assert.equal(state.actors.at(-1).trade, 'keep');
});

test('a well-fed village can welcome a traveller with no bread and give them exactly two private meals', () => {
  const state = village({ wood: 10, fish: 8, casts: 5, game: 1 }), { world } = state;
  world.supplies.bread = 0;
  assert.equal(assessArrivalFood(state).reason, 'reserve');
  addStock(world, 'cooked', 15, { fish: 15 });
  const plan = newcomerPlan(state);
  assert.equal(plan?.reason, 'sufficient');
  assert.equal(plan.travelPortions, 2);
  const stock = { ...world.supplies };
  world.minute--;
  world.arrivalFoodHistory.minute--;
  const events = stepVillage(state, { minutes: 1, externalActions: true });
  const lodger = state.actors.at(-1);
  assert.ok(events.some(e => e.type === 'arrival' && e.actorIds.includes(lodger.id)));
  assert.equal(lodger.travelPortions, 2);
  assert.deepEqual(world.supplies, stock);
  const [x, y] = place(state.map, 'hall').at;
  lodger.position = { x, y };
  const choice = 'food:travel:hall';
  state.actors[0].needs.hunger = 62;
  assert.ok(!availableActions(state.actors[0], state).has(choice));
  for (let left = 1; left >= 0; left--) {
    lodger.action = { kind: 'waiting', phase: 'waiting', target: 'hall', remaining: 0, since: world.minute };
    lodger.needs.hunger = 62;
    const { action } = startChosen(lodger, state, choice, { id: 'packed-meal' });
    stepVillage(state, { minutes: action.remaining - 1, externalActions: true });
    assert.equal(lodger.travelPortions, left + 1, 'food is only spent at the end of the meal');
    const saved = JSON.parse(JSON.stringify(state));
    const meals = stepVillage(saved, { minutes: 1, externalActions: true }).filter(e => e.outcome?.meal?.food === 'travel');
    assert.equal(meals.length, 1);
    assert.equal(meals[0].outcome.meal.hungerRelieved, HUNGER.preserved);
    assert.equal(meals[0].outcome.meal.sources[0].source, 'travel');
    assert.equal(meals[0].outcome.commonUsed, undefined);
    assert.equal(saved.actors.at(-1).travelPortions ?? 0, left);
    stepVillage(state, { minutes: 1, externalActions: true });
    assert.deepEqual(world.supplies, stock);
    assert.equal(lodger.ration, 1);
  }
  lodger.needs.hunger = 70;
  assert.ok(!availableActions(lodger, state).has(choice));
  assert.equal(lodger.travelPortions, undefined);
});

test('a traveller’s pack covers only their own meals in the two-day reserve', () => {
  const state = village({ wood: 10, fish: 8, casts: 5, game: 1 }), { world } = state;
  world.supplies.bread = 3;
  const plan = newcomerPlan(state);
  assert.ok(plan && plan.readyDays < 2);
  const reserve = foodReserve(state, 0, 1);
  assert.ok(reserve.readyDays + 2 * HUNGER.preserved / reserve.dailyNeed >= 2);
  world.supplies.bread--;
  assert.equal(assessArrivalFood(state).reason, 'reserve');
  welcomeResidents(state, state.actors.length + 1);
  assert.equal(state.actors.at(-1).travelPortions, undefined);
});

test('the hall needs half a shared day even when private larders and travel meals are plentiful', () => {
  const state = village({ wood: 10, fish: 8, casts: 5, game: 1 }), { world } = state;
  for (const cottage of Object.values(world.cottages).slice(0, 2)) cottage.larder = 8;
  world.supplies.preserved = 0;
  world.supplies.bread = 5;
  const unsupported = assessArrivalFood(state);
  assert.ok(unsupported.readyDays > 2 && unsupported.commonDays < 0.5);
  assert.equal(unsupported.reason, 'reserve');
  world.supplies.bread++;
  const supported = newcomerPlan(state);
  assert.ok(supported && supported.readyDays < 3 && supported.commonDays >= 0.5 && supported.commonDays < 1);
  assert.ok(supported.minimum >= 1, 'the daily forecast still protects a full day of food');
});

test('only a useful specialist gets credit and the admitted fisher obeys the same outing limit', () => {
  const fishing = { ...deliveries, game: 0 };
  const state = village(fishing), { world } = state, before = structuredClone(state);
  assert.equal(newcomerPlan(state).trade, 'fish');
  assert.deepEqual(state, before, 'planning cannot change stock or draw a random number');
  assert.equal(newcomerPlan(village({ ...fishing, casts: 8 })), null, 'empty trips affect the extra cast');
  const noBank = village(fishing);
  noBank.map.places = noBank.map.places.filter(p => p.kind !== 'fishing');
  assert.equal(newcomerPlan(noBank), null);
  world.minute--;
  world.arrivalFoodHistory.minute--;
  const events = stepVillage(state, { minutes: 1, externalActions: true });
  const fisher = state.actors.at(-1);
  assert.ok(events.some(e => e.type === 'arrival' && e.actorIds.includes(fisher.id)));
  assert.equal(fisher.trade, 'fish');
  assert.equal(fisher.role, 'Fisher');
  assert.equal(fisher.home, 'hall');
  const outings = () => [...availableActions(fisher, state).values()].filter(a => a.job === 'fish');
  assert.ok(outings().length);
  fisher.outings = { fish: Math.floor(world.minute / DAY) };
  assert.equal(outings().length, 0);
});
