import { planEditor } from './admin-plan.mjs';
import { stepVillage } from './sim.mjs';
import { villageTime } from './engine/calendar.mjs';
import { defaultSaltPlan, validateSaltPlan, saltSettings } from './engine/salt-plan.mjs';
import { FELL } from './engine/fell-paths.mjs';
import { saltFood } from './engine/salt.mjs';
import { backersNeeded } from './engine/civic.mjs';

const days=21;
const found=f=>f?f.by+' · '+villageTime(f.minute):'Undiscovered';
export function springRecord(s){
  const methods={exploration:'Exploring',scouting:'Scouting',foraging:'Picking bilberries'};
  const method=methods[s?.spring?.method];
  const total=s?.tried?.scout??0, checks=s?.springSearches??{};
  const earlier=total-Object.values(checks).reduce((sum,n)=>sum+n,0);
  const parts=Object.entries(methods).map(([key,label])=>label+' '+(checks[key]??0));
  if(earlier>0)parts.push('Earlier searches '+earlier);
  return {spring:found(s?.spring)+(method?' · '+method:''),
    springSearches:total?total+' total · '+parts.join(' · '):'None yet'};
}
// Use the same seven days of completed sessions as the public interest profile.
// A rebuilt menu or an interrupted walk must not turn someone into an explorer.
export function recentExploration({world,actors}){
  const recent=row=>row.minute>world.minute-7*1440&&row.minute<=world.minute;
  const report={eligible:0,shown:0,chosen:0,walks:0,fell:0,people:[]};
  for(const a of actors){
    for(const d of a.interestHistory?.decisions??[]){
      if(!d.exploration||!recent(d))continue;
      report.eligible++;
      if(d.shown.includes('explore'))report.shown++;
      if(d.picked==='explore')report.chosen++;
    }
    const walks=a.interestHistory?.sessions.filter(s=>s.key==='explore'&&recent(s))??[];
    if(!walks.length)continue;
    report.walks+=walks.length;
    report.fell+=walks.filter(s=>s.site===FELL).length;
    report.people.push({name:a.name,days:new Set(walks.map(s=>Math.floor(s.minute/1440))).size,
      last:walks.at(-1).destination});
  }
  report.people.sort((a,b)=>b.days-a.days||a.name.localeCompare(b.name));
  return report;
}
function activity({world:w,map,actors}){
  const s=w.salt;
  return {settings:saltSettings,days,hasFell:!!map.terrain.fell&&map.places.some(p=>p.id==='fell-bilberries'),
    ...(w.saltPlan?.enabled && { food: saltFood({world:w,map,actors}) }),
    motions:(w.proposals??[]).filter(p=>p.saltWork).map(p=>({
      title:p.saltWork.title, supporters:p.supporters.length, needed:backersNeeded(p,actors),
      opposed:Object.values(p.positions??{}).filter(s=>s.position==='oppose').length,
      stage:w.ballotRound?.agenda.some(m=>m.key===p.key)?'Ballots due by noon':
        w.moot?.agenda?.some(m=>m.key===p.key)?'At the moot':'Under discussion'
    })),
    ...springRecord(s),exploration:recentExploration({world:w,actors}),seam:found(s?.seam),stock:w.supplies.salt??0,salt:s,
    projects:w.projects.filter(p=>p.saltWork).map(p=>({title:p.saltWork.title,shifts:p.done,need:p.need,used:p.used,wood:p.wood})),
    trails:(map.fellWalks??[]).map(l=>({site:map.places.find(x=>x.id===l.site).name,wear:s.wear[l.site]??0,
      since:l.path?villageTime(s.paths[l.site]):null}))};
}
export function saltTrial(snapshot,plan,revision){
  const state=structuredClone(snapshot), w=state.world;
  w.mortal=true;
  w.saltPlan=structuredClone(plan);
  w.saltRevision=revision;
  const counts={walks:0,walkChecks:0,scout:0,spring:0,prospect:0,seam:0,proposed:0,agreed:0,house:0,mine:0,tools:0,path:0,
    boil:0,dig:0,empty:0,delivery:0,lost:0,used:0,stock:0,hungry:0,missed:0};
  const log=[];
  const before=w.salt?.used??0;
  const searches=w.salt?.tried.scout??0;
  for(let i=0;i<days&&state.actors.length;i++){
    for(const {minute,text,outcome:o} of stepVillage(state,{minutes:1440,allowImmigration:false})){
      if(!o)continue;
      if(o.exploration){
        counts.walks++;
        if(o.exploration.found!=null)counts.walkChecks++;
      }
      if(o.foodReserve){counts.hungry+=o.hungryAdults;counts.missed+=o.missedBreakfasts;}
      const vote=o.proposalKey?.startsWith('salt:')&&['proposal','resolution'].includes(o.civic);
      if(vote){
        if(o.civic==='proposal')counts.proposed++;
        if(o.status==='agreed')counts.agreed++;
      }
      if(o.salt){
        const {task,found,amount,key}=o.salt;
        if(task==='built')counts[key]++;
        else counts[task]+=amount??1;
        if(found)counts[task==='scout'?'spring':'seam']++;
        if(amount===0)counts.empty++;
      }
      if(vote||o.salt?.found||['built','path'].includes(o.salt?.task))log.push({at:villageTime(minute),text});
    }
  }
  // Include misses during foraging and walks, even without a separate salt entry.
  counts.scout=(w.salt?.tried.scout??0)-searches;
  counts.used=(w.salt?.used??0)-before;
  counts.stock=w.supplies.salt??0;
  return {counts,log};
}
export const {commands:saltCommands,schema:saltSchema,run:runSaltCommand}=planEditor({
  table:'salt',route:'salt',defaults:defaultSaltPlan,validate:validateSaltPlan,activity,
  dependencies:w=>({agriculture:w.agricultureRevision??0,buildings:w.buildingRevision??0,fair:w.fairRevision??0}),
  trial:(state,before,config,revision)=>({
    current:saltTrial(state,before,revision),draft:saltTrial(state,config,revision+1)
  })
});
