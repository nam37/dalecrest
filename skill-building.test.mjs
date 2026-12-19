import test from 'node:test';
import assert from 'node:assert/strict';
import { availableActions, createVillage, startChosen, stepVillage } from './sim.mjs';
import { addStock } from './engine/fresh-food.mjs';
import { validateCatalog, validateDefinition, places } from './admin-skill-rules.mjs';
import { civicChoices, enactCivicChoice } from './engine/civic-news.mjs';
import { affairs, ballotOffers, buildChoice, labour, recordBallot, tick } from './engine/civic.mjs';

const ref = 'weaving/shed';
const raise = 'civic:raise:workshop:' + ref;
const emit = () => {};
const random = () => 0.42;
const sites = state => state.map.places.filter(p => p.skillBuilding === ref);
const reload = state => JSON.parse(JSON.stringify(state));

function setup() {
  const state = createVillage(42, { happenings: true, interests: true });
  state.world.skillDefinitions = [{ id: 'weaving', name: 'Weaving', pastime: 'weave',
    nodes: [{ id: 'shed', name: 'Make a rack', needs: { practice: 2 },
      benefit: { kind: 'building', name: 'Drying shed', wood: 7, shifts: 3 } }] }];
  state.actors[0].skillProgress = { weaving: { counts: { practice: 2 } } };
  return state;
}

function choices(state, actor = state.actors[0]) {
  const menu = new Map();
  civicChoices(actor, state, menu);
  return menu;
}

function vote(position) {
  const state = setup(), { world, actors } = state;
  for (const a of actors) {
    a.position = { ...actors[0].position };
    a.action = { kind: 'meeting', phase: 'working', target: 'hall' };
  }
  const sponsor = actors[0];
  sponsor.action = choices(state).get(raise);
  enactCivicChoice(sponsor, state, emit);
  assert.equal(choices(state).has(raise), false);
  assert.equal(sites(state).length, 0);
  for (const a of actors.slice(1)) {
    a.action = [...choices(state, a).values()].find(c => c.position === 'support');
    enactCivicChoice(a, state, emit);
  }
  for (const a of actors) a.action = { kind: 'meeting', phase: 'working', target: 'hall' };
  world.minute = 600;
  tick(state, emit, random);
  world.minute = world.moot.at;
  tick(state, emit, random, undefined, { externalBallots: true });
  for (const a of actors) {
    const ballot = ballotOffers(a, state).find(b => b.choice === position);
    assert.ok(recordBallot(a, state, ballot, { source: 'test' }));
  }
  assert.equal(sites(state).length, 0);
  world.minute += 40;
  tick(state, emit, random);
  return state;
}

test('only an earned milestone can raise a workshop motion and a rejected vote spends nothing', () => {
  const state = setup(), [, other] = state.actors;
  assert.equal(choices(state, other).has(raise), false);
  other.action = choices(state).get(raise);
  assert.match(other.action.reason, /3 shifts.*7 bundles/);
  enactCivicChoice(other, state, emit);
  assert.equal(state.world.proposals.length, 0);
  const rejected = vote('oppose');
  assert.equal(rejected.world.mootHistory.at(-1).items[0].status, 'rejected');
  assert.equal(sites(rejected).length, 0);
  assert.equal(rejected.world.projects.length, 0);
  assert.equal(rejected.world.supplies.wood, state.world.supplies.wood);
});

test('an edit invalidates a pending choice but leaves a public motion at its announced cost', () => {
  const state = setup(), { world, actors: [actor] } = state;
  actor.action = choices(state).get(raise);
  world.skillDefinitions[0].nodes[0].benefit.wood = 4;
  world.skillRevision = 1;
  enactCivicChoice(actor, state, emit);
  assert.equal(world.proposals.length, 0);
  actor.action = choices(state).get(raise + ':r1');
  enactCivicChoice(actor, state, emit);
  world.skillDefinitions[0].nodes[0].benefit.wood = 8;
  world.skillRevision++;
  assert.equal(world.proposals[0].workshop.wood, 4);
});

test('a workshop needs every bundle and shift, survives reload and retirement, and cannot be built twice', () => {
  const state = vote('support'), { world, actors } = state;
  const [site] = sites(state);
  assert.equal(site.stage, 0);
  assert.equal(affairs(state).works[0].title, 'Drying shed');
  const actor = actors[0];
  actor.trade = 'mend';
  actor.action = { job: 'build', target: site.id };
  world.supplies.wood = 3;
  assert.equal(buildChoice(actor, state), null);
  labour(actor, state, emit);
  assert.equal(world.projects[0].done, 0);
  world.supplies.wood = 7;
  assert.match(buildChoice(actor, state).label, /Drying shed/);
  labour(actor, state, emit);
  assert.equal(site.stage, 1);
  assert.equal(world.supplies.wood, 3);
  const saved = reload(state);
  labour(saved.actors[0], saved, emit);
  labour(saved.actors[0], saved, emit);
  assert.equal(saved.world.projects.length, 0);
  assert.equal(saved.world.supplies.wood, 0);
  assert.equal(choices(saved).has(raise), false);
  saved.world.skillDefinitions = [];
  assert.deepEqual(sites(reload(saved)).map(p => [p.name, p.stage]), [['Drying shed', 2]]);
});

test('a voted shed and a shared rack let another resident preserve peas for a third villager to eat', () => {
  const state = vote('support'), { world, actors, map } = state;
  const [maker, cook, neighbour] = actors, [shed] = sites(state);
  const hall = map.places.find(p => p.id === 'hall');
  const rack = { kind: 'tool', name: 'Drying rack', uses: 3, inputs: { willow: 1, wood: 1 }, place: 'hall', minutes: 12 };
  const recipe = { kind: 'recipe', name: 'Dried peas', output: 'preserved', quantity: 2, inputs: { peas: 2 },
    tool: 'weaving/rack', building: ref, place: 'green', minutes: 20 };
  const node = (id, benefit) => ({ id, name: benefit.name, needs: { practice: 1 }, benefit });
  world.skillDefinitions = [
    { ...world.skillDefinitions[0], pastime: 'whittle', nodes: [node('rack', rack), ...world.skillDefinitions[0].nodes] },
    { id: 'cook', name: 'Cookery', pastime: 'stitch', nodes: [node('peas', recipe)] },
  ];
  for (const spec of world.skillDefinitions) validateDefinition(spec, places(map));
  validateCatalog(world.skillDefinitions);
  world.skillRevision = 1;
  world.minute = 1440 * (Math.floor(world.minute / 1440) + 1) + 600;
  Object.assign(world.supplies, { peas: 0, preserved: 0, willow: 1, wood: 8 });
  addStock(world, 'peas', 2, { peas: 1 });
  cook.skillProgress = { cook: { counts: { practice: 1 } } };
  function ready(actor, site) {
    const [x, y] = site.at;
    actor.position = { x, y };
    actor.action = { kind: 'waiting', phase: 'waiting', target: site.id, remaining: 0, since: world.minute };
    Object.assign(actor.needs, { hunger: 10, fatigue: 10, cold: 0 });
  }
  for (const actor of actors) ready(actor, hall);
  function perform(actor, match, minutes) {
    const choice = [...availableActions(actor, state)].find(([, action]) => match(action));
    assert.ok(choice && startChosen(actor, state, choice[0], { id: 'pilot' }));
    return stepVillage(state, { minutes, externalActions: true });
  }
  perform(maker, a => a.node === 'rack', 13);
  assert.equal(world.skillTools['weaving/rack'].uses, 3);
  assert.ok(![...availableActions(cook, state).values()].some(a => a.node === 'peas'));
  maker.action = { job: 'build', target: shed.id };
  for (let i = 0; i < 3; i++) labour(maker, state, emit);
  assert.equal(shed.stage, 2);
  ready(maker, hall);
  ready(cook, shed);
  perform(cook, a => a.node === 'peas' && a.target === shed.id, 21);
  assert.equal(world.supplies.preserved, 2);
  assert.equal(world.skillTools['weaving/rack'].uses, 2);
  ready(neighbour, hall);
  neighbour.needs.hunger = 72;
  const events = perform(neighbour, a => a.meal === 'preserved', 21);
  assert.equal(world.supplies.preserved, 1);
  const meal = events.find(e => e.outcome?.meal?.food === 'preserved').outcome.meal;
  assert.equal(meal.sources[0].source, 'peas');
  assert.equal(meal.hungerRelieved, 48);
});
