import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { readResident, writeResident } from './resident-store.mjs';
import { reviewSheets } from './character-sheets.mjs';
import { residentData } from './village-feed.mjs';
import { recordPage } from './record-pages.mjs';

const adminUrl = process.env.DALECREST_TEST_ADMIN_URL;

test('a real review, action, clock, restart and new recipient retain the same piece and one offer', { skip: !adminUrl }, async () => {
  const admin = new pg.Client({ connectionString: adminUrl });
  const name = 'dalecrest_craft_' + randomUUID().replaceAll('-', '');
  let db, created = false;
  await admin.connect();
  try {
    await admin.query('CREATE DATABASE ' + name);
    created = true;
    const url = new URL(adminUrl);
    url.pathname = '/' + name;
    Object.assign(process.env, { DATABASE_URL: url.href, PLANNER_PROVIDER: 'openai', VILLAGE_CLOCK_MODE: 'fixed',
      VILLAGE_SECONDS_PER_MINUTE: '1', VILLAGE_HAPPENINGS: '1', VILLAGE_INTERESTS: '1', VILLAGE_PERSONAL_AGENCY: '1',
      VILLAGE_SEED: '26111', VILLAGE_MIND_REBUILD: 'projects' });
    db = await import('./db.mjs');
    await db.initialize();
    const { pool } = db;
    const state = async () => (await pool.query('SELECT state FROM dalecrest.world')).rows[0].state;
    const get = () => readResident(pool, 'agnes');
    const w = await state();
    assert.equal(w.mindRebuild, 'projects');
    await reviewSheets(pool, ['all'], w.minute, true);
    const minute = 10 * 1440 + 960;
    await pool.query("UPDATE dalecrest.world SET state=jsonb_set(state, '{minute}', to_jsonb($1::int))", [minute]);
    const a = await get();
    const map = (await pool.query('SELECT state FROM dalecrest.map')).rows[0].state;
    const [x, y] = map.places.find(p => p.id === a.home).at;
    a.position = { x, y };
    a.pastimes = { n: {}, best: {}, work: { stitch: { item: 3, done: 5 } } };
    a.action = { phase: 'waiting', kind: 'waiting', label: 'Choosing', target: a.home, remaining: 0, since: minute };
    Object.assign(a.needs, { hunger: 25, fatigue: 25, cold: 0 });
    a.reviewDue = { since: minute, why: 'quiet time' };
    await writeResident(pool, a);
    const alone = () => pool.query("UPDATE dalecrest.actors SET state=jsonb_set(state - 'reviewDue','{action}',jsonb_build_object('kind','rest','label','Sleeping','target',state->>'home','phase','working','remaining',600)) WHERE id <> 'agnes'");
    await alone();
    let calls = 0;
    const purpose = 'I would like to thank Hugh for his company.';
    let project = { action: 'start', piece: 'stitch-3', goalId: '', recipient: 'hugh', purpose };
    const request = async (_, init) => {
      calls++;
      const sent = JSON.parse(init.body), data = JSON.parse(sent.messages[0].content);
      assert.equal(data.resident.id, 'agnes');
      assert.ok(data.handwork.pieces.some(p => p[0] === 'stitch-3'));
      assert.ok(sent.output_config.format.schema.properties.project.properties.action.enum.includes(project.action));
      const review = { decisions: [], statement: '', pursuit: 'keep', purpose: '', project };
      return { status: 200, text: async () => JSON.stringify({ stop_reason: 'end_turn',
        usage: { input_tokens: 100, output_tokens: 50 }, content: [{ type: 'text', text: JSON.stringify(review) }] }) };
    };
    const review = (budget = 30000) => db.reviewGoalsOnce({ budget, key: 'test-only', request });
    assert.equal((await review(1)).budgetLimited, true);
    assert.equal(calls, 0);
    assert.equal((await review()).result.project.action, 'start');
    const p = (await get()).agency.craft;
    assert.equal(p.done, 5);
    assert.equal(p.purpose, purpose);
    assert.ok(p.stored);
    const ticket = await db.claimAction(30000);
    const body = JSON.parse(ticket.body);
    assert.equal(body.input[0].content[0].data.handwork.purpose, purpose);
    const choice = body.questions[0].choices.find(o => o.value.startsWith('pastime:stitch:')).value;
    await db.recordReply(ticket.id, { status: 200, requestId: 'test-thread', redacted: false, body: JSON.stringify({
      answers: [{ name: 'next_action', type: 'choice', choice, confidence: 0.95 }], usage: { total_tokens: 350 } }) });
    assert.equal((await db.applyRecordedDecision(ticket.id)).status, 'applied');
    assert.equal(await db.applyRecordedDecision(ticket.id), undefined);
    const { rows: [trace] } = await pool.query('SELECT goal_keys,menu_audit FROM dalecrest.decision_traces WHERE id=$1', [ticket.id]);
    assert.equal(trace.menu_audit.project.done, 5);
    assert.ok(trace.goal_keys.includes('agnes:' + p.id + ':1'));
    for (let i = 0; i < 50 && !(await get()).agency.craft.object; i++) {
      await pool.query('UPDATE dalecrest.world SET next_tick=now()');
      await db.advance();
    }
    const done = (await get()).agency.craft;
    assert.ok(done.object);
    assert.equal(done.done, 6);
    assert.equal((await state()).haps.matters[done.offer].data.keepsakeId, done.object);
    async function reconsider(change) {
      const a = await get();
      a.reviewDue = { since: (await state()).minute, why: 'consider the gift' };
      await writeResident(pool, a);
      await alone();
      project = change;
      assert.equal((await review()).result.project.action, change.action);
    }
    await reconsider({ ...project, action: 'revise', recipient: 'mabel', purpose: 'I would like Mabel to have warm hands.' });
    await db.initialize();
    const changed = await get(), v2 = changed.agency.craft, currentWorld = await state();
    assert.equal(v2.about, 'mabel');
    assert.equal(v2.object, done.object);
    assert.equal(currentWorld.haps.matters[done.offer], undefined);
    assert.equal(currentWorld.haps.matters[v2.offer].data.keepsakeId, done.object);
    assert.equal(Object.values(currentWorld.haps.matters).filter(m => m.kind === 'projectGift').length, 1);
    const display = await recordPage(pool, { kind: 'residents', id: 'agnes' }, new URLSearchParams());
    assert.doesNotMatch(JSON.stringify([display, residentData(changed)]), /thank Hugh|Mabel to have warm hands/);
    await reconsider({ action: 'keep' });
    assert.equal((await state()).haps.matters[v2.offer], undefined);
    process.env.VILLAGE_MIND_REBUILD = '0';
    await db.initialize();
    const after = await get();
    assert.equal(after.keepsakes.filter(k => k.id === done.object).length, 1);
    assert.equal(after.agency.craft.status, 'finished');
    assert.equal(calls, 3);
    const { rows } = await pool.query('SELECT status FROM dalecrest.goal_versions WHERE actor_id=$1 AND goal_id=$2 ORDER BY version', [a.id, p.id]);
    assert.deepEqual(rows.map(r => r.status), ['revised', 'revised', 'finished']);
  } finally {
    if (db) await db.pool.end();
    if (created) await admin.query('DROP DATABASE ' + name);
    await admin.end();
  }
});
