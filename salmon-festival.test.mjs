import test from 'node:test';
import assert from 'node:assert/strict';
import { availableActions, createVillage, locationsOf, startChosen, stepVillage } from './sim.mjs';
import { dateOf, formatDate } from './engine/calendar.mjs';
import { festivalDates, tickFestival, recallFestival } from './engine/festival.mjs';
import { noteExperiences, localPreference } from './engine/wellbeing.mjs';
import { shapeActionMenu } from './engine/action-menu.mjs';
import { takeFieldNotes } from './engine/reporting.mjs';
import { routineOf } from './engine/standing.mjs';
import { place } from './engine/roads.mjs';
import { actionBody } from './decisions.mjs';
import { estimateWellbeing } from './wellbeing-history.mjs';
import { festivalEntries, festivalSummary } from './public/festival.js';
import { createFestivalGreen, festivalDressing } from './public/festival-green.js';
import { residentActivity, residentPose, toolFor } from './public/resident-pose.js';
import { happeningNow } from './public/rooms.js';
import { scenes } from './public/director.js';

const DAY = 1440, dates = festivalDates(100 * DAY);
const id = task => 'festival:1312:' + task;
const step = (v, minutes = 1) => stepVillage(v, { minutes, externalActions: true });
const festivalEvents = events => events.filter(e => e.outcome?.festival).map(e => e.outcome.festival.task);
const tasks = (v, a) => [...availableActions(a, v).values()].filter(a => a.kind === 'festival').map(a => a.festivalTask);

function ready(state, actor, site = 'green') {
  const [x, y] = place(state.map, site).at;
  Object.assign(actor.position, { x, y });
  Object.assign(actor, { stamina: 60, morale: 53, action: { kind: 'waiting', phase: 'waiting',
    target: site, since: state.world.minute, label: 'Choosing', remaining: 0 } });
  Object.assign(actor.needs, { cold: 0, hunger: 15, fatigue: 24, loneliness: 8 });
  return actor;
}

function fixture(minute = dates.making + 600) {
  const state = createVillage(26111, { happenings: true, interests: true });
  state.world.minute = minute;
  tickFestival(state, () => {});
  for (const a of state.actors) ready(state, a, a.home);
  return state;
}

function finish(v, actor, task, trace = '44') {
  const choice = startChosen(actor, v, id(task), { id: trace });
  assert.ok(choice, task + ' should be feasible');
  assert.equal(choice.routine, null);
  return step(v, choice.action.remaining);
}

test('Dalecrest inherits the eighteenth festival and keeps the Julian rule even when planning starts in October', () => {
  assert.equal(dates.title, '18th Annual Dalecrest Salmon Festival');
  assert.equal(formatDate(dates.opens, 'long'), 'Sunday, 5 November 1312');
  assert.equal(formatDate(dates.making, 'long'), 'Sunday, 12 November 1312');
  assert.equal(formatDate(dates.starts, 'long'), 'Sunday, 19 November 1312');
  assert.equal(dates.starts % DAY, 14 * 60);
  assert.equal(dates.ends % DAY, 20 * 60);
  assert.equal(festivalDates(0), undefined);
  for (let years = 0; years < 100; years++) {
    const f = festivalDates(Math.floor(107 + 365.25 * years) * DAY);
    const d = dateOf(f.starts);
    assert.equal(d.weekday, 'Sunday');
    assert.ok(d.month === 11 && d.day > 12 && d.day <= 19);
    assert.equal(f.number, 18 + years);
    assert.deepEqual(festivalDates(f.opens), f);
    assert.equal(f.starts - f.opens, 14 * DAY + 8 * 60);
  }
  assert.match(festivalDates((100 + 3 * 365) * DAY).title, /^21st /);
  assert.match(festivalDates((100 + 93 * 365.25) * DAY).title, /^111th /);
});

test('ordinary time stays ordinary, and no actor has to accept the invitation', () => {
  const v = fixture(dates.opens - 1);
  assert.equal(v.world.festival, undefined);
  assert.deepEqual(festivalEvents(step(v)), ['open']);
  assert.deepEqual(festivalEvents(step(v)), []);
  assert.deepEqual(tasks(v, v.actors[0]), []);
  v.world.minute = dates.opens + 600;
  assert.deepEqual(tasks(v, v.actors[0]), ['plan-dance', 'plan-music', 'plan-visit']);
  v.world.minute = dates.making - 1;
  assert.deepEqual(festivalEvents(step(v)), ['making']);
  v.world.minute = dates.starts - 1;
  assert.deepEqual(festivalEvents(step(v)), ['party']);
  const a = ready(v, v.actors[0]);
  assert.deepEqual(tasks(v, a), ['dance', 'music', 'visit']);
  const rest = [...availableActions(a, v)].find(([, choice]) => choice.kind === 'rest');
  assert.ok(startChosen(a, v, rest[0], { id: '7' }));
  assert.equal(a.festival, undefined);
  v.world.minute = dates.ends - 1;
  const events = step(v);
  assert.deepEqual(festivalEvents(events), ['close']);
  assert.match(events.find(e => e.outcome?.festival).text, /Nobody took part/);
  assert.match(festivalSummary(v.world.festival, v.actors), /Nobody took part/);
  assert.equal(v.actors.some(a => a.festival || a.wellbeingChange?.reason.includes('Festival')), false);
  v.world.minute = dates.clears - 1;
  assert.deepEqual(festivalEvents(step(v)), []);
  assert.equal(v.world.festival, undefined);
  const off = createVillage(26111);
  off.world.minute = dates.starts - 1;
  assert.deepEqual(festivalEvents(step(off)), []);
  assert.equal(off.world.festival, undefined);
});

test('an invitation only uses leisure space and tells a resident about the custom and their own choices', () => {
  const v = fixture(), a = ready(v, v.actors[0]);
  const before = v.world.seed;
  const all = availableActions(a, v);
  assert.equal(v.world.seed, before);
  assert.deepEqual(tasks(v, a), ['plan-dance', 'plan-music', 'plan-visit', 'carve', 'garland', 'rehearse']);
  const ordinary = new Map([...all].filter(([, action]) => action.kind !== 'festival'));
  const baseline = shapeActionMenu(a, v, ordinary);
  const { menu, audit } = shapeActionMenu(a, v, all);
  const offers = [...menu.values()].filter(action => action.kind === 'festival');
  assert.ok(offers.length > 0 && offers.length <= 2);
  assert.ok(menu.size <= audit.target);
  for (const [key, act] of baseline.menu) {
    if (baseline.audit.protected[key] || ['work', 'food', 'inspect', 'rest', 'report'].includes(act.kind)) assert.ok(menu.has(key), key);
  }
  assert.deepEqual([...shapeActionMenu(a, v, all).menu], [...menu]);
  v.world.minute = dates.starts;
  tickFestival(v, () => {});
  a.festival = { year: 1312, plan: 'dance', prepared: 'carve' };
  v.actors[1].festival = { year: 1312, plan: 'music' };
  v.world.festival.guests.push({ name: 'Unseen guest', task: 'visit' });
  const party = shapeActionMenu(a, v, availableActions(a, v));
  assert.ok(party.menu.has(id('dance')));
  const request = actionBody(a, v.world, party.menu, locationsOf(v.map, v.actors), undefined, party.context, party.audit);
  const data = JSON.parse(request).input[0].content[0].data;
  assert.equal(data.salmonFestival.occasion, dates.title);
  assert.match(data.salmonFestival.custom, /1295/);
  assert.match(data.salmonFestival.on, /19 November/);
  assert.equal(data.salmonFestival.myPlan, 'dance');
  assert.match(data.salmonFestival.myContribution, /carved/);
  assert.doesNotMatch(JSON.stringify(data.salmonFestival), /Unseen|play a reel/);
  assert.equal(JSON.parse(actionBody(a, v.world, ordinary, {}, undefined, baseline.context, baseline.audit))
    .input[0].content[0].data.salmonFestival, undefined);
});

test('a meal, a family breakfast, illness, a due promise or an impossible walk rule out a trip', () => {
  const v = fixture(dates.starts), a = ready(v, v.actors[0]);
  for (const [need, value] of Object.entries({ hunger: 45, fatigue: 65, cold: 45, loneliness: 70 })) {
    const old = a.needs[need];
    a.needs[need] = value;
    assert.deepEqual(tasks(v, a), []);
    a.needs[need] = old;
  }
  a.illness = { since: v.world.minute, until: v.world.minute + 600 };
  assert.deepEqual(tasks(v, a), []);
  delete a.illness;
  a.helpBook = { promise: { status: 'accepted', helperId: a.id, due: v.world.minute + 70 } };
  assert.deepEqual(tasks(v, a), []);
  delete a.helpBook;
  const cottage = v.world.cottages[a.home];
  Object.assign(cottage, { children: [{ born: -5 * 365 * DAY }], larder: 0 });
  assert.deepEqual(tasks(v, a), []);
  cottage.larder = 2;
  assert.ok(tasks(v, a).length);
  cottage.woodpile = 1;
  assert.deepEqual(tasks(v, a), []);
  cottage.woodpile = 2;
  v.world.minute = dates.ends - 33;
  assert.deepEqual(tasks(v, a), ['visit']);
  ready(v, a, 'hall');
  assert.deepEqual(tasks(v, a), []);
  ready(v, a);
  v.world.minute++;
  assert.equal(startChosen(a, v, id('visit'), { id: 'late' }), null);
  assert.equal(a.festival, undefined);
});

test('making plans and completing work cost time, survive a save and earn credit once', () => {
  let v = fixture(), a = ready(v, v.actors[0], 'hall');
  assert.equal(a.festival, undefined);
  const picked = startChosen(a, v, id('plan-dance'), { id: '41' });
  assert.equal(routineOf(picked.action, v.world.minute), null);
  assert.deepEqual(festivalEvents(step(v, picked.action.remaining - 1)), []);
  assert.equal(a.festival, undefined);
  assert.equal(a.wellbeingChange, undefined);
  v = JSON.parse(JSON.stringify(v));
  a = v.actors[0];
  const end = step(v), recorded = end.find(e => e.outcome?.festival);
  assert.equal(recorded.outcome.actionTraceId, '41');
  assert.deepEqual(festivalEvents(end), ['plan-dance']);
  assert.equal(a.festival.plan, 'dance');
  assert.equal(a.wellbeingChange.morale, 2);
  assert.equal(a.wellbeingChange.stamina, 0);
  assert.deepEqual(tasks(v, a), ['carve', 'garland', 'rehearse']);
  ready(v, a);
  const work = finish(v, a, 'carve');
  assert.deepEqual(festivalEvents(work), ['carve']);
  assert.deepEqual([a.wellbeingChange.morale, a.wellbeingChange.stamina], [4, 3]);
  assert.equal(a.interestHistory.introductions.whittle.minute, v.world.minute);
  assert.ok(!a.interestHistory.sessions.length);
  assert.equal(v.world.festival.contributions.length, 1);
  assert.deepEqual(tasks(v, a), []);
  assert.equal(startChosen(a, v, id('carve'), { id: 'repeat' }), null);
  assert.equal(v.world.festival.guests.length, 0);
  assert.deepEqual(festivalEntries(a).map(e => e.label), ['Plans to dance', 'Carved a wooden salmon']);

  v.world.minute = dates.starts - 1;
  step(v);
  ready(v, a);
  const attendance = finish(v, a, 'dance');
  assert.deepEqual(festivalEvents(attendance), ['dance']);
  assert.equal(attendance.find(e => e.outcome?.festival).outcome.festival.keptPlan, true);
  assert.deepEqual([a.wellbeingChange.morale, a.wellbeingChange.stamina], [8, -10]);
  assert.deepEqual(festivalEntries(a).map(e => e.label), ['Planned to dance', 'Carved a wooden salmon', 'Danced on the green']);
  assert.deepEqual(festivalEntries(a).map(e => e.effect), ['+2 morale', '+3 stamina, +4 morale', '−10 stamina, +8 morale']);
  assert.ok(a.memories.some(m => m.text.includes('danced on the green')));
  assert.deepEqual(tasks(v, a), []);
  const now = v.world.minute;
  const seed = estimateWellbeing(a, now), replay = estimateWellbeing(a, now, attendance.filter(e => e.outcome?.festival));
  assert.equal(replay.wellbeingChange.estimated, true);
  assert.equal(replay.stamina, seed.stamina - 10);
  assert.equal(replay.morale, seed.morale + 8);
  v.world.minute = dates.ends - 1;
  assert.deepEqual(festivalEvents(step(v)), ['close']);
  assert.equal(v.world.festival.guests.length, 1);
  assert.equal(v.world.festival.phase, 'after');
  v.world.minute = dates.clears - 1;
  assert.deepEqual(festivalEvents(step(v)), ['clear']);
  assert.equal(v.world.festival, undefined);
  const next = festivalDates(465 * DAY);
  v.world.minute = next.opens - 1;
  const open = step(v);
  assert.match(open.find(e => e.outcome?.festival).text, /19th Annual/);
  assert.equal(v.world.festival.contributions.length, 0);
  v.world.minute += 600;
  ready(v, a, 'hall');
  assert.ok(startChosen(a, v, 'festival:1313:plan-visit', { id: '50' }));
  step(v, 12);
  assert.equal(a.festival.year, 1313);
  assert.equal(a.festival.prepared, undefined);
  assert.equal(a.festival.attended, undefined);
});

test('personal records preserve only the effect the resident received, even at the ceiling', () => {
  const actor = { id: 'agnes', stamina: 99, morale: 100, festival: { year: 1312, prepared: 'carve', preparedAt: dates.making + 600 } };
  const event = { actorIds: [actor.id], outcome: { festival: { year: 1312, task: 'carve' } } };
  noteExperiences([actor], actor.festival.preparedAt, [event]);
  assert.deepEqual(actor.festival.effects.carve, { stamina: 1, morale: 0 });
  actor.morale = 90;
  actor.stamina = 50;
  noteExperiences([actor], actor.festival.preparedAt, [event]);
  assert.equal(actor.morale, 90);
  assert.equal(actor.stamina, 50);
  assert.equal(festivalEntries(actor)[0].effect, '+1 stamina');
});

test('residents can prepare without a plan or arrive on a whim, and the effort depends on the activity', () => {
  const preparation = fixture(), party = fixture(dates.starts);
  for (const [task, site, morale, stamina] of [
    ['garland', 'green', 4, -4], ['rehearse', 'hall', 3, -2],
    ['music', 'green', 5, -5], ['visit', 'green', 4, 3], ['dance', 'green', 6, -10],
  ]) {
    const prep = ['garland', 'rehearse'].includes(task);
    const v = structuredClone(prep ? preparation : party);
    const a = ready(v, v.actors[0], site);
    const events = finish(v, a, task);
    assert.deepEqual(festivalEvents(events), [task]);
    assert.equal(a.festival.plan, undefined);
    assert.equal(a.festival[prep ? 'prepared' : 'attended'], task);
    assert.deepEqual([a.wellbeingChange.morale, a.wellbeingChange.stamina], [morale, stamina], task);
    assert.equal(events.find(e => e.outcome?.festival).outcome.stockDelta, undefined);
    assert.equal(v.world.festival.guests.length, prep ? 0 : 1);
  }
  const options = [{ kind: 'festival', festivalTask: 'dance', score: 55 },
    { kind: 'festival', festivalTask: 'visit', score: 50 }];
  assert.equal(localPreference({ stamina: 18, morale: 20, needs: { fatigue: 22 } }, options).festivalTask, 'visit');
  assert.equal(localPreference({ stamina: 95, morale: 78, needs: { fatigue: 22 } }, options).festivalTask, 'dance');
});

test('a change of plan is welcome, only a missed intention disappoints, and an interrupted trip earns nothing', () => {
  const v = fixture(dates.starts), [changed, absent, uninterested, late] = v.actors;
  for (const a of [changed, absent]) a.festival = { year: 1312, plan: 'dance' };
  ready(v, changed);
  const e = finish(v, changed, 'visit');
  assert.equal(e.find(r => r.outcome?.festival).outcome.festival.keptPlan, undefined);
  assert.equal(changed.wellbeingChange.morale, 4);
  ready(v, late);
  assert.ok(startChosen(late, v, id('music'), { id: 'delayed' }));
  v.world.minute = dates.ends - 1;
  const events = step(v);
  assert.deepEqual(festivalEvents(events), ['missed', 'close']);
  assert.deepEqual(events.find(e => e.outcome?.festival?.task === 'missed').actorIds, [absent.id]);
  assert.equal(absent.wellbeingChange.morale, -3);
  assert.equal(absent.wellbeingChange.stamina, 0);
  assert.equal(!!changed.festival.missed, false);
  assert.equal(uninterested.festival, undefined);
  assert.equal(late.festival, undefined);
  assert.equal(late.wellbeingChange, undefined);
  assert.equal(v.world.festival.guests.length, 1);
  assert.deepEqual(festivalEvents(step(v)), []);
  assert.equal(absent.festival.missed, dates.ends);
});

test('appreciation reaches only a maker on the green and a friendly meeting can recall a shared afternoon once', () => {
  const v = fixture(), [maker, visitor, absent, second] = v.actors;
  ready(v, maker);
  finish(v, maker, 'garland');
  ready(v, absent);
  finish(v, absent, 'carve');
  v.world.minute = dates.starts - 1;
  step(v);
  ready(v, absent, 'hall');
  ready(v, maker);
  ready(v, visitor);
  startChosen(maker, v, id('music'), { id: '710' });
  const e = finish(v, visitor, 'visit');
  assert.deepEqual(festivalEvents(e), ['visit', 'thanks']);
  assert.equal(maker.festival.praised, v.world.minute);
  assert.equal(absent.festival.praised, undefined);
  assert.equal(maker.wellbeingChange.morale, 3);
  assert.equal(visitor.wellbeingChange.morale, 4);
  assert.ok(maker.memories.some(m => m.text.includes('thanked')));
  assert.ok(visitor.memories.some(m => m.text.includes('reed garland')));
  assert.equal(e.find(row => row.outcome?.festival?.task === 'thanks').outcome.festival.maker, maker.id);
  step(v, 8);
  assert.equal(maker.festival.attended, 'music');
  ready(v, second);
  assert.deepEqual(festivalEvents(finish(v, second, 'visit')), ['visit']);
  const moments = [], emit = (type, text, actorIds, outcome) => moments.push({ type, text, actorIds, outcome });
  recallFestival(maker, visitor, v.world, emit);
  assert.deepEqual(moments, []);
  v.world.minute = dates.ends;
  tickFestival(v, () => {});
  recallFestival(maker, absent, v.world, emit);
  recallFestival(maker, visitor, v.world, emit);
  recallFestival(maker, second, v.world, emit);
  recallFestival(visitor, maker, v.world, emit);
  assert.deepEqual(festivalEvents(moments), ['recall']);
  noteExperiences(v.actors, v.world.minute, moments);
  assert.equal(visitor.wellbeingChange.morale, 1);
  assert.equal(maker.wellbeingChange.morale, 1);
  assert.equal(second.festival.recalled, undefined);
});

test('Robin can witness a reel, with separate evidence of how it turned out for the Daily', async () => {
  const v = fixture(dates.starts), a = ready(v, v.actors[0]);
  const robin = ready(v, v.actors.find(a => a.id === 'robin'));
  startChosen(a, v, id('music'), { id: '132' });
  robin.action = { kind: 'report', target: 'green', phase: 'working', label: 'Gathering news', remaining: 60 };
  const notes = [], emit = (type, text, actorIds) => notes.push({ type, text, actorIds, minute: v.world.minute });
  takeFieldNotes(robin, v, emit);
  assert.equal(notes.length, 0, 'someone still on the way is not a performer');
  a.action.phase = 'working';
  robin.position.x += 5;
  takeFieldNotes(robin, v, emit);
  assert.equal(notes.length, 0);
  robin.position.x -= 5;
  takeFieldNotes(robin, v, emit);
  takeFieldNotes(robin, v, emit);
  assert.equal(notes.length, 1);
  assert.match(notes[0].text, /Robin saw Agnes Reed playing a festival reel/);
  assert.equal(v.world.festival.guests.length, 0);
  const end = step(v, 40).find(e => e.outcome?.festival?.task === 'music');
  const records = [notes[0], end].map((e, i) => ({ id: String(i + 1), minute: e.minute,
    kind: e.type, text: e.text, happening: e.outcome?.happening }));
  const { composeEdition } = await import('./daily.mjs');
  const edition = await composeEdition({ day: dateOf(v.world.minute).villageDay, prior: null, records }, {
    key: 'fixture', request: async (_url, options) => {
      const input = JSON.parse(JSON.parse(options.body).messages[0].content);
      assert.equal(input.robinsNotebook[0].text, notes[0].text);
      assert.equal(input.villageRecords[0].happening, 'festival');
      assert.match(input.villageRecords[0].text, /played a reel.*18th Annual/);
      const copy = { headline: 'A reel on the green', lead: [{ text: 'Agnes played a reel.', sources: ['1', '2'] }],
        briefs: [], sinceYesterday: [] };
      return Response.json({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(copy) }] });
    },
  });
  assert.equal(edition.sources.length, 2);
});

test('the two views share a green dressed only by actual makers, with current activities separate from the roll', () => {
  const v = fixture(dates.starts), { world, actors, map } = v;
  const f = world.festival, green = place(map, 'green');
  const scene = createFestivalGreen(), [dancer, musician, visitor] = actors;
  scene.update(map, {}, actors);
  assert.equal(scene.decoration, undefined);
  f.contributions = [{ task: 'rehearse' }];
  assert.equal(festivalDressing(green, f), undefined);
  f.contributions.push({ task: 'carve' }, { task: 'garland' }, { task: 'carve' });
  for (const [actor, task] of [[dancer, 'dance'], [musician, 'music'], [visitor, 'visit']]) {
    ready(v, actor);
    startChosen(actor, v, id(task), { id: '36' });
  }
  step(v);
  scene.update(map, world, actors);
  assert.equal(scene.decoration.fish, 2);
  assert.equal(scene.decoration.reeds, 1);
  const poses = [dancer, musician, visitor].map(a => scene.place(a.id, a.position, 10, 0));
  assert.equal(poses[2].seated, 'grass');
  assert.equal(new Set(poses.map(p => p.y)).size, 3);
  const activity = residentActivity(dancer, false, poses[0]);
  assert.equal(activity.job, 'dance');
  assert.equal(toolFor(residentActivity(musician, false, poses[1])), 'pipe');
  assert.ok(residentPose({ ...activity, index: 1, now: 250 }).lift > 0);
  assert.notEqual(scene.place(dancer.id, dancer.position, 10, 1000).x, poses[0].x);
  const now = happeningNow(map, world, [dancer, musician, visitor]);
  assert.equal(now.length, 3);
  assert.equal(scenes(v).find(s => s.actorId === musician.id).kicker, 'Salmon Festival');
  assert.match(festivalSummary(f, actors), /3 residents are taking part now/);
  assert.equal(f.guests.length, 0);
  delete world.festival;
  scene.update(map, world, actors);
  assert.equal(scene.decoration, undefined);
  assert.equal(scene.place(visitor.id, visitor.position, 10, 1100), visitor.position);
});

test('Robin can count decorations after the makers go home, without acquiring their identities or plans', () => {
  const v = fixture(), robin = ready(v, v.actors.find(a => a.id === 'robin'));
  robin.action = { kind: 'report', phase: 'working', target: 'green', remaining: 35 };
  const notes = [], emit = (type, text, ids) => notes.push({ type, text, ids });
  v.world.festival.contributions.push({ task: 'rehearse', name: 'Unseen musician' });
  takeFieldNotes(robin, v, emit);
  assert.equal(notes.length, 0);
  v.world.festival.contributions.push({ task: 'garland', name: 'Unseen weaver' }, { task: 'carve', name: 'Unseen carver' });
  takeFieldNotes(robin, v, emit);
  takeFieldNotes(robin, v, emit);
  assert.equal(notes.length, 1);
  assert.match(notes[0].text, /1 wooden salmon and 1 reed garland/);
  assert.doesNotMatch(notes[0].text, /Unseen|rehears/);
  assert.deepEqual(notes[0].ids, [robin.id]);
});

const adminUrl = process.env.DALECREST_TEST_ADMIN_URL;
test('PostgreSQL saves in-flight work, publishes the maker and restores the correct experience without replaying it', { skip: !adminUrl }, async () => {
  const { default: pg } = await import('pg');
  const { randomUUID } = await import('node:crypto');
  const { writeResident, readResident } = await import('./resident-store.mjs');
  const { recordPage } = await import('./record-pages.mjs');
  const { wellbeingPreview } = await import('./wellbeing-history.mjs');
  const admin = new pg.Client({ connectionString: adminUrl });
  const name = 'dalecrest_festival_' + randomUUID().replaceAll('-', '');
  await admin.connect();
  let db, created = false;
  try {
    await admin.query('CREATE DATABASE ' + name);
    created = true;
    const url = new URL(adminUrl);
    url.pathname = '/' + name;
    Object.assign(process.env, { DATABASE_URL: url.href, PLANNER_PROVIDER: 'openai',
      VILLAGE_HAPPENINGS: '1', VILLAGE_INTERESTS: '1', VILLAGE_CLOCK_MODE: 'fixed', VILLAGE_SECONDS_PER_MINUTE: '30' });
    db = await import('./db.mjs');
    await db.initialize();
    const { pool } = db;
    const v = await db.snapshot({ withMap: true });
    v.world.minute = dates.making + 600;
    tickFestival(v, () => {});
    const a = ready(v, v.actors.find(a => a.id === 'agnes'));
    const pick = startChosen(a, v, id('carve'), { id: '733' });
    step(v, pick.action.remaining - 1);
    assert.equal(a.action.remaining, 1);
    await writeResident(pool, a);
    await pool.query('UPDATE dalecrest.world SET state=$1 WHERE id=1', [v.world]);
    await db.initialize();
    assert.equal((await readResident(pool, a.id)).action.festivalTask, 'carve');
    await pool.query('UPDATE dalecrest.world SET next_tick=now() WHERE id=1');
    await db.advance();
    const saved = await readResident(pool, a.id);
    assert.equal(saved.festival.prepared, 'carve');
    assert.equal(saved.wellbeingChange.stamina, 3);
    const { world } = await db.snapshot();
    assert.deepEqual(world.festival.contributions.map(c => c.id), [a.id]);
    const [entry] = await db.recentEvents('feast');
    assert.match(entry.text, /wooden salmon|salmon from an offcut/);
    assert.ok((await db.recentEvents('happenings')).some(e => e.id === entry.id));
    assert.equal(entry.outcome, undefined);
    const page = await recordPage(pool, { kind: 'residents', id: a.id }, new URLSearchParams('at=' + world.minute));
    assert.deepEqual(page.body.person.festival, saved.festival);
    assert.deepEqual(page.body.person.wellbeingChange, saved.wellbeingChange);
    const [preview] = await wellbeingPreview(pool, world.minute, [saved]);
    assert.equal(preview.estimate.wellbeingChange.reason, 'Carved a wooden salmon');
    await db.initialize();
    assert.deepEqual((await db.snapshot()).world.festival, world.festival);
    assert.deepEqual(await readResident(pool, a.id), saved);
    await pool.query('UPDATE dalecrest.world SET next_tick=now() WHERE id=1');
    await db.advance();
    assert.equal((await db.snapshot()).world.festival.contributions.length, 1);
    assert.equal((await db.recentEvents('feast')).filter(e => e.text.includes('carved a salmon')).length, 1);
  } finally {
    if (db) await db.pool.end();
    if (created) await admin.query('DROP DATABASE ' + name);
    await admin.end();
  }
});
