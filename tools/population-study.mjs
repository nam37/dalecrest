// Isolated July village. No connections, planner requests or writes to the source save.
// node tools/population-study.mjs .local/harvest-1313.json 30 stress 0 1096
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stepVillage } from '../sim.mjs';
import { dateOf,formatDate } from '../engine/calendar.mjs';
import { newcomer } from '../engine/people.mjs';
import { addPlace,extendLane,pickLot } from '../engine/sites.mjs';
import { place,placesOf,touch } from '../engine/roads.mjs';
import { applyAgriculture,defaultAgriculture } from '../engine/agriculture.mjs';
import { PEAS_RIPE,LATE_PEAS_RIPE } from '../engine/smallholding.mjs';
import { farmJobs } from '../engine/commodities.mjs';
import { defaultBuildingPlan,validateBuildingPlan } from '../engine/building-upgrades.mjs';
import { defaultFairPlan,validateFairPlan } from '../engine/fair-plan.mjs';
import { defaultSaltPlan,validateSaltPlan } from '../engine/salt-plan.mjs';

const [input,nText,scenario='stress',seedText='0',duration='1096',mode,trace] = process.argv.slice(2);
assert.ok(!mode || mode==='upgrades' || mode==='fair'||mode==='salt');
const withFair=mode==='fair'||mode==='salt';
const n=Number(nText), seed=Number(seedText), days=Number(duration), DAY=1440;
assert.ok(Number.isInteger(n) && n>=12 && n<=60 && Number.isInteger(seed) && seed>=0 && Number.isInteger(days) && days>=0);
assert.ok(['stress','normal','reverse'].includes(scenario));
const state=JSON.parse(readFileSync(input,'utf8'));
const {world:w,map,actors}=state;
const children=()=>Object.values(w.cottages).flatMap(c=>c.children??[]);
assert.equal(actors.length,24);
assert.equal(formatDate(w.minute),'1 July 1313');
const firstYear=dateOf(w.minute).year;
w.mortal=true;
let x=49117+seed;
const random=()=> (x=(Math.imul(x,1664525)+1013904223)>>>0)/4294967296;
const homes=()=>placesOf(map,'cottage').filter(p=>!actors.some(a=>a.home===p.id) && !w.cottages[p.id]?.children?.length);
const green=place(map,'green');
function housing() {
  const vacant=homes()[0];
  if (vacant) return vacant;
  const score=lot=> -Math.hypot(lot.x-green.x,lot.y-green.y);
  for(let i=0;i<16;i++){
    const lot=pickLot(map,'cottage',score) ?? pickLot(map,'cottage',score,{turned:true});
    if(lot) return addPlace(map,'cottage',lot,{road:lot.road,founded:w.minute});
    extendLane(map,random);
  }
  throw Error('No cottage site at '+actors.length);
}
// The July snapshot has one unfinished cottage for a single lodger. Finish it
// in the starting fixture, and only vary unpartnered adults, keeping families intact.
for(const p of w.projects) {
  assert.equal(p.kind,'cottage');
  const site=place(map,p.id);
  site.stage=2;
  touch(map);
}
w.projects=[];
while(actors.length>n) {
  const index=actors.findLastIndex(a=>!a.spouse && !w.cottages[a.home]?.children?.length);
  assert.ok(index>=0);
  actors.splice(index,1);
}
function settle(a) {
  const site=housing();
  a.home=site.id;
  if (a.trade==='weave') a.workplace=a.home;
  a.position={x:site.at[0],y:site.at[1]};
  a.action={kind:'idle',target:a.home,remaining:0,phase:'working',label:'Starting the day'};
}
for(const a of actors) if(a.home==='hall') settle(a);
while(actors.length<n) {
  const a=newcomer(state,random);
  settle(a);
  actors.push(a);
  w.arrivals++;
  if(a.name.split(' ')[0]===w.nextFemaleArrivalName) delete w.nextFemaleArrivalName;
}
assert.equal(new Set(actors.map(a=>a.id)).size,n);
assert.ok(actors.every(a=>place(map,a.home)?.kind==='cottage'));
assert.equal(children().length,9);
w.seed=(w.seed+seed*7919)>>>0;
applyAgriculture(state,{...defaultAgriculture(),enabled:true});
w.agricultureRevision=1;
if(mode) {
  w.buildingPlan=validateBuildingPlan({...defaultBuildingPlan(),enabled:true},w);
  w.buildingRevision=1;
}
if(mode==='salt'){
  w.saltPlan=validateSaltPlan({...defaultSaltPlan(),enabled:true},w);
  w.saltRevision=1;
}
if(withFair){
  assert.ok(w.happenings && w.festivalEnabled!==false);
  w.fairPlan=validateFairPlan({...defaultFairPlan(),enabled:true},w);
  w.fairRevision=1;
}
stepVillage(state,{minutes:0,allowImmigration:false});
const opening=new Set(actors.map(a=>a.id));
const trades=()=>Object.fromEntries([...new Set(actors.map(a=>a.trade))].sort().map(t=>[t,actors.filter(a=>a.trade===t).length]));
const label=()=>formatDate(w.minute);
const initial={n,scenario,seed,days,start:label(),trades:trades(),children:children().length,homes:new Set(actors.map(a=>a.home)).size};
const totals={births:0,grown:0,deaths:0,departures:0,illness:0,immigrants:0,grain:0,fish:0,turnips:0,plots:0,game:0,hunts:0,trips:0};
const losses=[];
function phase() {
  const {year,month}=dateOf(w.minute);
  const offset=year-firstYear-Number(month<4);
  if(scenario==='normal' || offset>2) return 'normal';
  if(offset===2) return 'both';
  return (offset===0)===(scenario==='stress')?'crop':'fish';
}
let poor,prior,damaged,fruitYear,before;
function change(regime){
  prior=regime;
  poor=['crop','both'].includes(regime);
  state.fishingFailureRate=['fish','both'].includes(regime)?0.5:0;
  state.cropYieldFactor=poor?0.5:1;
  if(poor) {
    for(const id in w.fields) w.fields[id]*=0.25;
    // The first July already has carryover from spring. Later years keep
    // all stores actually built up by the village.
    if(w.minute===start) for(const id of ['grain','flour']) w.supplies[id]=Math.floor(w.supplies[id]/4);
  }
}
function lossesAtMinute(){
  if(!poor) return;
  const {garden,orchard:{fruit}}=w.smallholding;
  if(fruit && fruitYear!==fruit.year) {
    fruit.remaining=Math.floor(fruit.remaining/2);
    fruitYear=fruit.year;
  }
  if(garden.sownAt!=null && garden.sownAt!==damaged && w.minute-garden.sownAt>=(garden.late?LATE_PEAS_RIPE:PEAS_RIPE)){
    damaged=garden.sownAt;
    garden.picked+=Math.floor(((garden.tended?farmJobs.harvestPeas.maximumOutput.peas:4)-garden.picked)/2);
  }
  if(w.minute%DAY===359) before={...w.fields};
  if(w.minute%DAY===360 && before) for(const [k,v] of Object.entries(before))
    w.fields[k]-=0.75*Math.max(0,w.fields[k]-v);
}
const start=w.minute;
// Optional, read-only diagnostic. Count minutes with a buyer, an eligible
// piece and sufficient cargo, then check whether the payment fits in store.
let windows;
function watchFair(){
  lossesAtMinute();
  const f=w.festival;
  if(!f?.fair?.approved || w.minute<f.starts || w.minute>=f.ends)return;
  windows??={minutes:0,withBuyer:0,withRoom:0,room:{}};
  windows.minutes++;
  let buyer=false,room=false;
  for(const v of f.fair.visitors){
    const free=w.capacity[v.item]-w.supplies[v.item];
    const slots=windows.room[v.item]??={max:0,minPrice:null};
    slots.max=Math.max(slots.max,free);
    for(const o of v.offers)for(const piece of w.fairStock){
      if(!o.demand||piece.id!==o.craft||piece.quality<o.quality)continue;
      const price=o.price+piece.bonus;
      if(v.stock<price)continue;
      buyer=true;
      slots.minPrice=Math.min(slots.minPrice??Infinity,price);
      if(price<=free)room=true;
    }
  }
  if(buyer)windows.withBuyer++;
  if(room)windows.withRoom++;
}
let last=Date.now();
change(phase());
if(mode) initial.plan=w.buildingPlan;
if(withFair)initial.fair=w.fairPlan;
if(mode==='salt')initial.salt=w.saltPlan;
console.log(JSON.stringify({initial}));
for(let day=1;day<=days;day++) {
  const regime=phase();
  if(regime!==prior) change(regime);
  lossesAtMinute();
  windows=undefined;
  const events=stepVillage(state,{minutes:DAY,allowImmigration:false,observe:trace==='--watch-fair'?watchFair:lossesAtMinute});
  let dawn, breadMade=0;
  const upgrades=[];
  const fair=[];
  const salt=[];
  for(const {type,minute,outcome:o,actorIds,text} of events) {
    if(type==='arrival') totals.immigrants++;
    if(!o)continue;
    if(mode==='salt'){
      if(o.salt)salt.push({...o.salt,by:actorIds[0],minute,delta:o.stockDelta});
      if(o.proposalKey?.startsWith('salt:') && ['proposal','resolution'].includes(o.civic))
        salt.push({task:o.status??'proposed',key:o.proposalKey.slice(5),minute,by:o.by??actorIds[0],support:o.support,oppose:o.oppose});
    }
    if(withFair){
      if(o.fair)fair.push({...o.fair,minute,by:actorIds[0],delta:o.stockDelta});
      if(o.proposalKey?.startsWith('fair:') && ['proposal','resolution'].includes(o.civic))
        fair.push({task:o.status??'proposed',minute,year:Number(o.proposalKey.slice(5)),by:o.by??actorIds[0],support:o.support,oppose:o.oppose});
    }
    if(o.upgrade) upgrades.push({...o.upgrade,status:'completed',minute,builders:actorIds});
    if(o.proposalKey?.startsWith('upgrade:') && ['proposal','resolution'].includes(o.civic))
      upgrades.push({id:o.proposalKey.split(':')[1],key:o.proposalKey,minute,status:o.status??'proposed',
        by:o.by??actorIds[0],support:o.support,oppose:o.oppose});
    if(o.life==='born') totals.births++;
    if(o.life==='grown') totals.grown++;
    if(o.life==='ill') totals.illness++;
    if(o.life==='left'||o.life==='died'){
      totals[o.life==='left'?'departures':'deaths']++;
      losses.push({on:formatDate(minute),id:actorIds[0],how:o.how,text});
    }
    if(o.foodReserve) dawn=o;
    if(o.stockDelta?.bread>0 && o.job==='bake') breadMade+=o.stockDelta.bread;
    if(o.status==='completed'){
      if(o.job==='clearPlot') totals.plots++;
      if(o.job==='hunt') totals.hunts++;
      if(o.job==='fish') totals.trips++;
    }
    for(const k of ['fish','game','grain','custom-turnips']) if(o.stockDelta?.[k]>0)
      totals[k==='custom-turnips'?'turnips':k]+=o.stockDelta[k];
  }
  w.haps?.say?.splice(0);
  assert.ok(dawn && w.mortal);
  assert.equal(totals.immigrants,0);
  assert.equal(actors.length,n+totals.grown-totals.deaths-totals.departures);
  const ready=dawn.foodReserve.readyDays;
  // No mouths remain after the last resident dies or leaves. Days of food
  // are undefined in that state, even if abandoned cottages still have bread.
  assert.ok(Number.isFinite(ready) || (ready===null && !actors.length && !children().length));
  const final=day===days || !actors.length;
  const {year,month}=dateOf(w.minute);
  const ms=Date.now()-last;
  console.log(JSON.stringify({day,date:label(),year,month,regime,adults:actors.length,kids:children().length,
    retained:actors.filter(a=>opening.has(a.id)).length,ready,hungry:dawn.hungryAdults,missed:dawn.missedBreakfasts,
    cold:w.coldHearths.length,fields:Object.keys(w.fields).length,stored:w.supplies.preserved,
    grainStock:w.supplies.grain,flour:w.supplies.flour,...totals,ms,
    ...(mode && {upgrades}),...(withFair&&{fair,fairStock:w.fairStock?.length??0,windows}),
    ...(mode==='salt'&&{salt,saltStock:w.supplies.salt,saltUsed:w.salt.used,saltInTransit:w.salt.inTransit,
      saltRemaining:w.salt.remaining,...(final&&{saltTotals:w.salt})}),
    breadMade,wood:w.supplies.wood,repair:w.supplies.repair,buildings:Object.keys(w.condition).length,
    ovens:placesOf(map,'oven').map(p=>w.condition[p.id]),mills:placesOf(map,'mill').map(p=>w.condition[p.id]),
    vacantLoaves:homes().reduce((sum,p)=>sum+(w.cottages[p.id]?.larder??0),0),dailyNeed:dawn.foodReserve.dailyNeed,
    ...(day%30===0||final?{trades:trades(),losses}:{}),final}));
  if(final)break;
  last=Date.now();
}
