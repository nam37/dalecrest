import test from 'node:test';
import assert from 'node:assert/strict';
import { createVillage } from './sim.mjs';
import { runCatalogCommand } from './admin-catalog.mjs';

function fixture(domain='buildings'){
  const live=createVillage(42);
  live.world.mortal=false;
  const history=[], drafts=new Map(), tests=new Map();
  const db={async query(sql,args=[]){
    if(domain==='fair'||domain==='salt')sql=sql.replaceAll('dalecrest.'+domain+'_', 'dalecrest.building_');
    let rows=[];
    if(sql.includes('FROM dalecrest.world')) rows=[{state:live.world}];
    else if(sql.includes('FROM dalecrest.map'))rows=[{state:live.map}];
    else if(sql.includes('FROM dalecrest.actors'))rows=live.actors.map(state=>({state,parts:{}}));
    else if(sql.includes('FROM dalecrest.building_revisions'))rows=history;
    else if(sql.includes('FROM dalecrest.building_drafts'))rows=drafts.has(args[0])?[drafts.get(args[0])]:[];
    else if(sql.includes('INSERT INTO dalecrest.building_drafts')){
      const [operator,revision,config,version]=args;
      if(version===(drafts.get(operator)?.version??0)){
        const draft={revision,config:structuredClone(config),version:version+1};
        drafts.set(operator,draft);
        rows=[draft];
      }
    }else if(sql.includes('INSERT INTO dalecrest.building_previews')){
      const [operator,token,proposal]=args;
      tests.set(operator,{token,proposal:structuredClone(proposal)});
    }else if(sql.includes('FROM dalecrest.building_previews')) rows=[tests.get(args[0])];
    else if(sql.includes('INSERT INTO dalecrest.building_revisions')){
      const [revision,minute,operator,reason,before,config]=args;
      history.push({revision,minute,operator,reason,before,config});
    }else if(sql.includes('UPDATE dalecrest.world'))live.world=args[0];
    else assert.fail(sql);
    return {rows:JSON.parse(JSON.stringify(rows))};
  }};
  return {live,history,call:(op,input={},operator='alice')=>runCatalogCommand(db,domain+'-'+op,input,operator)};
}

test('saltworks trials compare isolated villages, including roads, and require the exact tested plan to publish',async()=>{
  const {live,history,call}=fixture('salt'),before=structuredClone(live);
  const {config:draft,revision:expected,settings}=await call('config');
  assert.equal(draft.enabled,false);
  assert.equal(settings.Discovery.springChance[1],draft.springChance);
  draft.enabled=true;
  const body={draft,version:0,expected};
  assert.equal((await call('save',body)).version,1);
  await assert.rejects(call('save',body),{status:409});
  assert.equal((await call('config',{},'bob')).saved,undefined);
  const {hash,trial}=await call('preview',body);
  assert.deepEqual(before,live);
  assert.equal(trial.current.counts.path,0);
  assert.equal(trial.current.counts.scout,0);
  assert.ok(trial.draft.counts.scout>0);
  assert.equal(trial.draft.counts.spring,1);
  assert.equal(trial.draft.counts.mine,1);
  assert.ok(trial.draft.counts.delivery>0);
  const next={...body,hash,reason:'Open salt exploration'};
  await assert.rejects(call('publish',next,'bob'),{status:409});
  await assert.rejects(call('publish',{...next,draft:{...draft,crossings:10}}),{status:409});
  live.world.fairRevision=2;
  await assert.rejects(call('publish',next),{status:409});
  delete live.world.fairRevision;
  assert.equal((await call('publish',next)).revision,1);
  await assert.rejects(call('publish',next),{status:409});
  assert.equal(history[0].before.enabled,false);
  assert.deepEqual(live.world,{...before.world,saltPlan:draft,saltRevision:1});
});

test('a private fair rehearsal preserves the live village and binds approval to the exact plan and dependencies',async()=>{
  const {live,history,call}=fixture('fair');
  const before=structuredClone(live);
  const {config:draft,revision:expected}=await call('config');
  assert.equal(draft.enabled,false);
  draft.enabled=true;
  draft.visitors[0].chance=100;
  const body={draft,version:0,expected};
  assert.equal((await call('save',body)).version,1);
  await assert.rejects(call('save',body),{status:409});
  assert.equal((await call('config',{},'bob')).saved,undefined);
  const {hash,trial}=await call('preview',body);
  assert.deepEqual(before,live);
  assert.equal(trial.current.counts.visitors,0);
  assert.ok(trial.draft.counts.visitors>=1);
  assert.ok(trial.draft.counts.proposals>=1);
  const next={...body,hash,reason:'Try the craft market'};
  await assert.rejects(call('publish',next,'bob'),{status:409});
  await assert.rejects(call('publish',{...next,draft:{...draft,requireVote:false}}),{status:409});
  live.world.buildingRevision=1;
  await assert.rejects(call('publish',next),{status:409});
  delete live.world.buildingRevision;
  assert.equal((await call('publish',next)).revision,1);
  await assert.rejects(call('publish',next),{status:409});
  assert.equal(history[0].before.enabled,false);
  assert.deepEqual(live.world,{...before.world,fairPlan:draft,fairRevision:1});
});

test('upgrade drafts are private, versioned and never applied by preview',async()=>{
  const {live,call,history}=fixture();
  const before=structuredClone(live);
  const {config:draft,revision:expected,sites}=await call('config');
  assert.equal(draft.enabled,false);
  assert.ok(sites.some(s=>s.id==='mill'));
  draft.enabled=true;
  const body={expected,draft,version:0};
  await assert.rejects(call('save',{...body,expected:4}),{status:409});
  assert.equal((await call('save',body)).version,1);
  await assert.rejects(call('save',body),{status:409});
  assert.deepEqual((await call('config')).saved.config,draft);
  assert.equal((await call('config',{},'bob')).saved,undefined);
  const {hash,trial}=await call('preview',body);
  assert.equal(trial.days,5);
  assert.equal(trial.current.counts.proposed,0);
  assert.ok(trial.draft.counts.proposed>0);
  assert.deepEqual(live,before);
  const publish={...body,hash,reason:'  Offer workshops  '};
  await assert.rejects(call('publish',publish,'bob'),{status:409});
  await assert.rejects(call('publish',{...publish,reason:' '}),{status:400});
  await assert.rejects(call('publish',{...publish,draft:{...draft,enabled:false}}),{status:409});
  live.world.skillRevision=2;
  await assert.rejects(call('publish',publish),{status:409});
  delete live.world.skillRevision;
  assert.equal((await call('publish',publish)).revision,1);
  await assert.rejects(call('publish',publish),{status:409});
  assert.equal(history[0].reason,'Offer workshops');
  assert.equal(history[0].before.enabled,false);
  assert.deepEqual(live.world,{...before.world,buildingPlan:draft,buildingRevision:1});
  assert.deepEqual(live.map,before.map);
  assert.deepEqual(live.actors,before.actors);
});
