import test from 'node:test';
import assert from 'node:assert/strict';
import { createVillage, availableActions, startChosen, stepVillage } from './sim.mjs';
import { dateOf } from './engine/calendar.mjs';
import { place } from './engine/roads.mjs';
import { defaultAgriculture, applyAgriculture, validateAgriculture, cropReserve, dawnPlots } from './engine/agriculture.mjs';
import { routineOf } from './engine/standing.mjs';
import { actionDescription } from './decisions.mjs';

const day = 1440, id = 'custom-turnips';
const config = () => ({ ...defaultAgriculture(), enabled:true, plots:1, clearWood:0 });
function setup() {
  const state = createVillage(), {world,map,actors} = state;
  const plan = config(), crop = plan.crops[0];
  Object.assign(crop,{sow:[8],harvest:[8],maturity:3,ripeDays:5,rotationDays:3,sensitivity:0,
    workers:'all',tended:8,base:4,reserve:5,releaseMonth:9,minutes:15});
  world.supplies.grain = 15;
  applyAgriculture(state,plan);
  stepVillage(state,{minutes:0});
  const [x,y] = place(map,crop.site).at;
  function ready(actor) {
    actor.position = {x,y};
    actor.action = {kind:'waiting',target:crop.site,phase:'waiting',remaining:0,since:world.minute};
  }
  const find = (task,actor = actors[0]) => [...availableActions(actor,state)].find(([,a]) => a.catalogTask === task);
  function perform(task,actor = actors[0]) {
    ready(actor);
    const offer = find(task,actor);
    assert.ok(offer,task);
    assert.equal(routineOf(offer[1],world.minute),null);
    assert.ok(startChosen(actor,state,offer[0],{id:'test'}));
    assert.ok(!find(task,actors[1]),'one worker claims the plot');
    const events = stepVillage(state,{minutes:offer[1].remaining+110,externalActions:true});
    const completed = events.find(e => e.outcome?.job === task && e.outcome.status === 'completed');
    assert.ok(completed,task);
    return completed.outcome;
  }
  return {state,world,plan,crop,find,perform,ready};
}

test('a voluntary clearing, sowing, tending and delivery retain planted terms and enforce rotation and release', () => {
  const {state,world,plan,crop,find,perform} = setup();
  assert.equal(world.farmPlots,undefined);
  assert.equal(world.supplies[id],0);
  assert.ok(!find('sowPlot'));
  const {plot} = perform('clearPlot');
  assert.match(actionDescription(find('sowPlot')[1]),/costs 1 grain/);
  assert.equal(perform('sowPlot').stockDelta.grain,-1);
  const planted = world.farmPlots[plot].planting;
  assert.equal(planted.tended,false);
  world.minute += day;
  perform('tendPlot');
  assert.equal(planted.tended,true);
  crop.tended = 64;
  applyAgriculture(state,plan);
  assert.equal(planted.crop.tended,8);
  world.minute += 2*day;
  assert.equal(perform('reapPlot').stockDelta[id],8);
  assert.equal(world.supplies[id],8);
  assert.equal(cropReserve(world,id),5);
  assert.equal(cropReserve(world,id,85),0);
  assert.equal(world.farmPlots[plot].planting,undefined);
  assert.ok(!find('sowPlot'));
  world.minute += 4*day;
  assert.ok(find('sowPlot'));
  while (dateOf(world.minute).month !== 9) world.minute += day;
  assert.equal(cropReserve(world,id),0);
});

test('unharvested beds go to seed and create no stock', () => {
  const {world,perform} = setup();
  const {plot} = perform('clearPlot');
  perform('sowPlot');
  world.minute += 9*day;
  let loss;
  dawnPlots(world,(_,__,___,outcome) => {loss = outcome;});
  assert.equal(loss.job,'lostPlot');
  assert.ok(!world.farmPlots[plot].planting);
  assert.equal(world.supplies[id],0);
});

test('the resident chooses between sowing, clearing and a different crop, even after a save', () => {
  const {state,world,plan,crop,perform,ready} = setup();
  const {plot} = perform('clearPlot');
  plan.plots = 2;
  plan.crops.push({...crop,name:'Carrots',slug:'carrots'});
  applyAgriculture(state,plan);
  ready(state.actors[0]);
  const saved = JSON.parse(JSON.stringify(state)), actor = saved.actors[0];
  const options = [...availableActions(actor,saved)].filter(([,a]) => a.farm);
  assert.ok(options.some(([,a]) => a.catalogTask === 'clearPlot'));
  assert.ok(options.some(([,a]) => a.catalogTask === 'sowPlot' && a.commodity === id));
  const [carrots] = options.find(([,a]) => a.catalogTask === 'sowPlot' && a.commodity === 'custom-carrots');
  assert.ok(startChosen(actor,saved,carrots,{id:'choice'}));
  stepVillage(saved,{minutes:60,externalActions:true});
  assert.equal(saved.world.farmPlots[plot].planting.crop.slug,'carrots');
  assert.equal(world.farmPlots[plot].planting,undefined);
});

test('reserved crops can be preserved after release and early release follows crop settings', () => {
  const {state,world,plan,crop,ready,find} = setup();
  crop.preserve = true;
  applyAgriculture(state,plan);
  ready(state.actors[0]);
  world.supplies[id] = 3;
  world.supplies.preserved = 0;
  world.supplies.wood = 3;
  world.freshFood[id] = [{quantity:3,expires:world.minute+day}];
  world.cropHolds = {[id]:{until:world.minute+5*day,portions:3,releaseHours:12,urgentHunger:76}};
  assert.equal(cropReserve(world,id,75),3);
  assert.equal(cropReserve(world,id,76),0);
  assert.ok(!find('preserveCatalogFood'));
  world.freshFood[id][0].expires = world.minute+60*12;
  assert.equal(cropReserve(world,id),0);
  assert.ok(find('preserveCatalogFood'));
});

test('validation confines the editor to bounded opportunities and never assigns residents', () => {
  const state = createVillage();
  for (const changes of [{worker:'agnes'},{skill:'bad/id'},{tool:'missing/sickle'},{reserve:65},
    {name:'<script>'},{sow:[3,3]},{harvest:[]},{workers:'agnes'},{minutes:0},{site:'hall'},
    {sow:[4],harvest:[11],maturity:30,ripeDays:10},{urgentHunger:95}]) {
    const draft = config();
    Object.assign(draft.crops[0],changes);
    assert.throws(() => validateAgriculture(draft,state),{status:400});
  }
  const draft = config();
  draft.crops.push({...draft.crops[0]});
  assert.throws(() => validateAgriculture(draft,state),/already used/);
  assert.equal(state.world.agriculture,undefined);
});

test('gated planting needs both earned skill and a real tool, and consumes one use on sowing', () => {
  const {state,world,crop,plan,perform,find} = setup();
  const actor = state.actors[0];
  world.happenings = world.interests = true;
  world.skillDefinitions = [{id:'whittle',name:'Woodwork',pastime:'whittle',nodes:[
    {id:'hoe',name:'Hoe',needs:{practice:1},benefit:{kind:'tool',uses:3}}]}];
  crop.skill = crop.tool = 'whittle/hoe';
  applyAgriculture(state,plan);
  assert.ok(!find('clearPlot'));
  world.skillTools = {[crop.tool]:{uses:2}};
  assert.ok(!find('clearPlot'));
  actor.skillProgress = {whittle:{counts:{practice:2}}};
  perform('clearPlot');
  assert.equal(world.skillTools[crop.tool].uses,2);
  perform('sowPlot');
  assert.equal(world.skillTools[crop.tool].uses,1);
});
