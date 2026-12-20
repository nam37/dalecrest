import test from 'node:test';
import assert from 'node:assert/strict';
import { rememberHall } from './engine/hall.mjs';
import { roomAt, roomCaption, roomReadings } from './public/rooms.js';

const hall = { id: 'hall', kind: 'hall', name: 'Village hall', stage: 2, at: [31, 45] };
const pub = { id: 'alehouse-10', kind: 'alehouse', name: 'The Barley Mow', stage: 2, at: [11, 20] };
function diner(name, action = {}) {
  return { name, position: { x: 31, y: 45 }, action: { target: 'hall', kind: 'food', label: 'Eating a cooked meal',
    indoors: true, phase: 'working', remaining: 5, ...action } };
}

test('the hall separates a shared meal, callers at the door and people still walking there', () => {
  const world = { minute: 399 }, walkers = [
    diner('Agnes'), diner('Giles'), diner('Stephen', { phase: 'travelling' }), diner('Rohese', { phase: 'travelling' }),
    diner('Robin', { kind: 'social', label: 'Stopping by to see Agnes', indoors: false }),
    diner('Queue', { queued: true }), diner('Finished', { remaining: 0 }), diner('Elsewhere', { target: 'oven' }),
    { ...diner('Too far away'), position: { x: 3, y: 5 } },
  ];
  const rooms = roomReadings({ places: [hall, pub, { ...hall, id: 'building', stage: 1 }] }, world, walkers);
  assert.equal(rooms.size, 2);
  const room = rooms.get('hall');
  assert.equal(room.summary, '2 inside · 1 at the door · 2 on the way');
  assert.deepEqual(room.inside, [{ activity: 'Eating a cooked meal', names: ['Agnes', 'Giles'] }]);
  assert.deepEqual(room.outside[0].names, ['Robin']);
  assert.deepEqual(room.coming[0].names, ['Stephen', 'Rohese']);
  assert.match(roomCaption(hall, room).why, /On the way .*Stephen, Rohese/);
  assert.match(roomAt(hall, world, walkers.slice(0, 4)).label, /Breakfast/);
  assert.match(roomAt(hall, world, walkers.slice(2, 4)).label, /2 coming/);
  assert.equal(rooms.get(pub.id).summary, 'Quiet at the moment');
});

test('an empty hall remembers only the latest real company and keeps the children’s board between visits', () => {
  const world = { minute: 840 }, adults = [diner('Agnes'), diner('Giles', { phase: 'travelling' })];
  rememberHall(world, hall, adults);
  assert.deepEqual(world.lastAtHall.groups[0].names, ['Agnes']);
  const pupil = { ...diner('Jo', { kind: 'practice', label: 'Practising letters' }), surname: 'Reed' };
  world.cottages = { home: { children: [pupil] } };
  world.school = { lastPractice: { minute: ++world.minute, marks: [{ name: 'Jo Reed', letters: 'Jo', complete: true }] } };
  rememberHall(world, hall, []);
  delete world.cottages.home;
  world.minute += 1440;
  rememberHall(world, hall, [adults[1]]);
  const saved = JSON.parse(JSON.stringify(world));
  assert.equal(roomAt(hall, saved, []).label, 'Village hall');
  const quiet = roomAt(hall, saved, [adults[1]]);
  assert.equal(quiet.last.text, 'Jo Reed — Practising letters');
  assert.equal(saved.lastAtHall.minute, 841);
  assert.match(roomCaption(hall, quiet).line, /Last here .*Jo Reed/);
  assert.match(roomCaption(hall, quiet).why, /On the board .*Jo Reed “Jo”/);
  assert.equal(roomAt(hall, saved, adults).last, null);
  assert.deepEqual(roomAt(hall, saved, adults).board, quiet.board);
  assert.equal(roomAt(pub, saved, []).last, null);
  assert.equal(roomAt(pub, saved, []).board, null);
});

test('a moot headcount reflects who is still present and never discloses a vote through the room', () => {
  const world = { minute: 1150, moot: { agenda: [], attendees: ['agnes', 'giles', 'stephen'] } };
  const people = [diner('Agnes', { kind: 'ballot', label: 'Oppose a motion', indoors: false })];
  const room = roomAt(hall, world, people);
  assert.match(room.label, /Moot .*1 inside/);
  assert.equal(roomCaption(hall, room).line, 'Agnes — Voting at the moot');
  rememberHall(world, hall, people);
  assert.doesNotMatch(JSON.stringify(world.lastAtHall), /Oppose/);
});
