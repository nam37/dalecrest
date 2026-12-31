import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { readResident, writeResident } from '../resident-store.mjs';
import { keepShelves } from '../engine/storehouse.mjs';
import { mindBaseline } from './mind-baseline.mjs';

const adminUrl = process.env.DALECREST_TEST_ADMIN_URL;
test('7I.0 can stop during both worker calls, resume in the old mode and read the real trace tables', { skip: !adminUrl }, async () => {
  const admin = new pg.Client({ connectionString: adminUrl });
  const name = 'dalecrest_mind_' + randomUUID().replaceAll('-', '');
  let db, created = false;
  await admin.connect();
  try {
    await admin.query('CREATE DATABASE ' + name);
    created = true;
    const url = new URL(adminUrl);
    url.pathname = '/' + name;
    Object.assign(process.env, { DATABASE_URL: url.href, PLANNER_PROVIDER: 'openai', VILLAGE_CLOCK_MODE: 'day-night',
      VILLAGE_HAPPENINGS: '1', VILLAGE_INTERESTS: '1', VILLAGE_PERSONAL_AGENCY: '1', VILLAGE_SEED: '26111',
      VILLAGE_MIND_REBUILD: 'quiet:robin' });
    db = await import('../db.mjs');
    await db.initialize();
    const { pool } = db;
    const world = async () => (await pool.query('SELECT state FROM dalecrest.world')).rows[0].state;
    const load = () => readResident(pool, 'robin');
    const w = await world(), minute = 14400 + 600;
    assert.equal(w.mindRebuild, 'quiet:robin');
    w.minute = minute;
    const a = await load();
    a.action = { phase: 'waiting', kind: 'waiting', label: 'Choosing', target: a.home, remaining: 0, since: minute };
    a.reviewDue = { since: minute - 1, why: 'needs direction' };
    Object.assign(a.needs, { hunger: 10, cold: 5, fatigue: 5, loneliness: 25 });
    keepShelves(a, w, [a]);
    keepShelves(a, w, [a]);
    assert.ok(a.memories.at(-1).routineCount);
    await pool.query('UPDATE dalecrest.world SET state=$1', [w]);
    await writeResident(pool, a);
    await pool.query("UPDATE dalecrest.actors SET state=jsonb_set(state- 'reviewDue','{action}',jsonb_build_object('kind','rest','label','Sleeping','target',state->>'home','phase','working','remaining',600)) WHERE id <> 'robin'");
    const respond = async ticket => {
      const choice = JSON.parse(ticket.body).questions[0].choices[0].value;
      await db.recordReply(ticket.id, { status: 200, requestId: 'offline-test', redacted: false, body: JSON.stringify({
        answers: [{ name: 'next_action', type: 'choice', choice, confidence: 0.95 }], usage: { total_tokens: 350 } }) });
      return db.applyRecordedDecision(ticket.id);
    };
    const ticket = await db.claimAction(30000);
    const before = await load();
    const review = await db.reviewGoalsOnce({ budget: 50000, key: 'fixture', request: async () => {
      // Both outstanding replies belong to the earlier menu.
      process.env.VILLAGE_MIND_REBUILD = '0';
      await db.initialize();
      return { status: 200, text: async () => JSON.stringify({ stop_reason: 'end_turn', usage: { input_tokens: 13, output_tokens: 7 },
        content: [{ type: 'text', text: JSON.stringify({ decisions: [], statement: '' }) }] }) };
    } });
    assert.equal(review.status, 'superseded');
    assert.equal((await respond(ticket)).status, 'superseded');
    assert.deepEqual(await load(), before);
    delete w.mindRebuild;
    assert.deepEqual(await world(), w);
    await pool.query("UPDATE dalecrest.decision_traces SET requested_at=now()-interval '65 seconds' WHERE id=$1", [ticket.id]);
    const fresh = await db.claimAction(30000);
    assert.equal((await respond(fresh)).status, 'applied');
    assert.equal(await db.applyRecordedDecision(fresh.id), undefined);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM dalecrest.activity_log WHERE trace_id=$1', [fresh.id])).rows[0].n, 1);

    // Advance only the timestamp on this disposable copy. Missing welfare
    // must remain visible, even with real action and review token records.
    await pool.query("UPDATE dalecrest.world SET state=jsonb_set(state,'{minute}',to_jsonb(11*1440))");
    const sql = readFileSync(new URL('mind-baseline.sql', import.meta.url), 'utf8')
      .replaceAll(":'first_day'", '10').replaceAll(":'span'", '1');
    const results = await pool.query(sql);
    const rows = results.find(result => result.command === 'SELECT').rows.map(row => Object.values(row)[0]);
    const report = mindBaseline(rows);
    assert.equal(report.total.choices.fresh, 1);
    assert.equal(report.total.cost.actions.tokens, 700);
    assert.equal(report.people.robin.cost.reviews.tokens, 20);
    assert.equal(report.total.welfare.missedBreakfasts, null);
    assert.ok(report.issues.includes('Incomplete welfare history'));
    assert.ok(!JSON.stringify(rows).includes('needs direction'));
    assert.ok(!JSON.stringify(rows).includes('counted the shelves'));
  } finally {
    if (db) await db.pool.end();
    if (created) await admin.query('DROP DATABASE ' + name);
    await admin.end();
  }
});
