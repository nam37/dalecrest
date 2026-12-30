import test from 'node:test';
import assert from 'node:assert/strict';
import { createVillage, availableActions, stepVillage } from './sim.mjs';
import { shapeActionMenu } from './engine/action-menu.mjs';
import { conversationChoices, finishConversation } from './engine/exchanges.mjs';
import { HUNGER } from './engine/nutrition.mjs';
import { postWoodPlan } from './engine/firewood.mjs';
import { BREAD_LOW } from './engine/storehouse.mjs';
import { restDay } from './engine/workday.mjs';
import { addStock } from './engine/fresh-food.mjs';
import { place } from './engine/roads.mjs';

const day = 1440;
const christmas = 146 * day + 720;

function finishAtHall(state, ...jobs) {
  const hall = place(state.map, 'hall');
  jobs.forEach((job, i) => {
    const actor = state.actors[i];
    actor.position = { x: hall.at[0], y: hall.at[1] };
    actor.action = { kind: 'work', job, label: job, phase: 'working', target: 'hall', remaining: 1 };
  });
  return stepVillage(state, { minutes: 1, externalActions: true })
    .filter(event => jobs.includes(event.outcome?.job)).map(event => event.outcome);
}

test('one paid fire can finish just one more batch, even across a save with competing cooks', () => {
  const state = createVillage(), { world } = state;
  world.minute = christmas;
  world.hearthRate = 1;
  world.supplies.wood = 1;
  addStock(world, 'fish', 6, { fish: 1 });
  const [paid] = finishAtHall(state, 'cookFish');
  assert.deepEqual(paid.stockDelta, { fish: -2, wood: -1, cooked: 5 });
  const resumed = JSON.parse(JSON.stringify(state));
  const [blocked] = finishAtHall(resumed, 'cookFish');
  assert.equal(blocked.status, 'blocked', 'the fresh shelf is full');
  assert.equal(resumed.world.supplies.fish, 4);
  const [first, second] = finishAtHall(resumed, 'cureFish', 'cureFish');
  assert.equal(first.status, 'produced');
  assert.deepEqual(first.stockDelta, { fish: -2 });
  assert.equal(second.status, 'blocked');
  assert.equal(resumed.world.supplies.wood, 0);
  assert.equal(resumed.world.supplies.fish, 2);
  assert.equal(resumed.world.supplies.preserved, 0, 'the batch still has to reach the storehouse');
  assert.deepEqual(resumed.actors[0].action.carrying, { preserved: 4 });
});

test('a cold fire or a summer batch cannot pay for a later supper', () => {
  for (const heating of [0, 1]) {
    const state = createVillage(), { world } = state;
    world.minute = heating ? christmas : 720;
    world.hearthRate = heating;
    world.supplies.wood = 1;
    addStock(world, 'fish', 4);
    finishAtHall(state, 'cookFish');
    if (heating) world.minute += 120;
    const [next] = finishAtHall(state, 'cureFish');
    assert.equal(next.status, 'blocked');
    assert.equal(world.supplies.fish, 2);
  }
});

test('well-stocked cottages leave firewood for cooking when the winter coppice is shut', () => {
  const state = createVillage(), { world, actors: [actor] } = state;
  const home = world.cottages[actor.home];
  const canFetch = () => {
    postWoodPlan(state);
    return availableActions(actor, state).has('work:fetchWood:wood');
  };
  world.minute = christmas;
  assert.equal(restDay(world.minute), 'Christmas');
  home.woodpile = 6;
  assert.equal(canFetch(), false);
  home.woodpile = 2;
  assert.equal(canFetch(), true, 'a cold household can make the trip even on a feast day');
  home.woodpile = 6;
  world.minute += day;
  assert.equal(canFetch(), true);
  world.minute = christmas - day;
  assert.equal(canFetch(), false, 'the Sunday before Christmas also needs fuel for cooking');
  world.minute = 5 * day + 720;
  assert.equal(restDay(world.minute), 'Sunday');
  assert.equal(canFetch(), false, 'a stocked home needs no extra trip in summer');
  home.woodpile = 1;
  assert.equal(canFetch(), true, 'a low summer pile can still be topped up');
});

test('winter meals conserve whole portions without dropping lighter food or invalidating a choice', () => {
  const state = createVillage(), { world, actors: [actor] } = state;
  world.minute = christmas + day;
  actor.needs.hunger = 40;
  const choices = new Map([
    ['stew', { kind: 'food', meal: 'cooked', preparedMealNearby: true }],
    ['bread', { kind: 'food', meal: 'larder' }],
    ['apple', { kind: 'food', meal: 'apples' }],
    ['saltFish', { kind: 'food', meal: 'preserved' }],
    ['rest', { kind: 'rest' }],
  ]);
  const shape = () => shapeActionMenu(actor, state, choices);
  const { menu, audit } = shape();
  assert.deepEqual([...menu.keys()], ['apple', 'rest']);
  assert.equal(choices.size, 5);
  assert.equal(audit.omitted.length, 3);
  assert.ok(audit.omitted.every(row => row.reason === 'save_portion'));
  assert.equal(shapeActionMenu(actor, state, new Map([['bread', choices.get('bread')]])).menu.size, 1);
  actor.needs.hunger = HUNGER.preserved;
  assert.equal(shape().menu.size, 5);
  actor.needs.hunger = 40;
  actor.illness = { cause: 'cold' };
  assert.equal(shape().menu.size, 5);
  delete actor.illness;
  world.minute += 7 * 60;
  assert.equal(shape().menu.size, 5);
  world.minute = 720;
  assert.equal(shape().menu.size, 5);
});

test('winter outings compete for existing menu slots before preserved food runs out', () => {
  const state = createVillage(), { world, actors } = state;
  const actor = actors.find(a => a.id === 'edith');
  world.minute = christmas + day;
  actor.needs.hunger = 15;
  Object.assign(world.supplies, { bread: BREAD_LOW - 1, preserved: 3 });
  const choices = new Map([
    ['promise', { kind: 'work', commitmentId: 'p' }],
    ...Array.from({ length: 14 }, (_, i) => ['work' + i, { kind: 'work', job: 'sweep' }]),
    ['trip', { kind: 'work', job: 'fish' }],
  ]);
  const shape = () => shapeActionMenu(actor, state, choices);
  const { menu, audit } = shape();
  assert.equal(menu.size, audit.target);
  assert.ok(menu.size <= 12 && menu.has('promise'));
  assert.equal(audit.protected.trip, 'winter_supplies');
  assert.ok([...menu.keys()].every(id => choices.has(id)));
  assert.equal(audit.omitted.length + menu.size, choices.size);
  world.supplies.preserved = actors.length;
  assert.ok(!shape().menu.has('trip'));
  world.supplies.preserved = 0;
  world.supplies.bread = BREAD_LOW;
  assert.ok(!shape().menu.has('trip'));
  world.supplies.bread = 0;
  world.minute = 720;
  assert.ok(!shape().menu.has('trip'));
});

test('a cold cottage and meat already in the hall change which winter chores get priority', () => {
  const state = createVillage(), { world, actors: [actor] } = state;
  world.minute = christmas + day;
  world.cottages[actor.home].woodpile = 1;
  actor.needs.hunger = 10;
  Object.assign(world.supplies, { bread: 0, preserved: 1, meat: 3 });
  const choices = new Map([
    ['wood', { kind: 'work', job: 'fetchWood' }],
    ['trip', { kind: 'work', job: 'hunt' }],
  ]);
  const priority = () => shapeActionMenu(actor, state, choices).audit.protected;
  assert.equal(priority().wood, 'winter_hearth');
  assert.equal(priority().trip, undefined);
  world.supplies.meat = 0;
  assert.equal(priority().trip, 'winter_supplies');
  world.supplies.game = 2;
  assert.equal(priority().trip, undefined);
});

test('a stale flour count cannot keep generating new requests, while an existing request can still be answered', () => {
  const state = createVillage(), { world, actors } = state;
  const baker = actors.find(a => a.id === 'mabel'), miller = actors.find(a => a.id === 'hugh');
  world.minute = christmas + day;
  for (const person of [baker, miller]) person.action = { kind: 'leisure', target: 'green' };
  baker.observations = { ovenStores: { site: 'oven', place: 'Oven', minute: world.minute - day, wood: 8, flour: 0 } };
  const offers = who => {
    const menu = new Map();
    conversationChoices(who, state, menu);
    return [...menu.values()];
  };
  const ask = action => action.verb === 'ask' && action.item === 'flour';
  assert.ok(offers(baker).some(ask));
  miller.helpBook = { r: { id: 'r', item: 'flour', job: 'mill', terms: 'grind flour', askerId: baker.id,
    helperId: miller.id, due: world.minute + 60, status: 'asked' } };
  world.minute++;
  assert.ok(!offers(baker).some(ask));
  assert.ok(offers(miller).some(a => a.verb === 'accept' && a.requestId === 'r'));
  baker.observations.ovenStores.minute = world.minute;
  assert.ok(offers(baker).some(ask));
});

test('the village needs a batch of barley before asking a miller, including on arrival', () => {
  const state = createVillage(), { world, actors } = state;
  const baker = actors.find(a => a.id === 'mabel'), miller = actors.find(a => a.id === 'hugh');
  world.minute = christmas + day;
  for (const person of [baker, miller]) person.action = { kind: 'leisure', target: 'green' };
  baker.observations = { ovenStores: { site: 'oven', place: 'Oven', minute: world.minute, wood: 8, flour: 0 } };
  const ask = () => {
    const menu = new Map();
    conversationChoices(baker, state, menu);
    return [...menu.values()].find(action => action.verb === 'ask' && action.item === 'flour');
  };
  for (const grain of [0, 1, 2]) {
    world.supplies.grain = grain;
    assert.equal(Boolean(ask()), grain === 2);
  }
  baker.position = { ...miller.position };
  baker.action = ask();
  world.supplies.grain = 0;
  const outcomes = [];
  finishConversation(baker, state, (kind, text, ids, outcome) => outcomes.push(outcome));
  assert.equal(outcomes[0].delivered, false);
  assert.match(outcomes[0].cause, /barley/);
  assert.equal(Object.keys(world.helpRequests ?? {}).length, 0);
});
