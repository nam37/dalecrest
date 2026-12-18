import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { runCatalogCommand } from './admin-catalog.mjs';
import { validateDefinition, validateCatalog, places } from './admin-skill-rules.mjs';
import { trialTree } from './admin-skill-trials.mjs';
import { skillDefinitions } from './engine/skill-catalog.mjs';
import { createVillage, availableActions, startChosen, stepVillage } from './sim.mjs';
import { publicVillage } from './village-feed.mjs';
import { writeResident, readResident } from './resident-store.mjs';
import { recordPage } from './record-pages.mjs';

const carving = { id: 'whittle', name: 'Carving', pastime: 'whittle', nodes: [
  { id: 'first', name: 'First cut', needs: { practice: 1 }, rank: 'Hobbyist' },
  { id: 'spoon', name: 'Spoon', needs: { finished: 1 }, after: ['first'] },
  { id: 'hand', name: 'Steady hand', needs: { practice: 4 }, after: ['first'] },
  { id: 'show', name: 'Carving demonstration', needs: { finished: 2 }, after: ['spoon', 'hand'], rank: 'Skilled',
    activity: { audience: 'nearby', place: 'green', label: 'Demonstrate carving', doing: 'Carving by the ash',
      join: 'Watching', pose: 'carve', guestPose: 'watch', minutes: 30, round: 10, hours: [9, 20], reach: 10 } },
  { id: 'master', name: 'Master carver', needs: { show: 3 }, after: ['show'], rank: 'Mastered' },
] };

test('a custom pastime can be discovered, completed and remembered after rollback', () => {
  const state = createVillage(26111, { happenings: true, interests: true });
  const spec = { id: 'custom-juggling', name: 'Juggling', pastime: 'custom-juggling',
    practice: { place: 'green', hours: [8, 20], minutes: 12, pose: 'play', fair: true },
    nodes: [{ id: 'first', name: 'First session', rank: 'Hobbyist', needs: { practice: 1 } }] };
  validateDefinition(spec, places(state.map));
  assert.ok(trialTree(state.map, spec).every(t => t.passed));
  const { world, actors: [a] } = state;
  Object.assign(world, { minute: 2390, skillRevision: 1, skillDefinitions: [...skillDefinitions, spec] });
  const [x, y] = state.map.places.find(p => p.id === 'green').at;
  Object.assign(a.needs, { hunger: 10, cold: 0, fatigue: 10 });
  a.position = { x, y };
  a.action = { kind: 'waiting', remaining: 0, phase: 'waiting', target: 'green', since: world.minute };
  a.interestHistory = { sessions: [], introductions: {}, decisions: [1, 2, 3].map(n =>
    ({ minute: world.minute - n * 180, eligible: [spec.pastime], shown: [] })) };
  const id = [...availableActions(a, state)].find(([, action]) => action.pastime === spec.id)?.[0];
  assert.ok(id);
  assert.ok(startChosen(a, state, id, { id: 'practice' }));
  stepVillage(state, { minutes: 12, externalActions: true });
  assert.equal(a.skillProgress[spec.id].counts.practice, 1);
  assert.equal(publicVillage(state).actors[0].skills[0].level, 'Hobbyist');
  world.skillDefinitions = skillDefinitions;
  world.skillRevision++;
  const retired = publicVillage(state).actors[0];
  assert.match(retired.interests[0].name, /Juggling/);
  assert.equal(retired.skills, undefined);
  assert.equal(a.skillProgress[spec.id].counts.practice, 1);
});

test('controlled rehearsals follow both branches, exercise guest actions and leave the village alone', () => {
  const state = createVillage(26111);
  const before = JSON.stringify(state);
  for (const tree of [...skillDefinitions, carving]) {
    validateDefinition(tree, places(state.map));
    const trials = trialTree(state.map, tree);
    assert.equal(trials.length, tree.nodes.length);
    assert.ok(trials.every(t => t.passed));
    assert.deepEqual(trials.flatMap(t => t.actions), tree.nodes.filter(n => n.activity).map(n => n.activity.label));
  }
  assert.equal(JSON.stringify(state), before);
});

test('the operator schema rejects cycles, unsupported mechanics, impossible activities and unbounded inputs', () => {
  const sites = [{ id: 'green' }];
  for (const patch of [
    d => { d.nodes[0].after = ['master']; }, d => { d.nodes[1].id = 'first'; },
    d => { d.nodes[0].needs.practice = 501; }, d => { d.pastime = 'sing'; },
    d => { d.nodes[2].needs = { missing: 1 }; }, d => { d.nodes[0].needs = {}; },
    d => { d.nodes[3].activity.reach = 500; }, d => { d.nodes[3].activity.place = 'unknown'; },
    d => { d.nodes[3].activity.round = 30; }, d => { d.nodes[3].activity.hours = [19, 9]; },
    d => { d.nodes[3].activity.pose = 'unknown'; }, d => { d.nodes[3].activity.output = 'bread'; },
    d => { d.id = 'constructor'; }, d => { d.legacyCounter = 'pipe'; },
    d => { d.name = '<script>'; }, d => { d.nodes[0].rank = 'Wizard'; },
    d => { d.nodes[0].achievement = { text: 'hi', pride: 'yes', hours: 20, notable: 9 }; },
  ]) {
    const spec = structuredClone(carving);
    patch(spec);
    assert.throws(() => validateDefinition(spec, sites), { status: 400 });
  }
  assert.throws(() => validateCatalog([carving, { ...carving, id: 'other' }]), /practice activity/);
});

const adminUrl = process.env.DALECREST_TEST_ADMIN_URL;
test('PostgreSQL skill drafts, tests, activation, stale versions and whole-tree recovery', { skip: !adminUrl }, async () => {
  const url = new URL(adminUrl), admin = new pg.Client({ connectionString: url.href });
  const database = 'dalecrest_skill_admin_' + randomUUID().replaceAll('-', '');
  await admin.connect();
  let db, created = false;
  try {
    await admin.query('CREATE DATABASE ' + database);
    created = true;
    url.pathname = '/' + database;
    Object.assign(process.env, { DATABASE_URL: url.href, VILLAGE_HAPPENINGS: '1', VILLAGE_INTERESTS: '1' });
    db = await import('./db.mjs');
    await db.initialize();
    const { pool } = db;
    async function run(op, payload = {}, operator = 'anne') {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await runCatalogCommand(client, 'skills-' + op, payload, operator);
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally { client.release(); }
    }
    const get = () => run('config');
    const saved = await readResident(pool, 'agnes');
    saved.interestHistory = { sessions: [{ minute: 400, key: 'whittle' }], introductions: {}, decisions: [] };
    await writeResident(pool, saved);
    const start = await db.snapshot();
    const initial = await get();
    assert.equal(initial.enabled, true);
    assert.deepEqual(initial.definitions, skillDefinitions);
    const rehearsal = await run('test', { expected: 0, id: 'pipe', version: 0 });
    assert.ok(rehearsal.trials.length === 3 && rehearsal.trials.every(t => t.passed));
    assert.equal(rehearsal.token, null);
    assert.equal((await get()).drafts.length, 0);
    const input = { expected: 0, version: 0, definition: carving };
    const first = await run('save', input);
    assert.equal(first.revision, 0);
    assert.equal(first.drafts[0].operator, 'anne');
    await assert.rejects(run('save', input), { status: 409 });
    const draft = { expected: 0, version: first.drafts[0].version, id: carving.id };
    const preview = await run('test', draft);
    assert.ok(preview.token);
    assert.ok(preview.impact.some(p => p.name === saved.name && p.after.includes('Hobbyist')));
    assert.deepEqual((await db.snapshot()).world, start.world);
    assert.deepEqual(await readResident(pool, 'agnes'), saved);
    assert.equal((await get()).definitions.length, 1);
    const publish = { ...draft, token: preview.token, reason: 'Try carving' };
    await assert.rejects(run('publish', { ...publish, token: 'invalid' }), { status: 409 });
    await assert.rejects(run('publish', publish, 'robert'), { status: 409 });
    await assert.rejects(run('publish', { ...publish, reason: '' }), { status: 400 });
    const edit = await run('save', { ...input, version: draft.version });
    await assert.rejects(run('publish', publish), { status: 409 });
    const updated = { ...draft, version: edit.drafts[0].version };
    await assert.rejects(run('publish', { ...publish, ...updated }), { status: 409 });
    const tested = await run('test', updated);
    const person = await readResident(pool, 'agnes');
    person.interestHistory.sessions = [];
    await writeResident(pool, person);
    await assert.rejects(run('publish', { ...publish, ...updated, token: tested.token }), { status: 409 });
    const reset = await readResident(pool, 'agnes');
    reset.interestHistory = saved.interestHistory;
    await writeResident(pool, reset);
    const result = await run('publish', { ...publish, ...updated, token: tested.token });
    assert.equal(result.revision, 1);
    assert.equal(result.drafts.length, 0);
    assert.deepEqual(result.history.map(h => h.revision), [1, 0]);
    assert.equal(result.history[0].reason, publish.reason);
    assert.equal(result.stats.whittle.practising, 1);
    const state = await db.snapshot({ withMap: true });
    assert.equal(state.world.minute, start.world.minute);
    assert.deepEqual(state.world.skillDefinitions[1], carving);
    const shown = publicVillage(state);
    assert.equal(shown.world.skillDefinitions, undefined);
    const profile = shown.actors.find(a => a.id === saved.id).skills;
    assert.equal(profile.find(s => s.name === 'Carving').level, 'Hobbyist');
    const page = await recordPage(pool, { kind: 'residents', id: saved.id }, new URLSearchParams('at=420'));
    assert.deepEqual(page.body.person.skills, profile);
    const a = state.actors.find(p => p.id === saved.id);
    a.skillProgress = { whittle: { counts: { practice: 5, finished: 2 }, minute: 100 } };
    state.world.minute = 2390;
    Object.assign(a.needs, { hunger: 12, fatigue: 12, cold: 0 });
    assert.ok([...availableActions(a, state).values()].some(v => v.skill === 'whittle'));
    await db.initialize();
    assert.deepEqual((await get()).definitions, result.definitions);
    await assert.rejects(run('publish', publish), { status: 409 });
    const revision = await run('save', { expected: 1, version: 0, definition: { ...carving, name: 'Wood carving' } });
    const revised = { expected: 1, version: revision.drafts[0].version, id: carving.id };
    const test = await run('test', revised);
    const active = await run('publish', { ...revised, reason: 'Rename', token: test.token });
    assert.equal(active.definitions[1].name, 'Wood carving');
    const restore = { expected: 2, restore: 0 };
    const rollback = await run('test', restore);
    assert.equal(rollback.changes[0].kind, 'removed');
    const restored = await run('publish', { ...restore, token: rollback.token, reason: 'Back to the piper' });
    assert.equal(restored.revision, 3);
    assert.deepEqual(restored.definitions, initial.definitions);
    assert.equal(restored.history[0].restored, 0);
    assert.deepEqual((await readResident(pool, 'agnes')).interestHistory, saved.interestHistory);
    await assert.rejects(run('save', { ...input, expected: 3, definition: { ...carving, id: 'reused' } }), { status: 409 });
    const again = await run('save', { ...input, expected: 3 });
    assert.equal((await run('discard', { id: 'whittle', version: again.drafts[0].version, expected: 3 })).drafts.length, 0);
  } finally {
    if (db) await db.pool.end();
    if (created) await admin.query('DROP DATABASE ' + database);
    await admin.end();
  }
});
