import test from 'node:test';
import assert from 'node:assert/strict';
import { actionBody } from './decisions.mjs';
import { startChosenAction } from './action-turns.mjs';
import { shapeActionMenu } from './engine/action-menu.mjs';
import { place } from './engine/roads.mjs';
import { addPlace } from './engine/sites.mjs';
import { consider, keep } from './engine/standing.mjs';
import { availableActions, createVillage, locationsOf, startChosen, stepVillage } from './sim.mjs';

function moveTo(village, actor, target) {
  const [x, y] = place(village.map, target).at;
  actor.position = { x, y };
  actor.action = { kind: 'leisure', target, phase: 'working', remaining: 100, label: 'Passing time' };
}

function freshMenu(actor, village) {
  const diagnostics = {};
  const feasible = availableActions(actor, village, diagnostics);
  return { feasible, ...shapeActionMenu(actor, village, feasible, diagnostics.ownTrade) };
}

test('full shelves leave space for other plans without taking a favourite outing away', () => {
  const village = createVillage(), { actors, world } = village;
  world.minute = 720;
  Object.assign(world.supplies, { bread: 0, preserved: 2 * actors.length, fish: 4, game: 1 });
  const feasible = new Map([
    ['fish', { kind: 'work', job: 'fish', target: 'fishing-bank' }],
    ['hunt', { kind: 'work', job: 'hunt', target: 'wood' }],
    ['walk', { kind: 'leisure', target: 'green' }],
  ]);
  const plan = id => {
    const person = actors.find(actor => actor.id === id);
    person.needs.hunger = 0;
    return shapeActionMenu(person, village, feasible);
  };
  const ordinary = plan('agnes');
  assert.deepEqual([...ordinary.menu.keys()], ['walk']);
  assert.ok(ordinary.audit.omitted.every(row => row.reason === 'food_in_store'));
  assert.ok(plan('alice').menu.has('fish'));
  assert.ok(plan('oswin').menu.has('hunt'));
  world.supplies.preserved = 0;
  assert.equal(plan('agnes').menu.size, 3);
});

test('the curated menu preserves a real trade and preferred outing, with a bounded social shortlist', () => {
  const village = createVillage();
  village.world.minute = 720;
  village.world.supplies.water = 0;
  const actor = village.actors.find(a => a.id === 'alice');
  moveTo(village, actor, 'green');
  moveTo(village, village.actors.find(a => a.id === 'edith'), 'green');
  actor.observations = { ovenStores: { site: 'oven', place: 'Common oven', wood: 10, flour: 10, minute: 680 } };
  const { menu, feasible, audit, context } = freshMenu(actor, village);
  assert.ok(feasible.size > 12);
  assert.equal(menu.size, 12);
  assert.equal(audit.feasible, menu.size + audit.omitted.length);
  assert.equal(audit.protected['work:draw:well'], 'own_trade');
  assert.equal(audit.protected['work:fish:fishing-bank'], 'preferred_outing');
  assert.ok(menu.has('leisure:company:green'));
  assert.ok(!menu.has('leisure:green') && feasible.has('leisure:green'));
  assert.ok([...menu.keys()].filter(id => id.startsWith('social:')).length <= 4);
  assert.ok([...menu.keys()].filter(id => id.startsWith('share:')).length <= 2);
  assert.ok(audit.omitted.some(({ reason }) => reason === 'news_audience'));
  assert.ok(audit.omitted.some(({ reason }) => reason === 'visit_limit'));
  assert.deepEqual(context.nearbyCompany, [{ place: 'Village green', people: ['Edith Vale'] }]);
  assert.ok(audit.omitted.every(({ id }) => !Object.hasOwn(audit.protected, id)));
});

test('a hungry household keeps a real way to provide food in view without losing its duties', () => {
  const s = createVillage(), [a] = s.actors;
  a.needs.hunger = 68;
  const options = new Map([
    ['catch', { kind: 'work', job: 'fish' }], ['walk', { kind: 'leisure' }],
    ['moot', { kind: 'meeting' }], ['promise', { kind: 'work', commitmentId: 'r' }],
  ]);
  const shape = () => shapeActionMenu(a, s, options);
  const hungry = shape();
  assert.equal(hungry.audit.protected.catch, 'food_shortage');
  assert.ok(hungry.menu.has('promise') && hungry.menu.has('moot'));
  assert.equal(hungry.menu.has('walk'), false);
  options.set('sweep', { kind: 'work', job: 'sweep' });
  options.set('cook', { kind: 'work', job: 'cookFish' });
  assert.equal(shape().audit.protected.cook, 'food_shortage');
  assert.ok(!shape().menu.has('sweep') && shape().menu.has('promise'));
  options.delete('cook');
  options.set('meal', { kind: 'food' });
  assert.equal(shape().audit.protected.meal, 'due_meal');
  a.needs.hunger = 20;
  options.delete('meal');
  assert.ok(shape().menu.has('walk'));
  const home = s.world.cottages[a.home];
  Object.assign(home, { hungry: 1, children: [{ born: -999999 }], larder: 0 });
  assert.equal(shape().audit.protected.catch, 'food_shortage');
  home.larder = 1;
  assert.ok(shape().menu.has('walk'), 'another parent already provided breakfast');
  home.larder = 0;
  options.delete('catch');
  assert.ok(shape().menu.has('walk'), 'a shortage does not invent food work');
});

test('the target yields to protected requests, receipts, a due meal, sleep and the moot', () => {
  const village = createVillage(), [actor] = village.actors;
  village.world.minute = 1320;
  actor.needs.hunger = 75;
  const requests = Array.from({ length: 13 }, (_, n) => ['reply:' + n, {
    kind: 'conversation', verb: 'accept', requestId: 'request-' + n,
  }]);
  const feasible = new Map([...requests,
    ['receipt', { kind: 'conversation', verb: 'share', fact: { kept: true, requestId: 'paid' } }],
    ['food', { kind: 'food' }], ['rest', { kind: 'rest' }], ['moot', { kind: 'meeting' }],
    ['walk', { kind: 'leisure' }],
  ]);
  const { menu, audit } = shapeActionMenu(actor, village, feasible);
  assert.equal(menu.size, 17);
  assert.equal(Object.keys(audit.protected).length, menu.size);
  assert.deepEqual(audit.omitted, [{ id: 'walk', reason: 'menu_target', kind: 'leisure' }]);
});

test('a named visit pruned from a fresh menu can still continue or be accepted from an earlier offer', async () => {
  const village = createVillage(), [actor] = village.actors;
  village.world.minute = 720;
  const { feasible, audit } = freshMenu(actor, village);
  const omitted = audit.omitted.find(row => row.reason === 'visit_limit').id;
  const visit = feasible.get(omitted);
  keep(actor, village, visit, '3');
  assert.equal(consider(actor, village, feasible, visit).follow.id, omitted);

  actor.action = { kind: 'waiting', since: village.world.minute, target: actor.home, previous: visit };
  const trace = { id: '4', actor_id: actor.id, decision_since: village.world.minute,
    request_body: actionBody(actor, village.world, new Map([[omitted, visit]]), locationsOf(village.map, village.actors)) };
  const db = { query: async () => ({ rows: [] }) };
  assert.equal((await startChosenAction(db, trace, 'leisure:green', village, async () => [])).status, 'unavailable');
  assert.equal((await startChosenAction(db, trace, omitted, village, async () => [{ id: '1' }])).status, 'applied');
  assert.equal(actor.action.choiceId, omitted);
});

test('company by place meets whoever is there and works when the plaza has emptied', () => {
  const village = createVillage(), [actor, other] = village.actors;
  village.world.minute = 720;
  moveTo(village, actor, 'green');
  moveTo(village, other, 'green');
  actor.action = { kind: 'waiting', since: 720, target: 'green' };
  assert.ok(startChosen(actor, village, 'leisure:company:green', { id: '5' }));
  const events = stepVillage(village, { externalActions: true, minutes: 1 });
  assert.ok(events.some(e => e.actorIds.includes(actor.id) && e.actorIds.includes(other.id)));
  moveTo(village, other, 'mill');
  actor.action = { kind: 'waiting', since: 721, target: 'green' };
  const { menu, context } = freshMenu(actor, village);
  assert.ok(menu.has('leisure:company:green'));
  assert.equal(context.nearbyCompany, undefined);
  assert.ok(startChosen(actor, village, 'leisure:company:green', { id: '6' }));
  assert.ok(!stepVillage(village, { externalActions: true, minutes: 1 }).some(e => e.actorIds.includes(actor.id)));
});

test('one company choice can point to the green, the hall or the pub and an earlier offer keeps its destination', () => {
  const village = createVillage(), { actors: [actor], map, world } = village;
  const hall = place(map, 'hall');
  const pub = addPlace(map, 'alehouse', { x: hall.x + 4, y: hall.y + 4, w: 4, d: 2.5, a: 0,
    at: [hall.x + 4, hall.y + 2.6] }, { name: 'The Barley Mow' });
  actor.action = { kind: 'waiting', target: actor.home, phase: 'waiting', remaining: 0, since: 720 };
  const destinations = new Set();
  for (let hour = 7; hour < 20; hour++) {
    world.minute = hour * 60;
    const { menu, feasible } = freshMenu(actor, village);
    const company = [...menu.values()].filter(a => a.company);
    assert.ok(company.length <= 1);
    assert.equal(feasible.has('leisure:company:' + pub.id), hour >= 16);
    assert.deepEqual([...freshMenu(actor, village).menu.keys()], [...menu.keys()]);
    if (company.length) destinations.add(company[0].target);
  }
  moveTo(village, actor, pub.id);
  actor.action = { kind: 'waiting', target: pub.id, phase: 'waiting', remaining: 0, since: world.minute };
  const local = freshMenu(actor, village).menu.get('leisure:company:' + pub.id);
  assert.ok(local?.indoors);
  destinations.add(local.target);
  assert.deepEqual(destinations, new Set(['green', 'hall', pub.id]));
  assert.ok(startChosen(actor, village, 'leisure:company:hall', { id: 'older' }));
  assert.equal(actor.action.target, 'hall');
  assert.equal(actor.action.indoors, true);
});

test('fresh calls respect lessons, letter practice, moots and people already on their way', () => {
  const village = createVillage(), { actors: [actor, ...others], world } = village;
  world.minute = 720;
  const hall = () => freshMenu(actor, village).feasible.has('leisure:company:hall');
  assert.ok(hall());
  world.school = { lesson: {} };
  assert.ok(!hall());
  world.school = { practice: { pupils: ['one', 'two'] } };
  assert.ok(!hall());
  delete world.school;
  world.moot = { at: world.minute + 80 };
  assert.ok(!hall());
  world.moot = null;
  for (const other of others.slice(0, 3)) moveTo(village, other, 'hall');
  others[0].action.phase = 'travelling';
  assert.ok(!hall());
  for (const other of others.slice(0, 4)) moveTo(village, other, 'green');
  const { menu, feasible } = freshMenu(actor, village);
  assert.ok(feasible.has('leisure:company:green'));
  assert.ok(!menu.has('leisure:company:green'));
  // Agnes has an explicit goal of making time for Hugh. Other callers have to wait.
  assert.deepEqual([...menu.values()].filter(a => a.target === 'green' && a.kind === 'social').map(a => a.friendId), ['hugh']);
  assert.ok(menu.has('leisure:company:hall'));
  assert.equal(keep(actor, village, { kind: 'leisure', target: 'green', feast: 'A feast' }, 'one-off'), null);
});

test('a trade that needs a first-hand oven count says so without disclosing the hidden reserve', () => {
  const village = createVillage(), actor = village.actors.find(a => a.id === 'mabel');
  village.world.minute = 720;
  moveTo(village, actor, 'green');
  const { menu, audit, context } = freshMenu(actor, village);
  assert.deepEqual(audit.ownTrade, { job: 'bake', status: 'oven_check' });
  assert.match(context.ownTrade, /check its flour and firewood/);
  assert.equal(audit.protected['inspect:oven'], 'oven_check');
  village.world.supplies.wood = 0;
  village.world.supplies.flour = 0;
  assert.deepEqual(freshMenu(actor, village).context, context);
  assert.deepEqual([...freshMenu(actor, village).menu.keys()], [...menu.keys()]);
  for (const grain of [0, 1, 2]) {
    village.world.supplies.grain = grain;
    const check = freshMenu(actor, village);
    assert.equal(check.audit.protected['inspect:oven'], grain === 2 ? 'oven_check' : undefined);
    assert.ok(check.feasible.has('inspect:oven'), 'inspection remains a choice');
  }
  village.world.minute = 5 * 1440 + 720;
  assert.equal(freshMenu(actor, village).audit.ownTrade.status, 'rest_day');
});
