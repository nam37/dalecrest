import test from 'node:test';
import assert from 'node:assert/strict';
import { commodityStatus } from './admin-commodities.mjs';
import { breadJobs } from './engine/commodities.mjs';
import { conversationChoices, finishConversation } from './engine/exchanges.mjs';
import { place } from './engine/roads.mjs';
import { drawAndEat, issueAllowance, seeShelves } from './engine/storehouse.mjs';
import { availableActions, createVillage, startChosen, stepVillage } from './sim.mjs';

const restore = state => JSON.parse(JSON.stringify(state));
const advance = (state, minutes) => stepVillage(state, { minutes, externalActions: true });
function work(state, id, job, target) {
  const actor = state.actors.find(person => person.id === id);
  const [x, y] = place(state.map, target).at;
  actor.position = { x, y };
  actor.action = { kind: 'work', job, target, phase: 'working', remaining: 1, label: breadJobs[job].label };
  return actor;
}

test('a stored village keeps its bread chain, and a saved delivery credits only the space left on the shelves', () => {
  let state = restore(createVillage());
  state.world.minute = 720;
  state.world.breadReportingSince = 421; // An old save's marker is insufficient proof of continuous coverage.
  state.world.capacity.grain += 120;
  state.world.capacity.flour += 20;
  state.world.bylaws ??= {};
  state.world.bylaws.allowance = { adultBread: 1.5 };
  const { world, map } = state;
  const opening = { ...world.supplies };
  const field = map.places.find(site => site.kind === 'field' && site.stage === 2).id;
  world.fields[field] = 3;
  work(state, 'agnes', 'harvest', field);
  const harvest = advance(state, 1).find(event => event.outcome?.job === 'harvest');
  assert.deepEqual(world.breadReportCoverage, [{ from: 721, through: 721 }]);
  assert.equal(world.capacity.grain, 280);
  assert.equal(world.capacity.flour, 54);
  assert.equal(world.fields[field], 0);
  assert.equal(world.supplies.grain, opening.grain + 3);
  assert.deepEqual(harvest.outcome.stockDelta, { grain: 3 });

  world.condition.mill = 30;
  work(state, 'hugh', 'mill', 'mill');
  const mill = advance(state, 1).find(event => event.outcome?.job === 'mill');
  assert.deepEqual(mill.outcome.stockDelta, { grain: -8, flour: 8 });
  assert.equal(world.supplies.flour, opening.flour + 8);

  world.minute = 1438;
  world.supplies.bread = world.capacity.bread - 5;
  const baker = work(state, 'mabel', 'bake', 'oven');
  const production = advance(state, 1).find(event => event.outcome?.job === 'bake');
  assert.equal(production.minute, 1439);
  assert.equal(production.outcome.status, 'produced');
  assert.deepEqual(production.outcome.stockDelta, { flour: -2, wood: -1 });
  assert.equal(baker.action.target, 'storehouse');
  assert.deepEqual(baker.action.carrying, { bread: 5 });
  assert.equal(world.supplies.flour, opening.flour + 6);
  assert.equal(world.supplies.wood, opening.wood - 1);

  state = restore(state);
  const saved = state.world;
  saved.supplies.bread = saved.capacity.bread - 2;
  const delivery = advance(state, 15).find(event => event.outcome?.job === 'bake' && event.outcome.status === 'completed');
  assert.ok(delivery.minute >= 1440);
  assert.deepEqual(delivery.outcome.stockDelta, { bread: 2 });
  assert.deepEqual(delivery.outcome.delivery, { site: 'storehouse', undelivered: { bread: 3 } });
  assert.match(delivery.text, /took two loaves to the storehouse, where there was no room for three loaves/);
  assert.equal(saved.supplies.bread, saved.capacity.bread);
  assert.equal(saved.supplies.wood, opening.wood - 1);
  assert.deepEqual(saved.breadReportCoverage, [{ from: 721, through: 722 }, { from: 1439, through: saved.minute }]);

  const customer = state.actors.find(actor => actor.id === 'agnes');
  const cottage = saved.cottages[customer.home];
  cottage.ration = 0;
  cottage.larder = 0;
  issueAllowance(state);
  assert.equal(cottage.ration, 1.5);
  assert.ok(drawAndEat(customer, saved));
  assert.equal(cottage.ration, 0.5);
  assert.equal(saved.supplies.bread, saved.capacity.bread - 1);

  const catalog = commodityStatus(saved);
  assert.equal(catalog.adultBreadAllowance, 1.5);
  assert.deepEqual(catalog.stocks.find(item => item.id === 'flour'),
    { id: 'flour', name: 'Flour', unit: 'measures', storage: 'oven', amount: opening.flour + 6, capacity: 54 });
  const recipe = id => catalog.recipes.find(row => row.id === id);
  assert.deepEqual(recipe('bake').takes, { flour: 2, wood: 1 });
  assert.ok(recipe('bake').variableInputs && recipe('bake').maximumOutput);
  assert.deepEqual(recipe('harvest').makes, { grain: 6 });
  assert.deepEqual(recipe('bake').makes, { bread: 20 });
  assert.deepEqual(recipe('mill').makes, { flour: 12 });
  assert.deepEqual(recipe('cureFish').makes, { preserved: 8 });
});

test('a harvest takes up to two loads, leaving unripe fractions and anything that cannot fit in the barn', () => {
  for (const [standing, space, expected] of [[9, 20, 6], [5.5, 20, 3], [12, 4, 3], [12, 2, 0], [2.9, 20, 0]]) {
    const state = createVillage(), { world, map } = state;
    world.minute = 720;
    const field = map.places.find(site => site.kind === 'field' && site.stage === 2).id;
    world.fields[field] = standing;
    const opening = world.supplies.grain = world.capacity.grain - space;
    work(state, 'agnes', 'harvest', field);
    const event = advance(state, 1).find(e => e.outcome?.job === 'harvest');
    // Only completed harvest shifts write a stock movement.
    if (expected) assert.equal(event.outcome.status, 'completed');
    assert.equal(event?.outcome.stockDelta.grain ?? 0, expected);
    assert.equal(world.supplies.grain, opening + expected);
    assert.equal(world.fields[field], standing - expected);
  }
});

test('a second baker fills only the space left by loaves already on the road', () => {
  const state = createVillage(), { world } = state;
  world.minute = 720;
  Object.assign(world.supplies, { bread: world.capacity.bread - 15, flour: 12, wood: 2 });
  const first = work(state, 'mabel', 'bake', 'oven');
  first.action = { kind: 'work', job: 'bake', target: 'storehouse', phase: 'travelling',
    remaining: 1, label: 'Carrying five loaves to the storehouse', carrying: { bread: 5 } };
  first.position.x -= 10;
  const second = work(state, 'hugh', 'bake', 'oven');
  advance(state, 1);
  assert.deepEqual(first.action.carrying, { bread: 5 });
  assert.deepEqual(second.action.carrying, { bread: 10 });
  assert.equal(world.supplies.flour, 8);
  assert.equal(world.supplies.wood, 1);
});

test('a moot announcement leaves a delivery on the road until the baker reaches the Storehouse', () => {
  const state = createVillage(), { world } = state;
  world.minute = 1103;
  world.supplies.flour = 2;
  world.moot = { at: 1140, tries: 0 };
  const baker = work(state, 'mabel', 'bake', 'oven');
  const opening = world.supplies.bread;
  assert.equal(advance(state, 1).find(event => event.outcome?.job === 'bake').outcome.status, 'produced');
  // The announcement comes before the movement pass. The walker cannot reach the shelves in one tick.
  baker.position.x -= 10;
  assert.ok(!advance(state, 1).some(event => event.outcome?.job === 'bake'));
  assert.equal(world.supplies.bread, opening);
  assert.deepEqual(baker.action.carrying, { bread: 5 });
  const resumed = restore(state);
  const deliveries = advance(resumed, 30).filter(event => event.outcome?.job === 'bake');
  assert.equal(deliveries.length, 1);
  assert.equal(deliveries[0].outcome.status, 'completed');
  assert.deepEqual(deliveries[0].outcome.stockDelta, { bread: 5 });
  assert.equal(resumed.world.supplies.bread, opening + 5);
});

test('a lost destination records undelivered cargo without crediting the shelves', () => {
  const state = createVillage(), { world } = state;
  const baker = work(state, 'mabel', 'bake', 'oven');
  const opening = world.supplies.bread;
  advance(state, 1);
  baker.action.target = 'missing-storehouse';
  const records = advance(state, 4).filter(event => event.outcome?.job === 'bake');
  assert.equal(records.length, 1);
  assert.equal(records[0].outcome.status, 'blocked');
  assert.deepEqual(records[0].outcome.stockDelta, {});
  assert.deepEqual(records[0].outcome.delivery, { site: 'missing-storehouse', undelivered: { bread: 15 } });
  assert.equal(world.supplies.bread, opening);
  assert.equal(baker.action.carrying, undefined);
});

test('a worn oven can start and deliver a batch when only its reduced yield fits', () => {
  const state = createVillage(), { world, map, actors } = state;
  const baker = actors.find(actor => actor.id === 'mabel');
  world.minute = 720;
  world.condition.oven = 30;
  world.supplies.bread = world.capacity.bread - 4;
  const [x, y] = place(map, 'green').at;
  baker.position = { x, y };
  baker.action = { kind: 'waiting', phase: 'waiting', target: 'green', since: 720, remaining: 0 };
  baker.observations = { ...baker.observations, ovenStores: { site: 'oven', minute: 720, flour: world.supplies.flour, wood: world.supplies.wood } };
  assert.ok(availableActions(baker, state).has('work:bake:oven'));
  assert.ok(startChosen(baker, state, 'work:bake:oven', { id: 'worn-oven' }));
  const rows = advance(state, 100).filter(event => event.outcome?.job === 'bake');
  assert.deepEqual(rows.map(row => row.outcome.status), ['produced', 'completed']);
  assert.deepEqual(rows[1].outcome.stockDelta, { bread: 4 });
  assert.match(rows[1].text, /drew four loaves/);
  assert.equal(world.supplies.bread, world.capacity.bread);
});

test('recipe quantities control work receipts and the original terms of a promise', () => {
  const { makes } = breadJobs.bake, original = makes.bread;
  try {
    makes.bread = 2;
    const state = createVillage(), { world, actors } = state;
    world.supplies.flour = 2;
    const baker = work(state, 'mabel', 'bake', 'oven');
    const customer = actors.find(actor => actor.id === 'agnes');
    customer.position = { ...baker.position };
    const events = advance(state, 10);
    const delivery = events.find(event => event.outcome?.job === 'bake' && event.outcome.status === 'completed');
    assert.deepEqual(delivery.outcome.stockDelta, { bread: 2 });
    assert.match(delivery.text, /drew two loaves/);

    world.supplies.bread = 0;
    seeShelves(customer, world, 'counted the shelves');
    customer.position = { ...baker.position };
    const menu = new Map();
    conversationChoices(customer, state, menu);
    const [askId, ask] = [...menu].find(([, action]) => action.verb === 'ask' && action.item === 'bread');
    assert.match(ask.label, /bake two loaves/);
    makes.bread = 1;
    customer.action = { kind: 'waiting', target: 'storehouse', phase: 'waiting', remaining: 0, since: world.minute };
    assert.equal(startChosen(customer, state, askId, { id: 'old-quantity' }), null);
    customer.action = ask;
    finishConversation(customer, state, () => {});
    const order = Object.values(world.helpRequests).find(request => request.item === 'bread');
    assert.equal(order.quantity, 2);
    assert.equal(order.terms, 'bake two loaves for the storehouse');

    world.condition.oven = 30;
    work(state, 'mabel', 'bake', 'oven');
    const opening = { ...world.supplies };
    const stopped = advance(state, 1).find(event => event.outcome?.job === 'bake');
    assert.equal(stopped.outcome.status, 'blocked');
    assert.match(stopped.outcome.reason, /too worn/);
    assert.deepEqual(world.supplies, opening);
  } finally {
    makes.bread = original;
  }
});
