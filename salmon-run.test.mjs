import test from 'node:test';
import assert from 'node:assert/strict';
import { createVillage, stepVillage } from './sim.mjs';
import { salmonSeason, salmonStory } from './engine/salmon.mjs';
import { tickChildren } from './engine/children.mjs';
import { place } from './engine/roads.mjs';
import { isWater } from './engine/terrain.mjs';
import { takeStock } from './engine/fresh-food.mjs';
import { atRun, salmonScene } from './public/salmon.js';
import { happeningNow } from './public/rooms.js';

const day = 1440, opening = 103 * day;
const tick = (state, minutes = 1) => stepVillage(state, { minutes, externalActions: true });
const happenings = state => tick(state).filter(e => e.outcome?.happening?.startsWith('salmon'));

test('the river opens and closes once, including across a save, and resets each year', () => {
  const state = createVillage(undefined, { happenings: true });
  state.world.minute = opening - 1;
  assert.equal(happenings(state)[0].outcome.happening, 'salmonStart');
  const saved = JSON.parse(JSON.stringify(state));
  assert.deepEqual(happenings(saved), []);
  saved.world.salmonRun.portions = 36;
  saved.world.minute = opening + 44 * day - 1;
  const [end] = happenings(saved);
  assert.equal(end.outcome.happening, 'salmonEnd');
  assert.match(end.text, /36 portions/);
  assert.equal(salmonStory(saved.world), undefined);
  assert.deepEqual(happenings(saved), []);
  saved.world.minute = opening + 365 * day - 1;
  assert.equal(happenings(saved).length, 1);
  assert.equal(saved.world.salmonRun.portions, 0);
});

test('the bank tracks successful landings, remaining fresh portions and real work at the hall', () => {
  const state = createVillage(), { world, actors, map } = state, actor = actors[0];
  const scene = () => salmonScene(map, world, actors, 1234);
  const net = () => {
    actor.action = { kind: 'work', job: 'fish', salmonNet: true, target: 'fishing-bank',
      phase: 'working', remaining: 1, label: 'Netting salmon for winter' };
    assert.equal(scene().drying, false);
    return tick(state).find(e => e.outcome?.salmonNet).outcome.stockDelta.fish ?? 0;
  };
  let catchSize = 0;
  for (let i = 0; !catchSize && i < 10; i++) {
    world.minute = opening + i * day + 720;
    catchSize = net();
  }
  assert.ok(catchSize >= 4);
  assert.equal(world.salmonRun.portions, catchSize);
  assert.equal(scene().basket, catchSize);
  assert.ok(salmonStory(world).detail.includes(actor.name));
  takeStock(world, 'fish', catchSize - 2);
  assert.equal(scene().basket, 2);
  actor.action = { kind: 'work', job: 'cureFish', phase: 'working', target: 'hall', remaining: 19 };
  assert.equal(scene().rack.count, 2);
  actor.action.phase = 'travelling';
  assert.equal(scene().rack.count, 0);
  takeStock(world, 'fish', 2);
  assert.equal(scene().basket, 0);
  assert.equal(world.salmonRun.portions, catchSize);
});

test('phase, upstream motion, splashes, reduced motion and bank hit testing share a calendar', () => {
  const { map, world } = createVillage(), bank = place(map, 'fishing-bank');
  const scene = t => salmonScene(map, world, [], t);
  const sizes = [];
  for (const d of [0, 7, 27, 38]) {
    world.minute = opening + day * d;
    sizes.push(scene(0).fish.length);
    assert.ok(atRun(map, world, bank.x, bank.y));
    assert.deepEqual(scene(0).splashes, []);
    const apex = Math.max(...scene(360).fish.map(f => f.height));
    assert.ok(apex > 0.2 && apex < 0.24, 'jump peaks around half an adult height');
    assert.ok(scene(900).splashes.length);
    assert.ok(scene(1000).fish[0].y < scene(0).fish[0].y);
    for (const f of scene(1000).fish) assert.ok(isWater(map, f.x, f.y));
  }
  assert.deepEqual(sizes, [4, 25, 9, 2]);
  world.minute = opening + 44 * day;
  assert.equal(salmonSeason(world.minute), undefined);
  assert.equal(scene(0), undefined);
  assert.equal(atRun(map, world, bank.x, bank.y), false);
});

test('one older child walks from play to the bank and back, with snow taking precedence', () => {
  const state = createVillage(undefined, { happenings: true }), { world, map } = state;
  world.minute = 111 * day + 834;
  tick(state);
  const green = place(map, 'green');
  const home = state.actors[0].home;
  const children = world.cottages[home].children = [1, 2].map(n => ({
    id: 'child-' + n, name: 'Pupil ' + n, born: world.minute - 9 * 366 * day, lastChoreDay: 111,
    position: { x: green.at[0], y: green.at[1] },
    action: { kind: 'play', target: 'green', phase: 'working', remaining: 1 },
  }));
  const step = (snow = 0) => tickChildren(state, { rain: 0, snow }, () => {});
  step();
  const observers = () => children.filter(c => c.action.kind === 'salmonWatch');
  assert.equal(observers().length, 1);
  assert.ok(happeningNow(map, world, children).some(g => g.coming && g.site === 'fishing-bank'));
  for (let i = 0; i < 30; i++) { world.minute++; step(); }
  assert.equal(observers()[0].action.phase, 'working');
  const snow = structuredClone(state);
  tickChildren(snow, { rain: 0, snow: 1 }, () => {});
  assert.equal(snow.world.salmonRun.watch, undefined);
  for (let i = 0; i < 40; i++) { world.minute++; step(); }
  assert.ok(children.every(child => child.action.kind === 'play' && child.action.phase === 'working'));
});
