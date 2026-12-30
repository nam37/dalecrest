import test from 'node:test';
import assert from 'node:assert/strict';
import { availableActions, createVillage, startChosen, stepVillage } from './sim.mjs';
import { concerns } from './engine/civic.mjs';
import { cuttingOffer, forecastHeating, postWoodPlan, reservePlan, woodLoad, woodYield } from './engine/firewood.mjs';
import { burnHearths } from './engine/households.mjs';
import { knownWood } from './engine/observations.mjs';
import { place } from './engine/roads.mjs';
import { weatherAt } from './engine/seasons.mjs';
import { restDay } from './engine/workday.mjs';

const DAY = 1440, start = createVillage();
function village(day = 126) {
  const state = structuredClone(start);
  state.world.minute = day * DAY + 600;
  state.world.supplies.wood = 12;
  for (const a of state.actors) {
    state.world.cottages[a.home].woodpile = 7;
    a.action = { kind: 'waiting', since: state.world.minute, remaining: 0, phase: 'waiting', target: a.home };
  }
  postWoodPlan(state);
  return state;
}
const jobs = (state, a) => [...availableActions(a, state).values()].filter(o => o.kind === 'work');
const job = (state, a, key) => jobs(state, a).find(o => o.job === key);
const step = (state, minutes = 1) => stepVillage(state, { minutes, externalActions: true, allowImmigration: false });

test('covered space grows with occupied hearths and an old save gains no free wood', () => {
  const s = village(), { actors, world } = s;
  delete world.woodPlan;
  world.capacity.wood = 32;
  step(s, 0);
  assert.equal(world.capacity.wood, 64);
  assert.equal(world.supplies.wood, 12);
  actors[1].home = actors[0].home;
  world.cottages['cottage-2'].woodpile = 9; // Vacant.
  const plan = reservePlan(world, actors);
  assert.equal(plan.homes, 7);
  assert.equal(plan.privateWood, 49);
  assert.equal(plan.kitchen, 2);
  assert.equal(plan.aim, 7);
  for (let n = 0; n < 10; n++) {
    const id = 'extra-' + n;
    world.cottages[id] = { woodpile: 0 };
    actors.push({ ...actors[0], id, home: id });
  }
  postWoodPlan(s);
  assert.equal(world.capacity.wood, 80);
  assert.equal(world.supplies.wood, 12);
  assert.ok(world.woodPlan.target > world.woodPlan.covered);
});

test('autumn stocking starts before the first frost and allows for a closed coppice', () => {
  const s = village(0), { world } = s;
  assert.equal(world.woodPlan.aim, 2);
  world.minute += 33 * DAY;
  while (restDay(world.minute) || restDay(world.minute + DAY)) world.minute += DAY;
  postWoodPlan(s);
  assert.equal(world.woodPlan.aim, 4);
  world.minute += 31 * DAY;
  while (restDay(world.minute) || !restDay(world.minute + DAY)) world.minute += DAY;
  postWoodPlan(s);
  assert.ok(world.woodPlan.beforeRest);
  assert.equal(world.woodPlan.aim, 8);
  assert.ok(job(s, s.actors[0], 'fetchWood'));
  world.minute += DAY;
  postWoodPlan(s);
  assert.equal(job(s, s.actors[0], 'fetchWood'), undefined);
  assert.equal(job(s, s.actors[3], 'cut'), undefined);
});

test('even overlapping shifts above covered space finish in full without changing the shift duration', () => {
  assert.deepEqual([{}, { snow: 0.1 }, { lying: 0.3 }, { lying: 0.8 }].map(woodYield), [6, 4, 4, 2]);
  const s = village(0), { world, actors } = s;
  assert.equal(woodYield(weatherAt(world.minute + 1, s.map.seed)), 6);
  assert.equal(job(s, actors[3], 'cut').remaining, 78);
  world.supplies.wood = 62;
  for (const a of [actors[3], actors[0]]) {
    a.action = { kind: 'work', job: 'cut', label: 'Stacking firewood', target: 'wood', phase: 'working', remaining: 1 };
  }
  const shifts = step(s).filter(e => e.outcome?.job === 'cut');
  assert.deepEqual(shifts.map(e => e.outcome.stockDelta.wood), [6, 6]);
  assert.equal(world.supplies.wood, 74);
  assert.equal(world.capacity.wood, 74);
  assert.equal(world.woodPlan.covered, 64);
  assert.equal(knownWood(actors[3]).wood, 74);
  assert.equal(actors[3].observations.ovenStores, undefined);
  assert.equal(job(s, actors[3], 'cut'), undefined);
  assert.equal(world.arrivalFoodHistory.days.at(-1).wood, 12);
});

test('the coppice tally prevents duplicate shifts, allows help and never reads an unseen oven count', () => {
  const s = village(), { actors, world } = s, [neighbour, , , cutter] = actors;
  assert.ok(job(s, cutter, 'cut'));
  assert.equal(job(s, neighbour, 'cut'), undefined);
  world.supplies.wood = 0;
  assert.equal(job(s, neighbour, 'cut'), undefined);
  postWoodPlan(s);
  assert.ok(job(s, neighbour, 'cut').urgentWood);
  world.supplies.wood = world.woodPlan.target - 1;
  postWoodPlan(s);
  neighbour.action = { job: 'cut', remaining: 1 };
  assert.equal(cuttingOffer(cutter, s), null);
  neighbour.action.remaining = 0;
  assert.ok(cuttingOffer(cutter, s));
  world.supplies.wood = world.woodPlan.target;
  postWoodPlan(s);
  assert.equal(cuttingOffer(cutter, s), null);
  neighbour.helpBook = { help: { job: 'cut', status: 'accepted', due: world.minute + 60, helperId: neighbour.id } };
  assert.ok(cuttingOffer(neighbour, s));
  assert.ok(!concerns(cutter, s).some(o => o.kind === 'woodshed'));
  cutter.observations = { woodStack: { wood: 65, minute: world.minute } };
  assert.ok(concerns(cutter, s).some(o => o.kind === 'woodshed'));
  assert.ok(!concerns(neighbour, s).some(o => o.kind === 'woodshed'));
});

test('a woodward can ask for a nearby helping shift on a personal count, then stops recruiting', () => {
  const s = village(), { world, actors } = s, [helper, , , cutter] = actors;
  world.supplies.wood = 2;
  postWoodPlan(s);
  helper.position = { ...cutter.position };
  const request = () => [...availableActions(cutter, s).values()].find(a =>
    a.verb === 'ask' && a.item === 'wood' && a.friendId === helper.id);
  assert.equal(request(), undefined, 'a posted target alone is not a personal count');
  cutter.observations = { woodStack: { minute: world.minute, wood: 2 } };
  const ask = request();
  assert.equal(ask.offeredSupply.quantity, 2, 'one shift even in deep snow');
  assert.equal(ask.fact.stock.wood, 2);
  world.minute++;
  world.supplies.wood = 24;
  postWoodPlan(s);
  assert.equal(request(), undefined, 'a newer round supersedes the low count');
});

test('a private pile does not feed the oven, another cottage, hall lodgers or a second trial', () => {
  const s = village(), { world, actors } = s, [a, b, c, d] = actors;
  b.home = a.home;
  d.home = 'hall';
  world.cottages[a.home].burnOwed = .75;
  world.cottages[c.home].woodpile = 1;
  world.fuelCarry = .5;
  const copy = structuredClone(world);
  const burn = forecastHeating(world, [a, b, c, d], true);
  const second = forecastHeating(world, [a, b, c, d], true);
  assert.deepEqual(burn(.5), { shared: 1, private: 1 });
  assert.deepEqual(burn(.5), { shared: 0, private: 1 });
  assert.deepEqual(burn(1), { shared: 2, private: 1 });
  assert.deepEqual(second(.5), { shared: 1, private: 1 });
  assert.deepEqual(forecastHeating(world, [a, b], true)(1), { shared: 1, private: 1 });
  assert.deepEqual(world, copy);
  const homes = [a.home, c.home, d.home];
  for (const rate of [.5, .5]) assert.equal(burnHearths(copy, homes, rate).cold.length, 0);
  assert.deepEqual(burnHearths(copy, homes, 1).cold, [c.home]);
});

test('routine collections leave cooking fuel, while a low household can take a partial load', () => {
  const s = village(), { world, actors } = s, [a,b] = actors;
  const home = world.cottages[a.home];
  home.woodpile = 5;
  world.supplies.wood = 6;
  postWoodPlan(s);
  assert.equal(woodLoad(s, a.home), 2);
  b.action = { job: 'fetchWood', woodLoad: 2, remaining: 5 };
  assert.equal(woodLoad(s, a.home), 0);
  home.woodpile = 0;
  world.supplies.wood = 3;
  postWoodPlan(s);
  assert.equal(woodLoad(s, a.home), 1);
  b.home = a.home;
  assert.equal(woodLoad(s, a.home), 0);
  b.action.remaining = 0;
  a.action = { kind: 'work', job: 'fetchWood', label: 'Carrying firewood home', target: 'wood', phase: 'working', remaining: 1 };
  world.supplies.wood = 1;
  const o = step(s).find(e => e.outcome?.job === 'fetchWood').outcome;
  assert.equal(o.stockDelta.wood, -1);
  assert.equal(home.woodpile, 1);
  assert.equal(world.supplies.wood, 0);
});

test('a single, older or ill householder can ask earlier than a well couple', () => {
  const s = village(), { world, actors } = s, [a,b] = actors;
  world.cottages[a.home].woodpile = 3;
  const call = () => reservePlan(world, actors).calls.find(c => c.home === a.home);
  assert.ok(call().vulnerable);
  b.home = a.home;
  assert.equal(call(), undefined);
  a.illness = { severity: 1 };
  assert.ok(call().vulnerable);
  delete a.illness;
  a.born = world.minute - 65 * 365 * DAY;
  assert.ok(call().vulnerable);
  const offer = job(s, actors[3], 'deliverWood');
  assert.equal(offer, undefined, 'no call until the next posted round');
  postWoodPlan(s);
  assert.equal(job(s, actors[3], 'deliverWood').woodHome, a.home);
});

function neighbourLoad() {
  const s = village(), { world, actors, map } = s, [a, , , cutter] = actors;
  world.cottages[a.home].woodpile = 0;
  postWoodPlan(s);
  const [x, y] = place(map, 'wood').at;
  cutter.position = { x, y };
  const [id] = [...availableActions(cutter, s)].find(([, a]) => a.job === 'deliverWood');
  assert.ok(startChosen(cutter, s, id, { id: 'wood' }));
  assert.equal(job(s, a, 'fetchWood'), undefined, 'no second trip to the same home');
  const rows = step(s, 26).filter(e => e.outcome?.job === 'deliverWood');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].outcome.status, 'produced');
  assert.equal(cutter.action.carrying.wood, 3);
  assert.equal(world.supplies.wood, 9);
  assert.equal(world.cottages[a.home].woodpile, 0);
  return structuredClone(s);
}

test('a neighbour carries real wood to the cottage across a save and returns any spare bundles', () => {
  const s = neighbourLoad(), { world, actors } = s, [a] = actors;
  world.cottages[a.home].woodpile = 8; // The household has meanwhile found wood.
  const arrival = step(s, 180).find(e => e.outcome?.job === 'deliverWood');
  assert.equal(arrival.outcome.status, 'completed');
  assert.deepEqual(arrival.outcome.delivery, { site: a.home, wood: 1 });
  assert.equal(world.cottages[a.home].woodpile, 9);
  assert.equal(world.supplies.wood, 11);
  assert.deepEqual(actors[3].observations.lastWork.produced, {});
  assert.equal(world.arrivalFoodHistory.days.at(-1).wood, undefined);
  assert.ok(a.memories.some(m => m.text.includes('bundle of firewood')));
});

test('if a household moves away during delivery the load returns and is not counted as cutting', () => {
  const s = neighbourLoad(), { world, actors } = s;
  actors[0].home = 'hall';
  const arrival = step(s, 180).find(e => e.outcome?.job === 'deliverWood');
  assert.equal(arrival.outcome.status, 'blocked');
  assert.deepEqual(arrival.outcome.stockDelta, { wood: 3 });
  assert.equal(world.supplies.wood, 12);
  assert.equal(world.arrivalFoodHistory.days.at(-1).wood, undefined);
});
