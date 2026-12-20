import { planEditor } from './admin-plan.mjs';
import { stepVillage } from './sim.mjs';
import { villageTime } from './engine/calendar.mjs';
import { defaultSaltPlan, validateSaltPlan, saltSettings } from './engine/salt-plan.mjs';

const days=21;
function activity({world:w,map}){
  const s=w.salt;
  const found=f=>f?f.by+' · '+villageTime(f.minute):'Undiscovered';
  return {settings:saltSettings,days,hasFell:!!map.terrain.fell&&map.places.some(p=>p.id==='fell-bilberries'),
    spring:found(s?.spring),seam:found(s?.seam),stock:w.supplies.salt??0,salt:s,
    projects:w.projects.filter(p=>p.saltWork).map(p=>({title:p.saltWork.title,shifts:p.done,need:p.need,used:p.used,wood:p.wood})),
    trails:(map.fellWalks??[]).map(l=>({site:map.places.find(x=>x.id===l.site).name,wear:s.wear[l.site]??0,
      since:l.path?villageTime(s.paths[l.site]):null}))};
}
export function saltTrial(snapshot,plan,revision){
  const state=structuredClone(snapshot), w=state.world;
  w.mortal=true;
  w.saltPlan=structuredClone(plan);
  w.saltRevision=revision;
  const counts={scout:0,spring:0,prospect:0,seam:0,proposed:0,agreed:0,house:0,mine:0,tools:0,path:0,
    boil:0,dig:0,empty:0,delivery:0,lost:0,used:0,stock:0,hungry:0,missed:0};
  const log=[];
  const before=w.salt?.used??0;
  const searches=w.salt?.tried.scout??0;
  for(let i=0;i<days&&state.actors.length;i++){
    for(const {minute,text,outcome:o} of stepVillage(state,{minutes:1440,allowImmigration:false})){
      if(!o)continue;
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
  // Unsuccessful incidental checks while foraging don't generate a journal entry.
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
