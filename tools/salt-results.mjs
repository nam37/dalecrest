// node tools/salt-results.mjs .local/salt-study > docs/salt-works.csv
// Reconcile events against daily stores before publishing anonymous totals.
import { readFileSync,readdirSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { validateSaltPlan } from '../engine/salt-plan.mjs';

const folder=process.argv[2],records=[];
let plan;
const files=readdirSync(folder).filter(f=>/^pop-(normal|stress|reverse)-\d+-\d+\.jsonl$/.test(f));
for(const file of files){
  const [{initial},...rows]=readFileSync(join(folder,file),'utf8').trim().split(/\r?\n/).map(JSON.parse);
  const {n:startAdults,scenario,seed,salt:p}=initial;
  plan??=validateSaltPlan(p);
  assert.deepEqual(plan,p);
  assert.equal(initial.start,'1 July 1313');
  assert.equal(initial.days,1096);
  assert.equal(file,'pop-'+scenario+'-'+seed+'-'+startAdults+'.jsonl');
  assert.ok(p.enabled && initial.fair.enabled && initial.plan.enabled);
  const last=rows.at(-1);
  assert.ok(last.final&&(rows.length===1096||last.adults===0),file);
  const s=last.saltTotals;
  const r={startAdults,scenario,seed,days:rows.length,springDay:0,foundForaging:0,houseDay:0,seamDay:0,mineDay:0,
    firstDigDay:0,toolsDay:0,lowerPathDay:0,springPathDay:0,minePathDay:0,
    proposals:0,postponed:0,rejected:0,approved:0,timber:0,shifts:0,
    searches:s.tried.scout,probes:0,boils:0,digs:0,empty:0,operatingWood:0,
    boiled:0,mined:0,remaining:0,delivered:0,lost:0,inTransit:0,used:0,closingStock:0,
    miners:0,boilers:0,carriers:0};
  const trades={dig:new Set(),boil:new Set(),delivery:new Set()};
  const motions=new Set(),approved=new Set();
  const days=new Map();
  for(const d of rows){
    assert.equal(d.immigrants,0);
    for(const e of d.salt){
      const {key,task,amount,site,minute}=e;
      if(task==='proposed'){
        assert.ok(['house','mine','tools'].includes(key));
        assert.ok(key==='house'?r.springDay:key==='mine'?r.seamDay:r.mineDay&&r.mined>=p.toolsAfter);
        motions.add(key);
        r.proposals++;
      }else if(['postponed','rejected','agreed'].includes(task)){
        assert.ok(motions.has(key));
        if(task==='agreed'){
          assert.ok(e.support>e.oppose&&!approved.has(key));
          approved.add(key);
          r.approved++;
        }else r[task]++;
      }else if(task==='built'){
        assert.ok(approved.has(key)&&!r[key+'Day']);
        assert.equal(e.wood,p[key+'Wood']);
        assert.equal(e.shifts,p[key+'Shifts']);
        assert.equal(s.built[key].minute,minute);
        assert.equal(site,key==='house'?'salt-spring':'salt-seam');
        r[key+'Day']=d.day;
        r.timber+=e.wood;
        r.shifts+=e.shifts;
      }else if(task==='path'){
        const name={'fell-bilberries':'lowerPathDay','salt-spring':'springPathDay','salt-seam':'minePathDay'}[site];
        assert.ok(name&&!r[name]&&e.count>=p.crossings&&s.crossings[site]>=e.count);
        assert.equal(s.paths[site],minute);
        r[name]=d.day;
      }else if(task==='scout'){
        if(e.found){
          assert.ok(!r.springDay&&s.spring.id===e.by);
          r.springDay=d.day;
          r.foundForaging=Number(e.foraging);
        }
      }else if(task==='prospect'){
        assert.ok(r.springDay&&r.boiled>=p.prospectAfter);
        r.probes++;
        if(e.found){
          assert.ok(!r.seamDay&&s.seam.id===e.by);
          r.seamDay=d.day;
          r.remaining=p.deposit;
        }
      }else if(task==='boil'||task==='dig'){
        assert.ok(r[task==='boil'?'houseDay':'mineDay']);
        const day=Math.floor(minute/1440);
        days.set(day,(days.get(day)??0)+1);
        assert.ok(days.get(day)<=p.shifts);
        r[task+'s']++;
        const wood=task==='boil'?p.fuel:p.maintenance&&r.digs%p.maintenance===0?p.upkeep:0;
        assert.equal(e.wood,wood);
        assert.deepEqual(e.delta,wood?{wood:-wood}:{});
        r.operatingWood+=wood;
        assert.ok(amount>=0&&amount<=p[task+'Yield']+(task==='dig'&&r.toolsDay?p.extra:0));
        if(!amount)r.empty++;
        if(task==='boil')r.boiled+=amount;
        else {
          r.mined+=amount;
          r.remaining-=amount;
          if(amount&&!r.firstDigDay)r.firstDigDay=d.day;
          assert.ok(r.remaining>=0);
        }
        trades[task].add(e.by);
        r.inTransit+=amount;
      }else if(task==='delivery'||task==='lost'){
        assert.ok(amount>0&&amount<=r.inTransit);
        r.inTransit-=amount;
        if(task==='delivery'){
          assert.equal(site,'storehouse');
          assert.deepEqual(e.delta,{salt:amount});
          trades.delivery.add(e.by);
          r.delivered+=amount;
        }else r.lost+=amount;
      }else assert.fail('Unknown salt event '+task);
    }
    assert.ok(d.saltUsed>=r.used&&d.saltUsed%p.cureCost===0);
    r.used=d.saltUsed;
    r.closingStock=r.delivered-r.used;
    assert.equal(r.inTransit,d.saltInTransit);
    assert.equal(r.closingStock,d.saltStock);
    assert.ok(d.saltStock>=0&&d.saltStock+r.inTransit<=p.target);
    assert.equal(r.remaining,d.saltRemaining??0);
  }
  for(const k of ['boiled','mined','empty','delivered','lost','used','inTransit'])assert.equal(r[k],s[k]);
  assert.equal(r.operatingWood,s.wood);
  assert.equal(r.probes,s.tried.prospect);
  assert.equal(r.boils,s.tried.boil);
  assert.equal(r.digs,s.tried.dig);
  r.miners=trades.dig.size;
  r.boilers=trades.boil.size;
  r.carriers=trades.delivery.size;
  records.push(r);
}
assert.ok(records.length);
records.sort((a,b)=>a.startAdults-b.startAdults||a.scenario.localeCompare(b.scenario));
console.log(Object.keys(records[0]).join(','));
for(const row of records)console.log(Object.values(row).join(','));
