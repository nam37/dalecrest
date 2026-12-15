import test from 'node:test';
import assert from 'node:assert/strict';
import { createVillage, availableActions, stepVillage } from './sim.mjs';
import { assessArrivalFood, recordArrivalFood } from './engine/arrival-food.mjs';
import { newcomerPlan, wantsNewcomer } from './engine/people.mjs';
import { foodDays, mouths } from './engine/stores.mjs';
import { HUNGER } from './engine/nutrition.mjs';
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
  // With only the founding shelves, a day of rest cuts into the emergency reserve.
  state.world.capacity.bread = 32;
  const limited = assessArrivalFood(state);
  assert.ok(limited.points.bread > 0);
  assert.equal(limited.reason, 'shortfall');
  assert.ok(limited.minimum < 1);
});

test('a missing baker, miller or woodcutter can contribute labour, never a free supply of food', () => {
  for (const trade of ['bake', 'mill', 'cut']) {
    const state = village({ wood: trade === 'cut' ? 0 : 14, fish: 2, casts: 1 });
    state.world.capacity.bread = 52;
    Object.assign(state.world.supplies, { grain: 160, flour: 0 });
    state.actors.find(a => a.trade === trade).illness = { severity: 2 };
    assert.equal(newcomerPlan(state)?.trade, trade);
    state.world.supplies.grain = 0;
    assert.equal(newcomerPlan(state), null);
  }
});

test('recent harvests and gathered food contribute in season and only with working sites', () => {
  const state = village({ wood: 12, grain: 6, bilberries: 2, hazelnuts: 2 });
  Object.assign(state.world.supplies, { grain: 0, flour: 0 });
  const result = assessArrivalFood(state);
  assert.ok(result.points.bread > 0);
  assert.equal(result.points.produce, result.shortOnDay * HUNGER.bilberries);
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

test('no assumed deliveries on upgrade, out of season, after spoilage or without cooking capacity', () => {
  const stored = village();
  assert.equal(assessArrivalFood(stored).safe, false);
  assert.equal(assessArrivalFood(stored).historyDays, 0);
  for (const row of [{ salmon: 6 }, { fish: 8, fishLost: 8, casts: 5 }, { hazelnuts: 3 }]) {
    const state = village({ ...row, wood: 10 });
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
  rich.world.condition.hall = 0;
  assert.equal(assessArrivalFood(rich).points.provisions, 0);
  assert.equal(newcomerPlan(rich), null);
  const raw = village();
  Object.assign(raw.world.supplies, { fish: 3, game: 1, mutton: 1 });
  assert.equal(assessArrivalFood(raw).points.provisions, 6 * HUNGER.cooked);
});

test('regular food deliveries can support an ordinary arrival without waiving the road, bed, bread, land or cooldown checks', () => {
  const state = village({ wood: 10, fish: 8, casts: 5, game: 1 });
  assert.ok(foodDays(state.world, mouths(state) + 1) < 20);
  assert.equal(newcomerPlan(state).reason, 'sufficient');
  for (const block of [
    s => { s.world.minute = 110 * DAY; },
    s => { s.actors[0].home = s.actors[1].home = 'hall'; },
    s => { s.world.supplies.bread = 0; },
    s => { s.map.places = s.map.places.filter(p => p.kind !== 'field'); },
    s => { s.world.lastArrival = s.world.minute - DAY; },
  ]) {
    const trial = structuredClone(state);
    block(trial);
    assert.equal(wantsNewcomer(trial), false);
  }
});

test('only a useful specialist gets credit and the admitted fisher obeys the same outing limit', () => {
  const state = village(deliveries), { world } = state, before = structuredClone(state);
  assert.equal(newcomerPlan(state).trade, 'fish');
  assert.deepEqual(state, before, 'planning cannot change stock or draw a random number');
  assert.equal(newcomerPlan(village({ ...deliveries, casts: 8 })), null, 'empty trips affect the extra cast');
  const noBank = village(deliveries);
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
