import test from 'node:test';
import assert from 'node:assert/strict';
import { childResidents, prepareChildren, teachMinute, tickChildren } from './engine/children.mjs';
import { roomAt } from './public/rooms.js';
import { actionBody } from './decisions.mjs';
import { cobblerJob } from './engine/footwear.mjs';
import { YEAR } from './engine/lives.mjs';
import { grownChild } from './engine/people.mjs';
import { place } from './engine/roads.mjs';
import { createVillage, stepVillage } from './sim.mjs';

const DAY = 1440;
const clear = { rain: 0, snow: 0 };

function household(ages, day = 1) {
  const village = createVillage();
  const parent = village.actors.find(actor => actor.id === 'agnes');
  const { world } = village;
  world.minute = day * DAY + 540;
  const cottage = world.cottages[parent.home];
  cottage.woodpile = 3;
  cottage.sweepDue = world.minute;
  cottage.children = ages.map((age, index) => ({ name: `Pupil ${index + 1}`, born: world.minute - age * YEAR, parents: [parent.id] }));
  return { village, parent, cottage };
}

function runChildren(village, through, weather = clear, observe = () => {}) {
  const events = [];
  while (village.world.minute % DAY < through) {
    tickChildren(village, weather, (type, text, people, outcome, site) => events.push({ type, text, people, outcome, site, minute: village.world.minute }));
    observe();
    village.world.minute++;
  }
  return events;
}

test('children complete age-appropriate chores and have a shorter afternoon on the green', () => {
  const { village, cottage } = household([12, 9, 6, 3]);
  const { world } = village;
  const before = { ...world.supplies };
  const play = cottage.children.map(() => []);
  const events = runChildren(village, 1100, clear, () => {
    cottage.children.forEach((child, index) => {
      if (child.action.kind === 'play') play[index].push(world.minute % DAY);
    });
  });
  // Order depends on travel distance. Each chore still has one worker and one recorded outcome.
  assert.deepEqual(events.map(event => [event.people[0], event.outcome.chore]).sort(),
    [['child-1', 'draw'], ['child-2', 'kindling'], ['child-3', 'sweep']]);
  assert.equal(world.supplies.water, before.water + 1);
  assert.equal(world.supplies.wood, before.wood - 1);
  assert.equal(cottage.woodpile, 4);
  assert.equal(cottage.sweepDue, events.find(event => event.outcome.chore === 'sweep').minute + 3 * DAY);
  assert.deepEqual(play.map(minutes => minutes.length), [180, 180, 120, 0]);
  assert.ok(play.flat().every(minute => minute >= 720 && minute < 960));
  assert.ok(cottage.children.every(child => child.action.kind === 'rest'));
});

test('siblings do not set out for the same chore at once and saved completions count for the rest of the day', () => {
  const { village, parent, cottage } = household([12, 11]);
  const { world } = village;
  world.supplies.water = world.capacity.water / 2 - 1;
  cottage.woodpile = 9;
  cottage.sweepDue += DAY;
  const events = runChildren(village, 640, clear, () => {
    assert.ok(cottage.children.filter(child => child.action.job === 'draw').length <= 1);
  });
  assert.equal(events.length, 1);
  assert.deepEqual(events[0].outcome.stockDelta, { water: 1 });
  assert.equal(events[0].site, 'well');
  assert.equal(world.supplies.water, world.capacity.water / 2);

  const saved = JSON.parse(JSON.stringify(village));
  const savedCottage = saved.world.cottages[parent.home];
  savedCottage.woodpile = 3;
  const after = runChildren(saved, 840);
  assert.deepEqual(after.map(event => [event.people[0], event.outcome.chore]), [['child-2', 'kindling']]);
});

test('lessons outrank chores, and wet weather and rest days affect the routine', () => {
  const { village, parent, cottage } = household([12, 9]);
  const { world } = village;
  world.school = { lesson: { teacher: parent.id, pupils: {}, lastMinute: world.minute } };
  parent.action.remaining = 10;
  tickChildren(village, clear, () => {});
  assert.ok(cottage.children.every(child => child.action.kind === 'lesson'));
  delete world.school.lesson;
  assert.deepEqual(runChildren(village, 950, { rain: 1, snow: 0 }).map(event => event.outcome.chore), ['sweep']);
  assert.ok(cottage.children.every(child => child.action.kind === 'rest'));

  const sunday = household([12, 9], 5);
  assert.deepEqual(runChildren(sunday.village, 950), []);
});

function taughtPair() {
  const { village, parent, cottage } = household([12, 8]);
  const { world } = village;
  cottage.children[0].name = 'Jo';
  cottage.children[1].name = 'Ed';
  parent.action.remaining = 75;
  for (let i = 0; i < 75; i++) {
    assert.ok(teachMinute(parent, village));
    parent.action.remaining--;
    tickChildren(village, clear, () => {});
    world.minute++;
  }
  assert.ok(cottage.children.every(child => child.lastLessonAt === world.minute - 1));
  runChildren(village, 960);
  assert.equal(world.school.lastPractice, undefined, 'no extra session on a school day');
  world.minute = 2 * DAY + 720;
  for (const child of cottage.children) child.lastChoreDay = 2;
  return { village, home: parent.home, children: cottage.children, world };
}

test('a pair walks from play to the hall and earns one letter apiece after 30 minutes together, even across saves', () => {
  const { village, world, home, children } = taughtPair();
  runChildren(village, 795);
  assert.ok(children.every(child => child.action.kind === 'play' && child.action.phase === 'working'));
  runChildren(village, 796);
  assert.deepEqual(world.school.practice.pupils, children.map(child => child.id));
  assert.ok(children.every(child => child.action.kind === 'practice' && child.action.phase === 'travelling'));
  assert.equal(world.school.practice.together, 0);
  while (world.school.practice?.together < 29) runChildren(village, world.minute % DAY + 1);
  assert.ok(children.every(child => child.action.indoors && !child.writing));
  const room = roomAt(place(village.map, 'hall'), world, childResidents(world));
  assert.match(room.label, /Letter practice/);
  assert.match(room.practice, /29 of 30 minutes/);
  assert.equal(room.board, null);
  const saved = JSON.parse(JSON.stringify(village)), pair = saved.world.cottages[home].children;
  assert.deepEqual(runChildren(saved, saved.world.minute % DAY + 1), []);
  assert.equal(saved.world.school.practice, undefined);
  assert.deepEqual(pair.map(child => child.writing.letters), ['J', 'E']);
  assert.deepEqual(pair.map(child => child.writing.partner), [pair[1].id, pair[0].id]);
  const first = saved.world.school.lastPractice;
  assert.equal(first.minute, saved.world.minute - 1);
  assert.deepEqual(first.marks.map(mark => mark.letters), ['J', 'E']);
  assert.deepEqual(roomAt(place(saved.map, 'hall'), saved.world, childResidents(saved.world)).board.marks, first.marks);
  runChildren(saved, 900);
  assert.ok(pair.every(child => child.action.target !== 'hall'));
  for (const day of [3, 4, 6]) {
    saved.world.minute = day * DAY + 720;
    for (const child of pair) child.lastChoreDay = day;
    runChildren(saved, 950);
    if (day === 3) assert.equal(saved.world.school.lastPractice, first, 'leave a day for other children');
  }
  assert.deepEqual(childResidents(saved.world).map(p => p.writing.letters), ['Jo', 'Ed']);
  assert.ok(saved.world.school.lastPractice.marks.every(mark => mark.complete));
  assert.equal(Math.floor(saved.world.school.lastPractice.minute / DAY), 4, 'a finished pair leaves the board free');
});

test('both pupils need recent attendance, time to play and a free hall', () => {
  const base = taughtPair();
  runChildren(base.village, 795);
  for (const interrupt of [
    (_, child) => { delete child.lastLessonAt; },
    (world, child) => { child.lastLessonAt = world.minute - 7 * DAY - 1; },
    (_, child) => { child.position.x += 5; },
    (world, child) => { child.born = world.minute - 5 * YEAR; },
    (world, child) => { child.born = world.minute - 7 * YEAR; }, // the walk back would overrun this child's playtime
    world => { world.moot = { at: world.minute + 100 }; },
    world => { world.cottages[base.home].hungry = true; },
  ]) {
    const saved = structuredClone(base.village), { world } = saved;
    interrupt(world, world.cottages[base.home].children[1]);
    runChildren(saved, 796);
    assert.equal(world.school.practice, undefined);
  }
  runChildren(base.village, 815);
  assert.ok(base.world.school.practice.together > 0);
  runChildren(base.village, 816, { rain: 1, snow: 0 });
  assert.ok(base.children.every(child => !child.writing && child.action.kind !== 'practice'));
  runChildren(base.village, 890);
  assert.equal(base.world.school.lastPractice, undefined);
});

test('action requests give a parent recent facts about individual children in their own household', () => {
  const { village, cottage, parent } = household([9, 6]);
  const { world, actors } = village;
  prepareChildren(village);
  world.minute = DAY + 359;
  cottage.children.forEach(child => { child.born -= 180; });
  cottage.larder = 1;
  stepVillage(village, { minutes: 1, externalActions: true });
  world.minute = DAY + 680;
  assert.ok(runChildren(village, 880).some(event => event.outcome.chore === 'kindling'));

  const loaded = JSON.parse(JSON.stringify(village));
  const context = (actor, world) => JSON.parse(actionBody(actor, world, new Map())).input[0].content[0].data.ownHousehold;
  assert.deepEqual(context(parent, loaded.world).children, [
    { name: 'Pupil 1', age: 9, activity: 'brought home a bundle of kindling' },
    { name: 'Pupil 2', age: 6, breakfast: 'missed breakfast this morning', activity: 'swept the cottage floor' },
  ]);
  const neighbour = actors.find(a => a.id === 'thomas');
  assert.equal(context(neighbour, loaded.world).children, undefined);
  loaded.world.minute += DAY;
  assert.deepEqual(context(parent, loaded.world).children, [{ name: 'Pupil 1', age: 9 }, { name: 'Pupil 2', age: 6 }]);
});

test('supervised cobbler practice is occasional and carries into the first adult trade', () => {
  const { village, cottage, parent } = household([12, 10]);
  const { world } = village, mentor = village.actors.find(actor => actor.id === 'thomas');
  const [x, y] = place(village.map, mentor.home).at;
  prepareChildren(village);
  const pupil = cottage.children[0];

  function shift(day, minutes, weather = clear) {
    world.minute = day * DAY + 600;
    for (const child of cottage.children) child.position = { x, y };
    mentor.action = { kind: 'work', job: cobblerJob, target: mentor.home, phase: 'working', remaining: minutes };
    return runChildren(village, 630, weather, () => { mentor.action.remaining--; }).filter(event => event.outcome.apprenticeship);
  }

  assert.deepEqual(shift(1, 6), []);
  assert.deepEqual(shift(1, 28, { rain: 1, snow: 0 }), []);
  assert.deepEqual(shift(1, 28).map(event => event.outcome.sessions), [1]);
  assert.deepEqual(shift(2, 28), []);
  assert.equal(grownChild(village, pupil, parent.home, seedRandom()).trade, parent.trade, 'one visit is not enough to change the adult trade');
  assert.deepEqual(shift(9, 28).map(event => event.outcome.sessions), [2]);
  assert.deepEqual(shift(17, 28).map(event => event.outcome.sessions), [3]);
  assert.equal(cottage.children[1].cobblerPractice, undefined);

  const saved = JSON.parse(JSON.stringify(pupil));
  const adult = grownChild(village, saved, parent.home, seedRandom());
  assert.equal(adult.id, saved.id);
  assert.equal(adult.trade, 'mend');
  assert.equal(adult.role, 'Mender');
  assert.match(adult.backstory, /learned to sort and choose leather at Thomas Pike’s bench/);
});

function seedRandom() {
  let value = 0;
  return () => (value = (value + 0.37) % 1);
}
