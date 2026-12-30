import { FELL, SPRING, SEAM, prepareFell, revealSite } from './fell-paths.mjs';
import { dist } from './geom.mjs';
import { place, route, touch, walkingSpeed } from './roads.mjs';
import { daylight, weatherAt } from './seasons.mjs';
import { quirk } from './happenings.mjs';
import { remember } from './memory.mjs';
import { storehouseOf } from './storehouse.mjs';
import { useMaterials } from './crafts.mjs';
import { currentFood } from './arrival-food.mjs';
import { commitmentsOn, noteDiscovery, noteCommitment, saltPurpose } from './commitments.mjs';

const DAY=1440;
const works={
  house:{site:SPRING,title:'a salt boiling house',name:'Salt boiling house'},
  mine:{site:SEAM,title:'a timber-supported salt mine',name:'Salt mine'},
  tools:{site:SEAM,title:'better picks and carts for the salt mine',name:'Salt mine and cart shed'}
};
// An existing setting of one meal buys half a day for the current village.
// Count only food ready to eat. A day's need includes children and the cold.
export function saltFood(state) {
  const { readyDays, hallDays, storehouseDays, larderDays } = currentFood(state);
  const minimum = (state.world.saltPlan?.minFood ?? 0) / 2;
  return { readyDays, sharedDays: hallDays + storehouseDays, larderDays, minimum,
    enough: !minimum || readyDays >= minimum };
}
const fed = state => !state.world.saltPlan.minFood || saltFood(state).enough;
const today=w=>Math.floor(w.minute/DAY);
const atSite=(a,site)=>site&&dist([a.position.x,a.position.y],site.at)<0.05;

export function prepareSalt(w,map){
  const p=w.saltPlan;
  if(!p?.enabled)return;
  w.supplies.salt??=0;
  w.capacity.salt=p.capacity;
  w.salt??={wear:{},crossings:{},paths:{},built:{},tried:{scout:0,prospect:0,boil:0,dig:0},
    boiled:0,mined:0,delivered:0,used:0,lost:0,inTransit:0,wood:0,empty:0};
  w.salt.walkRules={crossings:p.crossings,townCrossings:p.townCrossings};
  prepareFell(map);
  if(w.salt.spring&&w.salt.boiled>=p.prospectAfter&&!place(map,SEAM))revealSite(map,SEAM);
}

// If a carrier leaves or an emergency interrupts a delivery, the salt never
// reaches the store. Release its reserved space without replacing the deposit.
export function checkSaltLoads({world:w,actors},emit){
  const s=w.salt;
  if(!s?.inTransit)return;
  const n=actors.reduce((sum,a)=>sum+(a.action.remaining>0?a.action.saltLoad??0:0),0);
  if(n<s.inTransit){
    const lost=s.inTransit-n;
    s.inTransit=n;s.lost+=lost;
    emit('work',lost+' measures of salt were lost on the way home.',[],{salt:{task:'lost',amount:lost}});
  }
}

function report(a,w,emit,task,site,words,extra={},stockDelta={}){
  const text=a.name+' '+words+'.';
  remember(a,w.minute,text,[a.id],'work',{place:site,importance:extra.found?7:3});
  if(extra.found)noteDiscovery(a,w,task==='scout'?'spring':'seam',text);
  emit(extra.found?'observation':'work',text,[a.id],{workerId:a.id,actionTraceId:a.action.decisionTraceId??null,
    salt:{task,site,...extra},...(extra.found&&{notable:6}),stockDelta,status:'completed'},site);
}
function attempt(w,map,task,chance){
  const count=++w.salt.tried[task];
  return quirk({id:map.seed},'salt:'+task+':'+count+':'+today(w))*100<chance;
}
const canSearch=(a,w)=>a.saltSearch?.day!==today(w)||a.saltSearch.count<w.saltPlan.searches;
function search(a,{world:w,map},emit,task,method='scouting'){
  const s=w.salt,p=w.saltPlan,first=task==='scout',key=first?'spring':'seam',site=first?FELL:SEAM;
  if(s[key]||!canSearch(a,w)||!atSite(a,place(map,site)))return;
  if(a.saltSearch?.day!==today(w))a.saltSearch={day:today(w),count:0};
  a.saltSearch.count++;
  if(first){
    const searches=s.springSearches??={};
    searches[method]=(searches[method]??0)+1;
  }
  const found=attempt(w,map,task,first?p.springChance:p.seamChance) && (!first||!!revealSite(map,SPRING));
  if(found){
    s[key]={minute:w.minute,by:a.name,id:a.id,...(first&&{method})};
    if(!first){
      s.remaining=s.deposit=p.deposit;
      place(map,SEAM).name='Rock salt seam';
      touch(map);
    }
    if(first&&!p.prospectAfter)revealSite(map,SEAM);
    (a.observations??={})[key]={minute:w.minute,site:first?SPRING:SEAM};
  }
  const foraging=method==='foraging';
  const clue=method==='exploration'?'noticed a white crust on the stones while exploring':
    !foraging&&Number.isInteger(a.outings?.hunt)?'followed deer to a salt lick':'noticed a salt crust';
  const words=first?(found?clue+' and found a brine spring above the bilberries':'searched the lower fell without finding brine'):
    (found?'found a seam of rock salt in the outcrop above the spring':'tested the rock above the spring and found no salt');
  if(method==='scouting'||found)report(a,w,emit,task,site,words,{found,foraging,...(first&&{method})});
  return found;
}
export function noticeBrine(a,state,emit){
  const {world:w}=state;
  if(!w.saltPlan?.enabled||!w.saltPlan.foragers||a.action.target!==FELL||a.child||a.illness)return;
  if(w.salt.spring&&!w.salt.built.house&&atSite(a,place(state.map,FELL))){
    if(!a.observations?.spring){
      (a.observations??={}).spring={minute:w.minute,site:SPRING};
      if(commitmentsOn(w)){
        const text=a.name+' saw the brine spring while picking bilberries.';
        remember(a,w.minute,text,[a.id],'work',{place:FELL,importance:6});
        noteDiscovery(a,w,'spring',text);
      }
    }
  }else search(a,state,emit,'scout','foraging');
}

// Act on directions only after an actual discovery and a conversation.
// No one can infer a destination from an undiscovered site.
export function recentSpringReport(a, w) {
  const heard = a.agency?.heardFind?.spring;
  return heard && commitmentsOn(w) && w.saltPlan?.enabled && w.salt?.spring && !w.salt.built.house &&
    !a.observations?.spring && heard.minute >= w.salt.spring.minute && heard.minute <= w.minute &&
    w.minute - heard.minute <= 7 * DAY ? heard : undefined;
}

// Directions can be checked on a completed visit. Keep the original
// finder and the number of searches intact.
export function confirmReportedSpring(a, state, emit) {
  const { world: w, map } = state, heard = recentSpringReport(a, w);
  if (!heard || a.child || a.action.kind !== 'pastime' || a.action.pastime !== 'explore' ||
      !Number.isInteger(a.action.arrived) || heard.minute >= a.action.arrived || a.action.target !== FELL ||
      a.action.phase !== 'working' || a.action.remaining !== 0 || !atSite(a, place(map, FELL))) return;
  (a.observations ??= {}).spring = { minute: w.minute, site: SPRING };
  const text = a.name + ' saw the brine spring a neighbour had described.';
  remember(a,w.minute,text,[a.id],'work',{place:FELL,importance:6});
  noteDiscovery(a,w,'spring',text);
  emit('observation',text,[a.id],{ civic:'verified', proposalKey:'salt:house', actionTraceId:a.action.decisionTraceId ?? null },FELL);
}

// A walk can only reserve the search that a scout could have started at the same
// decision. An ordinary walk still counts as a pastime if those terms change.
export function exploreForBrine(a,state,emit){
  const {world:w}=state,{action}=a;
  if(action.kind!=='pastime'||action.pastime!=='explore'||action.target!==FELL||action.saltTask!=='scout'||
    action.phase!=='working'||action.remaining!==0||!Number.isInteger(action.arrived)||
    !saltActionOpen(action,w)||!available(w,'scout')||a.child||a.illness||!fed(state)||
    !(w.minute-action.arrived+1>=w.saltPlan.scoutMinutes))return;
  return search(a,state,emit,'scout','exploration');
}

function ready(s,p,key){
  if(!s||s.built[key])return false;
  if(key==='house')return p.boil&&s.spring;
  if(key==='mine')return p.mine&&s.seam;
  return p.mine&&p.tools&&s.built.mine&&s.mined>=p.toolsAfter&&s.remaining>0;
}
export function saltMotions(a,state,add){
  const {world:w}=state,p=w.saltPlan,s=w.salt;
  if(!p?.enabled||!s||a.child||!s.spring)return;
  for(const [key,{title,site}] of Object.entries(works)){
    if(!ready(s,p,key))continue;
    // A find remains private until its witness raises it. A later visitor
    // who actually saw the same site can also bring the case to the moot.
    if(key!=='tools'&&!a.observations?.[key==='house'?'spring':'seam'])continue;
    if(key==='tools'&&!a.saltDigs)continue;
    if(!fed(state))return;
    const saltWork={key,title,site,need:p[key+'Shifts'],wood:p[key+'Wood'],crew:p.builders,minutes:p.buildMinutes};
    add('salt',p[key+'Score'],'salt:'+key,{saltWork});
  }
}
export function saltWorkOpen(w,work){
  if(!w.saltPlan?.enabled)return false;
  if(w.projects.some(x=>x.saltWork?.key===work.key))return true;
  return !!ready(w.salt,w.saltPlan,work.key);
}
export function finishSaltWork({world:w,map},project,site,emit){
  const {key}=project.saltWork;
  site.name=works[key].name;
  site.saltWorks=key;
  site.built=w.minute;
  w.salt.built[key]={minute:w.minute,by:project.by,wood:project.used,shifts:project.need};
  touch(map);
  emit('build','The village finished '+project.saltWork.title+'.',Object.keys(project.builders??{}),
    {salt:{task:'built',key,wood:project.used,shifts:project.need,site:site.id}},site.id);
}

function available(w,task){
  const s=w.salt,p=w.saltPlan;
  if(!p?.enabled||!s)return false;
  if(task==='scout')return p.scout&&!s.spring;
  if(task==='prospect')return p.prospect&&s.spring&&!s.seam&&s.boiled>=p.prospectAfter;
  if(s.day===today(w)&&s.shifts>=p.shifts||w.supplies.salt+s.inTransit>=p.target)return false;
  if(task==='dig')return p.mine&&s.built.mine&&s.remaining>0;
  return task==='boil'&&p.boil&&s.built.house;
}
function timber(s,p,task){
  if(task==='boil')return p.fuel;
  return task==='dig'&&p.maintenance&&s.tried.dig%p.maintenance===p.maintenance-1?p.upkeep:0;
}
const targets={scout:FELL,prospect:SEAM,boil:SPRING,dig:SEAM};
const labels={scout:'Looking for mineral springs on the lower fell',prospect:'Testing the outcrop above the brine spring',
  boil:'Boiling brine at the salt house',dig:'Working the salt seam'};
export function saltChoices(a,state,add){
  const {world:w,map,actors}=state,p=w.saltPlan,s=w.salt;
  if(!p?.enabled||!s||a.child||a.illness||!map.fellWalks)return;
  const time=w.minute%DAY;
  if(time<p.start*60||time>=p.end*60||Math.max(a.needs.hunger,a.needs.cold,a.needs.fatigue)>=55||!fed(state))return;
  if(s.seam&&((!s.remaining&&!p.boil)||w.supplies.salt+s.inTransit>=p.target))return;
  const current=actors.filter(b=>b!==a&&b.action.remaining>0&&(b.action.kind==='salt'||
    (b.action.pastime==='explore'&&b.action.saltTask==='scout'&&saltActionOpen(b.action,w))));
  if(current.length>=p.crew)return;
  const store=storehouseOf(map);
  for(const [task,target] of Object.entries(targets)){
    if(!available(w,task))continue;
    const survey=task==='scout'||task==='prospect';
    if(survey&&(!canSearch(a,w)||current.some(b=>b.action.saltTask===task)))continue;
    if(task==='prospect'&&!s.built.house&&!a.observations?.spring)continue;
    if(!survey&&(!store||s.day===today(w)&&s.shifts+current.filter(b=>!b.action.saltLoad).length>=p.shifts))continue;
    const wood=timber(s,p,task);
    if(wood&&w.supplies.wood<wood+p.woodFloor)continue;
    const site=place(map,target);
    if(!site)continue;
    const sun=daylight(w.minute),sky=weatherAt(w.minute,map.seed);
    if(time<sun.sunrise||sky.rain>0.7||sky.snow>0.55)continue;
    const minutes=p[task+'Minutes'],walk=route(map,[a.position.x,a.position.y],target),back=route(map,site.at,survey?a.home:store.id);
    if(!walk||!back||time+minutes+Math.ceil((walk.length+back.length)/walkingSpeed(a))>=Math.min(p.end*60,sun.sunset))continue;
    const interested=survey?a.traits.includes('restless'):a.trade==='mend'||a.trade==='cut';
    const work=task==='dig'?'mine':'house';
    const linked=commitmentsOn(w)&&!survey&&s.built[work]?.by===a.id;
    const score=p[task+'Score']+(interested?5:0)+(linked?8:0);
    const revision=w.saltRevision??0;
    const label=task==='scout'&&Number.isInteger(a.outings?.hunt)?'Following game trails for signs of a salt lick on the lower fell':labels[task];
    add('salt:'+task+':'+revision,{kind:'salt',saltTask:task,saltRevision:revision,target,remaining:minutes,
      label,describe:label+(wood?' using '+wood+' wood':'')+(survey?'':' and bringing any salt to the storehouse')
        +(linked?'. I proposed this work. '+saltPurpose(work,w):'')},
      score+6*(quirk(a,'salt:'+task)-0.5),'There may be useful salt for preserving the catch.');
  }
}

export function saltActionOpen(action,w){
  return action.saltLoad>0 || w.saltPlan?.enabled&&action.saltRevision===(w.saltRevision??0);
}
export function finishSalt(a,state,emit){
  const {world:w,map}=state,{action}=a,s=w.salt,p=w.saltPlan,task=action.saltTask;
  if(action.kind!=='salt'||!s||!saltActionOpen(action,w)||action.phase!=='working'||action.remaining!==0||
    !atSite(a,place(map,action.target))||a.lastSaltAction===w.minute)return;
  a.lastSaltAction=w.minute;
  if(action.saltLoad){
    const amount=action.saltLoad;
    if(action.target!=='storehouse'||amount>s.inTransit||w.supplies.salt+amount>w.capacity.salt)return;
    s.inTransit-=amount;
    s.delivered+=amount;
    w.supplies.salt+=amount;
    delete action.saltLoad;
    report(a,w,emit,'delivery','storehouse','delivered '+amount+' measures of salt to the storehouse',{amount},{salt:amount});
    if(commitmentsOn(w)&&!a.agency?.firstSaltDelivery){
      (a.agency??={}).firstSaltDelivery=w.minute;
      noteCommitment(a, w, task === 'dig' ? 'salt:mine' : 'salt:house', 'delivery',
        'Brought the first salt from my own work to the storehouse.');
    }
    return;
  }
  if(a.child||a.illness||action.target!==targets[task]||!available(w,task)||!fed(state))return;
  if(task==='scout'||task==='prospect')return search(a,state,emit,task);
  const wood=timber(s,p,task),mine=task==='dig';
  if(!storehouseOf(map)||wood&&w.supplies.wood<wood+p.woodFloor)return;
  if(wood){useMaterials(w,{wood});w.supplies.wood-=wood;s.wood+=wood;}
  if(s.day!==today(w)){s.day=today(w);s.shifts=0;}
  s.shifts++;
  const capacity=p.target-w.supplies.salt-s.inTransit;
  const amount=attempt(w,map,task,p[task+'Chance'])?Math.min(capacity,mine?s.remaining:Infinity,
    p[task+'Yield']+(mine&&s.built.tools?p.extra:0)):0;
  if(mine){s.mined+=amount;s.remaining-=amount;a.saltDigs=(a.saltDigs??0)+1;}
  else{
    s.boiled+=amount;
    if(s.boiled>=p.prospectAfter&&!place(map,SEAM))revealSite(map,SEAM);
  }
  if(!amount)s.empty++;
  const words=amount?(mine?'cut ':'boiled down brine for ')+amount+' measures of salt and set off for the storehouse':
    (mine?'worked a barren patch of the seam':'boiled a pan of weak brine without recovering salt');
  report(a,w,emit,task,action.target,words,{amount,wood},wood?{wood:-wood}:{});
  if(amount){
    s.inTransit+=amount;
    a.action={kind:'salt',saltTask:task,saltLoad:amount,target:'storehouse',phase:'travelling',remaining:1,
      label:'Carrying '+amount+' measures of salt to the storehouse',decisionTraceId:action.decisionTraceId};
  }
}
