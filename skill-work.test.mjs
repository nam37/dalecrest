import assert from 'node:assert/strict';
import test from 'node:test';
import { availableActions, createVillage, startChosen, stepVillage } from './sim.mjs';
import { addStock, takeStock } from './engine/fresh-food.mjs';
import { preparedBatchFits, preservedRoom } from './engine/foraging.mjs';
import { publicVillage } from './village-feed.mjs';
import { finishSkillWork, skillWorkChoices } from './engine/skill-work.mjs';
import { weatherAt } from './engine/seasons.mjs';
import { dateOf } from './engine/calendar.mjs';
import { foodDraw, heldForPreserving } from './engine/households.mjs';

const rack = { kind: 'tool', name: 'Drying rack', place: 'hall', minutes: 20, inputs: { willow: 1, wood: 1 }, uses: 1 };
const peas = { kind: 'recipe', name: 'Dried peas', place: 'hall', minutes: 20, inputs: { peas: 2 },
  output: 'preserved', quantity: 2, tool: 'weaving/rack' };
const node = (id, benefit) => ({ id, name: benefit.name, needs: { practice: 1 }, benefit });
const base = createVillage(26111, { happenings: true, interests: true });
function fixture() {
  const state = structuredClone(base), { world } = state;
  world.minute = 2390;
  world.skillDefinitions = structuredClone([
    { id: 'weaving', name: 'Weaving', pastime: 'whittle', nodes: [node('rack', rack)] },
    { id: 'drying', name: 'Drying', pastime: 'pipe', nodes: [node('peas', peas)] },
  ]);
  const [x, y] = state.map.places.find(p => p.id === 'hall').at;
  for (const [i, actor] of state.actors.entries()) {
    actor.action = { kind: 'waiting', phase: 'waiting', target: 'hall', remaining: 0, since: world.minute };
    actor.position = { x, y };
    Object.assign(actor.needs, { hunger: 10, fatigue: 10, cold: 0 });
    actor.skillProgress = { [i ? 'drying' : 'weaving']: { counts: { practice: 1 } } };
  }
  Object.assign(world.supplies, { wood: 4, willow: 1, peas: 0, preserved: 0 });
  world.freshFood.peas = [];
  world.freshFood.preserved = [];
  addStock(world, 'peas', 1, { garden: 1 });
  addStock(world, 'peas', 3, { field: 1 });
  return state;
}
function offers(actor, state) {
  const choices = [];
  skillWorkChoices(actor, state, (_, action) => choices.push(action));
  return choices;
}
function start(actor, state) {
  const id = [...availableActions(actor, state).keys()].find(key => key.startsWith('skillWork:'));
  assert.ok(id);
  assert.ok(startChosen(actor, state, id, { id: 'test' }));
}
const advance = (state, minutes) => stepVillage(state, { minutes, externalActions: true });

function dryingFixture() {
  const state = fixture(), { world, actors: [, cook, rival] } = state;
  const recipe = world.skillDefinitions[1].nodes[0].benefit;
  const tool = { uses: 3, makerName: 'Edith', name: rack.name };
  world.skillTools = { 'weaving/rack': tool };
  return { state, world, recipe, tool, cook, rival };
}

test('seasonal shelf space protects a recipe through reload, stock turnover and the end of the season', () => {
  const { state, world, recipe, cook, rival } = dryingFixture();
  const month = dateOf(world.minute).month;
  recipe.reservation = { portions: 4, months: [month] };
  world.capacity.preserved = 6;
  assert.equal(preservedRoom(state), 2);
  rival.action = { kind: 'work', carrying: { preserved: 2 } };
  assert.equal(preservedRoom(state, true), 0);
  cook.action = { ...offers(cook, state)[0], phase: 'working' };
  assert.equal(cook.action.batches, 1);
  assert.equal(preservedRoom(state, true), 0);
  rival.action = { kind: 'waiting' };
  assert.equal(preservedRoom(state, true), 2, 'pending batch counts towards its own reservation');
  cook.action.remaining = 0;
  assert.ok(finishSkillWork(cook, state, () => {}));
  const restored = JSON.parse(JSON.stringify(state)), saved = restored.world;
  assert.equal(saved.freshFood.preserved[0].recipe, 'drying/peas');
  assert.equal(preservedRoom(restored), 2);
  addStock(saved, 'preserved', 2, saved.freshFood.preserved[0].origins);
  assert.equal(saved.freshFood.preserved.length, 2, 'same origins cannot merge reserved and ordinary output');
  assert.equal(preservedRoom(restored), 0);
  const larder = [];
  takeStock(saved, 'preserved', 2, larder);
  assert.equal(larder[0].quantity, 2);
  assert.equal(preservedRoom(restored), 0, 'withdrawals reopen slots for this recipe');
  saved.skillsEnabled = false;
  assert.equal(preservedRoom(restored), 4);
  saved.skillsEnabled = true;
  saved.minute += 32 * 1440;
  assert.equal(preservedRoom(restored), 4);
  assert.equal(saved.supplies.preserved, 2);
});

test('two reserved recipes can each use their space while ordinary work respects both claims', () => {
  const { state, world, recipe, cook, rival } = dryingFixture();
  const month = dateOf(world.minute).month;
  recipe.reservation = { portions: 2, months: [month] };
  delete recipe.tool;
  const second = structuredClone(recipe);
  delete second.reservation;
  world.skillDefinitions[1].nodes.push(node('ordinary', second));
  world.capacity.preserved = 4;
  assert.equal(offers(cook, state).length, 2);
  second.reservation = { portions: 2, months: [month] };
  const first = offers(cook, state).find(a => a.node === 'peas');
  cook.action = { ...first, phase: 'working' };
  assert.equal(preservedRoom(state, true), 0);
  const other = offers(rival, state);
  assert.deepEqual(other.map(a => a.node), ['ordinary']);
  rival.action = { ...other[0], phase: 'working' };
  for (const worker of [cook, rival]) {
    worker.action.remaining = 0;
    assert.ok(finishSkillWork(worker, state, () => {}));
  }
  assert.equal(world.supplies.preserved, 4);
  assert.equal(world.supplies.peas, 0);
  assert.equal(preservedRoom(state, true), 0);
});

test('ordinary curing cannot spend food or fuel into slots reserved after the work started', () => {
  const { state, world, recipe, cook } = dryingFixture();
  const stock = world.capacity.preserved - 4;
  addStock(world, 'preserved', stock);
  world.supplies.fish = 0;
  world.freshFood.fish = [];
  addStock(world, 'fish', 2);
  const cure = () => [...availableActions(cook, state).values()].find(a => a.job === 'cureFish');
  const work = cure();
  assert.ok(work);
  recipe.reservation = { portions: 2, months: [dateOf(world.minute).month] };
  assert.equal(cure(), undefined);
  cook.action = { ...work, phase: 'working', remaining: 1, since: world.minute };
  advance(state, 1);
  assert.equal(world.supplies.preserved, stock);
  assert.equal(world.supplies.fish, 2);
  assert.equal(world.supplies.wood, 4);
});

test('a timed crop hold leaves direct meals and a child short of breakfast available', () => {
  const { state, world, recipe, cook } = dryingFixture();
  const month = dateOf(world.minute).month;
  recipe.reservation = { portions: 4, months: [month], hold: { crop: 'peas', portions: 4, minutes: 120 } };
  const cottage = world.cottages[cook.home] = { larder: 0, ration: 0, children: [] };
  assert.equal(heldForPreserving(world, 'peas'), 4);
  assert.equal(foodDraw(cook, world, 'peas'), 0);
  assert.equal(offers(cook, state)[0].node, 'peas');
  cook.needs.hunger = 75;
  assert.ok([...availableActions(cook, state).values()].some(a => a.kind === 'food' && a.meal === 'peas'));
  cottage.children.push({ born: -600000 });
  assert.equal(foodDraw(cook, world, 'peas'), 1);
  cottage.larder = 1;
  assert.equal(foodDraw(cook, world, 'peas'), 0);
  world.minute += 60;
  addStock(world, 'peas', 1);
  assert.equal(foodDraw(cook, world, 'peas'), 1);
  const restored = JSON.parse(JSON.stringify(world));
  restored.minute += 60;
  assert.equal(heldForPreserving(restored, 'peas'), 1);
  assert.equal(foodDraw(cook, restored, 'peas'), 2);
  restored.minute += 60;
  assert.equal(heldForPreserving(restored, 'peas'), 0);
  assert.equal(restored.supplies.peas, 5);
  world.skillsEnabled = false;
  assert.equal(heldForPreserving(world, 'peas'), 0);
});

test('surplus uses selected months and unclaimed stock, but older batches and zero fuel work all year', () => {
  const { state, world, recipe, cook, rival } = dryingFixture();
  const month = dateOf(world.minute).month;
  const policy = recipe.policy = { keep: 1, surplus: 4, months: [month], lowWood: 0, expiresHours: 1 };
  const reason = () => offers(cook, state)[0]?.trigger;
  assert.equal(reason(), 'surplus');
  rival.action = { kind: 'food', target: 'hall', meal: 'peas', remaining: 5 };
  assert.equal(reason(), undefined);
  rival.action.remaining = 0;
  policy.months = [month % 12 + 1];
  assert.equal(reason(), undefined);
  world.supplies.wood = 0;
  assert.equal(reason(), 'fuel');
  world.freshFood.peas[0].expires = world.minute + 60;
  assert.equal(reason(), 'expiry');
  world.freshFood.peas[0].expires = world.minute - 1;
  assert.equal(reason(), 'expiry', 'older ingredients still qualify for processing');
  world.freshFood.peas[0].expires = world.minute + 60;
  policy.keep = 3;
  assert.deepEqual(offers(cook, state), []);
});

test('the optional workshop scales a saved shift to stock, space and tool uses', () => {
  const { state, world, recipe, tool, cook, rival } = dryingFixture();
  recipe.building = 'weaving/shed';
  recipe.upgrade = { minutes: 10, batches: 3 };
  recipe.policy = { keep: 0, surplus: 4 };
  const shed = { id: 'shed', skillBuilding: recipe.building, stage: 1, name: 'Drying shed' };
  state.map.places.push(shed);
  const offer = () => offers(cook, state)[0];
  assert.equal(offer().target, 'hall');
  shed.stage = 2;
  assert.equal(offer().remaining, 10);
  assert.equal(offer().batches, 2);
  tool.uses = 1;
  assert.equal(offer().batches, 1);
  tool.uses = 3;
  rival.action = { kind: 'work', carrying: { preserved: world.capacity.preserved - 3 } };
  assert.equal(offer().batches, 1);
  rival.action = { kind: 'waiting' };
  cook.action = { ...offer(), phase: 'working' };
  assert.equal(preservedRoom(state, true), world.capacity.preserved - 4);
  const restored = JSON.parse(JSON.stringify(state)), worker = restored.actors[1];
  worker.action.remaining = 0;
  const events = [];
  assert.ok(finishSkillWork(worker, restored, (...args) => events.push(args)));
  assert.deepEqual(events[0][3].stockDelta, { peas: -4, preserved: 4 });
  assert.equal(events[0][3].upgraded, true);
  assert.equal(restored.world.skillTools['weaving/rack'].uses, 1);
  assert.equal(restored.world.supplies.peas, 0);
  cook.action.remaining = 0;
  takeStock(world, 'peas', 1);
  assert.equal(finishSkillWork(cook, state, assert.fail), false);
  assert.equal(tool.uses, 3);
  assert.equal(world.supplies.peas, 3);
});

test('rain blocks exposed work, and a broken or newly opened workshop cannot move a shift', () => {
  const { state, world, recipe, cook, tool } = dryingFixture();
  recipe.building = 'weaving/shed';
  recipe.upgrade = { minutes: 10, batches: 2 };
  recipe.fair = true;
  const weatherSeed = wet => {
    for (let seed = 1; seed < 1000; seed++) {
      const sky = weatherAt(world.minute, seed);
      if (Boolean(sky.rain || sky.snow) === wet) return seed;
    }
    assert.fail('No matching weather');
  };
  state.map.seed = weatherSeed(true);
  assert.deepEqual(offers(cook, state), []);
  state.map.places.push({ id: 'shed', skillBuilding: recipe.building, stage: 2, name: 'Drying shed' });
  cook.action = { ...offers(cook, state)[0], phase: 'working', remaining: 0 };
  assert.equal(cook.action.target, 'shed');
  world.condition.shed = 19;
  state.map.seed = weatherSeed(false);
  assert.equal(finishSkillWork(cook, state, assert.fail), false);
  assert.equal(tool.uses, 3);
  cook.action = { ...offers(cook, state)[0], phase: 'working', remaining: 0 };
  assert.equal(cook.action.target, 'hall');
  assert.equal(cook.action.batches, 1);
  world.condition.shed = 20;
  assert.ok(finishSkillWork(cook, state, () => {}));
  assert.equal(tool.uses, 2);
  assert.equal(world.supplies.preserved, 2);
});

test('an urgent option reaches the menu and loses eligibility if the food is used before completion', () => {
  const { state, world, recipe, cook, tool } = dryingFixture();
  const spec = world.skillDefinitions[1];
  const urgent = { ...recipe, policy: { keep: 0, expiresHours: 1 } };
  spec.nodes = [node('a', recipe), node('b', recipe), node('urgent', urgent)];
  world.freshFood.peas[0].expires = world.minute + 40;
  const choices = offers(cook, state);
  assert.equal(choices.length, 2);
  assert.equal(choices[0].node, 'urgent');
  cook.action = { ...choices[0], phase: 'working', remaining: 0 };
  takeStock(world, 'peas', 1);
  // Enough fresh peas remain, but the oldest portion went to a meal.
  assert.equal(finishSkillWork(cook, state, assert.fail), false);
  assert.equal(tool.uses, 3);
  assert.equal(world.supplies.peas, 3);
});

test('a trained maker cuts a missing bundle at the real willow stand without a basket order', () => {
  const state = fixture(), { world, actors: [maker] } = state;
  world.supplies.willow = 0;
  const stand = state.map.places.find(p => p.id === 'east-bank-willows');
  const [x, y] = stand.at;
  maker.position = { x, y };
  maker.action.target = stand.id;
  start(maker, state);
  assert.equal(maker.action.gatherWillow, true);
  advance(state, 24);
  assert.equal(world.supplies.willow, 1);
  assert.equal(world.supplies.wood, 4);
  assert.equal(offers(maker, state)[0].target, 'hall');
});

test('another resident uses a shared rack after reload, preserving food origins and wearing it out', () => {
  let state = fixture();
  assert.deepEqual(offers(state.actors[1], state), []);
  start(state.actors[0], state);
  advance(state, 10);
  assert.equal(state.world.supplies.willow, 1);
  state = JSON.parse(JSON.stringify(state));
  advance(state, 12);
  const { world, actors: [maker, cook, rival] } = state;
  const tool = world.skillTools['weaving/rack'];
  assert.equal(tool.maker, maker.id);
  assert.equal(tool.place, 'hall');
  assert.equal(world.supplies.willow, 0);
  assert.equal(world.supplies.wood, 3);
  world.supplies.willow = 1;
  assert.deepEqual(offers(maker, state), []);
  start(cook, state);
  assert.deepEqual(offers(rival, state), []);
  assert.equal(preservedRoom(state, true), world.capacity.preserved - 2);
  assert.equal(publicVillage(state).actors[1].action.benefit, undefined);
  advance(state, 22);
  assert.equal(tool.uses, 0);
  assert.equal(world.supplies.peas, 2);
  assert.deepEqual(world.freshFood.preserved, [{ quantity: 2, origins: { garden: 0.5, field: 0.5 } }]);
  assert.deepEqual(offers(rival, state), []);
  assert.equal(offers(maker, state).length, 1);
});

test('honours orders, in-flight meals, incoming loads and completed building requirements', () => {
  const state = fixture(), { world, actors: [maker, cook, other] } = state;
  world.helpRequests = { ask: { job: 'weaveBasket', status: 'accepted', due: world.minute + 100 } };
  assert.deepEqual(offers(maker, state), []);
  world.skillTools = { 'weaving/rack': { uses: 1 } };
  world.skillDefinitions[1].nodes[0].benefit.building = 'weaving/shed';
  const site = { id: 'shed', skillBuilding: 'weaving/shed', stage: 1 };
  state.map.places.push(site);
  assert.deepEqual(offers(cook, state), []);
  site.stage = 2;
  world.condition[site.id] = 19;
  assert.deepEqual(offers(cook, state), []);
  world.condition[site.id] = 20;
  assert.equal(offers(cook, state)[0].target, site.id);
  other.action = { kind: 'work', carrying: { preserved: world.capacity.preserved - 1 } };
  assert.deepEqual(offers(cook, state), []);
  other.action = { kind: 'food', target: 'hall', meal: 'peas', remaining: 2 };
  world.supplies.peas = 2;
  assert.deepEqual(offers(cook, state), []);
});

test('completion checks stock, terms and capacity again and settles at most once', () => {
  for (const change of ['stock', 'terms', 'capacity', 'unrelated']) {
    const state = fixture(), { world, actors: [, cook] } = state;
    world.skillTools = { 'weaving/rack': { uses: 2, makerName: 'Edith', name: rack.name } };
    cook.action = { ...offers(cook, state)[0], phase: 'working', remaining: 0 };
    world.skillRevision = 4;
    if (change === 'stock') world.supplies.peas = 1;
    if (change === 'terms') world.skillDefinitions[1].nodes[0].benefit.inputs.peas = 1;
    if (change === 'capacity') world.capacity.preserved = 1;
    const before = structuredClone(world), events = [];
    assert.equal(finishSkillWork(cook, state, (...args) => events.push(args)), change === 'unrelated');
    assert.equal(finishSkillWork(cook, state, assert.fail), false);
    if (change !== 'unrelated') assert.deepEqual(world, before);
    else {
      assert.deepEqual(events[0][3].stockDelta, { peas: -2, preserved: 2 });
      assert.equal(world.skillTools['weaving/rack'].uses, 1);
    }
  }
});

test('recipes rotate and claim ingredients across distinct jobs until interrupted', () => {
  const state = fixture(), { world, actors: [, cook, other] } = state;
  const recipe = { kind: 'recipe', name: 'Pea soup', place: 'hall', minutes: 20, inputs: { peas: 2 },
    output: 'cooked', quantity: 2 };
  world.skillDefinitions[1].nodes = ['soup', 'broth', 'stew'].map(id => node(id, recipe));
  world.supplies.cooked = 0;
  world.freshFood.cooked = [];
  const first = offers(cook, state);
  assert.equal(first.length, 2);
  world.minute += 60;
  const second = offers(cook, state);
  assert.equal(new Set([...first, ...second].map(a => a.node)).size, 3);
  cook.action = { ...second[0], phase: 'working', remaining: 0 };
  assert.ok(finishSkillWork(cook, state, () => {}));
  assert.equal(world.supplies.cooked, 2);
  assert.equal(world.supplies.peas, 2);
  // One serving left allows a fresh pot, unless another batch is underway.
  takeStock(world, 'cooked', 1);
  cook.action = { ...second[1], phase: 'travelling' };
  assert.deepEqual(offers(other, state), []);
  assert.ok(!preparedBatchFits(other, state, 'cookFish'));
  cook.action = { kind: 'waiting', remaining: 0 };
  assert.ok(preparedBatchFits(other, state, 'cookFish'));
  assert.equal(offers(other, state).length, 2);
});
