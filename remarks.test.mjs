import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';
import { createVillage } from './sim.mjs';
import { book, told } from './engine/happenings.mjs';
import { readRemark, remarkBody, remarkBudget, screenRemark } from './remarks.mjs';

test('the pilot remark allowance applies only in pilot mode', () => {
  const env = { VILLAGE_HAPPENINGS: 'pilot', PILOT_REMARK_TOKENS_PER_HOUR: '2000' };
  assert.equal(remarkBudget(env), 2000);
  for (const mode of ['1', '0', '']) assert.equal(remarkBudget({ ...env, VILLAGE_HAPPENINGS: mode }), 0);
  env.REMARK_TOKENS_PER_HOUR = '4000';
  assert.equal(remarkBudget({ ...env, VILLAGE_HAPPENINGS: '1' }), 4000);
  assert.equal(remarkBudget({ ...env, PILOT_REMARK_TOKENS_PER_HOUR: '' }), 4000);
  for (const value of ['0', '-1', '2.5', 'invalid']) assert.equal(remarkBudget({ ...env, PILOT_REMARK_TOKENS_PER_HOUR: value }), 0);
});

const response = (remark, stop = 'end_turn') => JSON.stringify({ stop_reason: stop, usage: { input_tokens: 400, output_tokens: 40 }, content: [{ type: 'text', text: JSON.stringify({ remark }) }] });

test('only what is notable is put to a resident, and not twice in an afternoon', () => {
  const state = createVillage(undefined, { happenings: true }), [a, b] = state.actors, emitted = [];
  const emit = (type, text) => emitted.push(text);
  told(state, emit, { text: a.name + ' and ' + b.name + ' exchanged news.', ids: [a.id, b.id], kind: 'news', notable: 2 });
  assert.equal(book(state.world).say, undefined, 'small talk is not worth a remark');
  told(state, emit, { text: a.name + ' and ' + b.name + ' quarrelled over a hedge.', ids: [a.id, b.id], kind: 'quarrel', notable: 5, thread: 4 });
  told(state, emit, { text: a.name + ' found a silver penny.', ids: [a.id], kind: 'find', notable: 5 });
  told(state, emit, { text: a.name + ' and ' + b.name + ' made it up.', ids: [a.id, b.id], kind: 'peace', notable: 5 });
  const jobs = book(state.world).say;
  assert.deepEqual(jobs.map(j => [j.actorId, j.kind]), [[a.id, 'quarrel'], [b.id, 'peace']], 'the second falls to the other party, the third to nobody');
  assert.equal(jobs[0].thread, 4);
  for (let i = 0; i < 30; i++) told(state, emit, { text: 'Something else.', ids: [state.actors[i % state.actors.length].id], kind: 'find', notable: 6 });
  assert.ok(book(state.world).say.length <= 12 && book(state.world).saidToday === Math.min(10, state.actors.length), 'one each this afternoon, ten in a day at most, and the list stays short');
  const sent = JSON.parse(remarkBody(a, jobs[0], 'claude-haiku-5-5'));
  assert.deepEqual(Object.keys(JSON.parse(sent.messages[0].content)), ['speaker', 'role', 'traits', 'happened']);
});

test('a remark is screened before it is anybody’s words', () => {
  assert.equal(screenRemark('Well, the thatch was never going to outlast the winter anyway. Pass the buckets.', 'Rohese Hollis'), 'Well, the thatch was never going to outlast the winter anyway. Pass the buckets.');
  assert.equal(screenRemark('“He was meant to be home before dark”', 'Maud Barrow'), 'He was meant to be home before dark.');
  assert.equal(screenRemark('I, Maud Barrow, will count every loaf.', 'Maud Barrow'), null, 'nobody speaks their own name');
  assert.equal(screenRemark('See https://example.com for the rest.', 'Maud Barrow'), null);
  assert.equal(screenRemark('One. Two. Three. Four.', 'Maud Barrow'), null);
  assert.equal(screenRemark('x'.repeat(181), 'Maud Barrow'), null);
  assert.equal(readRemark({ status: 200, body: response('I will not have it said I backed down.') }, 'Hugh Fen').remark, 'I will not have it said I backed down.');
  assert.equal(readRemark({ status: 200, body: response('Fine.', 'max_tokens') }, 'Hugh Fen').status, 'invalid');
  assert.equal(readRemark({ status: 200, body: response('', 'refusal') }, 'Hugh Fen').status, 'refused');
  assert.equal(readRemark({ status: 529, body: '' }, 'Hugh Fen').status, 'http_error');
  assert.equal(readRemark(null, 'Hugh Fen').status, 'transport_error');
});

const adminUrl = process.env.DALECREST_TEST_ADMIN_URL;

test('remarks can name people and places from this event and its earlier turns', () => {
  const speaker = 'Maud Barrow';
  const job = { text: 'Maud Barrow lost a hen on the green.', before: ['Hugh Fen found it under the Hall steps.'] };
  const read = words => readRemark({ status: 200, body: response(words) }, speaker, job);
  assert.equal(read('I have Hugh’s sharp eyes to thank.').status, 'applied');
  assert.equal(read("Under the Hall steps! I’ll thank God it was found.").status, 'applied');
  assert.equal(read('Never again. Hens are more trouble than they lay.').status, 'applied');
  assert.equal(read('I will ask Agnes to mind it.').status, 'invalid');
  assert.equal(read('I shall go to York before I keep hens again.').status, 'invalid');
  assert.equal(read('I ought to thank Éloise.').status, 'invalid');
});

test('PostgreSQL runs a lively village on the clock and records a resident’s remark once', { skip: !adminUrl }, async () => {
  const admin = new pg.Client({ connectionString: adminUrl });
  const name = 'dalecrest_remark_' + randomUUID().replaceAll('-', '');
  let db, created = false;
  await admin.connect();
  try {
    await admin.query('CREATE DATABASE ' + name);
    created = true;
    const url = new URL(adminUrl);
    url.pathname = '/' + name;
    process.env.DATABASE_URL = url.href;
    delete process.env.PLANNER_PROVIDER;
    process.env.VILLAGE_HAPPENINGS = '1';
    process.env.REMARK_TOKENS_PER_HOUR = '12000';
    db = await import('./db.mjs');
    await db.initialize();
    const { pool } = db;
    const tickNow = async () => { await pool.query('UPDATE dalecrest.world SET next_tick=now()'); await db.advance(); };
    const stored = async () => (await pool.query('SELECT state FROM dalecrest.world WHERE id=1')).rows[0].state;
    assert.equal((await stored()).happenings, true);

    // A morning on the clock with residents choosing by local rules: matters open, feelings are kept, nothing breaks a tick.
    const before = (await stored()).minute;
    for (let i = 0; i < 200; i++) await tickNow();
    let world = await stored();
    assert.ok(world.minute >= before + 200);
    assert.ok(world.haps.next > 1, 'the day had its incidents');
    const { rows: [{ n }] } = await pool.query("SELECT count(*)::int AS n FROM dalecrest.events WHERE outcome->>'happening' IS NOT NULL");
    assert.ok(n > 0, 'happenings reach the chronicle');
    const village = await db.snapshot();
    assert.ok(village.actors.every(actor => Number.isFinite(actor.needs.tedium)));

    // Something notable happens to a resident, and the next tick hands it to the voice worker.
    await pool.query("UPDATE dalecrest.remarks SET status='stale' WHERE status='queued'");
    const speaker = village.actors[0];
    const job = { id: world.minute + '-test', actorId: speaker.id, lifetime: speaker.arrived ?? 0, minute: world.minute, text: 'A spark from the chimney set the thatch of ' + speaker.name + '’s cottage alight.', kind: 'fire', thread: 7 };
    world.haps.say = [job];
    await pool.query('UPDATE dalecrest.world SET state=$1 WHERE id=1', [world]);
    await tickNow();
    world = await stored();
    assert.equal(world.haps.say.filter(j => j.id === job.id).length, 0, 'the engine’s list is emptied once the table holds the job');
    assert.equal((await pool.query('SELECT status FROM dalecrest.remarks WHERE id=$1', [job.id])).rows[0].status, 'queued');

    const words = 'Well, the thatch was never going to outlast the winter anyway. Pass the buckets.';
    const entered = Promise.withResolvers(), release = Promise.withResolvers();
    const voicing = db.voiceRemarkOnce({ key: 'test-key', request: async (_url, options) => {
      entered.resolve(JSON.parse(options.body));
      await release.promise;
      return new Response(response(words));
    } });
    try {
      const sent = await Promise.race([entered.promise, voicing.then(() => assert.fail('No remark was requested'))]);
      assert.equal(JSON.parse(sent.messages[0].content).speaker, speaker.name);
      assert.ok(!JSON.stringify(sent).includes('test-key'));
      const minute = (await stored()).minute;
      await tickNow();
      assert.ok((await stored()).minute > minute, 'the clock does not wait for the model');
    } finally { release.resolve(); }
    assert.equal(await voicing, 'applied');
    const { rows } = await pool.query("SELECT kind, actor_ids, description, outcome, salience FROM dalecrest.events WHERE outcome->'remark'->>'id'=$1", [job.id]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].kind, 'intention');
    assert.deepEqual(rows[0].actor_ids, [speaker.id]);
    assert.equal(rows[0].description, speaker.name + ': “' + words + '”');
    assert.equal(rows[0].outcome.remark.thread, 7);
    await db.initialize();
    assert.equal(await db.voiceRemarkOnce({ key: 'test-key', request: () => assert.fail('The remark was asked for twice') }), undefined);

    // A reply that is not a remark is recorded as such and says nothing in the chronicle.
    world = await stored();
    world.haps.say = [{ ...job, id: world.minute + '-bad', minute: world.minute }];
    await pool.query('UPDATE dalecrest.world SET state=$1 WHERE id=1', [world]);
    await tickNow();
    assert.equal(await db.voiceRemarkOnce({ key: 'test-key', request: async () => new Response(response('I heard the news from Wat Tyler.')) }), 'invalid');
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM dalecrest.events WHERE kind='intention'")).rows[0].n, 1);

    // With the switch off the village goes on as it was, and nobody is asked for a remark.
    process.env.VILLAGE_HAPPENINGS = '0';
    await db.initialize();
    assert.equal((await stored()).happenings, undefined);
    world = await stored();
    world.haps = { next: 1, matters: {}, say: [] };
    world.haps.say = [{ ...job, id: world.minute + '-off', minute: world.minute }];
    await pool.query('UPDATE dalecrest.world SET state=$1 WHERE id=1', [world]);
    for (let i = 0; i < 30; i++) await tickNow();
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM dalecrest.remarks WHERE id LIKE '%-off'")).rows[0].n, 0);
    assert.equal(await db.voiceRemarkOnce({ key: 'test-key', request: () => assert.fail('Asked with happenings off') }), undefined);
  } finally {
    await db?.pool.end();
    if (created) await admin.query('DROP DATABASE IF EXISTS ' + name + ' WITH (FORCE)');
    await admin.end();
  }
});
