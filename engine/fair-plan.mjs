import { catalogFor } from './skills.mjs';

export const fairInputs=['wood','willow','cloth','yarn','wax','fleece','clay'];
export const fairImports=['grain','flour','wood','cloth','leather'];
export const fairTrades=['','mill','bake','mend','keep','harvest','cut','draw','weave','report'];
export const fairEffects=['none','trap','storage'];

export function defaultFairPlan(){
  const craft=(id,name,input,cost,reserve,minutes,trade,interest,effect,benefit,limit)=>({
    id,name,enabled:true,input,cost,reserve,minutes,trade,interest,skill:'',score:46,capacity:6,perMaker:3,
    effect,benefit,limit,tiers:[{name:'Plain',after:1,bonus:0},{name:'Fine',after:2,bonus:2},{name:'Masterwork',after:5,bonus:4}]
  });
  const guest=(name,chance,item,stock,offers)=>({name,enabled:true,chance,item,stock,
    offers:offers.map(([craft,price,demand])=>({craft,price,demand,quality:1}))});
  return {enabled:false,requireVote:true,proposalScore:58,prepareDays:10,startHour:10,endHour:19,
    tradeMinutes:18,tradeScore:61,keepMinutes:18,keepScore:49,willowMinutes:22,minFood:1,
    reputationGain:2,reputationLoss:2,reputationCap:20,
    crafts:[
      craft('carving','Carved salmon','wood',1,10,42,'mend','whittle','none',0,0),
      craft('putcher','Willow salmon trap','willow',1,0,54,'weave','stitch','trap',2,1),
      craft('cooper','Oak cask','wood',2,10,65,'mend','whittle','storage',6,3)
    ],
    visitors:[
      guest('Alice of Pendle',85,'grain',36,[['carving',4,3],['cooper',7,3]]),
      guest('John of Marlow Cross',80,'flour',24,[['putcher',5,3],['carving',3,2]]),
      guest('Edith of the Lower Ford',70,'grain',32,[['cooper',8,2],['putcher',6,2]])
    ]};
}

function check(ok,msg){
  if(!ok)throw Object.assign(Error(msg),{status:400});
}
function fields(obj,keys,ranges,label){
  check(obj && typeof obj==='object' && !Array.isArray(obj), 'Expected '+label+'.');
  const allowed=[...keys,...Object.keys(ranges)];
  check(Object.keys(obj).length===allowed.length && allowed.every(k=>Object.hasOwn(obj,k)), 'Check fields for '+label+'.');
  for(const [k,[lo,hi]] of Object.entries(ranges))
    check(Number.isSafeInteger(obj[k]) && obj[k]>=lo && obj[k]<=hi,label+' needs '+k+' between '+lo+' and '+hi+'.');
  if('enabled' in obj)check(typeof obj.enabled==='boolean','Check the switch for '+label+'.');
  if('name' in obj)check(typeof obj.name==='string' && obj.name.trim() && obj.name.length<=48 && !/[<>\x00-\x1f]/.test(obj.name),'Choose a short name for '+label+'.');
}

export function checkFairSkills(plan,catalog){
  for(const c of plan?.crafts??[])if(c.skill){
    const [id,node,...extra]=c.skill.split('/');
    check(!extra.length && catalog.get(id)?.nodes.some(n=>n.id===node),'Unknown milestone for '+c.name+'. Update the Salmon Fair first.');
  }
}

// A paused season can resume with its original recipes, including work in progress.
export function pendingFairCrafts(world){
  if(!world.festival?.fair || world.minute>=world.festival.starts)return [];
  return (world.fairSeasonPlan?.crafts??[]).filter(c=>c.enabled).map(c=>c.id);
}

export function validateFairPlan(p,world){
  fields(p,['enabled','requireVote','crafts','visitors'],{
    proposalScore:[1,90],prepareDays:[1,14],startHour:[6,19],endHour:[7,21],tradeMinutes:[5,90],
    tradeScore:[1,90],keepMinutes:[5,90],keepScore:[1,90],willowMinutes:[5,90],minFood:[0,10],
    reputationGain:[0,25],reputationLoss:[0,25],reputationCap:[0,50]
  },'fair');
  check(typeof p.requireVote==='boolean' && p.startHour<p.endHour,'Check voting and preparation hours.');
  check(Array.isArray(p.crafts)&&p.crafts.length>0&&p.crafts.length<=12,'Choose 1–12 crafts.');
  const ids=new Set();
  for(const c of p.crafts){
    fields(c,['id','name','enabled','input','trade','interest','skill','effect','tiers'],{
      cost:[1,20],reserve:[0,200],minutes:[5,180],score:[1,90],capacity:[1,40],perMaker:[1,20],
      benefit:[0,30],limit:[0,12]
    },'craft');
    check(typeof c.id==='string' && /^[a-z][a-z0-9-]{0,23}$/.test(c.id) && !(c.id in Object.prototype) && !ids.has(c.id),'Use a unique lowercase craft ID.');
    ids.add(c.id);
    check(fairInputs.includes(c.input) && fairTrades.includes(c.trade) && ['', 'whittle','stitch','pipe','sing'].includes(c.interest) &&
      typeof c.skill==='string' && fairEffects.includes(c.effect),'Check materials, preference and effect for '+c.name+'.');
    check(c.effect==='none' ? !c.benefit&&!c.limit : c.benefit>0 && c.limit>0,'Check the local benefit and limit for '+c.name+'.');
    check(c.effect!=='trap' || c.benefit%2===0,'Trap bonuses must be whole pairs of portions.');
    check(Array.isArray(c.tiers)&&c.tiers.length>=1&&c.tiers.length<=8,'Provide 1–8 grades.');
    let last=0;
    for(const t of c.tiers){
      fields(t,['name'],{after:[1,1000],bonus:[0,50]},'grade');
      check(last ? t.after>last : t.after===1,'Start grades at one completed piece and increase each threshold.');
      last=t.after;
    }
    check(c.input!=='willow'||c.cost+c.reserve<=2,'The willow rack holds two bundles.');
  }
  check(Array.isArray(p.visitors)&&p.visitors.length<=12,'At most 12 visitors.');
  const names=new Set();
  for(const v of p.visitors){
    fields(v,['enabled','name','item','offers'],{chance:[0,100],stock:[1,500]},'visitor');
    check(!names.has(v.name) && fairImports.includes(v.item),'Give each visitor a distinct name and a valid cargo.');
    names.add(v.name);
    check(Array.isArray(v.offers)&&v.offers.length<=12 && v.offers.length,'Choose 1–12 offers per visitor.');
    const seen=new Set();
    for(const o of v.offers){
      fields(o,['craft'],{price:[1,100],demand:[1,40],quality:[1,8]},'offer');
      check(ids.has(o.craft)&&!seen.has(o.craft),'Choose each listed craft only once per visitor.');
      seen.add(o.craft);
      const tier=p.crafts.find(c=>c.id===o.craft).tiers[o.quality-1];
      check(tier && o.price+tier.bonus<=v.stock,'Check minimum grade and available cargo for '+v.name+'.');
    }
  }
  for(const piece of world.fairStock??[]) check(ids.has(piece.id),'Keep '+piece.id+' while goods remain in stock. Close production instead.');
  for(const id of pendingFairCrafts(world))check(ids.has(id),'Keep '+id+' until festival preparation ends. It can still produce goods this year.');
  checkFairSkills(p,catalogFor(world));
  return p;
}
