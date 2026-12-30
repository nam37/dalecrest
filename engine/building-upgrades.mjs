// A definition is a complete replacement level. Each agreed project carries its own
// copy so a later publication cannot change an existing building or its bill.
import { catalogFor, progress, skillsOn } from './skills.mjs';

export const buildingTypes = {
  mill: { trade: 'mill', product: 'flour' },
  oven: { trade: 'bake', product: 'bread' },
  workshop: { trade: 'mend', product: 'repair' },
};

export function upgradeBenefit(l) {
  const output = l.kind === 'workshop' ? l.output+' repair units per shift, spending up to '+l.limit+' units each dawn'
    : l.kind === 'mill' ? l.batches*3+' measures of flour per full shift'
    : l.batches*5+' loaves per full shift for '+l.fuel+' wood';
  return output+' ('+l.minutes+' minutes, '+(l.wear/10)+' wear per day)';
}

export function defaultBuildingPlan() {
  const level = (id, kind, name, after, wood, shifts, minutes, batches, wear, storage, condition, extra={}) =>
    ({ id, kind, name, after, wood, shifts, minutes, batches, wear, storage, condition,
      enabled:true, crew:3, minAdults:8, trade:buildingTypes[kind].trade, skill:'', requires:'',
      score:60, appearance:after ? 'slate' : 'timber', ...extra });
  return { enabled:false, levels:[
    level('bench','workshop','Carpenter’s workshop','',8,12,70,1,8,6,100,{output:3,limit:6,points:5}),
    level('joinery','workshop','Master joinery','bench',14,22,56,1,6,14,84,{output:4,limit:10,points:6}),
    level('stones','mill','Improved millstones','',12,15,60,4,11,24,90),
    level('gears','mill','Geared watermill','stones',24,30,50,6,8,48,76,{requires:'bench'}),
    level('brick','oven','Brick bakehouse','',9,14,50,4,8,12,87,{fuel:1}),
    level('double','oven','Double-chamber oven','brick',16,22,44,6,6,24,74,{fuel:1,requires:'bench'}),
  ] };
}

export function checkBuildingSkills(plan, catalog) {
  for (const level of plan?.levels ?? []) if (level.skill) {
    const [id,node,...rest] = level.skill.split('/');
    if (rest.length || !catalog.get(id)?.nodes.some(n=>n.id===node))
      throw Object.assign(Error('Unknown milestone for ' + level.name + '. Update Buildings first.'),{status:400});
  }
}

export function validateBuildingPlan(plan, world) {
  const check = (ok,message) => { if(!ok) throw Object.assign(Error(message),{status:400}); };
  check(plan && typeof plan.enabled==='boolean' && Array.isArray(plan.levels) && plan.levels.length<=32 &&
    Object.keys(plan).length===2,'Expected a building plan with up to 32 levels.');
  const ids = new Map();
  for(const l of plan.levels) {
    check(l && Object.hasOwn(buildingTypes,l.kind) && typeof l.kind==='string' &&
      typeof l.id==='string' && /^[a-z][a-z0-9-]{0,31}$/.test(l.id) && !ids.has(l.id),'Choose a unique lowercase level ID and building type.');
    check(typeof l.enabled==='boolean' && typeof l.name==='string' && l.name.trim() && l.name.length<=55 &&
      !/[<>\x00-\x1f]/.test(l.name) && ['timber','slate','tile'].includes(l.appearance),'Check the level name and appearance.');
    check(['','mill','bake','mend','keep','harvest','cut','draw','weave','report'].includes(l.trade) &&
      typeof l.skill==='string' && typeof l.after==='string' && typeof l.requires==='string','Check the proposer and prerequisites.');
    const ranges={wood:[0,120],shifts:[1,240],crew:[1,12],minutes:[10,180],batches:[1,l.kind==='workshop'?1:12],
      wear:[0,50],storage:[0,500],condition:[0,100],minAdults:[1,100],score:[1,90],
      ...(l.kind==='oven'?{fuel:[1,8]}:l.kind==='workshop'?{output:[1,14],limit:[1,30],points:[1,16]}:{})};
    for(const [k,[min,max]] of Object.entries(ranges))
      check(Number.isSafeInteger(l[k]) && l[k]>=min && l[k]<=max,l.name+' needs '+k+' between '+min+' and '+max+'.');
    const allowed=['id','kind','name','enabled','appearance','after','requires','trade','skill',...Object.keys(ranges)];
    check(Object.keys(l).every(k=>allowed.includes(k)),'Unknown building setting.');
    ids.set(l.id,l);
  }
  const seen=new Set();
  function visit(l,path) {
    check(!path.has(l.id),'Circular prerequisites at '+l.name+'.');
    if(seen.has(l.id))return;
    path.add(l.id);
    for(const id of [l.after,l.requires]) if(id){
      const parent=ids.get(id);
      check(parent && (id!==l.after || parent.kind===l.kind),'Invalid prerequisite for '+l.name+'.');
      if(id===l.after) check(parent.storage<=l.storage,'Storage cannot shrink on upgrade.');
      visit(parent,path);
    }
    path.delete(l.id);
    seen.add(l.id);
  }
  for(const l of ids.values()) visit(l,new Set());
  // Village prerequisites can refer to earlier work even after a site has
  // advanced. An old ID must never start qualifying an unrelated branch.
  for(const {level,path} of Object.values(world.improvements??{})) {
    for(const [i,id] of path.entries()) {
      const prior=ids.get(id);
      check(prior?.kind===level.kind && prior.after===(path[i-1]??''),
        'Keep the ID, type and parent of '+id+' in the completed path to '+level.name+'.');
    }
  }
  for(const item of [...Object.values(world.improvements??{}),...(world.projects??[]),...(world.proposals??[]),
    ...(world.moot?.agenda??[]),...(world.ballotRound?.agenda??[])]) {
    const fixed=item.upgrade?.level ?? item.level;
    if(!fixed?.id) continue;
    const next=ids.get(fixed.id);
    check(next && next.kind===fixed.kind && next.after===fixed.after,
      'Keep the ID, type and parent of '+fixed.name+' while in use. Disable new proposals instead.');
    for(const l of ids.values()) if(l.after===fixed.id) check(l.storage>=fixed.storage,'Storage cannot shrink below the installed capacity.');
  }
  checkBuildingSkills(plan,catalogFor(world));
  return plan;
}

export function offerUpgrades(actor,state,add) {
  const {world,map,actors}=state;
  if(!world.buildingPlan?.enabled)return;
  for(const level of world.buildingPlan.levels) {
    if(!level.enabled || actors.length<level.minAdults || (level.trade && actor.trade!==level.trade))continue;
    if(level.skill){
      const [id,node]=level.skill.split('/');
      const spec=skillsOn(world) && catalogFor(world).get(id);
      if(!spec || !progress(actor,spec).earned.has(node))continue;
    }
    if(level.requires && !Object.values(world.improvements??{}).some(i=>i.path.includes(level.requires)))continue;
    const foundation=level.kind==='workshop' && !level.after;
    if(foundation && (world.carpentrySite || world.projects.some(p=>p.upgrade?.foundation)))continue;
    let site;
    if(!foundation) {
      for(const p of map.places) {
        if(p.kind!==level.kind || p.stage!==2 || (p.kind==='workshop' && p.id!==world.carpentrySite))continue;
        if((world.improvements?.[p.id]?.level.id??'')!==level.after || world.projects.some(w=>w.id===p.id))continue;
        const condition=world.condition?.[p.id]??90;
        if(condition<=level.condition && (!site || condition<(world.condition?.[site.id]??90)))site=p;
      }
      if(!site)continue;
    }
    const upgrade={site:site?.id??null,foundation,level,need:level.shifts,wood:level.wood,crew:level.crew,
      title:foundation?'a new '+level.name:level.name+' at '+site.name};
    add('upgrade',level.score,'upgrade:'+level.id+':'+(upgrade.site??'new'),{upgrade});
  }
}

export function viableUpgrade({world,map},u){
  if(u.foundation)return !world.carpentrySite && !world.projects.some(p=>p.upgrade?.foundation);
  return map.places.some(p=>p.id===u.site && p.kind===u.level.kind && p.stage===2)
    && (world.improvements?.[u.site]?.level.id??'')===u.level.after && !world.projects.some(p=>p.id===u.site);
}

export function finishUpgrade({world},project,site,emit){
  const {level}=project.upgrade, id=site.id;
  const prior=world.improvements?.[id];
  const product=buildingTypes[level.kind].product;
  world.capacity[product]+=level.storage-(prior?.level.storage??0);
  if(level.kind==='workshop')world.carpentrySite=id;
  const path=[...(prior?.path??[]),level.id];
  const record={level,path,minute:world.minute,by:project.by};
  (world.improvements??={})[id]=record;
  (world.condition??={})[id]=100;
  site.improvement={name:level.name,appearance:level.appearance,level:path.length+Number(level.kind!=='workshop')};
  emit('build','The village finished '+level.name+'. '+site.name+' is ready for work.',Object.keys(project.builders??{}),
    {upgrade:{id:level.id,site:id,kind:level.kind,by:project.by,wood:project.used,shifts:project.need}},id);
}

export function improvedJob(world,site,key,job){
  const level=world.improvements?.[site]?.level;
  if(!level || buildingTypes[level.kind].trade!==key)return job;
  const spec={...job,duration:level.minutes,batches:level.batches};
  if(key==='bake')spec.takes={...job.takes,wood:level.fuel};
  if(key==='mend')Object.assign(spec,{label:'Making repairs at '+level.name,result:'prepared repair work at '+level.name,
    makes:{repair:level.output}});
  return spec;
}
