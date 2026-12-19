import test from 'node:test';
import assert from 'node:assert/strict';
import { availableActions, createVillage, startChosen, stepVillage } from './sim.mjs';
import { offerForaging, outingResult } from './engine/foraging.mjs';
import { place } from './engine/roads.mjs';
import { addStock } from './engine/fresh-food.mjs';
import { residentActivity, residentPose, toolFor } from './public/resident-pose.js';

const november = day => (92 + day - 1) * 1440 + 720;
const netId = 'work:fish:fishing-bank:net';

test('offline fishing loss can only remove catches, keeps the net shared and leaves hunting alone', () => {
  const state = createVillage(), { world, actors: [a, b] } = state;
  const stressed = { ...state, fishingFailureRate: 0.5 };
  const results = new Set();
  for (let day = 0; day < 365; day++) {
    world.minute = november(day);
    a.action = { job: 'hunt' };
    assert.deepEqual(outingResult(a, stressed, {}), outingResult(a, state, {}));
    for (const salmonNet of [false, true]) {
      a.action = b.action = { job: 'fish', salmonNet };
      const normal = outingResult(a, state, {}).makes.fish ?? 0;
      const catchNow = actor => outingResult(actor, stressed, {}).makes.fish ?? 0;
      const actual = catchNow(a);
      assert.ok(actual === 0 || actual === normal);
      assert.equal(actual, catchNow(a));
      if (salmonNet) assert.equal(actual, catchNow(b));
      if (normal) results.add(salmonNet + '/' + Boolean(actual));
    }
  }
  assert.equal(results.size, 4);
});

test('the shared net opens after Martinmas through Christmas, with snow and shelf limits', () => {
  const state = createVillage(), { world, actors: [actor] } = state;
  function offered(day, snow = 0, light = true) {
    world.minute = november(day);
    const trips = [];
    offerForaging(actor, state, (job, site, score, reason, details) => {
      if (job === 'fish') trips.push(details);
    }, { snow }, light, 0);
    return trips;
  }
  assert.ok(!offered(11).some(a => a.salmonNet));
  assert.ok(offered(12)[0].salmonNet);
  assert.ok(offered(30)[0].salmonNet);
  assert.ok(offered(30 + 25)[0].salmonNet);
  assert.ok(!offered(30 + 26).some(a => a.salmonNet));
  assert.ok(!offered(30 + 32).some(a => a.salmonNet));
  assert.equal(offered(12, 0.6).length, 0);
  assert.equal(offered(12, 0, false).length, 0);
  world.supplies.fish = 6;
  assert.ok(!offered(12).some(a => a.salmonNet));
});

test('one net trip survives a save, excludes a competing claim and leaves the pole alone', () => {
  const state = createVillage(), { world, map, actors: [actor, other] } = state;
  const bank = place(map, 'fishing-bank');
  actor.position = { x: bank.at[0], y: bank.at[1] };
  actor.fishing = { bait: 2, wear: 3 };
  world.minute = november(12);
  actor.action = { kind: 'waiting', target: bank.id, since: world.minute };
  other.action = { kind: 'waiting', target: other.home, since: world.minute };
  assert.ok(availableActions(other, state).has(netId));
  assert.ok(startChosen(actor, state, netId, { id: '12' }));
  assert.equal(startChosen(other, state, netId, { id: '13' }), null);
  assert.ok(availableActions(other, state).has('work:fish:fishing-bank'));
  assert.equal(toolFor(residentActivity(actor, true)), 'net');
  stepVillage(state, { minutes: 10, externalActions: true });
  const saved = JSON.parse(JSON.stringify(state));
  const activity = residentActivity(saved.actors[0], false);
  assert.equal(toolFor(activity), 'net');
  const pose = now => residentPose({ ...activity, index: 0, now });
  assert.notEqual(pose(0).armR, pose(1000).armR);
  const events = stepVillage(saved, { minutes: 80, externalActions: true });
  const trips = events.filter(e => e.outcome?.salmonNet);
  assert.equal(trips.length, 1);
  assert.match(trips[0].text, /salmon/);
  assert.equal(saved.world.supplies.fish, trips[0].outcome.stockDelta.fish ?? 0);
  assert.deepEqual(saved.actors[0].fishing, { bait: 2, wear: 3 });
  assert.ok(!availableActions(saved.actors[1], saved).has(netId));
  assert.equal(saved.world.lastSalmonDay, Math.floor(world.minute / 1440));
});

test('the run varies by day, with room for empty nets and stock arriving during a trip', () => {
  const state = createVillage(), { world, actors: [actor] } = state;
  actor.action = { job: 'fish', salmonNet: true };
  const caught = () => outingResult(actor, state, {}).makes.fish ?? 0;
  const hauls = new Set();
  for (let day = 12; day <= 30; day++) {
    world.minute = november(day);
    world.supplies.fish = 0;
    const fish = caught();
    hauls.add(fish);
    world.supplies.fish = world.capacity.fish - 3;
    assert.equal(caught(), Math.min(fish, 2));
    world.supplies.fish = world.capacity.fish;
    assert.equal(caught(), 0);
  }
  assert.deepEqual(hauls, new Set([0, 4, 6, 8]));
});

test('bulk curing reserves four real fish, spends one bundle and delivers the batch once', () => {
  const state = createVillage(), { world, map, actors: [curer, other] } = state;
  const hall = place(map, 'hall');
  world.minute = november(12);
  curer.action = { kind: 'waiting', target: hall.id, since: world.minute };
  curer.position = { x: hall.at[0], y: hall.at[1] };
  addStock(world, 'fish', 4, { fish: 1 });
  const batch = 'work:cureFish:hall:four';
  assert.ok(!availableActions(curer, state).has(batch));
  world.lastSalmonDay = Math.floor(world.minute / 1440);
  assert.ok(startChosen(curer, state, batch, { id: '14' }));
  assert.ok(![...availableActions(other, state).values()].some(a => ['cookFish', 'cureFish'].includes(a.job)));
  const tick = (s, minutes) => stepVillage(s, { minutes, externalActions: true })
    .filter(e => e.outcome?.job === 'cureFish').map(e => e.outcome.stockDelta);
  assert.deepEqual(tick(state, curer.action.remaining), [{ fish: -4, wood: -1 }]);
  assert.equal(world.supplies.preserved, 0);
  const saved = JSON.parse(JSON.stringify(state));
  assert.deepEqual(tick(saved, 100), [{ preserved: 8 }]);
  assert.deepEqual(saved.world.freshFood.preserved, [{ quantity: 8, origins: { fish: 1 } }]);
});

test('the last eight places on the shelf cannot be promised to two curers or a smoker', () => {
  const state = createVillage(), { world, actors: [cook, other] } = state;
  world.minute = november(21);
  world.lastSalmonDay = Math.floor(world.minute / 1440);
  addStock(world, 'fish', 8, { fish: 1 });
  addStock(world, 'meat', 3, { game: 1 });
  addStock(world, 'preserved', world.capacity.preserved - 8, { fish: 1 });
  const jobs = () => [...availableActions(other, state).values()].filter(a => ['cureFish', 'smokeMeat'].includes(a.job));
  assert.ok(jobs().some(a => a.largeCure));
  cook.action = { kind: 'work', phase: 'working', job: 'cureFish', target: 'hall', largeCure: true, remaining: 1 };
  assert.deepEqual(jobs(), []);
  cook.action = { ...cook.action, phase: 'travelling', target: 'storehouse', carrying: { preserved: 4 } };
  assert.deepEqual(jobs().map(a => [a.job, !!a.largeCure]), [['cureFish', false]]);
  cook.action.carrying.preserved = 5;
  assert.deepEqual(jobs(), []);

  // A batch already under way when the shelf fills must leave the fish and wood intact.
  other.action = { kind: 'work', phase: 'working', job: 'cureFish', target: 'hall', remaining: 1 };
  const wood = world.supplies.wood;
  const events = stepVillage(state, { minutes: 1, externalActions: true });
  const batch = events.find(e => e.outcome?.job === 'cureFish' && e.outcome.workerId === other.id);
  assert.equal(batch.outcome.status, 'blocked');
  assert.equal(world.supplies.fish, 8);
  assert.equal(world.supplies.wood, wood);
});
