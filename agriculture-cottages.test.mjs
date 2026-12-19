import test from 'node:test';
import assert from 'node:assert/strict';
import { availableActions, createVillage, startChosen, stepVillage } from './sim.mjs';
import { defaultAgriculture, applyAgriculture } from './engine/agriculture.mjs';
import { addStock, larderFoodStock } from './engine/fresh-food.mjs';
import { foodReserve } from './engine/nutrition.mjs';
import { place } from './engine/roads.mjs';
import { commodityStatus } from './admin-commodities.mjs';

const id = 'custom-turnips', draw = 'work:fetchCrop:hall:' + id;
const step = (state, minutes) => stepVillage(state, { minutes, externalActions: true });
function setup() {
  const state = createVillage(), { world, actors: [actor] } = state;
  const config = defaultAgriculture();
  config.enabled = true;
  applyAgriculture(state, config);
  step(state, 0);
  addStock(world, id, 4, { produce: 1 });
  const cottage = world.cottages[actor.home];
  cottage.larder = 0;
  return { state, world, actor, cottage, food: world.customCommodities[id] };
}
function waitAt(state, actor, site) {
  const [x,y] = place(state.map, site).at;
  actor.position = { x,y };
  actor.action = { kind: 'waiting', phase: 'waiting', target: site, remaining: 0, since: state.world.minute };
  actor.needs.hunger = 70;
}

test('optional draws move only unheld crops, retaining age, nutrition and meals across retirement', () => {
  const { state, world, actor, cottage, food } = setup();
  waitAt(state, actor, 'hall');
  assert.ok(!availableActions(actor, state).has(draw));
  food.cottages = true;
  world.cropHolds = { [id]: { until: 18000, portions: 4 } };
  assert.ok(!availableActions(actor, state).has(draw));
  world.cropHolds[id].portions = 2;
  const before = foodReserve(state, 0);
  assert.ok(startChosen(actor, state, draw, { id: 'collect' }));
  const event = step(state, 16).find(e => e.outcome?.job === 'fetchCrop');
  assert.equal(event.outcome.stockDelta[id], -2);
  assert.deepEqual(larderFoodStock(cottage), { [id]: 2 });
  assert.equal(commodityStatus(world).stocks.find(row => row.id === id).larders, 2);
  assert.deepEqual(cottage.produce[id][0], world.freshFood[id][0]);
  const after = foodReserve(state, 0);
  assert.ok(Math.abs(after.readyDays - before.readyDays) < 1e-10);
  assert.ok(after.larderDays > before.larderDays && after.hallDays < before.hallDays);
  food.active = food.cottages = false;
  const saved = JSON.parse(JSON.stringify(state)), adult = saved.actors[0];
  waitAt(saved, adult, adult.home);
  assert.ok(startChosen(adult, saved, 'food:' + id + ':' + adult.home, { id: 'eat' }));
  const meal = step(saved, 16).find(e => e.outcome?.meal?.food === id);
  assert.equal(meal.outcome.meal.hungerRelieved, 40);
  assert.equal(meal.outcome.commonUsed, undefined);
  const home = saved.world.cottages[adult.home];
  home.produce[id][0].expires = saved.world.minute + 1;
  assert.equal(step(saved, 1).find(e => e.outcome?.larderSpoiled)?.outcome.larderSpoiled[id], 1);
  assert.deepEqual(larderFoodStock(home), {});
  assert.equal(saved.world.supplies[id], 2);
});

test('children eat stored crops first and can share a held hall portion as a last resort', () => {
  const { state, world, actor, cottage, food } = setup();
  food.cottages = true;
  waitAt(state, actor, 'hall');
  assert.ok(startChosen(actor, state, draw, { id: 'collect' }));
  step(state, 16);
  food.cottages = false;
  world.minute = 1799;
  world.cropHolds = { [id]: { until: 18000, portions: 2 } };
  world.supplies.bread = world.supplies.preserved = world.supplies.cooked = 0;
  cottage.children = ['Ann', 'Bea', 'Cat'].map(name => ({
    name, sex: 'f', born: world.minute - 6 * 365.25 * 1440, parents: [],
  }));
  const events = step(state, 1);
  const meals = events.filter(e => e.outcome?.meal?.child);
  assert.deepEqual(meals.map(e => e.place.id), [actor.home, actor.home, 'hall']);
  assert.ok(meals.every(e => e.outcome.meal.food === id && e.outcome.meal.hungerRelieved > 0));
  assert.equal(world.supplies[id], 1);
  assert.deepEqual(larderFoodStock(cottage), {});
});
