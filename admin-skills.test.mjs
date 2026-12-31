import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { runCatalogCommand } from './admin-catalog.mjs';
import { validateDefinition, validateCatalog, places } from './admin-skill-rules.mjs';
import { trialTree } from './admin-skill-trials.mjs';
import { skillDefinitions } from './engine/skill-catalog.mjs';
import { skillLibrary } from './skill-library.mjs';
import { progress, recordSkill } from './engine/skills.mjs';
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

test('the library extends the piper, with solo mastery and optional shared practice', () => {
  const { map, world } = createVillage(26111);
  const trees = skillLibrary.map(l => l.definition);
  const all = [...skillDefinitions, ...trees];
  validateCatalog(all);
  assert.ok(trees.length >= 20 && trees.filter(t => t.practice).length >= 7);
  for (const tree of trees) {
    validateDefinition(tree, places(map), world);
    const actor = {};
    for (let i = 1; i <= 25; i++) recordSkill(actor, tree, i, 'practice', i % 4 === 0);
    const { earned, level } = progress(actor, tree);
    assert.equal(level, 'Mastered', tree.id);
    assert.ok(!earned.has('shared'));
    assert.ok(trialTree(map, tree, all).every(t => t.passed), tree.id);
  }
  const carving = trees.find(t => t.id === 'whittle');
  const actor = {};
  for (let i = 1; i <= 18; i++) recordSkill(actor, carving, i, 'practice');
  assert.equal(progress(actor, carving).level, 'Hobbyist');
  recordSkill(actor, carving, 19, 'practice', true);
  assert.equal(progress(actor, carving).level, 'Skilled');
  recordSkill(actor, carving, 20, 'hand');
  recordSkill(actor, carving, 20, 'hand');
  assert.ok(!progress(actor, carving).earned.has('shared'));
  recordSkill(actor, carving, 21, 'hand');
  assert.ok(progress(actor, carving).earned.has('shared'));
});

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

const workshop = structuredClone(carving);
workshop.nodes[0].benefit = { kind: 'tool', name: 'Drying rack', place: 'green', inputs: { wood: 1, willow: 1 }, uses: 4, minutes: 30 };
workshop.nodes[1].benefit = { kind: 'building', name: 'Drying shed', wood: 5, shifts: 4 };
workshop.nodes[2].benefit = { kind: 'recipe', name: 'Dried peas', place: 'hall', inputs: { peas: 2 }, minutes: 40,
  quantity: 2, output: 'preserved', tool: 'whittle/first', building: 'whittle/spoon' };
const seasonal = structuredClone(workshop);
test('catalog foods are validated and rehearsed in the publishing village only', () => {
  const state = createVillage(26111), tree = structuredClone(workshop);
  const id = 'custom-turnips';
  state.world.customCommodities = { [id]:{id,name:'Turnips',active:true,capacity:32,freshMinutes:60*1440} };
  Object.assign(tree.nodes[2].benefit,{inputs:{[id]:2}, policy:{keep:1,surplus:6}});
  assert.throws(() => validateDefinition(tree,places(state.map)),{status:400});
  validateDefinition(tree,places(state.map),state.world);
  assert.ok(trialTree(state.map,tree,[tree],state.world.customCommodities).every(t => t.passed));
  state.world.customCommodities[id].active = false;
  assert.throws(() => validateDefinition(tree,places(state.map),state.world),{status:400});
});
Object.assign(seasonal.nodes[2].benefit, {
  fair: true, upgrade: { minutes: 20, batches: 4 },
  policy: { keep: 2, expiresHours: 6, lowWood: 0, surplus: 12, months: [9, 10] },
});

test('policy trials prepare eligible food and check ordinary and upgraded shifts within supply limits', () => {
  const state = createVillage(26111);
  const before = JSON.stringify(state);
  for (const policy of [seasonal.nodes[2].benefit.policy, { keep: 0, expiresHours: 1 },
    { keep: 7, lowWood: 0 }, { keep: 2, surplus: 12, months: [1] }]) {
    const tree = structuredClone(seasonal);
    Object.assign(tree.nodes[2].benefit, { policy, minutes: 60, inputs: { peas: 2, fish: 3 } });
    validateDefinition(tree, places(state.map));
    validateCatalog([tree]);
    assert.ok(trialTree(state.map, tree).every(t => t.passed), JSON.stringify(policy));
  }
  assert.equal(JSON.stringify(state), before);
});

test('shelf reservations require preserved food, a whole batch and distinct calendar months', () => {
  const sites = [{ id: 'green' }, { id: 'hall' }];
  const valid = { portions: 2, months: [8, 9, 10] };
  for (const [index, patch] of [
    [0, { reservation: valid }], [1, { reservation: valid }], [2, { output: 'cooked', reservation: valid }],
    ...[null, {}, { crop: 'fish', minutes: 120, portions: 2 }, { crop: 'apples', minutes: 120, portions: 2 },
      ...[[0, 4], [361, 4], [60, 1], [60, 17], [60, 2.5]].map(([minutes, portions]) => ({ crop: 'peas', minutes, portions })),
    ].map(hold => [2, { reservation: { ...valid, hold } }]),
    ...[null, {}, { ...valid, extra: true },
      ...[undefined, 0, 1, 2.5, '2', 21].map(portions => ({ ...valid, portions })),
      ...[undefined, [], [0], [13], [1, 1], ['1'], [1.5], 1].map(months => ({ ...valid, months })),
    ].map(reservation => [2, { reservation }]),
  ]) {
    const tree = structuredClone(workshop);
    Object.assign(tree.nodes[index].benefit, patch);
    assert.throws(() => validateDefinition(tree, sites), { status: 400 }, JSON.stringify(patch));
  }
});

test('monthly reservations across trees limit upgraded batches and leave their own recipe room', () => {
  const { map } = createVillage(26111);
  const tree = structuredClone(seasonal), recipe = tree.nodes[2].benefit;
  delete recipe.tool;
  recipe.policy = { keep: 0, surplus: 12, months: [9] };
  recipe.reservation = { portions: 2, months: [8, 9, 10], hold: { crop: 'peas', portions: 4, minutes: 240 } };
  const other = { id: 'stitch', name: 'Drying fruit', pastime: 'stitch', nodes: [
    { id: 'fruit', name: 'Fruit', needs: { practice: 1 }, benefit: {
      kind: 'recipe', name: 'Dried apples', place: 'hall', inputs: { apples: 1 }, minutes: 20,
      quantity: 1, output: 'preserved', reservation: { portions: 18, months: [9, 12] },
    } },
  ] };
  const definitions = [tree, other];
  for (const spec of definitions) validateDefinition(spec, places(map));
  validateCatalog(definitions);
  const passes = () => trialTree(map, tree, definitions).every(t => t.passed);
  assert.ok(passes());
  const shelves = other.nodes[0].benefit.reservation;
  shelves.portions = 20;
  assert.throws(() => validateCatalog(definitions), /month 9/);
  recipe.reservation.months = [10];
  validateCatalog(definitions);
  assert.equal(passes(), false);
  recipe.policy.months.push(10);
  assert.ok(passes());
  recipe.policy = { keep: 0, surplus: 12, months: [9], lowWood: 0 };
  assert.ok(passes(), 'low wood can trigger preservation outside the surplus season');
});

test('recipe policies and workshop upgrades reject unsupported, malformed or impossible settings', () => {
  const sites = [{ id: 'green' }, { id: 'hall' }];
  for (const patch of [
    ...[null, {}, { keep: 1 }, { lowWood: 0 }, { keep: -1, lowWood: 0 }, { keep: 8, lowWood: 0 },
      { keep: 1, lowWood: 33 }, { keep: 1, lowWood: false }, { keep: 0, expiresHours: 0 },
      { keep: 1, expiresHours: 73 }, { keep: 0, surplus: 0 }, { keep: 0, surplus: 17 },
      { keep: 0, lowWood: 2, months: [8] }, { keep: 0, lowWood: 0, extra: true },
      ...[[], [0], [13], [1, 1], ['1'], 1].map(months => ({ keep: 0, surplus: 1, months })),
    ].map(policy => ({ policy })),
    { policy: { keep: 7, lowWood: 1 }, inputs: { peas: 1, fish: 6 } },
    { fair: 1 }, { building: undefined }, { upgrade: null }, { upgrade: { minutes: 5 } },
    ...[[4, 1], [41, 1], [10, 0], [10, 5], [10, 1.5]].map(([minutes, batches]) => ({ upgrade: { minutes, batches } })),
  ]) {
    const tree = structuredClone(seasonal);
    Object.assign(tree.nodes[2].benefit, patch);
    assert.throws(() => validateDefinition(tree, sites), { status: 400 }, JSON.stringify(patch));
  }
});

test('rehearsing a tool, motion and recipe checks real actions without changing village stores or sites', () => {
  const state = createVillage(26111);
  const before = JSON.stringify(state);
  validateDefinition(workshop, places(state.map));
  validateCatalog([workshop]);
  const results = trialTree(state.map, workshop);
  assert.ok(results.every(t => t.passed));
  assert.deepEqual(results.slice(0, 3).flatMap(t => t.actions), ['Make Drying rack', 'Propose Drying shed', 'Prepare Dried peas']);
  assert.equal(JSON.stringify(state), before);
});

test('benefit rules reject free goods, impossible costs and broken dependencies across trees', () => {
  for (const [index, patch] of [
    [0, { uses: 0 }], [0, { inputs: { willow: 3 } }], [0, { inputs: {} }], [0, { inputs: { peas: 2 } }],
    [0, { place: 'nowhere' }], [0, { name: '<script>' }], [0, { command: 'run' }], [1, { shifts: 1 }],
    [1, { wood: 0 }], [2, { inputs: { preserved: 1 } }], [2, { inputs: { fish: -1 } }], [2, { minutes: 0 }],
    [2, { quantity: 3 }], [2, { output: 'bread' }], [2, { tool: 'whittle/spoon' }], [2, { building: 'missing/place' }],
  ]) {
    const tree = structuredClone(workshop);
    Object.assign(tree.nodes[index].benefit, patch);
    assert.throws(() => {
      validateDefinition(tree, [{ id: 'green' }, { id: 'hall' }]);
      validateCatalog([tree]);
    }, { status: 400 });
  }
  const maker = { ...workshop, nodes: workshop.nodes.slice(0, 2) };
  const cook = { id: 'cook', name: 'Cook', pastime: 'stitch', nodes: [{ ...workshop.nodes[2], after: [] }] };
  validateCatalog([maker, cook]);
  assert.throws(() => validateCatalog([carving, cook]), /requires a published tool/);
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
    assert.equal(initial.benefits.materials.find(m => m.id === 'willow').capacity, 2);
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
    const revision = await run('save', { expected: 1, version: 0, definition: { ...seasonal, name: 'Wood carving' } });
    const revised = { expected: 1, version: revision.drafts[0].version, id: carving.id };
    const test = await run('test', revised);
    assert.ok(test.trials.every(t => t.passed));
    assert.ok(test.impact.some(row => row.after.includes('Drying rack')));
    const active = await run('publish', { ...revised, reason: 'Rename', token: test.token });
    assert.equal(active.definitions[1].name, 'Wood carving');
    const live = await db.snapshot({ withMap: true });
    assert.deepEqual(live.world.skillDefinitions[1].nodes, seasonal.nodes);
    assert.equal(live.world.skillTools, undefined);
    assert.deepEqual(live.world.supplies, start.world.supplies);
    assert.ok(publicVillage(live).actors.find(p => p.id === saved.id).skills.some(s => s.unlocked.includes('Make Drying rack')));
    const restore = { expected: 2, restore: 0 };
    const rollback = await run('test', restore);
    assert.equal(rollback.changes[0].kind, 'removed');
    const busy = await readResident(pool, saved.id);
    const original = busy.action;
    busy.action = { kind: 'skillWork', skill: 'whittle', node: 'first', phase: 'working', remaining: 3 };
    await writeResident(pool, busy);
    await assert.rejects(run('publish', { ...restore, token: rollback.token, reason: 'While busy' }), { status: 409 });
    busy.action = original;
    await writeResident(pool, busy);
    const restored = await run('publish', { ...restore, token: rollback.token, reason: 'Back to the piper' });
    assert.equal(restored.revision, 3);
    assert.deepEqual(restored.definitions, initial.definitions);
    assert.equal(restored.history[0].restored, 0);
    assert.deepEqual((await readResident(pool, 'agnes')).interestHistory, saved.interestHistory);
    await assert.rejects(run('save', { ...input, expected: 3, definition: { ...carving, id: 'reused' } }), { status: 409 });
    const again = await run('save', { ...input, expected: 3 });
    assert.equal(again.library.find(item => item.definition.id === 'whittle').status, 'draft');
    await assert.rejects(run('test', { expected: 3, library: ['whittle', 'stitch'] }), { status: 409 });
    assert.equal((await run('discard', { id: 'whittle', version: again.drafts[0].version, expected: 3 })).drafts.length, 0);

    const recent = await readResident(pool, 'agnes');
    recent.interestHistory.sessions = Array.from({ length: 6 }, (_, i) => ({
      key: 'stitch', minute: 390 + i, ...(i === 4 && { finished: 'a purse' }),
    }));
    await writeResident(pool, recent);
    const library = initial.library.map(l => l.definition.id);
    const batch = { expected: 3, library };
    for (const invalid of [[], ['bad'], ['stitch','stitch'], null, 'stitch']) {
      await assert.rejects(run('test', { ...batch, library: invalid }), { status: 400 });
    }
    await assert.rejects(run('test', { ...batch, ...draft, expected: 3 }), { status: 400 });
    const rehearsalAll = await run('test', batch);
    assert.ok(rehearsalAll.token && rehearsalAll.trials.every(t => t.passed));
    assert.ok(rehearsalAll.impact.some(i => i.name === saved.name && i.after.includes('6 sessions · 1 finished')));
    assert.deepEqual(await readResident(pool, 'agnes'), recent);
    const add = { ...batch, token: rehearsalAll.token, reason: 'Make room for leisure' };
    await assert.rejects(run('publish', { ...add, library: ['stitch'] }), { status: 409 });
    const applied = await run('publish', add);
    assert.equal(applied.revision, 4);
    assert.equal(applied.definitions.length, initial.definitions.length + library.length);
    assert.ok(applied.library.every(item => item.status === 'published'));
    assert.equal(applied.stats.stitch.skilled, 1);
    assert.deepEqual(applied.stats.stitch.residents[0], { name: saved.name, level: 'Skilled', sessions: 6, finished: 1,
      next: 'Hide the ends of a seam (9 practice sessions, 2 finished pieces to go)' });
    assert.deepEqual((await db.snapshot()).world.supplies, start.world.supplies);
    await assert.rejects(run('test', { ...batch, expected: 4 }), { status: 409 });
    const experienced = await readResident(pool, 'agnes');
    assert.deepEqual(experienced.skillProgress.stitch, { counts: { practice: 6, finished: 1 }, minute: 395 });
    assert.deepEqual(experienced.skillProgress.whittle, recent.skillProgress.whittle);
    experienced.interestHistory.sessions = [];
    await writeResident(pool, experienced);
    const reversion = { expected: 4, restore: 0 };
    const back = await run('test', reversion);
    const undone = await run('publish', { ...reversion, token: back.token, reason: 'One-step rollback' });
    assert.deepEqual(undone.definitions, initial.definitions);
    assert.ok(undone.library.every(l => l.status === 'available'));
    const retry = { expected: 5, library: ['stitch'] };
    const checked = await run('test', retry);
    const readded = await run('publish', { ...retry, token: checked.token, reason: 'One tree' });
    assert.equal(readded.stats.stitch.skilled, 1);
    assert.deepEqual((await readResident(pool, 'agnes')).skillProgress, experienced.skillProgress);
  } finally {
    if (db) await db.pool.end();
    if (created) await admin.query('DROP DATABASE ' + database);
    await admin.end();
  }
});
