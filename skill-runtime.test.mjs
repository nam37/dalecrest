import assert from 'node:assert/strict';
import test from 'node:test';
import { availableActions, createVillage, startChosen, stepVillage } from './sim.mjs';
import { catalogFor, pastimesFor, progress, skillProfile, skills } from './engine/skills.mjs';
import { finishPastime } from './engine/pastimes.mjs';
import { skillChoices } from './engine/skill-actions.mjs';
import { publicVillage } from './village-feed.mjs';
import { recordPage } from './record-pages.mjs';

const pipe = skills.get('pipe');
const carving = { id: 'carving', pastime: 'whittle', name: 'Wood carving', nodes: [
  { id: 'spoon', name: 'Finish a spoon', needs: { finished: 1 }, rank: 'Hobbyist',
    activity: { ...pipe.nodes[1].activity, fair: false, minutes: 5, round: 3, pose: 'carve', guestPose: 'watch',
      label: 'Show a spoon', doing: 'Showing a spoon', join: 'Watching', evidence: ['show', 'shows'] } },
  { id: 'show', name: 'Show a spoon to a neighbour', after: ['spoon'], needs: { spoon: 1 }, rank: 'Skilled' },
] };
const base = createVillage(26111, { happenings: true, interests: true });
function fixture() {
  const state = structuredClone(base), { world } = state, [host, guest] = state.actors;
  Object.assign(world, { minute: 2390, skillRevision: 1, skillDefinitions: structuredClone([pipe, carving]) });
  const [x, y] = state.map.places.find(p => p.id === 'green').at;
  for (const p of [host, guest]) {
    p.position = { x, y };
    Object.assign(p.needs, { hunger: 15, cold: 0, fatigue: 10 });
    p.action = { kind: 'waiting', phase: 'waiting', since: world.minute, target: 'green', remaining: 0 };
  }
  host.skillProgress = { carving: { counts: { practice: 4, finished: 1 }, minute: 1700 } };
  return { state, world, host, guest };
}
const advance = (state, minutes) => stepVillage(state, { minutes, externalActions: true });
const choice = (actor, state, prefix) => [...availableActions(actor, state).keys()].find(id => id.startsWith(prefix));
const offer = (host, state) => choice(host, state, 'skill:carving:spoon:');

test('catalog replacements are isolated even when worlds share a revision', () => {
  const { world, host } = fixture(), other = structuredClone(world);
  other.skillDefinitions[1].name = 'Spoon making';
  assert.equal(catalogFor(world).get('carving').name, 'Wood carving');
  assert.equal(skillProfile(host, other.minute, other)[0].name, 'Spoon making');
  world.skillDefinitions = [pipe];
  assert.equal(pastimesFor(world).has('whittle'), false);
  assert.deepEqual(skillProfile(host, world.minute, world), []);
  assert.equal(pastimesFor(other).get('whittle').name, 'Spoon making');
  assert.equal(catalogFor({}), skills);
  assert.deepEqual(skillProfile(host, world.minute), []);
});

test('completed pieces unlock published activities in the feed and resident record without exposing definitions', async () => {
  const { state, world, host } = fixture();
  delete host.skillProgress;
  host.pastimes = { n: {}, work: { whittle: { item: 0, done: 3 } }, best: {} };
  host.action = { kind: 'pastime', pastime: 'whittle', target: host.home };
  finishPastime(host, state, () => {});
  assert.deepEqual(host.skillProgress.carving.counts, { practice: 1, finished: 1 });
  const feed = publicVillage(state);
  assert.equal(feed.world.skillDefinitions, undefined);
  assert.deepEqual(feed.actors[0].skills[0].unlocked, ['Show a spoon']);
  const db = { async query(sql) {
    assert.match(sql, /w\.state->'skillDefinitions'/);
    return { rows: [{ minute: world.minute, places: state.map.places, actors: [{ id: host.id, home: host.home }],
      profile: { ...world, ...host } }] };
  } };
  const page = await recordPage(db, { kind: 'residents', id: host.id }, new URLSearchParams('latest=1'));
  assert.deepEqual(page.body.person.skills, feed.actors[0].skills);
  assert.equal(page.body.person.skillDefinitions, undefined);
});

test('old offers expire on publication, while an unrelated edit permits an ongoing demonstration to finish', () => {
  const { state, world, host, guest } = fixture();
  const id = offer(host, state);
  assert.ok(id);
  world.skillRevision++;
  assert.notEqual(offer(host, state), id);
  assert.equal(startChosen(host, state, id, { id: 'old' }), null);
  assert.ok(startChosen(host, state, offer(host, state), { id: 'new' }));
  advance(state, 1);
  const join = choice(guest, state, 'matter:' + host.action.performance + ':join');
  assert.ok(startChosen(guest, state, join, { id: 'watch' }));
  world.skillDefinitions = [{ ...pipe, name: 'Piping' }, carving];
  world.skillRevision++;
  advance(state, 4);
  assert.equal(progress(host, carving).level, 'Skilled');
  assert.ok(guest.interestHistory.introductions.whittle);
});

test('loss of eligibility or removal closes an active invitation without credit', () => {
  for (const definitions of [[pipe], [pipe, { ...carving, nodes: [
    { ...carving.nodes[0], needs: { finished: 2 } }, carving.nodes[1],
  ] }]]) {
    const { state, world, host, guest } = fixture();
    assert.ok(startChosen(host, state, offer(host, state), { id: 'start' }));
    advance(state, 1);
    const prefix = 'matter:' + host.action.performance + ':join';
    assert.ok(choice(guest, state, prefix));
    world.skillDefinitions = definitions;
    world.skillRevision++;
    assert.equal(choice(guest, state, prefix), undefined);
    advance(state, 6);
    assert.equal(host.skillProgress.carving.counts.spoon, undefined);
    assert.equal(Object.values(world.haps.matters).some(m => m.kind === 'performance'), false);
  }
});

test('crowded skill menus remain bounded and rotate through available activities', () => {
  const { state, host, world } = fixture(), seen = new Set();
  world.skillDefinitions[1].nodes = Array.from({ length: 5 }, (_, i) =>
    ({ ...carving.nodes[0], id: 'show' + i, rank: undefined }));
  for (let i = 0; i < 5; i++) {
    const choices = [];
    skillChoices(host, state, (_, action) => choices.push(action.node));
    assert.equal(choices.length, 3);
    for (const node of choices) seen.add(node);
    world.minute += 1440;
  }
  assert.equal(seen.size, 5);
});
