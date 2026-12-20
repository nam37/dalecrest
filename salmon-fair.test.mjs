import test from 'node:test';
import assert from 'node:assert/strict';
import { createVillage,availableActions,startChosen,stepVillage } from './sim.mjs';
import { defaultFairPlan,validateFairPlan } from './engine/fair-plan.mjs';
import { fairChoices,tickFair,finishFair,fairMotion } from './engine/salmon-fair.mjs';
import { festivalDates,tickFestival } from './engine/festival.mjs';
import { outingResult } from './engine/foraging.mjs';
import { place } from './engine/roads.mjs';
import { publicVillage } from './village-feed.mjs';
import { visitorsOf } from './public/travellers.js';
import { createFestivalGreen } from './public/festival-green.js';

const none=()=>{},DAY=1440,f=festivalDates(100*DAY);
const save=s=>JSON.parse(JSON.stringify(s));
function fixture(change=()=>{}){
  const s=createVillage(26111,{happenings:true,interests:true});
  const {world:w}=s;
  const plan=defaultFairPlan();
  plan.enabled=true;
  plan.minFood=0;
  plan.visitors.forEach(v=>v.chance=100);
  change(plan);
  w.fairPlan=validateFairPlan(plan,w);
  w.fairRevision=3;
  w.minute=f.making+360;
  Object.assign(w.supplies,{wood:26,grain:0,willow:1});
  tickFestival(s,none);
  tickFair(s,none);
  for(const a of s.actors){
    const [x,y]=place(s.map,'green').at;
    Object.assign(a,{position:{x,y},action:{kind:'waiting',phase:'waiting',target:'green',remaining:0}});
    Object.assign(a.needs,{cold:5,hunger:15,fatigue:10,loneliness:8});
  }
  return s;
}
function choices(s,a=s.actors[0]){
  const items=[];
  fairChoices(a,s,(_,action)=>items.push(action));
  return items;
}
function select(s,id,task='make',a=s.actors[0]){
  return choices(s,a).find(x=>x.fair.id===id&&x.fair.task===task);
}
function complete(s,action,a=s.actors[0]){
  assert.ok(action);
  a.action={...action,phase:'working',remaining:0};
  s.world.minute+=action.remaining;
  const events=[];
  finishFair(a,s,(type,text,ids,o)=>events.push(o));
  return events[0];
}
function market(s){
  s.world.minute=f.starts;
  tickFestival(s,none);
  tickFair(s,none);
}
test('the fair is opt-in, respects the calendar and preserves the festival and private plan',()=>{
  const s=fixture(p=>p.enabled=false);
  assert.equal(s.world.festival.fair,undefined);
  assert.equal(choices(s).length,0);
  s.world.minute=f.making+600; // The traditional decoration session opens at 2 pm.
  assert.ok([...availableActions(s.actors[0],s).values()].some(a=>a.festivalTask==='carve'));
  const open=fixture();
  assert.equal(publicVillage(open).world.fairPlan,undefined);
  assert.equal(publicVillage(open).world.fairSeasonPlan,undefined);
  const stale=select(open,'carving');
  open.world.fairPlan.enabled=false;
  assert.equal(complete(open,stale),undefined);
  open.world.fairPlan.enabled=true;
  open.world.minute=f.ends;
  assert.equal(choices(open).length,0);
  assert.equal(complete(open,stale),undefined);
});
test('published grades, milestones, material reserves and visitor offers are validated',()=>{
  const s=fixture();
  for(const mutate of [
    p=>p.crafts[0].cost=0,p=>p.crafts[0].score=Infinity,p=>p.crafts[0].input='grain',
    p=>p.crafts[0].skill='missing/node',p=>p.crafts[0].id='constructor',p=>p.crafts[0].tiers[1].after=1,
    p=>p.visitors[0].offers[0].price=40,p=>p.visitors[0].offers[0].quality=5,
    p=>p.visitors[0].offers[0].craft='ghost',p=>p.visitors[0].item='willow',p=>p.visitors[1].name=p.visitors[0].name,
    p=>p.startHour=p.endHour,p=>p.requireVote='true',p=>p.bad=true
  ]){
    const plan=defaultFairPlan();
    mutate(plan);
    assert.throws(()=>validateFairPlan(plan,s.world),{status:400});
  }
  const gated=fixture(p=>{p.crafts[0].skill='pipe/tune';});
  assert.equal(select(gated,'carving'),undefined);
  gated.actors[0].skillProgress={pipe:{counts:{practice:5}}};
  assert.ok(select(gated,'carving'));
  const reserved=fixture(p=>p.minFood=3);
  reserved.world.supplies.bread=reserved.world.supplies.preserved=0;
  assert.equal(choices(reserved).length,0);
});
test('removing a recipe waits for any pending work and unsold stock, even during a pause',()=>{
  const s=fixture(),w=s.world,plan=defaultFairPlan();
  plan.visitors=[];
  plan.crafts.shift();
  w.fairPlan.enabled=false;
  assert.throws(()=>validateFairPlan(plan,w),/preparation ends/);
  w.fairPlan.enabled=true;
  complete(s,select(s,'carving'));
  market(s);
  assert.throws(()=>validateFairPlan(plan,w),/remain in stock/);
  w.fairStock=[];
  assert.equal(validateFairPlan(plan,w),plan);
});
test('making is voluntary, claims ingredients, earns grades once and survives a reload in flight',()=>{
  let s=fixture(),a=s.actors[0];
  const key=[...availableActions(a,s)].find(([,x])=>x.fair?.id==='carving'&&x.fair.task==='make')[0];
  const original=s.world.supplies.wood;
  const selected=startChosen(a,s,key,{id:'77'});
  assert.equal(s.world.supplies.wood,original);
  stepVillage(s,{minutes:10,externalActions:true});
  s=save(s);a=s.actors[0];
  assert.equal(s.world.fairStock.length,0);
  const events=stepVillage(s,{minutes:selected.action.remaining+1,externalActions:true});
  assert.equal(events.filter(e=>e.outcome?.fair?.task==='make').length,1);
  assert.equal(s.world.supplies.wood,original-1);
  assert.equal(s.world.festival.contributions.length,0);
  assert.equal(a.fairCrafts.carving.count,1);
  s.world.fairPlan.crafts[0].cost=9;
  const o=complete(s,select(s,'carving'));
  assert.equal(o.fair.advanced,true);
  assert.equal(o.fair.piece.quality,2);
  assert.deepEqual(o.stockDelta,{wood:-1});
  finishFair(a,s,none);
  assert.equal(s.world.fairStock.length,2);
  const action=select(s,'carving');
  s.world.supplies.wood=11;
  a.action={...action,phase:'travelling'};
  assert.equal(select(s,'carving','make',s.actors[1]),undefined);
  s.world.supplies.wood=10;
  assert.equal(complete(s,action),undefined);
  assert.equal(a.fairCrafts.carving.count,2);
});
test('a visitor can arrive without permission to trade, or decline to come at all',()=>{
  const s=fixture();
  assert.equal(fairMotion(s.world).key,'fair:1312');
  complete(s,select(s,'carving'));
  market(s);
  assert.equal(s.world.festival.fair.visitors.length,3);
  assert.equal(choices(s).length,0);
  assert.equal(fairMotion(s.world),undefined);
  const empty=fixture(p=>{p.requireVote=false;p.visitors.forEach(v=>v.chance=0);});
  empty.world.festival.fair.reputation=20;
  market(empty);
  assert.equal(empty.world.festival.fair.visitors.length,0);
});
test('a single graded piece exchanges once, consumes finite cargo and respects full stores and closing time',()=>{
  const s=fixture(p=>{
    p.requireVote=false;
    p.visitors.length=1;
    Object.assign(p.visitors[0],{stock:6,offers:[{craft:'carving',price:4,demand:1,quality:2}]});
  });
  const w=s.world;
  complete(s,select(s,'carving'));
  complete(s,select(s,'carving'));
  market(s);tickFair(s,none);
  const visitors=w.festival.fair.visitors;
  assert.equal(visitors.length,1);
  assert.equal(visitorsOf(s.map,w,w.minute).walkers.filter(v=>v.role==='merchant').length,1);
  const view=createFestivalGreen();
  view.update(s.map,w,s.actors);
  assert.ok(view.stall);
  const deal=select(s,'carving','trade');
  assert.equal(deal.fair.amount,6);
  s.actors[0].action=deal;
  assert.equal(select(s,'carving','trade',s.actors[1]),undefined);
  w.supplies.grain=w.capacity.grain-5;
  assert.equal(complete(s,deal),undefined);
  assert.equal(w.fairStock.length,2);
  assert.equal(visitors[0].stock,6);
  w.supplies.grain=0;
  const o=complete(s,deal);
  assert.equal(o.fair.piece.quality,2);
  assert.equal(w.supplies.grain,6);
  assert.equal(w.fairStock.length,1);
  assert.equal(visitors[0].stock,0);
  assert.equal(visitors[0].offers[0].demand,0);
  assert.equal(complete(s,deal,s.actors[1]),undefined);
  assert.equal(w.supplies.grain,6);
  w.minute=f.ends;
  tickFestival(s,none);tickFair(s,none);tickFair(s,none);
  assert.equal(w.fairHistory.length,1);
  assert.equal(w.fairReputation,2);
  assert.deepEqual(w.fairHistory[0].imports,{grain:6});
  assert.equal(choices(s).length,0);
  view.update(s.map,w,s.actors);
  assert.equal(view.stall,undefined);
});
test('keeping casks or traps takes real pieces and cannot produce fish on a failed outing',()=>{
  const s=fixture(), w=s.world;
  const capacity=w.capacity.preserved;
  const original=w.supplies.preserved;
  complete(s,select(s,'cooper'));
  complete(s,select(s,'cooper','keep'));
  assert.equal(w.capacity.preserved,capacity+6);
  assert.equal(w.supplies.preserved,original);
  w.supplies.willow=0;
  assert.equal(select(s,'putcher'),undefined);
  complete(s,select(s,'putcher','gather'));
  assert.equal(w.supplies.willow,1);
  complete(s,select(s,'putcher'));
  complete(s,select(s,'putcher','keep'));
  assert.equal(w.fairStock.length,0);
  assert.equal(w.fairTrap.bonus,2);
  w.salmonRun={year:f.year};
  w.supplies.fish=0;
  const fisher={id:'angler',action:{salmonNet:true,job:'fish'}};
  assert.deepEqual(outingResult(fisher,{...s,fishingFailureRate:1},{}).makes,{});
  const trap=w.fairTrap;
  for(let i=0;i<15;i++){
    w.minute+=DAY;
    delete w.fairTrap;
    const haul=outingResult(fisher,s,{}).makes.fish;
    w.fairTrap=trap;
    assert.equal(outingResult(fisher,s,{}).makes.fish,haul?haul+2:undefined);
  }
});
