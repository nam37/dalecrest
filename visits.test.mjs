import test from 'node:test';
import assert from 'node:assert/strict';
import { availableActions, createVillage, startChosen, stepVillage } from './sim.mjs';
import { place } from './engine/roads.mjs';
import { consider, keep } from './engine/standing.mjs';
import { VISIT_MINUTES } from './engine/visits.mjs';

const visit = host => 'social:' + host.id + ':' + host.action.target;
const advance = (state, minutes = 1) => stepVillage(state, { minutes, externalActions: true });

function evening(happenings = false) {
  const state = createVillage(26111, { happenings });
  const { world, actors, map } = state;
  world.minute = 1440 + 18 * 60;
  const [bystander, host, guest, other] = actors;
  function put(actor, site, waiting = false) {
    const [x, y] = place(map, site).at;
    actor.position = { x, y };
    actor.action = waiting
      ? { kind: 'waiting', phase: 'waiting', target: site, since: world.minute, remaining: 0 }
      : { kind: 'leisure', phase: 'working', target: site, remaining: 120, label: 'Walking on the green' };
    actor.needs.loneliness = 5;
  }
  put(bystander, 'green');
  put(host, 'green');
  put(guest, 'green', true);
  put(other, 'green', true);
  return { state, host, guest, other, bystander, put };
}

test('a visitor on the road reserves one conversation, even across a save or a late second reply', () => {
  const { state, host, guest, other, bystander, put } = evening();
  put(guest, guest.home, true);
  assert.ok(availableActions(other, state).has(visit(host)));
  assert.ok(startChosen(guest, state, visit(host), { id: 'first' }));
  assert.equal(guest.action.phase, 'travelling');
  const saved = JSON.parse(JSON.stringify(state));
  const [, receiving, calling, second] = saved.actors;
  assert.equal(startChosen(second, saved, visit(receiving), { id: 'late' }), null);
  second.observations = { ovenStores: { source: 'oven inspection', site: 'oven', place: 'Common oven',
    minute: saved.world.minute, flour: 0, wood: 10 } };
  const menu = availableActions(second, saved);
  assert.ok(!menu.has(visit(calling)), 'a visitor cannot become the destination of another visit');
  assert.ok(![...availableActions(receiving, saved).values()].some(a => a.kind === 'social'), 'no reciprocal visit or chain');
  assert.ok(menu.has(visit(bystander)));
  assert.ok(menu.has('leisure:company:green'), 'public gatherings are still possible');
  assert.ok([...menu.values()].some(a => a.verb === 'ask' && a.item === 'flour' && a.friendId === receiving.id),
    'the miller can still be asked for flour while receiving a visitor');
  put(host, 'hall');
  const before = { ...guest.position };
  advance(state);
  assert.equal(guest.action.kind, 'waiting');
  assert.deepEqual(guest.position, before, 'the guest does not walk on to an empty meeting place');
  assert.equal(guest.action.blockedVisit.to, 'hall');
});

test('a visit can start when both people will be ready to speak by its last minute', () => {
  for (const [happenings, gap] of [[false, 135], [true, 110]]) {
    const { state, host, guest } = evening(happenings);
    const now = state.world.minute, ready = now + VISIT_MINUTES - gap;
    const offered = () => availableActions(guest, state).has(visit(host));
    host.lastChat = ready + 1;
    assert.equal(offered(), false);
    host.lastChat = ready;
    guest.lastChat = ready + 1;
    assert.equal(offered(), false);
    guest.lastChat = ready;
    assert.equal(offered(), true);
    host.action.phase = 'travelling';
    assert.equal(offered(), false);
    host.action.phase = 'working';
    assert.ok(startChosen(guest, state, visit(host), { id: 'due' }));
    advance(state, VISIT_MINUTES);
    assert.equal(guest.met[host.id], now + VISIT_MINUTES);
    assert.equal(guest.action.kind, 'waiting');
    assert.equal(offered(), false);
  }
});

test('an arriving guest and host talk first, finish their visit and make room for a different activity', () => {
  const { state, host, guest, bystander } = evening();
  bystander.action.company = true;
  const started = startChosen(guest, state, visit(host), { id: 'meet' });
  assert.ok(started);
  advance(state);
  assert.equal(guest.met[host.id], state.world.minute);
  assert.equal(host.met[guest.id], state.world.minute);
  assert.ok(bystander.lastChat < state.world.minute);
  assert.equal(guest.action.remaining, VISIT_MINUTES - 1);
  advance(state, VISIT_MINUTES - 1);
  assert.equal(guest.action.kind, 'waiting');
  assert.equal(guest.instructions[started.routine], undefined);
  assert.ok(![...availableActions(guest, state).values()].some(a => a.kind === 'social' && !a.workplaceVisit));
  assert.ok(availableActions(guest, state).has('leisure:company:green'));
});

test('a quiet call or wait for company can stretch once, including an instruction from an older village', () => {
  const { state, host, guest } = evening();
  const menu = availableActions(guest, state);
  guest.decidedAt = state.world.minute;
  for (const id of [visit(host), 'leisure:company:green']) {
    const action = menu.get(id), instruction = keep(guest, state, action, 'earlier');
    assert.equal(consider(guest, state, menu, action).follow.id, id);
    instruction.uses = 1;
    const verdict = consider(guest, state, menu, action);
    assert.equal(verdict.follow, undefined);
    assert.equal(verdict.ended[0].reason, 'ran its course');
  }
});
