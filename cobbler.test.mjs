import test from 'node:test';
import assert from 'node:assert/strict';
import { cobblerJob, cobblerJobs, SHOE_WEAR, shoeJob, shoePickupJob } from './engine/footwear.mjs';
import { place } from './engine/roads.mjs';
import { parishLayout } from './public/parish.js';
import { availableActions, createVillage, startChosen, stepVillage } from './sim.mjs';

const advance = (state, minutes) => stepVillage(state, { externalActions: true, minutes });
const waiting = (actor, site, minute) => {
  actor.position = { x: site.at[0], y: site.at[1] };
  actor.action = { kind: 'waiting', phase: 'waiting', target: site.id, remaining: 0, since: minute };
};
const actorOf = (state, id) => state.actors.find(actor => actor.id === id);
function setup() {
  const state = createVillage();
  state.world.supplies.leather = 3;
  const cobbler = actorOf(state, 'thomas'), home = place(state.map, cobbler.home);
  state.actors.forEach(actor => waiting(actor, home, state.world.minute));
  return { state, cobbler, home };
}

function choose(actor, state, predicate) {
  const found = [...availableActions(actor, state)].find(([, action]) => predicate(action));
  assert.ok(found, actor.name + ' has the action on their menu');
  assert.ok(startChosen(actor, state, found[0], { id: 'test-' + state.world.minute + '-' + actor.id }));
  return found[0];
}

function acceptOrder(fixture, customer, reply = 'accept') {
  const { state, cobbler, home } = fixture;
  customer.shoeWear = SHOE_WEAR;
  waiting(customer, home, state.world.minute);
  waiting(cobbler, home, state.world.minute);
  choose(customer, state, action => action.verb === 'ask' && action.item === 'shoes');
  const asked = advance(state, 2).find(event => event.outcome?.terms?.item === 'shoes');
  assert.equal(asked.outcome.terms.status, 'asked');
  const order = asked.outcome.terms.id;
  assert.ok(![...availableActions(cobbler, state).values()].some(action => action.commitmentId === order));
  choose(cobbler, state, action => action.verb === reply && action.requestId === order);
  const answered = advance(state, 2).find(event => event.outcome?.requestId === order);
  assert.equal(answered.outcome.terms.status, reply === 'accept' ? 'accepted' : 'declined');
  return order;
}

test('Thomas can re-sole a promised pair at home, and the owner benefits when they collect it', () => {
  const fixture = setup(), { state, cobbler, home } = fixture;
  const customer = actorOf(state, 'agnes');
  const observedAt = state.world.minute;
  assert.ok(![...availableActions(customer, state).values()].some(action => action.item === 'shoes'));
  customer.shoeWear = SHOE_WEAR;
  state.world.supplies.leather = 0;
  assert.ok(![...availableActions(customer, state).values()].some(action => action.item === 'shoes'));
  state.world.supplies.leather = 3;
  const order = acceptOrder(fixture, customer);
  assert.equal(cobbler.trade, 'mend');
  choose(cobbler, state, action => action.job === cobblerJob && action.commitmentId === order);
  const dry = structuredClone(state);
  dry.world.supplies.leather = 0;
  assert.ok(advance(dry, cobblerJobs[cobblerJob].duration + 2)
    .some(event => event.outcome?.job === cobblerJob && event.outcome.status === 'blocked'));
  assert.equal(actorOf(dry, customer.id).shoeRepairReady, undefined);
  assert.equal(dry.world.helpRequests[order].status, 'accepted');
  const work = advance(state, cobblerJobs[cobblerJob].duration + 2);
  const completed = work.find(event => event.outcome?.job === cobblerJob && event.outcome.status === 'completed');
  assert.equal(completed.outcome.site, home.id);
  assert.equal(completed.outcome.stockDelta.leather, -1);
  assert.deepEqual(completed.outcome.repairWait, { minutes: completed.minute - observedAt, lowerBound: true });
  assert.ok(work.some(event => event.outcome?.requestId === order && event.outcome?.verb === 'kept'));
  assert.equal(state.world.supplies.leather, 2);
  assert.equal(customer.shoeWear, SHOE_WEAR);
  assert.equal(customer.shoeRepairReady.orderId, order);
  assert.ok(![...availableActions(customer, state).values()].some(action => action.job === shoeJob));
  const reloaded = JSON.parse(JSON.stringify(state)), collector = actorOf(reloaded, customer.id);
  choose(collector, reloaded, action => action.job === shoePickupJob);
  const pickedUp = advance(reloaded, 2).find(event => event.outcome?.job === shoePickupJob);
  assert.equal(pickedUp.outcome.requestId, order);
  assert.equal(pickedUp.outcome.repairWait, undefined);
  assert.equal(collector.shoeWear, 0);
  assert.equal(collector.shoeRepairReady, undefined);
  assert.equal(collector.shoeWorn, undefined);
  assert.equal(reloaded.world.supplies.leather, 2);
});

test('Thomas can decline a repair, and self-repair closes only the matching open order', () => {
  const fixture = setup(), { state, cobbler } = fixture;
  const customer = actorOf(state, 'agnes'), second = actorOf(state, 'hugh');
  const declined = acceptOrder(fixture, actorOf(state, 'edith'), 'decline');
  assert.ok(!state.world.helpRequests[declined]);
  const order = acceptOrder(fixture, customer);
  const otherOrder = acceptOrder(fixture, second);
  const third = actorOf(state, 'oswin');
  third.shoeWear = SHOE_WEAR;
  assert.ok(![...availableActions(third, state).values()].some(action => action.item === 'shoes'));
  const repairs = [...availableActions(cobbler, state).values()].filter(action => action.job === cobblerJob);
  assert.deepEqual(repairs.map(action => action.commitmentId).sort(), [order, otherOrder].sort());
  waiting(customer, place(state.map, 'storehouse'), state.world.minute);
  choose(customer, state, action => action.job === shoeJob);
  const events = advance(state, 36);
  assert.ok(events.some(event => event.outcome?.requestId === order && event.outcome?.terms.status === 'released'));
  assert.equal(state.world.supplies.leather, 2);
  assert.ok(!state.world.helpRequests[order]);
  assert.equal(state.world.helpRequests[otherOrder].status, 'accepted');
});

test('a saved repair in progress reserves the last piece of leather until it ends', () => {
  const { state, home } = setup();
  state.world.supplies.leather = 1;
  const [first, second] = state.actors;
  first.shoeWear = second.shoeWear = SHOE_WEAR;
  const choice = 'work:repairShoes:storehouse';
  assert.ok(availableActions(second, state).has(choice));
  choose(first, state, action => action.job === shoeJob);
  assert.equal(first.action.phase, 'travelling');
  assert.equal(state.world.supplies.leather, 1);
  const reloaded = JSON.parse(JSON.stringify(state));
  const [repairer, other] = reloaded.actors;
  assert.equal(startChosen(other, reloaded, choice, { id: 'stale-reply' }), null);
  waiting(repairer, home, reloaded.world.minute);
  assert.ok(startChosen(other, reloaded, choice, { id: 'fresh-reply' }));
  const repairs = advance(reloaded, 150).filter(event => event.outcome?.job === shoeJob);
  assert.equal(repairs.length, 1);
  assert.deepEqual(repairs[0].outcome.stockDelta, { leather: -1 });
  assert.equal(reloaded.world.supplies.leather, 0);
});

test('the map derives one bench from the cobbler’s current cottage, including after a move', () => {
  const { state, cobbler, home } = setup();
  const bench = parishLayout(state.map).bench;
  assert.equal(bench.home, home.id);
  assert.ok(Math.hypot(bench.x - home.x, bench.y - home.y) < 4);
  const revision = state.map.revision;
  advance(state, 0);
  assert.equal(state.map.revision, revision);
  cobbler.home = 'cottage-5';
  advance(state, 0);
  assert.equal(parishLayout(state.map).bench.home, cobbler.home);
  assert.ok(state.map.revision > revision);
  cobbler.home = 'hall';
  advance(state, 0);
  assert.equal(parishLayout(state.map).bench, null);
});
