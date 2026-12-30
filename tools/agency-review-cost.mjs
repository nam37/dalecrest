// node tools/agency-review-cost.mjs private-snapshot.json [other-snapshot.json ...]
// Measure the incremental *reservation* on a goal review with a known
// experience. Uses only a copy of each resident. No DB, keys or requests.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { locationsOf } from '../sim.mjs';
import { reviewRequest, reviewReserve } from '../goal-reviews.mjs';
import { configureAgency } from '../engine/agency-mode.mjs';
import { remember } from '../engine/memory.mjs';
import { choosePursuit, notePlace, offerPursuit } from '../engine/pursuits.mjs';
import { villageTime } from '../engine/calendar.mjs';

function cost(snapshot, id) {
  const village = structuredClone(snapshot);
  const { actors, map, world } = village, { minute } = world;
  const actor = actors.find(a => a.id === id), prior = actor.action;
  assert.ok(world.happenings && world.interests && !actor.agency?.pursuit, 'Use a pre-pilot save with Interests');
  actor.reviewDue = { since: minute, why: 'needs direction' };
  world.explorationEnabled = true;
  configureAgency(world, 'full');
  actor.action = { target: 'wood', kind: 'pastime', pastime: 'ramble', phase: 'working', remaining: 0 };
  remember(actor, minute, actor.name + ' found a sheltered spot at the edge of the coppice.', [id], 'social', { happening: 'pastime' });
  notePlace(actor, world, 'wood');
  actor.action = prior;
  const names = locationsOf(map, actors);
  function estimate(mode) {
    configureAgency(world, mode);
    return reviewReserve(reviewRequest(actor, village, names).body);
  }
  const before = estimate('off'), offered = estimate('full');
  const goal = choosePursuit(actor, world, offerPursuit(actor, world), 'follow-wood', 1,
    'I want to have a quiet half hour in the coppice before the road gets busy.');
  assert.equal(goal.action, 'start');
  const active = estimate('full');
  return { before, offered, active, addedToOffer: offered - before, addedWithPlan: active - before };
}

assert.ok(process.argv[2], 'Supply at least one pre-pilot village snapshot');
for (const file of process.argv.slice(2)) {
  const village = JSON.parse(readFileSync(file, 'utf8'));
  const sample = village.actors.map(a => cost(village, a.id));
  const report = { start: villageTime(village.world.minute), residents: sample.length };
  for (const key of Object.keys(sample[0])) {
    const values = sample.map(r => r[key]);
    report[key] = { min: Math.min(...values), mean: Math.round(values.reduce((s, n) => s + n) / sample.length), max: Math.max(...values) };
  }
  console.log(JSON.stringify(report));
}
