import test from 'node:test';
import assert from 'node:assert/strict';
import { createVillage, availableActions, startChosen, stepVillage } from './sim.mjs';
import { defaultSaltPlan, validateSaltPlan } from './engine/salt-plan.mjs';
import { finishSalt, checkSaltLoads, saltChoices, saltMotions, prepareSalt, noticeBrine } from './engine/salt.mjs';
import { crossFell, fadeFell, FELL, SPRING, SEAM, revealSite } from './engine/fell-paths.mjs';
import { route, place, clearWalk } from './engine/roads.mjs';
import { publicVillage } from './village-feed.mjs';
import { treadLines } from './public/touches.js';
import { labour } from './engine/civic.mjs';

const none=()=>{},copy=s=>JSON.parse(JSON.stringify(s));
function fixture(extra={}){
  const s=createVillage(26111,{happenings:true}),w=s.world;
  w.saltPlan=validateSaltPlan({...defaultSaltPlan(),enabled:true,minFood:0,springChance:100,seamChance:100,
    digChance:100,boilChance:100,...extra},w);
  w.saltRevision=1;
  w.minute=10*60;
  w.supplies.wood=28;
  stepVillage(s,{minutes:0});
  for(const a of s.actors){
    Object.assign(a.needs,{cold:5,hunger:12,fatigue:10,loneliness:8});
    a.action={kind:'waiting',target:a.home,remaining:0,phase:'waiting'};
  }
  return s;
}
function arrive(s,target,task,a=s.actors[0]){
  const [x,y]=place(s.map,target).at;
  a.position={x,y};
  a.action={kind:'salt',target,saltTask:task,saltRevision:1,phase:'working',remaining:0};
  return a;
}
function complete(s,target,task,a=s.actors[0]){
  s.world.minute++;
  const log=[];
  finishSalt(arrive(s,target,task,a),s,(type,text,ids,o)=>log.push(o));
  return log[0];
}
function mining(s){
  const {world:w}=s;
  complete(s,FELL,'scout');
  w.salt.built.house={};
  w.salt.boiled=w.saltPlan.prospectAfter;
  revealSite(s.map,SEAM);
  complete(s,SEAM,'prospect',s.actors[1]);
  w.salt.built.mine={};
}

test('the salt plan is opt-in and rejects impossible, malformed or destructive changes',()=>{
  const s=fixture({enabled:false});
  assert.equal(s.world.salt,undefined);
  assert.equal(s.map.fellWalks,undefined);
  assert.equal(publicVillage(s).world.saltPlan,undefined);
  for(const patch of [{mine:1},{digYield:0},{deposit:1.2},{crossings:0},{end:9,start:10},{scoutScore:NaN},
    {capacity:10},{springChance:101},{unknown:true},{reserve:81},{digMinutes:-1}]){
    assert.throws(()=>validateSaltPlan({...defaultSaltPlan(),...patch}),{status:400});
  }
  assert.throws(()=>validateSaltPlan(defaultSaltPlan(),{supplies:{salt:80},salt:{inTransit:1}}),{status:400});
});
test('a completed foraging trip can reveal a spring, without bidding or starting a project for the resident',()=>{
  const s=fixture({scout:false}),w=s.world,a=s.actors[0];
  const search=()=>[...availableActions(a,s).values()].filter(row=>row.kind==='salt');
  assert.deepEqual(search(),[]);
  assert.equal(place(s.map,SPRING),undefined);
  arrive(s,FELL,'scout');
  noticeBrine(a,s,none);
  assert.equal(w.salt.spring.by,a.name);
  assert.ok(place(s.map,SPRING));
  assert.equal(w.projects.filter(p=>p.saltWork).length,0);
  assert.ok(!w.proposals.some(p=>p.saltWork));
  const proposals=[];
  saltMotions(s.actors[1],s,(...args)=>proposals.push(args));
  assert.equal(proposals.length,0);
  saltMotions(a,s,(...args)=>proposals.push(args));
  assert.equal(proposals[0][2],'salt:house');
  assert.equal(place(s.map,SEAM),undefined);
});
test('a resident can take the scouting walk with no guaranteed find, and stale choices cannot complete',()=>{
  const s=fixture({springChance:0}),a=s.actors[0],w=s.world;
  const id=[...availableActions(a,s)].find(([,act])=>act.saltTask==='scout')?.[0];
  assert.ok(id);
  startChosen(a,s,id,{id:'salt-walk'});
  const events=stepVillage(s,{minutes:120,externalActions:true});
  assert.equal(events.filter(e=>e.outcome?.salt?.task==='scout'&&!e.outcome.salt.found).length,1);
  assert.equal(w.salt.spring,undefined);
  assert.deepEqual(w.salt.built,{});
  w.saltPlan.springChance=100;
  w.saltRevision++;
  assert.equal(complete(s,FELL,'scout',s.actors[1]),undefined);
  assert.equal(w.salt.spring,undefined);
});
test('traffic wears separate routes both ways, fades overnight and creates each permanent path exactly once',()=>{
  const s=fixture({crossings:3}),{map,world:w}=s;
  const first=map.fellWalks[0],a=map.nodes[first.from],b=map.nodes[first.to],n=map.edges.length;
  assert.ok(clearWalk(map,a,b));
  assert.deepEqual(route(map,place(map,'green').at,FELL).pts.at(-1),b);
  assert.deepEqual(route(map,b,'green').pts.slice(0,2),[b,a]);
  crossFell(s,[a],none);
  assert.equal(w.salt.wear[FELL],undefined);
  crossFell(s,[a,b],none);
  assert.equal(treadLines(map,{},w.salt)[0].worn,1/3);
  fadeFell(w);
  assert.deepEqual(w.salt.wear,{});
  crossFell(s,[b,a],none);
  crossFell(s,[a,b],none);
  assert.equal(map.edges.length,n);
  const loaded=copy(s);
  crossFell(loaded,[b,a],none);
  crossFell(loaded,[a,b],none);
  assert.equal(loaded.map.edges.length,n+1);
  assert.equal(loaded.map.edges.at(-1)[2],'path');
  assert.deepEqual(treadLines(loaded.map,{},loaded.world.salt),[]);
  assert.ok(loaded.world.salt.paths[FELL]);
  assert.deepEqual(route(loaded.map,b,'green').pts.slice(0,2),[b,a]);
  prepareSalt(loaded.world,loaded.map);
  assert.equal(loaded.map.fellWalks.length,1);
});
test('paused works wait and the original timber bill survives publication',()=>{
  const s=fixture(),{world:w,map}=s;
  complete(s,FELL,'scout');
  const a=s.actors[0];
  let work;
  saltMotions(a,s,(_kind,_score,_key,x)=>{work=x.saltWork;});
  const p={id:SPRING,key:'salt:house',kind:'salt',saltWork:copy(work),done:0,need:work.need,used:0,wood:work.wood,by:a.id};
  w.projects.push(p);
  Object.assign(a.action,{kind:'work',job:'build',target:SPRING,saltProject:p.key});
  w.saltPlan.houseWood=12;
  w.saltPlan.enabled=false;
  labour(a,s,none);
  assert.equal(p.done,0);
  w.saltPlan.enabled=true;
  w.supplies.wood=w.saltPlan.woodFloor;
  labour(a,s,none);
  assert.equal(p.done,0);
  w.supplies.wood=26;
  for(let i=0;i<20;i++)labour(a,s,none);
  assert.equal(w.supplies.wood,26-work.wood);
  assert.equal(place(map,SPRING).saltWorks,'house');
  assert.equal(w.salt.built.house.wood,work.wood);
});
test('pausing trail wear preserves progress and returns town shortcuts to their usual threshold',()=>{
  const s=fixture({townCrossings:24,crossings:11}),{world:w,map}=s;
  const {from,to}=map.fellWalks[0],walk=[map.nodes[from],map.nodes[to]];
  const wear={'green|storehouse':6};
  crossFell(s,walk,none);
  assert.equal(treadLines(map,wear,publicVillage(s).world.salt)[0].worn,0.25);
  w.saltPlan.enabled=false;
  fadeFell(w);
  crossFell(s,walk,none);
  const lines=treadLines(map,wear,publicVillage(s).world.salt);
  assert.equal(lines[0].worn,0.5);
  assert.equal(lines[1].worn,1/11);
  assert.equal(w.salt.walkRules.townCrossings,24);
});
test('a finite deposit, return journey, storage limit and reload all conserve salt',()=>{
  let s=fixture({deposit:5,prospectAfter:0,shifts:5,maintenance:1});
  mining(s);
  const out=complete(s,SEAM,'dig');
  assert.equal(out.salt.amount,4);
  assert.equal(s.world.salt.remaining,1);
  assert.equal(s.world.salt.inTransit,4);
  assert.equal(s.world.supplies.salt,0);
  assert.equal(s.world.supplies.wood,27);
  s=copy(s);
  const w=s.world;
  w.saltPlan.deposit=500;
  prepareSalt(w,s.map);
  assert.equal(w.salt.remaining,1);
  stepVillage(s,{minutes:110,externalActions:true});
  assert.equal(w.supplies.salt,4);
  assert.equal(w.salt.inTransit,0);
  w.saltPlan.target=4;
  assert.equal(complete(s,SEAM,'dig'),undefined);
  w.saltPlan.target=5;
  assert.equal(complete(s,SEAM,'dig').salt.amount,1);
  assert.equal(w.salt.remaining,0);
  s.actors[0].action.remaining=0;
  checkSaltLoads(s,none);
  assert.equal(w.salt.lost,1);
  assert.equal(w.salt.mined,w.salt.delivered+w.salt.lost);
  assert.equal(complete(s,SEAM,'dig'),undefined);
});
test('failed attempts spend fuel, respect reserves and produce no salt',()=>{
  const s=fixture({boilChance:0,prospectAfter:0,digChance:0}),w=s.world;
  mining(s);
  const a=s.actors[0],offers=[];
  w.supplies.wood=w.saltPlan.woodFloor;
  saltChoices(a,s,(_id,choice)=>offers.push(choice));
  assert.ok(!offers.some(o=>o.saltTask==='boil'));
  assert.equal(complete(s,SPRING,'boil'),undefined);
  w.supplies.wood++;
  assert.equal(complete(s,SPRING,'boil').salt.amount,0);
  assert.equal(complete(s,SEAM,'dig').salt.amount,0);
  assert.equal(w.supplies.wood,w.saltPlan.woodFloor);
  assert.equal(w.salt.remaining,w.saltPlan.deposit);
  assert.equal(w.salt.empty,2);
  assert.equal(w.salt.inTransit,0);
});
test('local salt improves a fish cure only when salt and room are available',()=>{
  for(const [stock,reserve,space,used] of [[0,0,6,0],[2,2,6,0],[1,0,4,0],[1,0,5,1]]){
    const s=fixture({reserve}),w=s.world,a=s.actors[0];
    Object.assign(w.supplies,{salt:stock,fish:2,preserved:w.capacity.preserved-space});
    a.action={kind:'work',job:'cureFish',target:'hall',phase:'working',remaining:1};
    stepVillage(s,{minutes:1,externalActions:true});
    assert.equal(w.salt.used,used);
    assert.equal(w.supplies.salt,stock-used);
    assert.equal(a.action.carrying.preserved,4+used);
  }
});
