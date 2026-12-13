import test from 'node:test';
import assert from 'node:assert/strict';
import { createVillage, stepVillage } from './sim.mjs';
import { place } from './engine/roads.mjs';
import { shapeActionMenu } from './engine/action-menu.mjs';
import { companyVenue } from './engine/visits.mjs';
import { customsOf, familiarSeat, recordCompany, shareCustom, tendCustoms } from './engine/customs.mjs';
import { configureHappenings, openMatter } from './engine/happenings.mjs';
import { PASTIMES } from './engine/pastimes.mjs';
import { publicVillage } from './village-feed.mjs';
import { happeningNow, roomAt } from './public/rooms.js';
import { consider, keep } from './engine/standing.mjs';
import { recalledFor } from './decisions.mjs';
import { socialContext } from './engine/exchanges.mjs';

const DAY = 1440;
const base = createVillage(26113, { happenings: true, interests: true });
function gathering() {
  const s = structuredClone(base), { actors, world, map } = s;
  const hall = place(map, 'hall');
  const [a, b, c] = actors;
  for (const p of [a, b]) {
    p.position = { x: hall.at[0], y: hall.at[1] };
    p.action = { kind: 'leisure', company: true, label: 'Sitting in the hall', phase: 'working', target: hall.id,
      remaining: 35, indoors: true };
  }
  world.minute = 765;
  const events = [], emit = (type, text, ids, outcome, site) => events.push({ type, text, ids, outcome, site });
  return { s, world, hall, a, b, c, events, emit };
}

test('a second real day earns a custom, a third reinforces it, and a fortnight apart ends it once', () => {
  const { s, world: w, hall, a, b, events, emit } = gathering();
  recordCompany(s, emit, a, b);
  w.minute += 55;
  recordCompany(s, emit, b, a);
  assert.equal(w.gatherings.length, 1);
  assert.equal(w.gatherings[0].days, 1);
  assert.equal(events.length, 0);
  assert.deepEqual(publicVillage(s).world.customs, []);
  assert.equal(familiarSeat(a, w, 'hall'), null);
  const saved = JSON.parse(JSON.stringify(s)), [x, y] = saved.actors;
  saved.world.minute += DAY;
  recordCompany(saved, emit, y, x);
  assert.equal(events.length, 1);
  assert.equal(events[0].outcome.custom, 'formed');
  assert.equal(events[0].outcome.first, 765);
  const feed = publicVillage(saved);
  assert.ok(!feed.world.gatherings);
  assert.equal(roomAt(hall, feed.world, feed.actors).customs[0].days, 2);
  saved.world.minute += DAY;
  recordCompany(saved, emit, x, y);
  assert.equal(events.length, 1);
  assert.equal(customsOf(saved.world, saved.actors)[0].days, 3);
  saved.world.minute += 14 * DAY;
  assert.equal(familiarSeat(x, saved.world, hall.id), null);
  tendCustoms(saved, emit);
  tendCustoms(saved, emit);
  assert.equal(saved.world.gatherings.length, 0);
  assert.equal(events.length, 2);
  assert.equal(events[1].outcome.custom, 'faded');
});

test('live Happenings separates a walk, an arrival and the return of two regulars', () => {
  const { s, a, b, c, world, emit } = gathering();
  recordCompany(s, emit, a, b);
  world.minute += DAY;
  recordCompany(s, emit, a, b);
  const live = () => happeningNow(s.map, publicVillage(s).world, [a, b, c]);
  c.action = { ...a.action, kind: 'work', job: 'fireJar', target: 'oven', label: 'Firing a larder jar', phase: 'travelling' };
  assert.deepEqual(live().map(g => [g.label, g.coming, g.people.length]), [
    ['Keeping company again', false, 2], ['Firing a larder jar', true, 1],
  ]);
  b.action.phase = 'travelling';
  assert.deepEqual(live().flatMap(g => g.people.map(p => p.id)), [c.id]);
  c.action.queued = true;
  assert.deepEqual(live(), []);
  c.action = { ...a.action, kind: 'pastime', label: 'Singing' };
  assert.equal(live()[0].label, 'Singing');
  c.action.remaining = 0;
  assert.deepEqual(live(), []);
  c.action.remaining = 1;
  delete world.happenings;
  assert.deepEqual(live(), []);
  assert.deepEqual(publicVillage(s).world.customs, []);
  world.minute += 15 * DAY;
  tendCustoms(s, () => assert.fail('no new stories while disabled'));
  assert.equal(world.gatherings.length, 0);
});

test('a casual visit requires two people settled inside and a friendly meeting', () => {
  const { s, a, b, world, emit } = gathering();
  for (const patch of [{ phase: 'travelling' }, { remaining: 0 }, { kind: 'work' }, { target: 'green' },
    { workplaceVisit: true }, { queued: 750 }, { feast: true }]) {
    recordCompany(s, emit, a, { ...b, action: { ...b.action, ...patch } });
  }
  recordCompany(s, emit, a, { ...b, position: { x: 0, y: 0 } });
  assert.equal(world.gatherings, undefined);
  recordCompany(s, emit, a, b);
  world.minute += DAY;
  recordCompany(s, emit, a, b);
  world.minute += DAY;
  const newcomer = { ...a, arrived: world.minute };
  assert.equal(familiarSeat(newcomer, world, 'hall'), null);
  assert.deepEqual(customsOf(world, [newcomer, b]), []);
  openMatter(s, 'rift', { owner: a, other: b });
  assert.equal(familiarSeat(b, world, 'hall'), null);
  assert.deepEqual(customsOf(world, s.actors), []);
  tendCustoms(s, emit);
  recordCompany(s, emit, b, a);
  assert.deepEqual(world.gatherings, []);
});

test('the hour of an earlier meal changes a single venue slot and does not locate an absent friend', () => {
  const { s, a, b, world, emit } = gathering();
  shareCustom(s, emit, 'hall', 'meal', a, b);
  world.minute += DAY;
  shareCustom(s, emit, 'hall', 'meal', b, a);
  world.minute += DAY;
  b.action = { kind: 'rest', phase: 'working', target: b.home, remaining: 40 };
  const [x, y] = place(s.map, 'green').at;
  a.position = { x, y };
  a.action = { kind: 'waiting', target: 'green', phase: 'waiting', remaining: 0 };
  assert.equal(familiarSeat(a, world, 'hall').kind, 'dinner');
  const feasible = new Map(['green', 'hall'].map(target =>
    [target, { kind: 'leisure', target, remaining: 40, company: true }]));
  let seen = false;
  const seed = world.seed;
  for (let hour = 0; hour < 4; hour++) {
    const { menu, audit, context } = shapeActionMenu(a, s, feasible);
    assert.equal(menu.size, 1);
    if (menu.has('hall')) {
      seen = true;
      assert.equal(audit.familiarSeat.friend, b.id);
      assert.equal(audit.familiarSeat.days, 2);
      assert.match(context.usualCompany, /I have met/);
      assert.equal(context.nearbyCompany, undefined);
      assert.ok(!JSON.stringify(context).includes(b.home));
    }
    world.minute += 30;
  }
  assert.ok(seen);
  assert.equal(familiarSeat(a, world, 'hall'), null);
  assert.equal(world.seed, seed);
  assert.equal(companyVenue(a, s, new Set(['green'])), 'green');
});

test('only an actual audience hears a song, learns about the pastime and can become regulars', () => {
  const { s, a, b, c, hall, world, events, emit } = gathering();
  hall.kind = 'alehouse';
  hall.name = 'The Barley Mow';
  c.position = { ...a.position };
  c.action = { ...b.action, target: 'oven', kind: 'work' };
  a.action = { ...a.action, kind: 'pastime', pastime: 'sing', remaining: 0 };
  for (let n = 0; n < 2; n++) {
    world.minute += DAY;
    PASTIMES.sing.done(a, s, emit);
  }
  assert.ok(b.interestHistory.introductions.sing);
  assert.equal(c.interestHistory?.introductions?.sing, undefined);
  assert.equal(customsOf(world, s.actors).length, 1);
  assert.equal(events.filter(e => e.outcome?.custom === 'formed').length, 1);
  assert.ok(events.every(e => !e.ids.includes(c.id)));
});

test('permanent Happenings survives an expired pilot and a second restart without a new deadline', () => {
  const { s, world: w } = gathering();
  Object.assign(w, { happeningsPilot: { start: 1, end: 7 * DAY + 1 }, happeningsUntil: 7 * DAY + 1, minute: 9 * DAY });
  delete w.happenings;
  delete w.interests;
  assert.equal(configureHappenings(w, '1', true).changed, true);
  assert.equal(w.happeningsUntil, undefined);
  const saved = JSON.parse(JSON.stringify(s));
  assert.equal(configureHappenings(saved.world, '1', true).changed, false);
  saved.world.minute += 20 * DAY;
  stepVillage(saved, { minutes: 3 });
  assert.ok(saved.world.happenings && saved.world.interests);
  assert.ok(saved.actors.every(a => Number.isFinite(a.needs.tedium)));
  assert.equal(saved.world.happeningsPilot.end, w.happeningsPilot.end);
});

test('boredom cannot turn an ordinary meal into an emergency but two real needs still can', () => {
  const { s, a } = gathering();
  const meal = { kind: 'food', meal: 'cooked', target: 'hall', label: 'Eating', remaining: 20 };
  const menu = new Map([['meal', meal]]);
  a.needs = { hunger: 75, fatigue: 10, loneliness: 5, cold: 0, tedium: 99 };
  keep(a, s, meal, 'trace');
  assert.equal(consider(a, s, menu, meal).follow?.id, 'meal');
  a.needs.cold = 80;
  assert.equal(consider(a, s, menu, meal).fresh, 'two urgent needs');
});

test('compact recall keeps missed meetings, current reports and evidence behind a choice without erasing history', () => {
  const { world: w, a } = gathering();
  a.memories = Array.from({ length: 9 }, (_, i) => ({ minute: w.minute - 11 + i, text: 'Met ' + i,
    actorIds: [a.id], kind: 'social', importance: i + 1 }));
  a.memories[0].missedMeeting = 'hugh';
  assert.equal(recalledFor(a, w).length, 3);
  assert.ok(recalledFor(a, w).includes(a.memories[0]));
  assert.equal(recalledFor(a, { ...w, happenings: false }).length, 6);
  a.decidedAt = w.minute - 15;
  const report = (id, heardAt) => ({ from: 'Hugh', heardAt, fact: { id, text: id, observer: 'Mabel', minute: heardAt - 1 } });
  a.reports = { store: report('stale', 12), work: report('cited', 14), oven: report('new', w.minute - 1) };
  const menu = new Map([['share', { verb: 'share', fact: a.reports.work.fact }]]);
  assert.deepEqual(socialContext(a, w.minute, menu).heard.map(r => r.account), ['cited', 'new']);
  assert.equal(socialContext(a, w.minute).heard.length, 3);
  assert.equal(a.memories.length, 9);
});
