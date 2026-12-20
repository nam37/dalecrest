// node tools/salt-maps.mjs > docs/salt-maps.csv
// node tools/salt-maps.mjs --foragers-only > docs/salt-foragers.csv
// A separate check on fresh villages. No source save, prebuilt works or assigned tasks.
import assert from 'node:assert/strict';
import {createVillage,stepVillage} from '../sim.mjs';
import {defaultSaltPlan,validateSaltPlan} from '../engine/salt-plan.mjs';
import {formatDate} from '../engine/calendar.mjs';

const scout=!process.argv.includes('--foragers-only');
for(let seed=26101;seed<=26120;seed++){
  const state=createVillage(seed,{happenings:true,interests:true}),w=state.world;
  const adults=state.actors.length,start=formatDate(w.minute);
  w.mortal=true;
  w.saltPlan=validateSaltPlan({...defaultSaltPlan(),enabled:true,scout},w);
  w.saltRevision=1;
  const r={seed,adults,start,days:0,walk:0,searches:0,spring:0,house:0,probes:0,seam:0,mine:0,firstDig:0,tools:0,
    paths:0,boiled:0,mined:0,delivered:0,used:0};
  for(let day=1;day<=35&&state.actors.length;day++){
    stepVillage(state,{minutes:1440,allowImmigration:false});
    r.days=day;
    const s=w.salt;
    if(s.spring)r.spring||=day;
    if(s.seam)r.seam||=day;
    if(s.mined)r.firstDig||=day;
    for(const key of ['house','mine','tools'])if(s.built[key])r[key]||=day;
  }
  const s=w.salt;
  r.walk=Number(!!state.map.fellWalks);
  r.searches=s.tried.scout;
  r.probes=s.tried.prospect;
  r.paths=Object.keys(s.paths).length;
  for(const key of ['boiled','mined','delivered','used'])r[key]=s[key];
  assert.equal(s.mined+s.boiled,s.delivered+s.inTransit+s.lost);
  assert.equal(s.delivered-s.used,w.supplies.salt);
  if(seed===26101)console.log(Object.keys(r).join(','));
  console.log(Object.values(r).join(','));
}
