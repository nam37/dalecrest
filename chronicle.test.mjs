import test from 'node:test';
import assert from 'node:assert/strict';
import { judge, salienceOf, PUBLIC } from './engine/chronicle.mjs';

const missed = (extra = {}) => ({ type: 'social', minute: 600, actorIds: ['agnes'],
  text: 'Agnes Reed could not tell Hugh Dale about the oven count witnessed by Mabel Ash because they did not meet.',
  outcome: { verb: 'share', delivered: false, to: 'hugh', cause: 'they did not meet', ...extra } });

test('a missed visit stays out of the public chronicle unless a request for help hung on it', () => {
  assert.ok(salienceOf(missed()) < PUBLIC);
  assert.equal(salienceOf(missed({ verb: 'ask', requestId: 'help-1' })), PUBLIC);
  const told = { ...missed(), text: 'Agnes Reed told Hugh Dale about the oven count witnessed by Mabel Ash.', outcome: { verb: 'share', delivered: true } };
  assert.equal(salienceOf(told), PUBLIC);
});

test('the same sentence with different numbers is told once in three days', () => {
  const world = { minute: 600 };
  const count = (n, minute) => ({ type: 'social', minute, actorIds: ['agnes'], text: 'Agnes Reed counted ' + n + ' loaves aloud on the green.', salience: 4 });
  const events = [count(3, 600), count(5, 700), count(7, 600 + 3 * 1440 + 1)];
  judge(world, events);
  assert.deepEqual(events.map(e => e.salience >= PUBLIC), [true, false, true]);
  // A sentence that differs in a word, not a number, is its own news.
  const other = { type: 'social', minute: 710, actorIds: ['hugh'], text: 'Hugh Dale counted 5 loaves aloud on the green.', salience: 4 };
  judge(world, [other]);
  assert.ok(other.salience >= PUBLIC);
});

test('a new patch or a forager’s first discovery is public throughout the pilot', () => {
  const world = { happenings: true };
  const find = (actor, patch, minute) => ({ type: 'observation', minute, actorIds: [actor],
    text: actor + ' discovered ' + patch, outcome: { discoveredForage: patch } });
  const discoveries = [find('agnes', 'hazels', 0), find('hugh', 'hazels', 1), find('agnes', 'sloes', 2),
    find('hugh', 'sloes', 4 * 1440)];
  const ordinary = structuredClone(discoveries);
  judge(world, discoveries.slice(0, 3));
  judge(structuredClone(world), discoveries.slice(3));
  assert.deepEqual(discoveries.map(e => e.salience >= PUBLIC), [true, true, true, false]);
  judge({}, ordinary);
  assert.ok(ordinary.every(e => e.salience >= PUBLIC));
});

test('only delivered reports count toward the first telling of each fact', () => {
  const report = factId => ({ type: 'social', minute: 605, text: 'Agnes Reed told Hugh Dale the oven count.',
    outcome: { verb: 'share', delivered: true, factId } });
  const events = [missed({ factId: 'oven-1' }), report('oven-1'), report('oven-2'), report('oven-1')];
  judge({ happenings: true }, events);
  assert.deepEqual(events.map(e => e.salience >= PUBLIC), [false, true, true, false]);
});

test('each promise kept or broken is public even when the same residents repeat the work', () => {
  const events = ['kept', 'kept', 'broken', 'broken'].map((verb, i) => ({ type: 'social', minute: 600 + i,
    text: 'The promise was ' + verb + '.', outcome: { verb, requestId: 'help-' + i } }));
  judge({ happenings: true }, events);
  assert.ok(events.every(e => e.salience >= PUBLIC));
});
