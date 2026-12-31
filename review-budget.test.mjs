import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { readReviewSpend, reviewReserve } from './goal-reviews.mjs';

const adminUrl = process.env.DALECREST_TEST_ADMIN_URL;

test('review budgets allow bursts, count outstanding requests once and stop at either rolling limit', { skip: !adminUrl }, async () => {
  const admin = new pg.Client({connectionString:adminUrl});
  const name = 'dalecrest_review_budget_' + randomUUID().replaceAll('-','');
  let db, made = false;
  await admin.connect();
  try {
    await admin.query('CREATE DATABASE ' + name);
    made = true;
    const url = new URL(adminUrl);
    url.pathname = '/' + name;
    Object.assign(process.env, { DATABASE_URL:url.href, PLANNER_PROVIDER:'openai' });
    db = await import('./db.mjs');
    await db.initialize();
    const {pool} = db;
    const [first, second] = (await pool.query('SELECT id FROM dalecrest.actors ORDER BY ordinal LIMIT 2')).rows;
    await pool.query(`UPDATE dalecrest.actors SET state = CASE WHEN id = ANY($1) THEN
      jsonb_set(state,'{reviewDue}',jsonb_build_object('why','needs direction','since',CASE WHEN id=$2 THEN 1 ELSE 2 END))
      ELSE state - 'reviewDue' END`, [[first.id,second.id],first.id]);
    const charge = (age,tokens,status) => pool.query(`INSERT INTO dalecrest.goal_reviews
      (actor_id,observed_minute,why,model,request_body,requested_at,token_charge,status)
      VALUES ('archived',0,'fixture','test','{}',now()-$1::interval,$2,$3)`,[age,tokens,status]);
    await charge('25 hours',720000,'applied');
    await charge('2 hours',650000,'applied');
    await charge('20 minutes',36000,'transport_error');
    assert.deepEqual(await readReviewSpend(pool),{spent:36000,daySpent:686000});
    const only = { key:'test-only', request:async()=>assert.fail('review exceeded its budget') };
    for (const [budget,dailyBudget] of [[30000,720000],[120000,686001],[36001,720000],[0,720000],[120000,0]]) {
      assert.equal((await db.reviewGoalsOnce({...only,budget,dailyBudget})).budgetLimited,true);
    }
    // While the first reply is outstanding, a second worker cannot use the
    // same room in the daily budget even though the hour still has room.
    let reserve;
    const reply = async (_url, {body}) => {
      reserve = reviewReserve(body);
      assert.equal(JSON.parse(JSON.parse(body).messages[0].content).resident.id,first.id);
      assert.deepEqual(await readReviewSpend(pool),{spent:36000+reserve,daySpent:686000+reserve});
      assert.equal((await db.reviewGoalsOnce({...only,budget:120000,dailyBudget:686000+reserve})).budgetLimited,true);
      return {status:200,text:async()=>JSON.stringify({stop_reason:'end_turn',usage:{
        input_tokens:600,output_tokens:200,cache_creation_input_tokens:100,cache_read_input_tokens:50},
        content:[{type:'text',text:JSON.stringify({decisions:[],statement:''})}]})};
    };
    assert.equal((await db.reviewGoalsOnce({key:'test-only',request:reply})).status,'applied');
    assert.ok(reserve>950);
    assert.deepEqual(await readReviewSpend(pool),{spent:36950,daySpent:686950});
    assert.equal((await pool.query(`SELECT count(*)::int AS n FROM dalecrest.goal_reviews WHERE actor_id<>'archived'`)).rows[0].n,1);
    // Pin the transaction time so the exact lower boundaries are exercised.
    const con = await pool.connect();
    try {
      await con.query('BEGIN');
      await con.query(`UPDATE dalecrest.goal_reviews SET requested_at = now() -
        CASE WHEN actor_id='archived' THEN interval '24 hours' ELSE interval '1 hour' END`);
      assert.deepEqual(await readReviewSpend(con),{spent:0,daySpent:950});
    } finally {
      await con.query('ROLLBACK');
      con.release();
    }
  } finally {
    if (db) await db.pool.end();
    if (made) await admin.query('DROP DATABASE ' + name);
    await admin.end();
  }
});
