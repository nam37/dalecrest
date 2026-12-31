import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { readResident, writeResident } from './resident-store.mjs';
import { residentData, publicResident } from './village-feed.mjs';
import { readWelfare } from './admin-welfare.mjs';
import { readDecisionReports } from './admin-metrics.mjs';
import { readInteractions } from './admin-interactions.mjs';
import { RESPONSES_URL, actionPacket } from './decisions.mjs';
import { buildSheet } from './engine/character-sheet.mjs';
import { outlookDay } from './engine/personal-recall.mjs';

const adminUrl=process.env.DALECREST_TEST_ADMIN_URL;
test('a funded turn survives PostgreSQL restart, stays private and cannot be applied twice or after a mode change',
  {skip:!adminUrl}, async()=>{
  const admin=new pg.Client({connectionString:adminUrl});
  const name='dalecrest_turn_'+randomUUID().replaceAll('-','');
  let created=false,db;
  await admin.connect();
  try {
    await admin.query('CREATE DATABASE '+name);
    created=true;
    const url=new URL(adminUrl);
    url.pathname='/'+name;
    Object.assign(process.env,{DATABASE_URL:url.href,PLANNER_PROVIDER:'openai',VILLAGE_HAPPENINGS:'1',
      VILLAGE_INTERESTS:'1',VILLAGE_PERSONAL_AGENCY:'1',VILLAGE_MIND_REBUILD:'turns',VILLAGE_SEED:'26111'});
    db=await import('./db.mjs');
    await db.initialize();
    const {pool}=db;
    const load=()=>readResident(pool,'agnes');
    const state=async()=>(await pool.query('SELECT state FROM dalecrest.world WHERE id=1')).rows[0].state;
    const w=await state();
    assert.equal(w.mindRebuild,'turns');
    w.happeningsPilot={start:w.minute,end:w.minute+1440};
    await pool.query('UPDATE dalecrest.world SET state=$1 WHERE id=1',[w]);
    await pool.query("UPDATE dalecrest.actors SET state=jsonb_set(state-'reviewDue','{action}',jsonb_build_object('kind','rest','label','Sleeping','target',state->>'home','phase','working','remaining',600))");
    const a=await load();
    a.sheet={...buildSheet(a,w),reviewed:true,reviewRevision:1};
    (a.agency ??= {}).outlookDay=outlookDay(w.minute);
    const waiting={kind:'waiting',phase:'waiting',target:a.home,since:w.minute,remaining:0,label:'Choosing'};
    a.action=waiting;
    await writeResident(pool,a);

    const limited=await db.claimAction(12);
    assert.equal(limited.budgetLimited,true);
    assert.ok(!(await load()).sheet.turns);
    const ticket=await db.claimAction(480000);
    const request=JSON.parse(ticket.body);
    const packet=actionPacket(request);
    assert.ok(packet.turn && packet.observation.drives && packet.observation.personalCues);
    const trace=async id=>(await pool.query('SELECT * FROM dalecrest.decision_traces WHERE id=$1',[id])).rows[0];
    assert.equal((await trace(ticket.id)).endpoint,RESPONSES_URL);
    assert.equal((await trace(ticket.id)).request_body,ticket.body);
    const thought='The latch is a little crooked, and it troubles me.';
    const record=async(t,what)=>{
      const action=what ?? actionPacket(JSON.parse(t.body)).choices[0].value;
      const text=JSON.stringify({action,thought,say:'',topic:'',mood:'uneasy'});
      await db.recordReply(t.id,{status:200,requestId:'private-test',redacted:false,
        body:JSON.stringify({status:'completed',output:[{role:'assistant',type:'message',content:[{type:'output_text',text}]}],
          usage:{total_tokens:1234}})});
    };
    await record(ticket);
    const results=await Promise.all([db.applyRecordedDecision(ticket.id),db.applyRecordedDecision(ticket.id)]);
    assert.equal(results.filter(r=>r?.status==='applied').length,1);
    const fresh=await load();
    assert.equal(fresh.sheet.turns.length,1);
    assert.equal(fresh.sheet.turns[0].thought,thought);
    assert.equal((await trace(ticket.id)).token_charge,1234);
    assert.equal((await pool.query('SELECT state ? \'sheet\' AS exposed FROM dalecrest.actors WHERE id=$1',[a.id])).rows[0].exposed,false);
    const report=await readDecisionReports(pool);
    assert.equal(report.closeCalls.read,1);
    assert.equal(report.closeCalls.withoutOdds,1);
    assert.equal(report.menuPosition.length,packet.choices.length);
    const interaction=await readInteractions(pool,{view:'decision',id:ticket.id});
    assert.equal(interaction.decision.options.length,packet.choices.length);
    assert.equal(interaction.decision.options.filter(o=>o.selected).length,1);
    const publicData=[residentData(fresh),publicResident(fresh,w),report,interaction,await readWelfare(pool),
      (await pool.query('SELECT * FROM dalecrest.activity_log')).rows,(await pool.query('SELECT * FROM dalecrest.events')).rows];
    assert.ok(!JSON.stringify(publicData).includes(thought));

    await db.initialize();
    const restored=await load();
    assert.deepEqual(restored.sheet.turns,fresh.sheet.turns);
    restored.action={...waiting,since:w.minute+1};
    await pool.query("UPDATE dalecrest.world SET state=jsonb_set(state,'{minute}',to_jsonb($1::int))",[w.minute+1]);
    await writeResident(pool,restored);
    const stale=await db.claimAction(480000);
    assert.equal(actionPacket(JSON.parse(stale.body)).observation.lastThought.thought,thought);
    await record(stale);
    process.env.VILLAGE_MIND_REBUILD='projects';
    await db.initialize();
    assert.equal((await db.applyRecordedDecision(stale.id)).status,'superseded');
    assert.deepEqual((await load()).sheet.turns,fresh.sheet.turns);
    await pool.query("UPDATE dalecrest.decision_traces SET requested_at=now()-interval '65 seconds' WHERE id=$1",[stale.id]);
    const old=await db.claimAction(480000);
    assert.ok(JSON.parse(old.body).questions);
    assert.ok(!old.body.includes(thought));
    assert.equal((await load()).action.kind,'waiting');
  } finally {
    if(db) await db.pool.end();
    if(created) await admin.query('DROP DATABASE '+name);
    await admin.end();
  }
});
