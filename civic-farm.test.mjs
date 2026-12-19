import test from 'node:test';
import assert from 'node:assert/strict';
import { createVillage } from './sim.mjs';
import { defaultAgriculture } from './engine/agriculture.mjs';
import { farmOutlook } from './engine/farm-outlook.mjs';
import { civicChoices, enactCivicChoice } from './engine/civic-news.mjs';
import { ballotOffers, buildChoice, dawn, labour, recordBallot, tick } from './engine/civic.mjs';
import { place, placesOf } from './engine/roads.mjs';

function village() {
  const state = createVillage();
  state.world.agriculture = { ...defaultAgriculture(), enabled: true };
  return state;
}
function offer(state, actor = state.actors[0]) {
  const menu = new Map();
  civicChoices(actor, state, menu);
  return menu.get('civic:raise:field');
}

test('a seasonal field comparison leaves supplies, actions, ballots and land alone', () => {
  const state = village(), { world, actors } = state, before = JSON.stringify(state);
  const report = farmOutlook(state);
  assert.ok(report.days > 240 && report.completionDays > 1);
  assert.ok(report.normal.current.loaves > report.poor.current.loaves);
  assert.ok(report.poor.extraDays > 0);
  assert.ok(offer(state));
  assert.equal(offer(state, actors.find(a => a.trade === 'bake')), undefined);
  assert.equal(JSON.stringify(state), before);
  dawn(state);
  assert.equal(world.proposals.length, 0);
  assert.ok(offer(state));
  for (const settings of [{ months: [] }, { maxFields: 2 }, { annualLimit: 0 }, { yieldPercent: 0 }]) {
    world.agriculture.planning = { ...defaultAgriculture().planning, ...settings };
    assert.equal(offer(state), undefined);
  }
});

test('a disabled oven blocks forecast expansion but a witnessed shortage remains a concern', () => {
  const state = village(), { world, map } = state;
  world.strain.grain = 3;
  for (const oven of placesOf(map, 'oven')) (world.condition ??= {})[oven.id] = 0;
  const report = farmOutlook(state);
  assert.equal(report.limitingFactor, 'oven');
  assert.equal(report.poor.extraDays, 0);
  assert.equal(offer(state), undefined);
  state.actors[0].memories.push({ shortage: 'grain', minute: world.minute });
  assert.ok(offer(state));
  world.agriculture.planning.annualLimit = 0;
  assert.equal(offer(state), undefined);
  world.agriculture.enabled = false;
  assert.ok(offer(state));
});

test('the voted bill survives a settings change and clearing requires actual work', () => {
  const state = village(), { actors, world, map } = state, [grower] = actors;
  const plan = world.agriculture.planning;
  Object.assign(plan, { shifts: 2, crew: 1, wood: 4 });
  grower.action = { ...offer(state), phase: 'working' };
  enactCivicChoice(grower, state, () => {});
  const motion = world.proposals[0];
  assert.deepEqual(motion.clearing, { need: 2, crew: 1, wood: 4 });
  Object.assign(plan, { shifts: 20, crew: 4, wood: 0 });
  const voters = actors.slice(0, 4);
  motion.supporters = voters.map(actor => actor.id);
  world.moot = { at: world.minute, tries: 0 };
  for (const actor of voters) {
    const [x, y] = place(map, 'hall').at;
    actor.position = { x, y };
    actor.action = { kind: 'meeting', target: 'hall', phase: 'working', remaining: 50 };
  }
  const poll = () => tick(state, () => {}, () => 0.43, undefined, { externalBallots: true });
  poll();
  assert.equal(world.projects.length, 0);
  for (const actor of voters) recordBallot(actor, state, ballotOffers(actor, state).find(b => b.choice === 'support'), {});
  world.minute += 40;
  poll();
  const [project] = world.projects;
  assert.equal(world.mootHistory.at(-1).items[0].status, 'agreed');
  assert.equal(world.fields[project.id], undefined);
  grower.action = { job: 'build', target: project.id };
  assert.equal(buildChoice(actors[1], state), null);
  labour(grower, state, () => {});
  assert.equal(project.used, 2);
  labour(grower, state, () => {});
  assert.equal(project.used, 4);
  assert.equal(world.fields[project.id], 0);
  assert.equal(world.fieldApprovals.count, 1);
  assert.equal(offer(state), undefined);
});
