import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { tiers, tierAvailable, actionModel, reviewModel } from './deliberation.mjs';
import { personalArchive } from './knowledge.mjs';
import { createVillage } from './sim.mjs';
import { buildSheet } from './engine/character-sheet.mjs';
import { claimReview, settleReview } from './goal-reviews.mjs';
import { readAiSpending } from './ai-spending.mjs';
import { readAdminMetrics } from './admin-metrics.mjs';

const adminUrl = process.env.DALECREST_TEST_ADMIN_URL;
test('funded models, cooldowns, review fallback, history and separate API prices survive PostgreSQL',
  {skip:!adminUrl}, async()=>{
  const admin=new pg.Client({connectionString:adminUrl});
  const name='dalecrest_tiers_'+randomUUID().replaceAll('-','');
  let created=false,db;
  await admin.connect();
  try {
    await admin.query('CREATE DATABASE '+name);
    created=true;
    const url=new URL(adminUrl);
    url.pathname='/'+name;
    process.env.DATABASE_URL=url.href;
    db=await import('./db.mjs');
    await db.initialize();
    const {pool}=db;
    const v=createVillage(26111,{happenings:true,interests:true,personalAgency:'full',mindRebuild:'turns'});
    const a=v.actors[0],minute=v.world.minute;
    v.actors.forEach(actor=>delete actor.reviewDue);
    a.sheet={...buildSheet(a,v.world),reviewed:true,reviewRevision:1};
    a.reviewDue={why:'learned something consequential',since:minute};
    await pool.query(`INSERT INTO dalecrest.observations(actor_id,seq,minute,kind,text,actor_ids,importance,source,details)
      SELECT $1::text,n,$2::int,'social','Private memory ' || n,ARRAY[$1::text],5,'conversation',
        jsonb_build_object('happening',CASE WHEN n=46 THEN 'opening' ELSE 'pastime' END)
      FROM generate_series(1,46) n`,[a.id,minute]);
    assert.equal((await personalArchive(pool,a,minute)).length,16);
    const extended=await personalArchive(pool,a,minute,true);
    assert.deepEqual([extended.length,extended[0].id,extended[0].happening],[40,46,'opening']);
    assert.equal((await personalArchive(pool,v.actors[1],minute,true)).length,0);
    assert.equal((await personalArchive(pool,a,minute-1,true)).length,0);

    await pool.query(`INSERT INTO dalecrest.goal_reviews(actor_id,observed_minute,why,model,request_body,token_charge,status)
      SELECT 'old',0,'prior',$1,'{}',100,'applied' FROM generate_series(1,3)`,[reviewModel]);
    const claim=await claimReview(pool,v);
    assert.equal(claim.model,tiers.review.model);
    assert.equal(JSON.parse(claim.body).model,claim.model);
    assert.match(claim.body,/Reflect on what has changed/);
    await settleReview(pool,v,claim,{status:200,body:JSON.stringify({stop_reason:'refusal',
      usage:{input_tokens:1000,output_tokens:100}})});
    const {rows:[r]}=await pool.query('SELECT token_charge,estimated_usd::float8 usd FROM dalecrest.goal_reviews WHERE id=$1',[claim.id]);
    assert.deepEqual(r,{token_charge:1100,usd:0.003});
    await pool.query("UPDATE dalecrest.goal_reviews SET requested_at=now()-interval '12 minutes' WHERE id=$1",[claim.id]);
    const fallback=await claimReview(pool,v);
    assert.equal(JSON.parse(fallback.body).model,reviewModel);
    assert.doesNotMatch(fallback.body,/Reflect on what has changed/);

    const record=(model,count)=>pool.query(`INSERT INTO dalecrest.decision_traces
        (actor_id,model,endpoint,request_body,observed_minute,token_charge)
      SELECT 'agnes',$1,'https://api.openai.com/v1/responses','{}',0,100 FROM generate_series(1,$2::int) RETURNING id`,[model,count]);
    await record(actionModel,9);
    assert.ok(await tierAvailable(pool,'action','agnes',3000));
    const {rows:[ticket]}=await record(tiers.action.model,1);
    await db.recordReply(ticket.id,{status:200,redacted:false,body:JSON.stringify({model:actionModel,
      usage:{input_tokens:1000,output_tokens:100,total_tokens:1100,input_tokens_details:{cache_write_tokens:400}}})});
    const {rows:[t]}=await pool.query('SELECT token_charge,estimated_usd::float8 usd FROM dalecrest.decision_traces WHERE id=$1',[ticket.id]);
    assert.deepEqual(t,{token_charge:1100,usd:0.0016});
    await record(actionModel,10);
    assert.ok(!await tierAvailable(pool,'action','agnes',3000));
    assert.ok(await tierAvailable(pool,'action','robin',3000));
    await pool.query(`INSERT INTO dalecrest.remarks(id,job,status,requested_at,token_charge,request_body)
      VALUES ('priced','{}','applied',now(),500,'{"model":"claude-haiku-5-5","system":"Private request"}'),
             ('unknown','{}','invalid',now(),7,'malformed'),('future','{}','invalid',now()+interval '1 day',700,'{}')`);
    await pool.query(`INSERT INTO dalecrest.daily_model_usage(day,attempt,requested_at,token_charge,provider,model,estimated_usd)
      VALUES (1,1,now(),500,'openai',$1,0.278),(2,1,now(),600,'anthropic',$2,0.42)`,[tiers.action.model,tiers.review.model]);
    const s=await readAiSpending(pool);
    assert.equal(s.openai.week.tokens,3500);
    assert.equal(s.openai.week.usd,0.28);
    assert.deepEqual([s.openai.eligible,s.openai.upgraded],[20,1]);
    assert.equal(s.anthropic.week.unpricedTokens,7);
    assert.equal(s.anthropic.week.blendedTokens,300+500+Number((await pool.query(
      'SELECT token_charge FROM dalecrest.goal_reviews WHERE id=$1',[fallback.id])).rows[0].token_charge));
    assert.deepEqual([s.anthropic.eligible,s.anthropic.upgraded,s.anthropic.partial],[5,1,true]);
    assert.doesNotMatch(JSON.stringify(s),/Private|agnes|reviewDue|request_body/);
    const metrics=await readAdminMetrics(pool);
    assert.deepEqual(metrics.spending.openai.week,s.openai.week);
    await pool.query("UPDATE dalecrest.decision_traces SET token_charge=450000,requested_at=now()-interval '23 hours' WHERE id=$1",[ticket.id]);
    assert.ok(!await tierAvailable(pool,'action','robin',3000));
    await pool.query("UPDATE dalecrest.decision_traces SET requested_at=now()-interval '25 hours' WHERE id=$1",[ticket.id]);
    assert.ok(await tierAvailable(pool,'action','agnes',3000));
  } finally {
    if (db) await db.pool.end();
    if (created) await admin.query('DROP DATABASE '+name);
    await admin.end();
  }
});
