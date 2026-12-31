import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createVillage, stepVillage } from '../sim.mjs';
import { buildSheet } from '../engine/character-sheet.mjs';
import { simulate, validateReply, validRole } from './codex-trial.mjs';
import { tiers } from '../deliberation.mjs';
import { codexInput, journal, runSession } from './codex-run.mjs';
import { compare, markdown } from './codex-report.mjs';
import { forecastTrial } from './codex-forecast.mjs';

test('trial stand-ins are limited to the models approved for each role', () => {
  assert.ok(validRole('action',tiers.action.model));
  assert.ok(!validRole('review',tiers.review.model));
  assert.ok(!validRole('action','unlisted'));
  assert.ok(!validRole('toString',undefined));
});

function example() {
  const v = createVillage(26111, { happenings:true, interests:true, personalAgency:'full', mindRebuild:'projects' });
  for (const a of v.actors) a.sheet = { ...buildSheet(a,v.world), reviewed:true, reviewRevision:1 };
  return { ...v, version:1, meta:{ at:'2026-12-31T00:00:00.000Z', start:v.world.minute, adults:v.actors.length,
    pace:{period:'day', seconds:15, minutes:1}, hourlyActionBudget:480000, goalBudget:30000, pending:0, planner:'openai' } };
}
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(),'dalecrest-session-'));
  t.after(() => {
    for (const f of readdirSync(dir)) unlinkSync(join(dir,f));
    rmdirSync(dir);
  });
  return dir;
}
const condition = { type:'none', item:'', atLeast:0, place:'', job:'', count:0, requestId:'', withinHours:0 };
const keep = g => ({ action:'keep', goalId:g.goalId, text:'', kind:'evidence', focus:g.focus,
  about:g.about ?? '', condition, evidence:[] });
const subject = 'I want Oswin to have a seat when we next sit down.';
function scripted() {
  // A fixture for the interface. The engine still decides whether the two
  // residents meet and what evidence can support a revision or a project.
  const ids = ['work:harvest:fields','work:mill:mill','inspect:oven','work:cut:wood','social:oswin:wood',
    'work:mend:hall','work:draw:well','social:agnes:fields','work:bake:oven','food:draw:storehouse'];
  return request => {
    const { observation:o, model, actor, kind } = request;
    if (kind === 'review') {
      assert.equal(model,'gpt-6.1-terra');
      const decisions = o.goals.map(keep);
      if (actor === 'oswin') {
        Object.assign(decisions[1], { action:'revise', text:'Speak with Edith when I have cooled off.',
          evidence:o.evidence.filter(e => e.about === 'Edith Vale').map(e => e.key) });
        return { decisions, statement:'I will speak with Edith after we have both cooled off.' };
      }
      assert.equal(actor,'edith');
      assert.ok(o.handwork.pieces.some(([id]) => id === 'whittle-5'));
      return { decisions, statement:'', project:{ action:'start', piece:'whittle-5', recipient:'oswin',
        goalId:'g2', purpose:subject } };
    }
    assert.equal(model,'gpt-6-luna');
    if (ids.length) return { choice:ids.shift() };
    assert.equal(actor,'edith');
    assert.equal(o.handwork.purpose,subject);
    assert.equal(o.handwork.intendedFor,'oswin');
    return { choice:request.choices.find(c => c.description.includes('three-legged stool')).value };
  };
}

test('the game settles both reviews and remembers a chosen purpose on a later menu', async () => {
  const v = example(), initial = structuredClone(v);
  const report = await simulate(v,scripted(),{minutes:60});
  assert.deepEqual(v,initial);
  assert.equal(report.overview.sheets,8);
  assert.equal(report.close.minute,v.world.minute+60);
  assert.equal(report.totals.actions,11);
  assert.equal(report.totals.reviews,2);
  assert.deepEqual(report.turns.filter(t => t.kind==='review').map(t => t.rejected),[0,0]);
  assert.equal(report.turns.at(-1).chosenProject,true);
  assert.equal(report.close.projects,1);
  assert.equal(report.totals.handsOn,0, 'travelling to the first sitting is not time spent making a gift');
  for (const p of Object.values(report.people)) assert.equal(Object.values(p.minutes).reduce((a,b)=>a+b),60);
  assert.equal(JSON.stringify(report).includes(subject),false);
  assert.deepEqual(await simulate(v,scripted(),{minutes:60}),report);
});

test('a saved Codex run replays through the real subprocess with no Codex executable or model calls', async t => {
  const dir = temp(t), v = example(), save = join(dir,'private.json'), choose = scripted();
  writeFileSync(save,JSON.stringify(v));
  const record = journal(dir, { choose:async q => ({ answer:choose(q), usage:{input_tokens:1800,output_tokens:80} }) });
  const expected = await simulate(v,async q => (await record.respond(q)).answer,{minutes:60});
  assert.equal(record.totals.fresh,13);
  const engine = [process.execPath,fileURLToPath(new URL('./codex-trial.mjs',import.meta.url)),save,'60'];
  const result = await runSession({dir,engine,log:()=>{}});
  assert.deepEqual(result,JSON.parse(JSON.stringify(expected)));
  await runSession({dir,engine,log:()=>{}});
  assert.equal(JSON.parse(readFileSync(join(dir,'report.json'))).endDigest,expected.endDigest);
  const noCalls = journal(dir);
  await assert.rejects(simulate(v, async q => {
    q.key = '0'.repeat(64);
    return (await noCalls.respond(q)).answer;
  },{minutes:60}),/Different branch/);
});

test('the same save can measure old and expanded policies, recording the API model separately from its stand-in',async()=>{
  const v=example();
  stepVillage(v,{minutes:0});
  v.meta.goalDailyBudget=1440000;
  v.meta.goalBudget=240000;
  v.meta.enriched=true;
  const a=v.actors.find(a=>a.id==='thomas');
  a.reviewDue={since:v.world.minute-75,why:'learned something consequential'};
  v.reviews=[1,2,3].map(id=>({id:String(id),at:-60,model:'claude-haiku-5-5',actor_id:'agnes',token_charge:100,status:'applied'}));
  v.ids={review:'3'};
  const answer=t=>t.kind==='action'
    ? {action:t.choices[0].value,thought:'I will do this quietly.',mood:'hopeful',topic:'',say:''}
    : {decisions:t.observation.goals.map(keep),statement:'',
      ...(t.observation.handwork && {project:{action:'pass',piece:'',recipient:'',goalId:'',purpose:''}})};
  const run=policy=>simulate(v,answer,{mindMode:'turns',minutes:2,policy});
  const before=await run('control'),after=await run('expanded');
  assert.equal(before.overview.openingReviews.dailyBudget,720000);
  assert.equal(after.overview.openingReviews.dailyBudget,1440000);
  assert.equal(before.turns[0].apiModel,'claude-haiku-5-5');
  assert.equal(after.turns[0].apiModel,'claude-sonnet-5-5');
  assert.equal(after.turns[0].model,'gpt-6.1-terra');
  assert.ok(after.turns.every(t=>t.requestBytes>0 && t.answerBytes>0));
  assert.equal(after.overview.openingReviews.pending+after.reviewArrivals.length-after.totals.reviews,after.close.pendingReviews);
  assert.doesNotMatch(JSON.stringify(after),/I will do this quietly/);
  assert.equal(v.reviews.length,3);
  await assert.rejects(run('invalid'),/Unknown decision policy/);
});

test('API forecasts use the measured bytes and real call volume, with separate model and review limits',()=>{
  const call=(kind,apiModel)=>({kind,apiModel,requestBytes:4000,answerBytes:400});
  const report={overview:{openingReviews:{dailyBudget:1440000}},turns:[
    call('action','gpt-6-luna'),call('action','gpt-6.1-terra'),call('review','claude-haiku-5-5'),
    call('review','claude-sonnet-5-5')]};
  const lane={inBytes:4000,outBytes:400,input:1000,output:100,reads:0,writes:0,
    callsPerDay:100,otherTokensPerDay:1000,otherUsdPerDay:0.01};
  const rates={action:lane,review:lane};
  const low=forecastTrial(report,rates,{days:30});
  assert.equal(low.openai.trial.tokens,2200);
  assert.equal(low.anthropic.trial.tokens,2200);
  assert.equal(low.openai.monthly.tokens,3330000);
  assert.equal(low.openai.monthly.upgradedTokens,330000);
  assert.equal(low.anthropic.monthly.upgradedTokens,825000);
  assert.equal(low.openai.monthly.usd,1.155);
  const high=forecastTrial(report,rates,{days:30,actionCalls:6000,reviewCalls:2000});
  assert.equal(high.openai.monthly.upgradedTokens,30*450000);
  assert.equal(high.anthropic.monthly.upgradedTokens,30*260000);
  assert.equal(high.anthropic.monthly.tokens,30*(1440000+1000));
  assert.throws(()=>forecastTrial(report,rates,{days:32}));
  report.turns[0].apiModel='unpriced';
  assert.throws(()=>forecastTrial(report,rates),/measured/);
});

test('a bounded request includes a single owner and no archive, previous answer, or global state', async () => {
  const v=example();
  v.archive={ thomas:[{ id:1, minute:1, kind:'life', text:'SEALED MEMORY' }] };
  v.actors.find(a=>a.id==='thomas').sheet.impressions.extra='NOT A PUBLIC CUE';
  await assert.rejects(simulate(v,q => {
    assert.equal(q.actor,'agnes');
    const prompt = codexInput(q);
    assert.doesNotMatch(prompt,/SEALED MEMORY|NOT A PUBLIC CUE|hourlyActionBudget|reviewRevision|snapshot|endDigest/);
    assert.ok(prompt.includes(q.instructions) && prompt.includes(q.choices[0].description));
    assert.throws(()=>validateReply(q.schema,{choice:q.choices[0].value, reason:'outside schema'}),/Unexpected field/);
    assert.throws(()=>codexInput({...q,model:'other'}),/Unexpected decision role/);
    return {choice:'not-an-offer'};
  },{minutes:2}), /outside this turn/);
});

test('rolling limits carry over, age out at village pace and do not create a fallback', async () => {
  const v = example();
  stepVillage(v,{minutes:0});
  const a = v.actors.find(a=>a.id==='thomas');
  a.reviewDue = { since:v.world.minute-75, why:'needs direction' };
  v.actions=[{id:'81',at:-2200,actor_id:'thomas',token_charge:480000,status:'applied'}];
  v.reviews=[{id:'20',at:-3580,actor_id:'agnes',token_charge:29900,status:'applied'}];
  v.ids={action:'81',review:'20',event:'70'};
  const r = await simulate(v, q => {
    assert.equal(q.kind,'review');
    assert.equal(q.minute,v.world.minute+2);
    assert.equal(q.actor,'thomas');
    return { decisions:q.observation.goals.map(keep), statement:'',
      ...(q.observation.handwork && {project:{action:'pass',piece:'',recipient:'',goalId:'',purpose:''}}) };
  },{minutes:4});
  assert.equal(r.overview.openingReviews.pending,1);
  assert.equal(r.overview.openingReviews.remaining,100);
  assert.equal(r.overview.openingReviews.oldestMinutes,75);
  assert.equal(r.turns[0].waitingMinutes,77);
  assert.equal(r.close.pendingReviews,0);
  assert.equal(r.close.secondsAtLivePace,60);
  assert.equal(r.totals.reviewLimitedMinutes,2);
  assert.equal(r.totals.actionLimitedMinutes,3);
  assert.equal(r.totals.actions,0);
  assert.equal(r.totals.reviews,1);
});

test('a busy previous day can hold a review past an empty hour until the 24-hour charge expires', async () => {
  const v = example();
  stepVillage(v,{minutes:0});
  v.meta.goalBudget = 120000;
  v.meta.goalDailyBudget = 720000;
  v.actors.find(a=>a.id==='thomas').reviewDue = { since:v.world.minute, why:'needs direction' };
  v.actions = [{ id:'1',at:-100,actor_id:'agnes',token_charge:480000,status:'applied' }];
  v.reviews = [{ id:'1',at:-86370,actor_id:'agnes',token_charge:719900,status:'applied' }];
  v.ids = { action:'1',review:'1' };
  const r = await simulate(v, q => {
    assert.equal(q.kind,'review');
    assert.equal(q.minute,v.world.minute+2);
    return { decisions:q.observation.goals.map(keep), statement:'',
      ...(q.observation.handwork && {project:{action:'pass',piece:'',recipient:'',goalId:'',purpose:''}}) };
  },{minutes:4});
  assert.equal(r.overview.openingReviews.remaining,120000);
  assert.equal(r.overview.openingReviews.dayRemaining,100);
  assert.equal(r.totals.reviewLimitedMinutes,2);
  assert.equal(r.totals.reviews,1);
  assert.equal(r.close.reviews.daySpent,r.turns[0].reserved);
  assert.equal(r.close.reviews.dayRemaining,720000-r.turns[0].reserved);
  assert.match(markdown(r),/Tokens left in rolling 24 hours \| 100/);
});

test('pending live work and invalid windows fail before any request, and caps stop mid-minute', async () => {
  const v=example();
  const stop=()=>assert.fail('must not request a decision');
  await assert.rejects(simulate(v,stop,{minutes:0}),/village minutes/);
  await assert.rejects(simulate(v,stop,{minutes:361}),/village minutes/);
  await assert.rejects(simulate(v,stop,{maxTurns:0}),/decision cap/);
  await assert.rejects(simulate(v,scripted(),{maxTurns:1}),/stopped at the decision cap/);
  v.meta.pending=1;
  await assert.rejects(simulate(v,stop),/Capture again/);
});

test('the Codex usage threshold includes recorded requests and refuses mismatched branches', async t => {
  const dir=temp(t);
  const choose=scripted();
  let n=0;
  const pending=journal(dir,{ maxTokens:9999, choose:async q => {
    n++;
    return {answer:choose(q),usage:{input_tokens:10000,cached_input_tokens:400,output_tokens:5}};
  }});
  const v=example();
  await assert.rejects(simulate(v,async q=>(await pending.respond(q)).answer),/usage threshold/);
  assert.equal(n,1);
  assert.equal(pending.totals.cached,400);
  const replay=journal(dir);
  await assert.rejects(simulate(v,async q=>(await replay.respond(q)).answer),/No recorded answer for turn 2/);
  assert.equal(replay.totals.replayed,1);
  assert.equal(replay.totals.fresh,0);
});

test('day/night pace transitions at 22:00 independently of resident bedtime',async()=>{
  const v=example();
  v.meta.start=v.world.minute=1319;
  v.meta.hourlyActionBudget=0;
  v.meta.goalBudget=0;
  const r=await simulate(v,()=>assert.fail('worker allowance is zero'),{minutes:2});
  assert.equal(r.close.secondsAtLivePace,22.5);
});

test('match by resident, minute, model and complete original request, once per choice',async()=>{
  const trial = await simulate(example(),scripted(),{minutes:60});
  const { start,end,captured,adults,mode } = trial.overview;
  const [a,b,c,d,e] = trial.turns;
  const record = (t,changes) => ({...t,status:'applied',...changes});
  const live = {start,end,captured,through:end,live:{adults,mode},standing:[],goals:[],turns:[
    record(a),record(b,{selectionDigest:'different'}),record(c,{requestDigest:'different'}),
    record(d,{model:'different'}),record(e,{minute:e.minute+1})]};
  const scored = compare(trial,live);
  assert.equal(scored.matches.length,2);
  assert.equal(scored.sameKind,2);
  assert.equal(scored.exact,1);
  assert.deepEqual(scored.differentInputs.map(x=>[x.actor,x.offered]),[[c.actor,true]]);
  assert.match(markdown(trial,live),/Same time, different circumstances/);
  const archived=structuredClone(trial);
  delete archived.overview.openingReviews;
  delete archived.close.reviews;
  for (const t of archived.turns) { delete t.requestDigest; delete t.selectionDigest; delete t.waitingMinutes; }
  assert.match(markdown(archived,live),/cannot be counted from this archived run/);
  assert.doesNotMatch(markdown(archived,live),/NaN|undefined/);
  const unavailable=structuredClone(live);
  unavailable.turns[2].selectionDigest='unavailable';
  assert.equal(compare(trial,unavailable).differentInputs[0].offered,false);
  assert.match(markdown(trial,live),/There were 2 identical action requests/);
  assert.throws(()=>compare(trial,{...live,through:start}),/Wait for both/);
  assert.throws(()=>compare(trial,{...live,captured:'other'}),/Different window/);
  assert.throws(()=>compare(trial,{...live,turns:[record(a,{status:'received'})]}),/pending/);
  assert.doesNotMatch(markdown(trial,live),/requestDigest|selectionDigest|I want Oswin/);
});

test('the full trial uses the new contract for every fresh turn and keeps the opening save and report private',async()=>{
  const save=example();
  save.meta.goalBudget=0;
  const reply=action=>({action,thought:'I wish the work were mine alone.',mood:'hopeful',topic:'the weather',say:'Shall we go for a walk?'});
  const initial=structuredClone(save);
  const decide=t=>{
    assert.ok(t.observation.drives && t.observation.personalCues);
    assert.equal(t.observation.needs,undefined);
    const selected=t.choices.find(c=>c.listener) ?? t.choices[0];
    return reply(selected.value);
  };
  const trial=await simulate(save,decide,{mindMode:'turns',minutes:48});
  assert.deepEqual(save,initial);
  assert.equal(trial.overview.sourceMode,'projects');
  assert.equal(trial.overview.mode,'turns');
  assert.ok(trial.turns.some(t=>t.heardAt));
  for (const t of trial.turns.filter(t=>t.heardAt)) {
    assert.ok(t.visit.onSite<=t.heardAt && t.visit.together<=t.heardAt);
    if (t.briefGreeting) assert.ok(t.visit.workplace);
    else assert.ok(t.visit.clear<=t.heardAt);
  }
  assert.ok(trial.turns.some(t=>t.rememberedThought));
  assert.ok(trial.turns.every(t=>t.thought && t.drives && t.personalCues && !t.rawNeeds));
  assert.doesNotMatch(JSON.stringify(trial),/work were mine alone/);
  const report=markdown(trial);
  assert.doesNotMatch(report,/work were mine alone/);
  assert.match(report,/## Resident turns/);
  assert.match(report,/## Lines heard in the simulation/);
  assert.match(report,/Shall we go for a walk/);
  const withSearch=structuredClone(trial);
  withSearch.moments.push({minute:trial.overview.start+3,text:'A search found no brine.',search:{task:'scout',found:false}});
  assert.match(markdown(withSearch),/## Looking for salt[\s\S]*A search found no brine/);
  assert.match(report,/private thought and a mood/);
  assert.match(report,/five active drives/);
  const {start,end,adults,captured}=trial.overview;
  const played={start,end,captured,through:end,live:{adults,mode:'projects'},standing:[],turns:[],goals:[]};
  const both=markdown(trial,played);
  assert.match(both,/Different inputs cannot measure model agreement/);
  assert.doesNotMatch(both,/same exact option was chosen/);
  assert.throws(()=>compare(trial,{...played,live:{adults,mode:'quiet'}}),/Different pilot/);
  assert.deepEqual(await simulate(save,decide,{mindMode:'turns',minutes:48}),trial);
  await assert.rejects(simulate(save,decide,{mindMode:'bad'}),/Unknown Mind Rebuild mode/);
});
