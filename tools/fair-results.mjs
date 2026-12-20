// Summarise annual fairs without writing names or private resident records.
// node tools/fair-results.mjs .local/fair-study > docs/fair-seasons.csv
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {festivalDates} from '../engine/festival.mjs';
import {dateOf} from '../engine/calendar.mjs';
import {validateFairPlan} from '../engine/fair-plan.mjs';

const folder=process.argv[2];
const files=readdirSync(folder).filter(f=>/^pop-(normal|stress|reverse)-\d+-\d+\.jsonl$/.test(f));
const records=[];
const bump=(obj,key,n=1)=>obj[key]=(obj[key]??0)+n;
const count=obj=>Object.values(obj).reduce((a,b)=>a+b,0);
let sample;
for(const file of files){
  const [{initial},...days]=readFileSync(join(folder,file),'utf8').trim().split(/\r?\n/).map(JSON.parse);
  const {n,scenario,seed,fair:plan}=initial;
  assert.equal(file,'pop-'+scenario+'-'+seed+'-'+n+'.jsonl');
  assert.equal(initial.start,'1 July 1313');
  assert.equal(initial.days,1096);
  const end=days.at(-1);
  assert.ok(end.final&&(days.length===initial.days||!end.adults),file);
  assert.ok(plan?.enabled);
  sample??=validateFairPlan(plan,{});
  assert.deepEqual(plan,sample);
  const crafts=new Map(plan.crafts.map(c=>[c.id,c]));
  const pieces=new Map(),experience=new Map(),allSerials=new Set(),allMakers=new Set();
  const allTraders=new Set(),promoted=new Set(),masters=new Set();
  let year,menu,summary,makers,traders,proposed,approved,seasonMade,advanced,sold,made,kept,imports;
  let reputation=0,fairs=0;
  for(const d of days){
    assert.equal(d.immigrants,0);
    for(const e of d.fair){
      if(year!==e.year){
        assert.ok(!summary,'Missing fair close');
        year=e.year;
        menu=new Map();
        proposed=false;
        approved=!plan.requireVote;
        makers=new Set();
        traders=new Set();
        seasonMade={};advanced={};sold={};made={};kept={};imports={};
        summary={startAdults:n,scenario,seed,year,regime:d.regime,openingStock:pieces.size,
          proposed:0,postponed:0,rejected:0,approvals:0,visitors:0,makers:0,firstTimeMakers:0,
          advanced:0,firstAdvances:0,masterPieces:0,firstMasters:0,made:0,kept:0,trades:0,traders:0,
          firstTimeTraders:0,soldForOthers:0,carriedSales:0,closingStock:0,
          reputation:0,willowGathered:0,woodUsed:0,willowUsed:0,grain:0,flour:0};
      }
      const dates=festivalDates(e.minute);
      assert.ok(dates&&dateOf(e.minute).year===year&&e.minute>=dates.opens&&e.minute<=dates.ends);
      const c=crafts.get(e.id);
      if(e.task==='proposed'){
        assert.ok(e.by&&e.minute<dates.starts);
        proposed=true;
        summary.proposed++;
      }else if(['postponed','rejected','enacted'].includes(e.task)){
        assert.ok(proposed);
        if(e.task==='enacted'){
          assert.ok(e.support>e.oppose&&!approved&&e.minute<dates.starts);
          approved=true;summary.approvals++;
        }else summary[e.task]++;
      }else if(e.task==='arrival'){
        const visitor=plan.visitors.find(v=>v.name===e.name);
        assert.ok(visitor?.enabled&&!menu.has(e.name)&&e.minute===dates.starts);
        assert.equal(e.stock,visitor.stock);
        assert.equal(e.item,visitor.item);
        assert.deepEqual(e.offers,visitor.offers);
        menu.set(e.name,structuredClone(visitor));
      }else if(e.task==='gather'){
        assert.ok(c?.input==='willow'&&e.minute<dates.starts);
        assert.deepEqual(e.delta,{willow:1});
        summary.willowGathered++;
      }else if(e.task==='make'){
        const piece=e.piece, key=e.by+'/'+c.id;
        assert.ok(c.enabled && !allSerials.has(piece.serial) && e.minute<dates.starts);
        assert.equal(piece.maker,e.by);
        assert.equal(piece.id,c.id);
        assert.equal(piece.minute,e.minute);
        assert.deepEqual(e.delta,{[c.input]:-c.cost});
        summary[c.input+'Used']=(summary[c.input+'Used']??0)+c.cost;
        assert.ok(bump(seasonMade,key)<=c.perMaker);
        assert.ok(bump(made,c.id)<=c.capacity);
        const completed=(experience.get(key)??0)+1;
        experience.set(key,completed);
        assert.equal(e.count,completed);
        const earned=c.tiers.filter(t=>t.after<=completed),grade=earned.at(-1);
        assert.equal(piece.grade,grade.name);
        assert.equal(piece.bonus,grade.bonus);
        assert.equal(piece.quality,earned.length);
        assert.equal(e.advanced,earned.length>1&&grade.after===completed);
        if(e.advanced){
          bump(advanced,c.id);
          if(!promoted.has(e.by))summary.firstAdvances++;
          promoted.add(e.by);
        }
        if(piece.quality===c.tiers.length){
          summary.masterPieces++;
          if(!masters.has(e.by))summary.firstMasters++;
          masters.add(e.by);
        }
        if(!allMakers.has(e.by))summary.firstTimeMakers++;
        allMakers.add(e.by);makers.add(e.by);
        pieces.set(piece.serial,piece);
        allSerials.add(piece.serial);
      }else if(e.task==='trade'||e.task==='keep'){
        const piece=pieces.get(e.piece.serial);
        assert.deepEqual(piece,e.piece,'Duplicate or missing piece');
        assert.equal(e.id,piece.id);
        pieces.delete(piece.serial);
        if(e.task==='keep'){
          assert.ok(c.effect!=='none'&&e.minute<dates.starts);
          bump(kept,c.id);
          continue;
        }
        const v=menu.get(e.visitor),o=v?.offers.find(x=>x.craft===e.id);
        assert.ok(approved&&o&&e.by&&e.minute>=dates.starts&&e.minute<dates.ends);
        assert.ok(o.demand>0&&v.stock>=e.amount&&piece.quality>=o.quality);
        assert.equal(e.amount,o.price+piece.bonus);
        assert.equal(v.item,e.item);
        assert.deepEqual(e.delta,{[e.item]:e.amount});
        o.demand--;v.stock-=e.amount;
        bump(imports,e.item,e.amount);
        bump(sold,e.id);
        traders.add(e.by);
        if(!allTraders.has(e.by))summary.firstTimeTraders++;
        allTraders.add(e.by);
        if(e.by!==piece.maker)summary.soldForOthers++;
        if(dateOf(piece.minute).year<year)summary.carriedSales++;
      }else if(e.task==='close'){
        assert.equal(e.minute,dates.ends);
        assert.equal(e.approved,approved);
        assert.equal(e.visitors,menu.size);
        for(const [key,obj] of Object.entries({made,kept,sales:sold,imports}))assert.deepEqual(e[key],obj);
        reputation=Math.max(0,Math.min(plan.reputationCap,reputation+(count(sold)?plan.reputationGain:-plan.reputationLoss)));
        assert.equal(reputation,e.reputation);
        assert.equal(summary.openingStock+count(made)-count(kept)-count(sold),pieces.size);
        Object.assign(summary,{visitors:menu.size,makers:makers.size,advanced:count(advanced),made:count(made),
          kept:count(kept),trades:count(sold),traders:traders.size,closingStock:pieces.size,reputation,...imports});
        for(const id of crafts.keys())for(const [key,obj] of Object.entries({made,advanced,kept,sold}))
          summary[key+'_'+id]=obj[id]??0;
        records.push(summary);
        summary=null;
        fairs++;
      }else assert.fail('Unknown fair activity');
    }
    assert.equal(pieces.size,d.fairStock);
  }
  assert.ok(!summary);
  assert.equal(fairs,[0,365,730].filter(offset=>festivalDates((334+135+offset)*1440).ends<=(334+days.length)*1440).length);
}
assert.ok(records.length);
records.sort((a,b)=>a.startAdults-b.startAdults||a.scenario.localeCompare(b.scenario)||a.year-b.year);
const keys=[...new Set(records.flatMap(Object.keys))];
console.log(keys.join(','));
for(const r of records)console.log(keys.map(k=>r[k]??0).join(','));
