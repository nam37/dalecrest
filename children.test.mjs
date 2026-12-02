import test from 'node:test';
import assert from 'node:assert/strict';
import { tickChildren } from './engine/children.mjs';
import { YEAR } from './engine/lives.mjs';
import { createVillage } from './sim.mjs';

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
