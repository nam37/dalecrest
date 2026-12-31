import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { simulate } from './codex-trial.mjs';
import { compare, markdown } from './codex-report.mjs';
import { readResident, writeResident } from '../resident-store.mjs';

const adminUrl = process.env.DALECREST_TEST_ADMIN_URL;
const run = (file,...params) => JSON.parse(execFileSync(process.execPath,
  [fileURLToPath(new URL(file,import.meta.url)), ...params], {
    encoding:'utf8', maxBuffer:8*1024*1024, stdio:['ignore','pipe','pipe'], timeout:30000,
    env:{...process.env, PGOPTIONS:'-c default_transaction_read_only=on'}
  }));

test('the private capture matches the real database workers on the same application', {skip:!adminUrl}, async () => {
  const admin = new pg.Client({connectionString:adminUrl});
  const name = 'dalecrest_codex_' + randomUUID().replaceAll('-','');
  await admin.connect();
  let made = false, db;
  try {
    await admin.query('CREATE DATABASE '+name);
    made = true;
    const url = new URL(adminUrl);
    url.pathname = '/'+name;
    Object.assign(process.env, { DATABASE_URL:url.href, PLANNER_PROVIDER:'openai', VILLAGE_CLOCK_MODE:'day-night',
      VILLAGE_HAPPENINGS:'1', VILLAGE_INTERESTS:'1', VILLAGE_PERSONAL_AGENCY:'1', VILLAGE_SEED:'26111',
      VILLAGE_MIND_REBUILD:'projects', VILLAGE_MIN_RESIDENTS:'8' });
    db = await import('../db.mjs');
    await db.initialize();
    const {pool} = db;
    const minute = (await pool.query('SELECT state FROM dalecrest.world')).rows[0].state.minute;
    await pool.query("UPDATE dalecrest.actors SET state=jsonb_set(state-'reviewDue','{action}',jsonb_build_object('kind','rest','label','Sleeping','target',state->>'home','phase','working','remaining',600))");
    const actor = await readResident(pool,'edith');
    actor.action = { kind:'waiting', phase:'waiting', label:'Waiting', since:minute, target:actor.home };
    actor.reviewDue = { since:minute, why:'needs direction' };
    await writeResident(pool,actor);
    // Stale, unreported attempts count against the day without blocking a
    // snapshot as an in-flight call. Older charges have already aged out.
    await pool.query(`INSERT INTO dalecrest.goal_reviews(actor_id,observed_minute,why,model,request_body,token_charge,requested_at)
      VALUES ('agnes',1,'test','test','{}',9500,now()-interval '2 hours'),
             ('agnes',1,'test','test','{}',6000,now()-interval '25 hours')`);
    const count = async () => (await pool.query(`SELECT (SELECT count(*) FROM dalecrest.decision_traces) actions,
      (SELECT count(*) FROM dalecrest.goal_reviews) reviews, (SELECT state FROM dalecrest.world) world`)).rows[0];
    const before = await count();
    const save = run('codex-capture.mjs','--private-snapshot');
    assert.equal(save.meta.adults,8);
    assert.equal(save.meta.pending,0);
    assert.equal(save.reviews.length,1);
    assert.equal(save.reviews[0].token_charge,9500);
    assert.equal(save.meta.goalDailyBudget,1440000);
    assert.equal(save.meta.mode,'projects');
    assert.ok(!JSON.stringify(save).includes(url.href));
    const answers=[];
    const trial = await simulate(save, q => {
      const answer = q.kind === 'action' ? {choice:q.choices.find(c=>c.value.startsWith('rest:'))?.value ?? q.choices[0].value} :
        {decisions:[],statement:'',...(q.observation.handwork && {project:{action:'pass',piece:'',recipient:'',goalId:'',purpose:''}})};
      answers.push(answer);
      return answer;
    }, {minutes:1});
    assert.deepEqual(await count(),before);
    assert.equal(trial.overview.openingReviews.dayRemaining,1430500);
    assert.equal(trial.overview.openingReviews.spent,0);
    assert.equal(answers.length,2);
    const reviewed=await db.reviewGoalsOnce({budget:30000,key:'local-only',request:async()=>({
      status:200,text:async()=>JSON.stringify({stop_reason:'end_turn',usage:{input_tokens:350,output_tokens:18},
        content:[{type:'text',text:JSON.stringify(answers[0])}]}) })});
    assert.equal(reviewed.status,'applied');
    const ticket=await db.claimAction(480000);
    assert.equal(run('codex-capture.mjs','--private-snapshot').meta.pending,1);
    await db.recordReply(ticket.id,{status:200,requestId:'offline-test',redacted:false,
      body:JSON.stringify({answers:[{name:'next_action',type:'choice',choice:answers[1].choice,confidence:.9}],usage:{total_tokens:352}})});
    assert.equal((await db.applyRecordedDecision(ticket.id)).status,'applied');
    await pool.query("UPDATE dalecrest.world SET state=jsonb_set(state,'{minute}',to_jsonb($1::int))",[minute+1]);
    const after=await count();
    const played=run('codex-observe.mjs',String(minute),String(minute+1),save.meta.at);
    assert.deepEqual(await count(),after);
    assert.doesNotMatch(JSON.stringify(played),/request_body|response_body|needs direction|recentMemories|personalCues":\{/);
    assert.deepEqual(played.interestTime,{minutes:0,adults:0,sittings:0});
    assert.equal(played.goals.length,1);
    assert.equal(played.goals[0].requestDigest,trial.turns[0].requestDigest);
    assert.equal(compare(trial,played).exact,1);
    const report=markdown(trial,played);
    assert.match(report,/Goal reviews in live play/);
    assert.match(report,/Edith Vale \| 0 \| (?:pass|No offer) \| 0 \| 368 \|/);
    assert.doesNotMatch(report,/requestDigest|selectionDigest|undefined/);

    // A choice made before the comparison can contribute time but no new
    // decision. A traveller's first on-site minute counts, transit does not.
    await pool.query(`UPDATE dalecrest.activity_log SET action='{"kind":"pastime"}'
      WHERE trace_id=$1 AND basis='fresh'`,[ticket.id]);
    await pool.query(`UPDATE dalecrest.decision_steps SET details='{"action":{"phase":"travelling"}}'
      WHERE trace_id=$1 AND kind='selected'`,[ticket.id]);
    await pool.query(`INSERT INTO dalecrest.decision_steps(trace_id,minute,kind,details)
      VALUES ($1,$2,'arrived','{"action":{"phase":"working"}}')`,[ticket.id,minute+4]);
    await pool.query("UPDATE dalecrest.decision_traces SET ended_minute=$1 WHERE id=$2",[minute+7,ticket.id]);
    await pool.query("UPDATE dalecrest.world SET state=jsonb_set(state,'{minute}',to_jsonb($1::int))",[minute+10]);
    const part=(from,to)=>run('codex-observe.mjs',String(minute+from),String(minute+to),save.meta.at).interestTime;
    assert.equal(part(0,3).minutes,0);
    assert.deepEqual(part(1,10),{minutes:4,adults:1,sittings:0});
    assert.equal(part(5,6).minutes,1);
  } finally {
    if (db) await db.pool.end();
    if (made) await admin.query('DROP DATABASE '+name);
    await admin.end();
  }
});
