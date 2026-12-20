import { planEditor } from './admin-plan.mjs';
import { stepVillage } from './sim.mjs';
import { dateOf, villageTime } from './engine/calendar.mjs';
import { defaultFairPlan, validateFairPlan, pendingFairCrafts, fairInputs, fairImports, fairTrades, fairEffects } from './engine/fair-plan.mjs';

const DAY=1440;
function activity({world:w,actors}){
  return {options:{inputs:fairInputs,imports:fairImports,trades:fairTrades,effects:fairEffects},
    festivalEnabled:!!w.happenings && w.festivalEnabled!==false,
    pending:pendingFairCrafts(w),
    room:Object.fromEntries(fairImports.map(item=>[item,w.capacity[item]-w.supplies[item]])),
    season:w.festival?.fair,year:w.festival?.year,historyOfFairs:w.fairHistory??[],
    stock:w.fairStock??[],reputation:w.fairReputation??0,casks:w.fairCasks??0,
    makers:actors.flatMap(a=>Object.entries(a.fairCrafts??{}).map(([id,c])=>({maker:a.name,id,...c})))};
}

// Rehearse a fresh festival in the coming fortnight. Shifting just the festival
// leaves aging, supplies, seasons and clock deadlines on their original dates.
export function fairTrial(snapshot,plan,revision){
  const state=structuredClone(snapshot),{world:w,actors}=state;
  const day=w.minute-w.minute%DAY;
  const starts=day+14*DAY+840,ends=starts+360;
  const year=dateOf(starts).year;
  w.mortal=true;
  w.happenings=true;
  w.festivalEnabled=true;
  w.fairPlan=structuredClone(plan);
  w.fairRevision=revision;
  delete w.fairSeasonPlan;
  w.festival={year,title:'Salmon Festival rehearsal',number:year-1294,
    phase:'preparing',opens:day+360,making:day+7*DAY+360,starts,ends,clears:ends+4*DAY,contributions:[],guests:[]};
  w.proposals=(w.proposals??[]).filter(p=>p.kind!=='fair');
  if(w.moot?.agenda)w.moot.agenda=w.moot.agenda.filter(p=>p.kind!=='fair');
  if(w.cooldown)delete w.cooldown['fair:'+year];
  for(const a of actors){
    delete a.festival;
    if(a.action.kind==='festival' || a.action.proposalKey?.startsWith('fair:'))a.action.remaining=0;
    for(const c of Object.values(a.fairCrafts??{}))delete c.year;
  }
  const events=stepVillage(state,{minutes:ends-w.minute+1,allowImmigration:false});
  const log=[],makers=new Set();
  const counts={proposals:0,approved:0,visitors:0,made:0,makers:0,advanced:0,kept:0,trades:0,hungry:0,missed:0};
  for(const {minute,text,outcome:o} of events){
    if(!o)continue;
    if(o.foodReserve){counts.hungry+=o.hungryAdults;counts.missed+=o.missedBreakfasts;}
    if(o.proposalKey?.startsWith('fair:') && ['proposal','resolution'].includes(o.civic)){
      if(o.civic==='proposal')counts.proposals++;
      if(o.status==='enacted')counts.approved++;
      log.push({at:villageTime(minute),text});
    }
    if(!o.fair)continue;
    const {task,piece,advanced}=o.fair;
    if(task==='arrival')counts.visitors++;
    if(task==='make'){makers.add(piece.maker);counts.made++;if(advanced)counts.advanced++;}
    if(task==='keep')counts.kept++;
    if(task==='trade')counts.trades++;
    log.push({at:villageTime(minute),text});
  }
  counts.makers=makers.size;
  return {counts,log,imports:w.festival?.fair?.imports??{},sales:w.festival?.fair?.sales??{}};
}

export const {commands:fairCommands,schema:fairSchema,run:runFairCommand}=planEditor({
  table:'fair',route:'fair',defaults:defaultFairPlan,validate:validateFairPlan,activity,
  dependencies:w=>({agriculture:w.agricultureRevision??0,buildings:w.buildingRevision??0,salt:w.saltRevision??0}),
  trial:(state,before,config,revision)=>({
    current:fairTrial(state,before,revision),draft:fairTrial(state,config,revision+1)
  })
});
