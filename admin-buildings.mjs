import { planEditor } from './admin-plan.mjs';
import { stepVillage } from './sim.mjs';
import { defaultBuildingPlan, validateBuildingPlan } from './engine/building-upgrades.mjs';
import { villageTime } from './engine/exchanges.mjs';
import { VILLAGE_DAY_MINUTES as DAY } from './engine/commodities.mjs';

function activity({world,map,actors}) {
  const sites = map.places.filter(p=>p.stage===2 && (['mill','oven'].includes(p.kind) || p.id===world.carpentrySite))
    .map(p=>{
      const i = world.improvements?.[p.id];
      const proposal = world.proposals.find(x=>x.upgrade?.site===p.id);
      const works = world.projects.find(x=>x.id===p.id && x.upgrade);
      return { id:p.id, name:p.name, kind:p.kind, condition:Math.floor(world.condition[p.id]??90),
        installed:i?.level, at:i && villageTime(i.minute), by:i && (actors.find(a=>a.id===i.by)?.name??i.by),
        activity:works ? works.upgrade.level.name+' · '+works.done+'/'+works.need+' shifts'
          : proposal ? proposal.upgrade.level.name+' · '+proposal.supporters.length+' backers' : '' };
    });
  const foundation=[...world.projects,...world.proposals].find(p=>p.upgrade?.foundation);
  if(foundation)sites.push({name:foundation.upgrade.level.name,kind:'workshop',activity:foundation.supporters?
    foundation.supporters.length+' backers':foundation.done+'/'+foundation.need+' shifts'});
  return sites;
}

const days=5;
export function buildingTrial(snapshot,plan,revision) {
  const state=structuredClone(snapshot);
  const {world}=state;
  world.mortal=true;
  world.buildingPlan=structuredClone(plan);
  world.buildingRevision=revision;
  const counts={proposed:0,agreed:0,rejected:0,postponed:0,completed:0,wood:0,bread:0,flour:0,hungry:0,missed:0};
  const events=stepVillage(state,{minutes:days*DAY,allowImmigration:false});
  const activity=[];
  for(const {outcome:o,minute} of events){
    if(!o)continue;
    if(o.upgrade){
      counts.completed++;
      counts.wood+=o.upgrade.wood;
      activity.push({status:'completed',id:o.upgrade.id,site:o.upgrade.site,at:villageTime(minute)});
    }
    if(o.proposalKey?.startsWith('upgrade:') && ['proposal','resolution'].includes(o.civic)){
      const status=o.status??'proposed';
      counts[status]++;
      activity.push({status,id:o.title,at:villageTime(minute)});
    }
    if(o.job==='bake' && o.stockDelta?.bread>0)counts.bread+=o.stockDelta.bread;
    if(o.job==='mill' && o.stockDelta?.flour>0)counts.flour+=o.stockDelta.flour;
    if(o.foodReserve){counts.hungry+=o.hungryAdults;counts.missed+=o.missedBreakfasts;}
  }
  return {counts,activity};
}

export const {commands:buildingCommands,schema:buildingSchema,run:runBuildingCommand}=planEditor({
  table:'building',route:'buildings',defaults:defaultBuildingPlan,validate:validateBuildingPlan,
  activity:state=>({sites:activity(state)}),
  dependencies:w=>({salt:w.saltRevision??0}),
  trial:(state,before,config,revision)=>({
    days,current:buildingTrial(state,before,revision),draft:buildingTrial(state,config,revision+1)
  })
});
