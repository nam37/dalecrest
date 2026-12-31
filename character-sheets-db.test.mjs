import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { readResidents } from './resident-store.mjs';
import { inspectSheet, reviewSheets, seedMissingSheets } from './character-sheets.mjs';
import { sheetContext, sheetStamp } from './engine/character-sheet.mjs';

const adminUrl = process.env.DALECREST_TEST_ADMIN_URL;
test('7I.1 seeds old residents once, privately audits them and reverts without erasing any part', { skip: !adminUrl }, async () => {
  const admin = new pg.Client({ connectionString: adminUrl });
  const name = 'dalecrest_sheet_' + randomUUID().replaceAll('-', '');
  let db, created = false;
  await admin.connect();
  try {
    await admin.query('CREATE DATABASE ' + name);
    created = true;
    const url = new URL(adminUrl);
    url.pathname = '/' + name;
    Object.assign(process.env, { DATABASE_URL: url.href, PLANNER_PROVIDER: 'openai', VILLAGE_CLOCK_MODE: 'day-night',
      VILLAGE_HAPPENINGS: '1', VILLAGE_INTERESTS: '1', VILLAGE_PERSONAL_AGENCY: '1', VILLAGE_SEED: '26111',
      VILLAGE_MIND_REBUILD: '0' });
    db = await import('./db.mjs');
    await db.initialize();
    const { pool } = db;
    const world = async () => (await pool.query('SELECT state FROM dalecrest.world')).rows[0].state;
    const sheets = async () => (await pool.query("SELECT actor_id, xmin::text, value FROM dalecrest.resident_parts WHERE part='sheet' ORDER BY actor_id")).rows;
    const w = await world(), now = w.minute;
    assert.deepEqual(await sheets(), []);
    const id = 'agnes';
    // One completed pastime with a second chronicle event and a later,
    // incomplete offer. Only the completed trace belongs in the backfill.
    const trace = (await pool.query(`INSERT INTO dalecrest.decision_traces
      (actor_id,model,endpoint,request_body,observed_minute,status,applied_minute,choice)
      VALUES ($1,'offline','fixture','{}',$2,'applied',$2,'pastime:stitch:home') RETURNING id`, [id, now-100])).rows[0].id;
    const outcome = { happening:'pastime', actionTraceId:trace };
    await pool.query(`INSERT INTO dalecrest.events(minute,kind,actor_ids,description,outcome)
      VALUES ($1,'social',ARRAY['agnes'],'A sitting',$2),($1,'social',ARRAY['agnes'],'A lucky stitch',$2)`, [now-30, outcome]);
    await pool.query(`INSERT INTO dalecrest.observations(actor_id,seq,minute,kind,text,actor_ids,importance,source,details)
      VALUES ($1,19901,$2,'life','Private family memory',ARRAY['agnes'],9,'witnessed','{}'),
             ('hugh',19902,$2,'life','Another private account',ARRAY['agnes'],9,'witnessed','{}')`, [id, now-10]);
    process.env.VILLAGE_MIND_REBUILD = 'quiet:agnes';
    await db.initialize();
    const seeded = await sheets(), adults = await readResidents(pool), active = await world();
    assert.equal(seeded.length, adults.length);
    assert.ok(adults.every(a => inspectSheet(a, active).issues.length === 0));
    const a = adults.find(p => p.id === id);
    assert.equal(a.sheet.facts.filter(f => f.kind === 'sitting').length, 1);
    assert.ok(a.sheet.facts.some(f => f.key === 'agnes:19901'));
    assert.ok(!JSON.stringify(seeded).includes('19902'));
    assert.ok(!JSON.stringify(seeded).includes('private account'));
    assert.equal(await seedMissingSheets(pool, active), 0);
    await db.initialize();
    assert.deepEqual(await sheets(), seeded);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM dalecrest.actors WHERE state ? 'sheet'")).rows[0].n, 0);
    assert.equal(sheetContext(a, active), undefined);
    async function review(ids, at, enabled) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await reviewSheets(client, ids, at, enabled);
        await client.query('COMMIT');
        return result;
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      } finally { client.release(); }
    }
    await assert.rejects(review([id], now+1, true), /inspected/);
    await assert.rejects(review([id,'hugh'], now, true), /eligible/);
    assert.deepEqual(await sheets(), seeded);
    assert.equal(await review([id], now, true), 1);
    assert.equal(await review([id], now, true), 0);
    const reviewed = await readResidents(pool);
    const first = reviewed.find(a=>a.id===id);
    assert.ok(sheetStamp(first, active));
    assert.ok(sheetContext(first, active));
    assert.equal(reviewed.filter(p => p.sheet.reviewed).length, 1);
    const snapshot = await sheets();
    process.env.VILLAGE_MIND_REBUILD = '0';
    await db.initialize();
    assert.deepEqual(await sheets(), snapshot);
    assert.equal(sheetContext(first, await world()), undefined);
    assert.equal(await review([id], now, false), 1);
    assert.equal((await readResidents(pool)).find(p=>p.id===id).sheet.reviewed, false);
    process.env.VILLAGE_MIND_REBUILD = 'quiet';
    await db.initialize();
    assert.equal(await review(['all'], now, true), adults.length);
    assert.equal((await world()).reviewedSheetVersion, 1);
    assert.equal(await review(['all'], now, true), 0);
    assert.ok((await readResidents(pool)).every(p => p.sheet.reviewed));
    assert.equal(await review(['all'], now, false), adults.length);
    assert.equal((await world()).reviewedSheetVersion, undefined);
  } finally {
    if (db) await db.pool.end();
    if (created) await admin.query('DROP DATABASE ' + name);
    await admin.end();
  }
});
