import test from 'node:test';
import assert from 'node:assert/strict';
import { createVillage, stepVillage, availableActions } from './sim.mjs';
import { defaultBuildingPlan, validateBuildingPlan, viableUpgrade } from './engine/building-upgrades.mjs';
import { civicChoices, enactCivicChoice } from './engine/civic-news.mjs';
import { ballotOffers, recordBallot, tick, labour, affairs } from './engine/civic.mjs';
import { place } from './engine/roads.mjs';
import { wear } from './engine/workday.mjs';
import { publicVillage } from './village-feed.mjs';

const emit=()=>{};
const reload=s=>JSON.parse(JSON.stringify(s));
function village(){
  const state=createVillage(42,{happenings:true,interests:true});
  const {world}=state;
  world.buildingPlan=defaultBuildingPlan();
  world.buildingPlan.enabled=true;
  world.buildingRevision=1;
  for(const level of world.buildingPlan.levels)level.condition=100;
  return state;
}
function motion(state,id){
  const actor=state.actors.find(a=>a.trade===level(state,id).trade);
  const menu=new Map();
  civicChoices(actor,state,menu);
  return {actor,action:[...menu.values()].find(a=>a.proposalKey?.startsWith('upgrade:'+id+':') && a.verb==='raise')};
}
const level=(s,id)=>s.world.buildingPlan.levels.find(l=>l.id===id);
function vote(state,id,choice='support'){
  const {actor,action}=motion(state,id);
  assert.ok(action,id);
  const {actors,world}=state;
  actor.action=action;
  enactCivicChoice(actor,state,emit);
  const p=world.proposals.at(-1);
  p.supporters=actors.map(a=>a.id);
  for(const a of actors)a.action={kind:'meeting',phase:'working',target:'hall'};
  world.minute+=20-world.minute%20;
  tick(state,emit,()=>0.5);
  world.minute=world.moot.at;
  tick(state,emit,()=>0.5,undefined,{externalBallots:true});
  for(const a of actors)assert.ok(recordBallot(a,state,ballotOffers(a,state).find(b=>b.choice===choice),{source:'test'}));
  world.minute+=40;
  tick(state,emit,()=>0.5);
  return world.projects.at(-1);
}
function finish(state,p){
  const a=state.actors.find(a=>a.trade==='mend');
  a.action={job:'build',target:p.id};
  state.world.supplies.wood=p.wood-p.used;
  for(let i=0;i<=p.need && state.world.projects.includes(p);i++)labour(a,state,emit);
  assert.equal(state.world.supplies.wood,0);
  assert.equal(state.world.projects.includes(p),false);
}
test('level validation catches invalid bills, storage, missing skills and dependency cycles',()=>{
  const {world}=village();
  assert.ok(validateBuildingPlan(world.buildingPlan,world));
  for(const changes of [{wood:-1},{batches:0},{minutes:NaN},{id:'gears'},{after:'brick'},
    {requires:'gears'},{skill:'unknown/missing'},{storage:100},{bonus:1}]){
    const plan=defaultBuildingPlan();
    Object.assign(plan.levels.find(l=>l.id==='stones'),changes);
    assert.throws(()=>validateBuildingPlan(plan,world),{status:400});
  }
});

test('a proposal needs its trade, condition, population and skill, and a current revision',()=>{
  const s=village(), l=level(s,'stones');
  s.world.buildingPlan.enabled=false;
  assert.equal(motion(s,'stones').action,undefined);
  s.world.buildingPlan.enabled=true;
  l.condition=10;
  assert.equal(motion(s,'stones').action,undefined);
  l.condition=100;
  l.minAdults=99;
  assert.equal(motion(s,'stones').action,undefined);
  l.minAdults=1;
  l.skill='pipe/tune';
  const {actor,action}=motion(s,'stones');
  assert.equal(action,undefined);
  actor.skillProgress={pipe:{counts:{practice:5}}};
  actor.action=motion(s,'stones').action;
  assert.match(actor.action.reason,/15 shifts.*12 bundles/);
  s.world.buildingRevision++;
  enactCivicChoice(actor,s,emit);
  assert.equal(s.world.proposals.length,0);
  assert.equal(publicVillage(s).world.buildingPlan,undefined);
});

test('rejection changes nothing and agreement pins costs through reload without demolishing the mill',()=>{
  const rejected=village();
  const wood=rejected.world.supplies.wood;
  assert.equal(vote(rejected,'stones','oppose'),undefined);
  assert.equal(rejected.world.supplies.wood,wood);
  assert.equal(rejected.world.improvements,undefined);

  const s=village(), capacity=s.world.capacity.flour;
  const p=vote(s,'stones');
  assert.equal(p.id,'mill');
  assert.ok(!viableUpgrade(s,p.upgrade));
  assert.match(affairs(s).works[0].title,/Improved millstones/);
  level(s,'stones').wood=77;
  s.world.buildingPlan.enabled=false;
  s.actors[0].action={job:'build',target:p.id};
  s.world.supplies.wood=0;
  labour(s.actors[0],s,emit);
  assert.equal(p.done,0);
  s.world.supplies.wood=12;
  labour(s.actors[0],s,emit);
  assert.equal(p.used,1);
  assert.equal(place(s.map,'mill').stage,2);
  const saved=reload(s);
  finish(saved,saved.world.projects[0]);
  assert.equal(saved.world.improvements.mill.level.wood,12);
  assert.equal(saved.world.capacity.flour,capacity+24);
  saved.world.buildingPlan.enabled=true;
  assert.equal(motion(saved,'gears').action,undefined);
  finish(saved,vote(saved,'bench'));
  finish(saved,vote(saved,'gears'));
  assert.equal(saved.world.capacity.flour,capacity+48);
  assert.deepEqual(saved.world.improvements.mill.path,['stones','gears']);
  assert.equal(place(saved.map,'mill').improvement.level,3);
  assert.equal(motion(saved,'stones').action,undefined);
});

test('custom branches compete for the same site and completed paths keep their meaning',()=>{
  const s=village(), {world}=s, {levels}=world.buildingPlan;
  levels.push({...level(s,'stones'),id:'wheel',name:'New wheel',wood:3,shifts:1,crew:1,storage:2});
  assert.ok(validateBuildingPlan(world.buildingPlan,world));
  assert.ok(motion(s,'stones').action);
  const project=vote(s,'wheel');
  assert.equal(project.crew,1);
  assert.equal(motion(s,'stones').action,undefined);
  finish(s,project);
  assert.equal(world.improvements.mill.level.id,'wheel');
  assert.equal(motion(s,'stones').action,undefined);
  assert.equal(motion(s,'gears').action,undefined);

  const next={...level(s,'wheel'),id:'axle',after:'wheel',name:'Stronger axle'};
  levels.push(next);
  finish(s,vote(s,'axle'));
  assert.ok(validateBuildingPlan(world.buildingPlan,world));
  level(s,'wheel').enabled=false;
  assert.ok(validateBuildingPlan(world.buildingPlan,world));
  // Even a disabled ancestor still counts as a completed prerequisite.
  Object.assign(level(s,'wheel'),{after:'stones',storage:24});
  next.storage=24;
  assert.throws(()=>validateBuildingPlan(world.buildingPlan,world),/completed path/);
});

test('a carpenter creates a real workshop with a higher repair budget and a fallback at the hall',()=>{
  const s=village(), {world,map}=s;
  const site=vote(s,'bench');
  assert.equal(place(map,site.id).stage,0);
  finish(s,site);
  assert.equal(motion(s,'bench').action,undefined);
  assert.equal(world.carpentrySite,site.id);
  world.minute=720;
  world.supplies.repair=6;
  for(const id in world.condition)world.condition[id]=60;
  wear(s,emit);
  assert.equal(world.supplies.repair,0);
  const actor=s.actors.find(a=>a.trade==='mend');
  actor.action={kind:'waiting',phase:'waiting',target:'hall',remaining:0};
  const job=()=>[...availableActions(actor,s).values()].find(a=>a.job==='mend');
  assert.equal(job().target,site.id);
  assert.equal(job().remaining,70);
  world.condition[site.id]=0;
  assert.equal(job().target,'hall');
  world.supplies.repair=6;
  wear(s,emit);
  assert.equal(world.supplies.repair,3);
});

test('mill and oven shifts scale throughput without skipping input, fuel or delivery checks',()=>{
  const s=village(),{world,map,actors}=s;
  level(s,'brick').fuel=2;
  finish(s,vote(s,'stones'));
  finish(s,vote(s,'brick'));
  world.minute=720;
  Object.assign(world.supplies,{grain:20,flour:0,bread:0,wood:6});
  function shift(job,target){
    const a=actors.find(actor=>actor.trade===job);
    const [x,y]=place(map,target).at;
    a.position={x,y};
    a.action={kind:'work',job,target,phase:'working',remaining:1,label:job};
    return stepVillage(s,{minutes:1,externalActions:true}).find(e=>e.outcome?.job===job)?.outcome;
  }
  assert.deepEqual(shift('mill','mill').stockDelta,{grain:-8,flour:12});
  const bake=shift('bake','oven');
  assert.equal(bake.status,'produced');
  assert.equal(world.supplies.wood,4);
  assert.equal(world.supplies.flour,4);
  assert.equal(actors.find(a=>a.trade==='bake').action.carrying.bread,20);
  assert.equal(world.supplies.bread,0);
});
