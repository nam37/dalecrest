import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { personalArchive, writeObservations } from './knowledge.mjs';
import { readResident, writeResident } from './resident-store.mjs';
import { remember } from './engine/memory.mjs';
import { notePlace, pursuitKey } from './engine/pursuits.mjs';
import { recordPage } from './record-pages.mjs';

const adminUrl = process.env.DALECREST_TEST_ADMIN_URL;

test('Personal Agency survives the real review, token limits, action trace, resident page, restart and rollback', { skip: !adminUrl }, async () => {
  const admin = new pg.Client({ connectionString: adminUrl });
  const name = 'dalecrest_agency_' + randomUUID().replaceAll('-', '');
  let db, created = false;
  await admin.connect();
  try {
    await admin.query('CREATE DATABASE ' + name);
    created = true;
    const url = new URL(adminUrl);
    url.pathname = '/' + name;
    Object.assign(process.env, { DATABASE_URL: url.href, PLANNER_PROVIDER: 'openai', VILLAGE_SECONDS_PER_MINUTE: '30',
      VILLAGE_HAPPENINGS: '1', VILLAGE_INTERESTS: '1', VILLAGE_PERSONAL_AGENCY: '1', VILLAGE_SEED: '26111' });
    db = await import('./db.mjs');
    await db.initialize();
    const { pool } = db;
    const world = async () => (await pool.query('SELECT state FROM dalecrest.world')).rows[0].state;
    const load = () => readResident(pool, 'robin');
    const w = await world(), minute = 14400 + 600;
    assert.equal(w.personalAgency, 'full');
    w.minute = minute;
    await pool.query('UPDATE dalecrest.world SET state=$1', [w]);
    const a = await load(), other = await readResident(pool, 'mabel');
    const { rows: [{ state: map }] } = await pool.query('SELECT state FROM dalecrest.map');
    const [x, y] = map.places.find(p => p.id === a.home).at;
    a.position = { x, y };
    a.action = { kind: 'pastime', target: 'wood', phase: 'working', pastime: 'ramble', remaining: 0 };
    remember(a, minute, 'Robin found a sheltered spot among the trees.', [a.id], 'social', { happening: 'pastime' });
    notePlace(a, w, 'wood');
    const sourceKey = a.agency.places.wood.key;
    remember(other, minute, 'Mabel has her own memory.', [other.id], 'social', { happening: 'gift' });
    remember(a, minute + 1, 'Something that has not happened yet.', [a.id], 'social', { happening: 'gift' });
    await writeObservations(pool, [other, a]);
    assert.deepEqual((await personalArchive(pool, a, minute)).map(m => m.text), ['Robin found a sheltered spot among the trees.']);
    a.memories = [];
    a.action = { phase: 'waiting', kind: 'waiting', label: 'Choosing', target: a.home, remaining: 0,
      since: minute, previous: { kind: 'pastime', target: 'wood', label: 'Walking out' } };
    a.reviewDue = { since: minute - 1, why: 'needs direction' };
    Object.assign(a.needs, { hunger: 10, cold: 5, fatigue: 5, loneliness: 25 });
    await writeResident(pool, a);
    await pool.query("UPDATE dalecrest.actors SET state=jsonb_set(state- 'reviewDue','{action}',jsonb_build_object('kind','rest','label','Sleeping','target',state->>'home','phase','working','remaining',600)) WHERE id <> 'robin'");
    const privateWords = 'I want to think of my brother while I listen.';
    let calls = 0;
    const request = async (_, init) => {
      calls++;
      const sent = JSON.parse(init.body), data = JSON.parse(sent.messages[0].content);
      assert.equal(data.personalTime.options.find(o => o.id === 'follow-wood').source.key, sourceKey);
      assert.ok(sent.output_config.format.schema.properties.pursuit.enum.includes('keep'));
      const review = { decisions: [], statement: '', pursuit: 'follow-wood', purpose: privateWords };
      return { status: 200, text: async () => JSON.stringify({ stop_reason: 'end_turn',
        usage: { input_tokens: 100, output_tokens: 50 }, content: [{ type: 'text', text: JSON.stringify(review) }] }) };
    };
    assert.equal((await db.reviewGoalsOnce({ budget: 1, key: 'fixture-key', request })).budgetLimited, true);
    assert.equal(calls, 0);
    assert.equal((await db.reviewGoalsOnce({ budget: 50000, key: 'fixture-key', request })).status, 'applied');
    assert.equal(calls, 1);
    const reviewed = await load(), p = reviewed.agency.pursuit;
    assert.equal(p.purpose, privateWords);
    assert.ok(p.stored);
    const { rows: versions } = await pool.query("SELECT status,basis FROM dalecrest.goal_versions WHERE focus='personal'");
    assert.deepEqual(versions, [{ status: 'active', basis: [sourceKey] }]);
    assert.equal((await db.claimAction(1)).budgetLimited, true);
    assert.equal((await load()).agency.outlookDay, undefined);
    const ticket = await db.claimAction(30000);
    assert.equal((await load()).agency.outlookDay, Math.floor((minute - 360) / 1440));
    const body = JSON.parse(ticket.body);
    assert.equal(body.input[0].content[0].data.personalPlan.intention, privateWords);
    const choice = body.questions[0].choices.find(o => o.value.startsWith('pastime:explore:wood:')).value;
    await db.recordReply(ticket.id, { status: 200, requestId: 'test-walk', redacted: false, body: JSON.stringify({
      answers: [{ name: 'next_action', type: 'choice', choice, confidence: 0.95 }], usage: { total_tokens: 350 } }) });
    assert.equal((await db.applyRecordedDecision(ticket.id)).status, 'applied');
    assert.equal(await db.applyRecordedDecision(ticket.id), undefined);
    const { rows: [trace] } = await pool.query('SELECT goal_keys,observation_keys,menu_audit FROM dalecrest.decision_traces WHERE id=$1', [ticket.id]);
    assert.ok(trace.goal_keys.includes(pursuitKey(reviewed, p)));
    assert.ok(trace.observation_keys.includes(sourceKey));
    assert.equal(trace.menu_audit.pursuit.follow, true);
    assert.equal(trace.menu_audit.outlookDay, Math.floor((minute - 360) / 1440));
    assert.equal(trace.menu_audit.ownTime.offered, true);
    const { rows: logs } = await pool.query('SELECT action FROM dalecrest.activity_log WHERE trace_id=$1', [ticket.id]);
    assert.equal(logs.length, 1);
    assert.equal(logs[0].action.ownTime.purpose, 'follow');
    const page = () => recordPage(pool, { kind: 'residents', id: 'robin' }, new URLSearchParams());
    const display = await page();
    assert.equal(display.status, 200);
    assert.equal(display.body.person.pursuit.purpose, p.text);
    assert.ok(!JSON.stringify(display).includes(privateWords));
    process.env.VILLAGE_PERSONAL_AGENCY = '0';
    await db.initialize();
    assert.equal((await world()).personalAgency, undefined);
    assert.equal((await page()).body.person.pursuit, undefined);
    assert.equal((await load()).agency.pursuit.purpose, privateWords);
    process.env.VILLAGE_PERSONAL_AGENCY = '1';
    await db.initialize();
    assert.deepEqual((await load()).agency.pursuit, p);
    assert.equal((await page()).body.person.pursuit.purpose, p.text);
    // Run the saved choice through real clock ticks. The new sighting is
    // evidence for a future choice. It cannot explain the walk just taken.
    process.env.VILLAGE_CLOCK_MODE = 'fixed';
    process.env.VILLAGE_SECONDS_PER_MINUTE = '0.05';
    for (let i = 0; i < 3 && !(await load()).agency.pursuit.visits; i++) {
      await pool.query('UPDATE dalecrest.world SET next_tick=now()');
      await db.advance();
    }
    const completed = (await load()).agency.pursuit;
    assert.equal(completed.visits, 1);
    assert.notEqual(completed.last.key, sourceKey);
    const { rows: chain } = await pool.query(`SELECT observation, choice, outcome, witnessed_by
      FROM dalecrest.goal_chain WHERE trace_id=$1 AND goal_id=$2`, [ticket.id, p.id]);
    assert.deepEqual(chain, [{ observation: p.origin.text, choice, outcome: completed.last.text, witnessed_by: a.id }]);
    assert.equal((await page()).body.person.pursuit.visits, 1);
  } finally {
    if (db) await db.pool.end();
    if (created) await admin.query('DROP DATABASE ' + name);
    await admin.end();
  }
});
