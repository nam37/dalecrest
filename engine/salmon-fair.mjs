import { quirk } from './happenings.mjs';
import { remember } from './memory.mjs';
import { route, walkingSpeed } from './roads.mjs';
import { daylight, weatherAt } from './seasons.mjs';
import { catalogFor, progress, skillsOn } from './skills.mjs';
import { addStock, takeStock } from './fresh-food.mjs';
import { useMaterials } from './crafts.mjs';
import { WILLOW_STAND } from './basketry.mjs';

const DAY=1440;
const live=w=>w.happenings && w.festivalEnabled!==false && w.fairPlan?.enabled && w.festival?.fair && !w.festival.fair.closed;
const tally=(obj,k,n=1)=>obj[k]=(obj[k]??0)+n;
const active=(w,f)=>live(w)&&w.minute>=f.opens && w.minute<f.ends;
const enoughFood=({world:w,actors},p)=>w.supplies.bread+w.supplies.preserved>=actors.length*p.minFood;
const phase=(w,f,p)=>w.minute>=f.starts?'market':
  w.minute>=Math.max(f.opens,f.starts-p.prepareDays*DAY-840) && w.minute%DAY>=p.startHour*60 && w.minute%DAY<p.endHour*60?'making':null;

// Keep the season's terms intact through edits and restarts. Only the master
// switch acts immediately. A visitor's roll is independent of village choices.
export function tickFair({world:w,map},emit){
  const f=w.festival;
  if(!f){delete w.fairSeasonPlan;return;}
  if(!w.happenings || w.festivalEnabled===false || !w.fairPlan?.enabled)return;
  if(!f.fair && w.minute>=f.opens && w.minute<f.ends){
    const plan=w.fairSeasonPlan=structuredClone(w.fairPlan);
    f.fair={revision:w.fairRevision??0,approved:!plan.requireVote,requiresVote:plan.requireVote,
      made:{},sales:{},kept:{},imports:{},visitors:[],reputation:Math.min(w.fairReputation??0,plan.reputationCap)};
    w.fairStock??=[];
  }
  const fair=f.fair, plan=w.fairSeasonPlan;
  if(!fair||fair.closed||w.minute<f.starts)return;
  if(!fair.arrived && w.minute<f.ends){
    fair.arrived=true;
    for(const v of plan.visitors){
      if(!v.enabled || !v.chance || quirk({id:map.seed},'fair:'+f.year+':'+v.name)*100>=v.chance+fair.reputation)continue;
      const visitor={name:v.name,item:v.item,stock:v.stock,offers:structuredClone(v.offers)};
      fair.visitors.push(visitor);
      emit('visit',v.name+' brought '+v.stock+' '+v.item+' to the Salmon Festival.',[],
        {fair:{year:f.year,task:'arrival',...structuredClone(visitor)}},'green');
    }
  }
  if(w.minute<f.ends)return;
  fair.closed=true;
  const sales=Object.values(fair.sales).reduce((a,b)=>a+b,0);
  w.fairReputation=Math.max(0,Math.min(plan.reputationCap,fair.reputation+(sales?plan.reputationGain:-plan.reputationLoss)));
  const record={year:f.year,revision:fair.revision,approved:fair.approved,visitors:fair.visitors.length,
    made:fair.made,sales:fair.sales,kept:fair.kept,imports:fair.imports,reputation:w.fairReputation};
  w.fairHistory=[...(w.fairHistory??[]).slice(-11),record];
  emit('feast','The Salmon Fair closed with '+sales+' exchanges and '+w.fairStock.length+' pieces in store.',[],
    {fair:{task:'close',...record}},'green');
}

export function fairMotion(w){
  const f=w.festival;
  if(!live(w)||f.fair.approved||w.minute>=f.starts||w.minute<f.opens)return;
  return {key:'fair:'+f.year,score:w.fairSeasonPlan.proposalScore,year:f.year};
}
export function fairActionOpen(a,w){
  const f=w.festival;
  if(!active(w,f) || a.season!==f.year || a.fair.revision!==f.fair.revision)return false;
  return phase(w,f,w.fairSeasonPlan)===(a.fair.task==='trade'?'market':'making');
}

function skilled(actor,w,c){
  if(!c.skill)return true;
  const [id,node]=c.skill.split('/'),spec=skillsOn(w)&&catalogFor(w).get(id);
  return spec&&progress(actor,spec).earned.has(node);
}
function gatherable({world:w,map},remaining){
  const time=w.minute%DAY, sun=daylight(w.minute),sky=weatherAt(w.minute,map.seed);
  return w.supplies.willow<w.capacity.willow && time>=sun.sunrise && time+remaining<=sun.sunset &&
    sky.rain<=0.7 && sky.snow<=0.55 && map.places.some(s=>s.id===WILLOW_STAND&&s.stage===2);
}
function eligible(actor,state,c,claims=[]){
  const {world:w}=state,m=w.festival.fair;
  if(!c.enabled || !skilled(actor,w,c))return false;
  const count=a=>a.task==='make'&&a.id===c.id;
  const made=actor.fairCrafts?.[c.id];
  return (made?.year!==w.festival.year||made.seasonCount<c.perMaker) &&
    w.fairStock.filter(x=>x.id===c.id).length+claims.filter(count).length<c.capacity &&
    (m.made[c.id]??0)+claims.filter(count).length<c.capacity;
}
function canKeep(w,c){
  if(c.effect==='none')return false;
  const used=c.effect==='storage'?w.fairCasks??0:w.festival.fair.traps??0;
  return used<c.limit;
}
function price(w,piece,v,offer,room=0){
  if(!v || !offer || !piece || !w.festival.fair.approved || piece.id!==offer.craft ||
     piece.quality<offer.quality || !offer.demand)return;
  const amount=offer.price+piece.bonus;
  if(v.stock>=amount && w.capacity[v.item]-w.supplies[v.item]>=amount+room)return amount;
}

// A pending action is a claim, never a sale. Check assets again at the green.
// Goods are numbered and carry their maker and grade even after the maker leaves.
export function fairChoices(actor,state,add){
  const {world:w,map,actors}=state,f=w.festival;
  if(!active(w,f)||actor.illness||actor.child)return;
  const p=w.fairSeasonPlan,m=f.fair,mode=phase(w,f,p),needs=actor.needs;
  if(!mode || needs.hunger>=55 || needs.fatigue>=65 || needs.cold>=55 || needs.loneliness>=75)return;
  if(mode==='making' && !enoughFood(state,p))return;
  const claims=actors.filter(a=>a!==actor && a.action.remaining>0 && a.action.season===f.year && a.action.fair).map(a=>a.action.fair);
  const held=new Set(claims.map(a=>a.serial));
  const walks=new Map();
  function offer(task,c,target,minutes,score,label,extra={}){
    if(!walks.has(target)){
      const path=route(map,[actor.position.x,actor.position.y],target);
      walks.set(target,path?Math.ceil(path.length/walkingSpeed(actor)):Infinity);
    }
    const end=w.minute+walks.get(target)+minutes;
    if(end>=(mode==='market'?f.ends:Math.min(f.starts,w.minute-w.minute%DAY+p.endHour*60)))return;
    if(task==='gather'&&!gatherable(state,end-w.minute))return;
    const key=['fair',f.year,m.revision,task,c.id,extra.serial??'',extra.visitor??''].join(':');
    add(key,{kind:'festival',season:f.year,festivalTask:'fair-'+task,target,remaining:minutes,
      label,describe:label+' at '+(target==='green'?'the festival green':'the east bank'),
      fair:{task,id:c.id,revision:m.revision,...extra}},
      score+8*(quirk(actor,'fair:'+c.id+':'+f.year)-0.5),'There is an opportunity at the Salmon Fair.');
  }
  if(mode==='market'){
    if(!m.approved)return;
    for(const [i,v] of m.visitors.entries()){
      const others=claims.filter(a=>a.visitor===i);
      const room=claims.reduce((s,a)=>s+(a.item===v.item?a.amount:0),0);
      const available=v.stock-others.reduce((s,a)=>s+a.amount,0);
      for(const o of v.offers){
        if(others.filter(a=>a.id===o.craft).length>=o.demand)continue;
        const pieces=w.fairStock.filter(x=>x.id===o.craft&&!held.has(x.serial))
          .sort((a,b)=>b.bonus-a.bonus||a.serial-b.serial);
        for(const piece of pieces){
          const amount=price(w,piece,v,o,room);
          if(!amount||amount>available)continue;
          offer('trade',piece,'green',p.tradeMinutes,p.tradeScore+(piece.maker===actor.id?5:0),
            'Trading '+piece.grade+' '+piece.name+' to '+v.name+' for '+amount+' '+v.item,
            {serial:piece.serial,visitor:i,item:v.item,amount});
          break;
        }
      }
    }
    return;
  }
  for(const c of p.crafts){
    const piece=w.fairStock.find(x=>x.id===c.id&&!held.has(x.serial));
    if(piece && c.enabled && canKeep(w,c) && !claims.some(a=>a.task==='keep'&&a.id===c.id))
      offer('keep',c,'green',p.keepMinutes,p.keepScore,'Keeping '+piece.name+' for '+(c.effect==='trap'?'the salmon run':'the village stores'),{serial:piece.serial});
    if(!eligible(actor,state,c,claims))continue;
    const reserved=claims.reduce((s,a)=>s+(a.input===c.input?a.cost:0),0);
    const score=c.score+(actor.trade===c.trade?6:0)+(actor.pastimes?.n?.[c.interest]?4:0)+(actor.fairCrafts?.[c.id]?3:0);
    if(w.supplies[c.input]-reserved>=c.cost+c.reserve){
      offer('make',c,'green',c.minutes,score,'Making '+c.name+' for the fair using '+c.cost+' '+c.input,{input:c.input,cost:c.cost});
    }else if(c.input==='willow'&&w.supplies.willow<c.cost+c.reserve&&!claims.some(a=>a.task==='gather')){
      offer('gather',c,WILLOW_STAND,p.willowMinutes,score,'Cutting willow for '+c.name);
    }
  }
}

export function finishFair(actor,state,emit){
  const {world:w}=state,{action:a}=actor;
  if(!a.fair||!fairActionOpen(a,w)||a.phase!=='working'||a.remaining!==0||actor.illness||actor.child||
     actor.lastFairAction===w.minute)return;
  const f=w.festival,m=f.fair,p=w.fairSeasonPlan,{task,id,serial,visitor}=a.fair;
  const c=p.crafts.find(x=>x.id===id);
  if(!c||a.target!==(task==='gather'?WILLOW_STAND:'green'))return;
  const entry={year:f.year,task,id},delta={};
  let text;
  if(task==='gather'||task==='make'){
    if(!eligible(actor,state,c)||!enoughFood(state,p))return;
    if(task==='gather'){
      if(c.input!=='willow'||!gatherable(state,0)||w.supplies.willow>=c.cost+c.reserve)return;
      addStock(w,'willow',1);
      delta.willow=1;
      text='cut a bundle of willow for '+c.name;
    }else{
      if(!(w.supplies[c.input]>=c.reserve+c.cost))return;
      useMaterials(w,{[c.input]:c.cost});
      takeStock(w,c.input,c.cost);
      delta[c.input]=-c.cost;
      const book=actor.fairCrafts??={}, skill=book[id]??={count:0};
      if(skill.year!==f.year)Object.assign(skill,{year:f.year,seasonCount:0});
      skill.count++;
      skill.seasonCount++;
      const quality=c.tiers.filter(t=>t.after<=skill.count).length,tier=c.tiers[quality-1];
      const piece={serial:w.fairSerial=(w.fairSerial??0)+1,id,name:c.name,quality,grade:tier.name,bonus:tier.bonus,
        maker:actor.id,by:actor.name,minute:w.minute};
      w.fairStock.push(piece);
      Object.assign(skill,{name:c.name,grade:tier.name,quality});
      tally(m.made,id);
      Object.assign(entry,{piece,count:skill.count,advanced:quality>1&&tier.after===skill.count});
      text='finished '+tier.name+' '+c.name+' for the Salmon Fair';
    }
  }else{
    const index=w.fairStock.findIndex(x=>x.serial===serial && x.id===id);
    if(index<0)return;
    const piece=w.fairStock[index];
    entry.piece=piece;
    if(task==='keep'){
      if(!c.enabled||!canKeep(w,c))return;
      if(c.effect==='trap'){
        tally(m,'traps');
        w.fairTrap={year:f.year,bonus:(w.fairTrap?.year===f.year?w.fairTrap.bonus:0)+c.benefit};
        text='set a '+piece.name+' beside the village salmon net for this run';
      }else{
        tally(w,'fairCasks');
        w.capacity.preserved+=c.benefit;
        text='put a '+piece.name+' in store for '+c.benefit+' more preserved portions';
      }
      tally(m.kept,id);
    }else if(task==='trade'){
      const v=m.visitors[visitor],o=v?.offers.find(x=>x.craft===id),amount=price(w,piece,v,o);
      if(!amount || amount!==a.fair.amount || v.item!==a.fair.item)return;
      v.stock-=amount;
      o.demand--;
      addStock(w,v.item,amount);
      delta[v.item]=amount;
      tally(m.sales,id);
      tally(m.imports,v.item,amount);
      Object.assign(entry,{visitor:v.name,item:v.item,amount});
      text='traded '+piece.by+'’s '+piece.name+' to '+v.name+' for '+amount+' '+v.item+' for the village';
    }else return;
    w.fairStock.splice(index,1);
  }
  actor.lastFairAction=w.minute;
  const sentence=actor.name+' '+text+'.';
  remember(actor,w.minute,sentence,[actor.id],'feast',{importance:task==='trade'?6:4});
  emit(task==='trade'?'visit':'feast',sentence,[actor.id],{fair:entry,workerId:actor.id,stockDelta:delta,
    status:'completed',actionTraceId:a.decisionTraceId??null},a.target);
}
