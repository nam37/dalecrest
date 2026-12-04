import test from 'node:test';
import assert from 'node:assert/strict';
import { basketJob, basketRequest, WILLOW_STAND } from './engine/basketry.mjs';
import { dist } from './engine/geom.mjs';
import { place, route } from './engine/roads.mjs';
import { riverEast } from './engine/terrain.mjs';
import { finishWildForage, wildAvailable, wildForageJob } from './engine/wild-forage.mjs';
import { availableActions, createVillage, startChosen, stepVillage } from './sim.mjs';
import { parishLayout } from './public/parish.js';

const DAY = 1440;
const advance = (state, minutes, observe) => stepVillage(state, { minutes, externalActions: true, observe });

function start(actor, state, match) {
  const entry = [...availableActions(actor, state)].find(([, action]) => match(action));
  assert.ok(entry, actor.name + ' should have the choice at village minute ' + state.world.minute);
  assert.ok(startChosen(actor, state, entry[0], { id: entry[0] }));
}

test('an existing village gets a visible willow stand reached by crossing the bridge', () => {
  const state = structuredClone(createVillage());
  const { world, map } = state;
  delete map.willowSurveyed;
  delete world.supplies.willow;
  delete world.capacity.willow;
  map.places = map.places.filter(site => site.id !== WILLOW_STAND);
  const roads = structuredClone(map.edges), trees = structuredClone(map.trees);
  advance(state, 0);
  const stand = place(map, WILLOW_STAND);
  assert.ok(stand && stand.x > riverEast(map.terrain, stand.y));
  const points = route(map, place(map, 'green').at, WILLOW_STAND).pts;
  assert.deepEqual(points.slice(-2), [map.nodes[stand.node], stand.at]);
  assert.ok(map.edges.some(([a, b, kind]) => kind === 'bridge' && [a, b].every(node => points.some(p => dist(p, map.nodes[node]) < 0.05))));
  assert.deepEqual(map.edges, roads);
  assert.deepEqual(map.trees, trees);
  assert.ok(parishLayout(map).wild.find(({ site }) => site.id === stand.id).plants.length >= 4);
  assert.equal(world.supplies.willow, 0);
  const revision = map.revision;
  advance(state, 0);
  assert.equal(map.revision, revision);
});

test('a forager requests a basket, Oswin brings back rods and fulfills it, and the basket carries more fruit', () => {
  const state = createVillage(), { world, map, actors } = state;
  const forager = actors.find(actor => actor.id === 'robin'), maker = actors.find(actor => actor.id === 'oswin');
  world.minute = 720;
  const [x, y] = place(map, 'green').at;
  for (const actor of [forager, maker]) {
    actor.position = { x, y };
    actor.action = { kind: 'waiting', phase: 'waiting', target: 'green', since: world.minute, remaining: 0 };
    actor.needs = { hunger: 0, fatigue: 0, loneliness: 0, cold: 0 };
  }
  assert.ok(![...availableActions(forager, state).values()].some(action => action.item === 'basket'));
  forager.wildHarvests = [world.minute - DAY * 3];
  start(forager, state, action => action.verb === 'ask' && action.item === 'basket');
  advance(state, 2);
  const order = Object.values(world.helpRequests).find(request => request.job === basketJob);
  assert.equal(order.status, 'asked');
  assert.equal(order.helperId, maker.id);
  assert.equal(order.site, forager.home);
  assert.ok(![...availableActions(maker, state).values()].some(action => action.target === WILLOW_STAND));
  start(maker, state, action => action.verb === 'accept' && action.requestId === order.id);
  advance(state, 2);
  assert.equal(order.status, 'accepted');
  start(maker, state, action => action.target === WILLOW_STAND && action.commitmentId === order.id);
  let carried = false;
  const cutting = advance(state, 100, () => {
    if (!maker.action.carrying?.willow) return;
    carried = true;
    assert.equal(world.supplies.willow, 0);
    assert.equal(maker.action.target, 'storehouse');
  });
  assert.ok(carried);
  assert.ok(cutting.some(event => event.outcome?.site === WILLOW_STAND && event.outcome.stockDelta?.willow === 1));
  assert.equal(world.supplies.willow, 1);
  assert.equal(order.status, 'accepted');
  start(maker, state, action => action.job === basketJob && action.target === maker.home);
  const weaving = advance(state, 70);
  assert.equal(world.supplies.willow, 0);
  assert.equal(forager.helpBook[order.id].status, 'kept');
  assert.equal(world.helpRequests[order.id], undefined);
  assert.ok(weaving.some(event => event.outcome?.requestId === order.id && event.outcome.verb === 'kept'));
  const basket = world.cottages[forager.home].basket, uses = basket.uses;
  start(forager, state, action => action.job === wildForageJob);
  const foraging = advance(state, 125);
  const picked = foraging.find(event => event.outcome?.job === wildForageJob && event.outcome.status === 'completed');
  assert.ok(picked && Object.values(picked.outcome.stockDelta).includes(2));
  const usesRecorded = foraging.filter(event => event.outcome?.basketUse);
  assert.equal(usesRecorded.length, 1);
  assert.ok(usesRecorded[0].minute < picked.minute, 'use is recorded at the patch before the food reaches the hall');
  assert.deepEqual(usesRecorded[0].outcome.basketUse, { household: forager.home, crop: Object.keys(picked.outcome.stockDelta)[0],
    extraHandfuls: 1, usesLeft: uses - 1 });
  assert.equal(basket.uses, uses - 1);
  assert.equal(forager.wildHarvests[0], forager.lastWildOuting);
});

test('one recent wild harvest qualifies the forager’s household for a basket', () => {
  const state = createVillage(), { world, actors: [forager, housemate, neighbor] } = state;
  world.minute = 20 * DAY;
  housemate.home = forager.home;
  forager.wildHarvests = [world.minute - 14 * DAY - 1];
  assert.equal(basketRequest(housemate, state), undefined);
  forager.wildHarvests = [world.minute - DAY];
  assert.equal(basketRequest(housemate, state)?.maker.id, 'oswin');
  assert.equal(basketRequest(neighbor, state), undefined);
});

test('a limited patch or hall does not wear the basket, and a split basket prompts a repair', () => {
  const state = createVillage(), { world, map, actors } = state;
  const actor = actors.find(actor => actor.id === 'robin'), cottage = world.cottages[actor.home];
  const maker = actors.find(actor => actor.id === 'oswin');
  const site = place(map, 'fell-bilberries');
  world.minute = 720;
  cottage.basket = { uses: 1 };
  actor.action = { kind: 'work', job: wildForageJob, phase: 'working', target: site.id, remaining: 1 };
  world.supplies.bilberries = world.capacity.bilberries - 1;
  assert.deepEqual(finishWildForage(actor, state, () => {}).makes, { bilberries: 1 });
  assert.equal(cottage.basket.uses, 1);
  world.supplies.bilberries--;
  const lastFullLoad = finishWildForage(actor, state, () => {});
  assert.deepEqual(lastFullLoad.makes, { bilberries: 2 });
  assert.match(lastFullLoad.result, /split under the load/);
  assert.equal(wildAvailable(world, site), 0);
  const [x, y] = place(map, 'hall').at;
  for (const person of [actor, maker]) {
    person.position = { x, y };
    person.action = { kind: 'waiting', phase: 'waiting', target: 'hall', since: world.minute, remaining: 0 };
  }
  world.supplies.willow = 1;
  start(actor, state, action => action.item === 'basket' && /mend/.test(action.label));
  advance(state, 2);
  const order = Object.values(world.helpRequests).find(request => request.job === basketJob);
  start(maker, state, action => action.verb === 'accept' && action.requestId === order.id);
  advance(state, 2);
  start(maker, state, action => action.job === basketJob && /Mending/.test(action.label));
  advance(state, 70);
  assert.equal(actor.helpBook[order.id].status, 'kept');
  assert.ok(cottage.basket.uses > 0);
  assert.equal(world.supplies.willow, 0);
});
