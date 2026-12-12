import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { createVillage, stepVillage } from './sim.mjs';
import { clearHappenings, finishMatter, openMatter } from './engine/happenings.mjs';
import { WORKS, restoreLandmarks, useLandmarks, usersOf } from './engine/landmarks.mjs';
import { place, placesOf } from './engine/roads.mjs';
import { daylight } from './engine/seasons.mjs';
import { publicVillage } from './village-feed.mjs';
import { applyVillageChanges, villageChanges } from './public/village-update.js';
import { createGatherings, landmarkSite, makingLink, swingAt } from './public/landmarks.js';
import { residentActivity, residentPose, toolFor } from './public/resident-pose.js';
import { createAnglers, fishingStands } from './public/parish.js';

function visit(a, site, kind, extra = {}) {
  a.position = { x: site.at[0], y: site.at[1] };
  a.action = { kind, phase: 'working', target: site.id, remaining: 20, ...extra };
  return a;
}

test('only the last sitting adds a public landmark, with the exact site, source and helpers', () => {
  const state = createVillage(26111, { happenings: true });
  const { world, actors, map } = state, [maker, helper] = actors;
  const before = structuredClone(publicVillage(state)), events = [];
  const emit = (type, text, ids, outcome, site) => events.push({ type, text, ids, outcome, site });
  for (const [i, w] of WORKS.entries()) {
    const site = placesOf(map, w.where).at(-1);
    const m = openMatter(state, 'work', { owner: maker, data: { work: w.key, place: site.id, helped: [], done: w.sittings - 2, open: [] } });
    visit(maker, site, 'matter', { matterId: m.id, response: 'make' });
    visit(helper, site, 'matter', { matterId: m.id, response: 'help' });
    finishMatter(helper, state, emit);
    assert.equal(world.landmarks?.length || 0, i);
    finishMatter(maker, state, emit);
    assert.deepEqual(world.landmarks[i], { key: w.key, by: maker.id, byName: maker.name, minute: world.minute,
      site: site.id, helpers: [helper.name], thread: m.id });
    assert.equal(events.at(-1).outcome.landmark, w.key);
    const drawn = landmarkSite(map, world.landmarks[i]);
    assert.ok(drawn && Math.hypot(drawn.x - site.x, drawn.y - site.y) < 5);
    finishMatter(maker, state, emit);
    assert.equal(world.landmarks.length, i + 1);
  }
  const shown = publicVillage(state);
  assert.equal(shown.world.haps, undefined);
  assert.deepEqual(applyVillageChanges(before, villageChanges(before, shown)).world.landmarks, world.landmarks);
  const restarted = JSON.parse(JSON.stringify(state));
  restarted.world.happeningsUntil = world.minute + 1;
  stepVillage(restarted, { minutes: 1 });
  assert.equal(restarted.world.haps, undefined);
  assert.deepEqual(restarted.world.landmarks, world.landmarks);
});

test('older completion events recover prior work even after the pilot book has gone', () => {
  const { map } = createVillage();
  const w = WORKS[0], world = { haps: { features: [{ key: w.key, by: 'robin', byName: 'Robin Marsh', minute: 720 }] } };
  const row = { text: 'Robin Marsh ' + w.done + ', with a hand from Oswin Holt and Thomas Pike.',
    minute: '720', id: '388', site: 'green', thread: 33, by: 'robin' };
  restoreLandmarks(world, map, [row, row]);
  clearHappenings(world, []);
  const archived = {};
  restoreLandmarks(archived, map, [row]);
  assert.deepEqual(archived, world);
  assert.equal(world.landmarks.length, 1);
  assert.deepEqual(world.landmarks[0].helpers, ['Oswin Holt', 'Thomas Pike']);
  assert.equal(makingLink(world.landmarks[0]), '/days/1#event-388');
  const legacy = { haps: { features: [{ key: 'swing', by: 'robin', byName: 'Robin Marsh', minute: 900 }] } };
  clearHappenings(legacy, []);
  restoreLandmarks(legacy, map);
  assert.equal(legacy.landmarks[0].site, 'green');
});

const adminUrl = process.env.DALECREST_TEST_ADMIN_URL;
test('PostgreSQL links the actual completion row, keeps it after shutdown and can recover it from the archive', { skip: !adminUrl }, async () => {
  const admin = new pg.Client({ connectionString: adminUrl });
  const name = 'dalecrest_test_' + randomUUID().replaceAll('-', '');
  let db, created = false;
  await admin.connect();
  try {
    await admin.query('CREATE DATABASE ' + name);
    created = true;
    const url = new URL(adminUrl);
    url.pathname = '/' + name;
    process.env.DATABASE_URL = url.href;
    process.env.VILLAGE_HAPPENINGS = '1';
    db = await import('./db.mjs');
    await db.initialize();
    const state = await db.snapshot({ withMap: true }), [maker, helper] = state.actors;
    const m = openMatter(state, 'work', { owner: maker, data: { work: 'bench', place: 'green', done: 3, helped: [helper.id], open: [] } });
    visit(maker, place(state.map, 'green'), 'matter', { matterId: m.id, response: 'make', remaining: 1, label: 'Working on the bench' });
    await db.pool.query('UPDATE dalecrest.actors SET state=$1 WHERE id=$2', [maker, maker.id]);
    await db.pool.query('UPDATE dalecrest.world SET state=$1, next_tick=now()', [state.world]);
    await db.advance();
    const [made] = (await db.snapshot()).world.landmarks;
    assert.equal(made.key, 'bench');
    const { rows } = await db.pool.query('SELECT outcome FROM dalecrest.events WHERE id=$1', [made.eventId]);
    assert.equal(rows[0].outcome.landmark, 'bench');
    delete process.env.VILLAGE_HAPPENINGS;
    await db.initialize();
    const stopped = await db.snapshot();
    assert.equal(stopped.world.haps, undefined);
    assert.deepEqual(stopped.world.landmarks, [made]);
    await db.pool.query("UPDATE dalecrest.world SET state=state-'landmarks'");
    await db.initialize();
    const [restored] = (await db.snapshot()).world.landmarks;
    assert.equal(restored.eventId, made.eventId);
    assert.equal(restored.thread, made.thread);
    assert.deepEqual(restored.helpers, [helper.name]);
  } finally {
    if (db) await db.pool.end();
    if (created) await admin.query('DROP DATABASE ' + name);
    await admin.end();
  }
});

test('seats are finite, only for people already free at the site, without changing the visit', () => {
  const state = createVillage(), { map, actors, world } = state, green = place(map, 'green');
  const f = { key: 'bench', site: 'green', minute: 400 };
  world.landmarks = [f];
  for (const a of actors) visit(a, green, 'social');
  actors[0].action.phase = 'travelling';
  actors[1].action.queued = true;
  actors[2].action.indoors = true;
  actors[3].action.kind = 'work';
  actors[4].action.kind = 'leisure';
  const before = structuredClone(actors), seed = world.seed;
  assert.deepEqual(usersOf(f, map, actors, world.minute), actors.slice(4, 7));
  useLandmarks(state, []);
  assert.deepEqual(f.firstUse.names, actors.slice(4, 7).map(a => a.name));
  const stage = createGatherings();
  stage.update(map, world, actors);
  const drawn = actors.map(a => stage.place(a.id, a.position, 10, 0));
  assert.equal(new Set(drawn.filter(p => p.seated).map(p => p.x)).size, 3);
  assert.deepEqual(actors, before);
  assert.equal(world.seed, seed);
  for (const a of actors) visit(a, place(map, 'well'), 'social');
  assert.equal(usersOf({ key: 'wellseat', site: 'well' }, map, actors, world.minute).length, 2);
});

test('a real well visitor lights the lamp, it stays lit until sunrise and needs another visit next night', () => {
  const state = createVillage(), { world, map, actors } = state, well = place(map, 'well');
  const f = { key: 'lantern', site: well.id, minute: 1300 };
  world.landmarks = [f]; world.minute = 1500;
  for (const a of actors) visit(a, well, 'work', { phase: 'travelling' });
  useLandmarks(state, []);
  assert.equal(f.lit, undefined);
  visit(actors[0], well, 'work', { job: 'draw' });
  useLandmarks(state, []);
  assert.equal(f.lit.name, actors[0].name);
  actors[0].action.phase = 'travelling';
  world.minute++;
  useLandmarks(state, []);
  assert.equal(f.lit.minute, 1500);
  world.minute = 1440 + Math.ceil(daylight(world.minute).sunrise);
  useLandmarks(state, []);
  assert.equal(f.lit, undefined);
  world.minute = 2900;
  useLandmarks(state, []);
  assert.equal(f.lit, undefined);
  visit(actors[1], well, 'work');
  useLandmarks(state, []);
  assert.equal(f.lit.name, actors[1].name);
  assert.deepEqual(f.firstUse.names, [actors[0].name]);
});

test('one playing child takes a turn and the swing and rider move together', () => {
  const { world, map } = createVillage(), green = place(map, 'green');
  const kids = ['one', 'two'].map(id => visit({ child: true, id }, green, 'play'));
  world.landmarks = [{ key: 'swing', site: green.id, minute: 90 }];
  const stage = createGatherings();
  stage.update(map, world, kids);
  const rider = stage.rider, p = kids.find(a => a.id === rider).position;
  const first = stage.place(rider, p, 10, 0);
  assert.equal(first.seated, 'swing');
  const next = stage.place(rider, p, 1, 650);
  assert.equal(next.y, first.y + swingAt(650).y);
  assert.ok(next.rise > 0);
  world.minute += 10;
  stage.update(map, world, kids);
  assert.notEqual(stage.rider, rider);
  for (const kid of kids) kid.action.phase = 'travelling';
  stage.update(map, world, kids);
  assert.equal(stage.rider, null);
});

test('outdoor pastimes, composing and matters read distinctly and respect travel, queues and reduced motion', () => {
  const sample = { now: 3120, index: 3, moving: false, gone: 0 };
  const idle = residentPose({ ...sample, kind: 'leisure' });
  for (const [kind, pastime, tool] of [['pastime','angle','rod'], ['pastime','herbs','sprig'], ['compose',null,'board'],
    ['matter',null,null], ...['ramble', 'play', 'swim', 'stars', 'hound', 'birds', 'bowls'].map(p => ['pastime',p])]) {
    const actor = { action: { kind, pastime, phase: 'working' } };
    const doing = residentActivity(actor, false);
    if (tool !== undefined) assert.equal(toolFor(doing), tool);
    assert.notDeepEqual(residentPose({ ...sample, ...doing }), idle);
    const still = { ...sample, ...doing, still: true };
    assert.deepEqual(residentPose(still), residentPose({ ...still, now: 7250 }));
    assert.equal(residentActivity(actor, true).working, false);
    for (const change of [{ queued: true }, { phase: 'travelling' }, { indoors: true }]) {
      assert.equal(toolFor(residentActivity({ action: { ...actor.action, ...change } }, false)), null);
    }
  }
  const { map, actors } = createVillage(), a = visit(actors[0], place(map, 'fishing-bank'), 'pastime', { pastime: 'angle' });
  const anglers = createAnglers();
  anglers.begin(map, [a], () => a.position);
  const { x, y, heading } = anglers.place(a.id, a.position, 10);
  assert.deepEqual([x, y, heading], fishingStands(map, 1)[0]);
});

test('gift and apology partners face each other only during contact, with a free hand to respond', () => {
  const { map, world, actors: [a, b] } = createVillage(), site = place(map, 'green');
  const stage = createGatherings();
  const pose = p => residentActivity(p, false, stage.place(p.id, p.position, 10, 0, () => ({ moving: false })));
  visit(a, site, 'matter', { response: 'to-' + b.id, peerId: b.id });
  visit(b, site, 'leisure', { phase: 'travelling' });
  stage.update(map, world, [a, b]);
  assert.equal(toolFor(pose(a)), null);
  b.action.phase = 'working';
  stage.update(map, world, [a, b]);
  assert.deepEqual(usersOf({ key: 'bench', site: 'green' }, map, [a, b], world.minute), []);
  assert.equal(toolFor(pose(a)), 'parcel');
  assert.equal(pose(b).job, 'receive');
  a.action.response = 'peace';
  stage.update(map, world, [a, b]);
  assert.equal(pose(a).job, 'peace');
  assert.equal(pose(b).job, 'listen');
  b.action.indoors = true;
  stage.update(map, world, [a, b]);
  assert.equal(pose(a).job, 'watch');
  assert.equal(pose(b).working, false);
});
