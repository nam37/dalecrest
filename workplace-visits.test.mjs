import test from 'node:test';
import assert from 'node:assert/strict';
import { place } from './engine/roads.mjs';
import { consider, keep } from './engine/standing.mjs';
import { availableActions, createVillage, startChosen, stepVillage } from './sim.mjs';

const advance = (village, minutes = 1) => stepVillage(village, { externalActions: true, minutes });
const menuHas = (actor, state, kind, friend) =>
  [...availableActions(actor, state).values()].some(action => action.kind === kind && action.friendId === friend.id);
const visitId = (friend, site) => 'social:' + friend.id + ':' + site;

function setting(minute = 1440 + 600) {
  const state = createVillage(), { world, map } = state;
  world.minute = minute;
  const visitor = state.actors.find(actor => actor.id === 'mabel');
  const friend = state.actors.find(actor => actor.id === 'oswin');
  function put(actor, target, action) {
    const [x, y] = place(map, target).at;
    actor.position = { x, y };
    actor.action = { target, label: 'Fixture activity', phase: 'working', remaining: 200, ...action };
  }
  put(visitor, 'wood', { kind: 'waiting', phase: 'waiting', remaining: 0, since: minute });
  put(friend, 'wood', { kind: 'work', job: 'cut' });
  return { state, visitor, friend, put };
}

test('a workplace drop-in takes twelve minutes and both sides wait an hour before another casual visit', () => {
  const { state, visitor, friend } = setting(), { world } = state;
  const id = visitId(friend, 'wood');
  const started = startChosen(visitor, state, id, { id: '1' });
  assert.equal(started.action.remaining, 12);
  assert.equal(started.action.workplaceVisit, true);
  assert.equal(started.routine, null);
  assert.equal(menuHas(friend, state, 'social', visitor), false, 'the same pair cannot start both visits together');
  const events = advance(state, 12);
  assert.equal(visitor.action.kind, 'waiting');
  assert.equal(visitor.lastDropIns[friend.id], world.minute);
  assert.ok(events.some(event => event.type === 'social' && event.actorIds.includes(visitor.id) && event.actorIds.includes(friend.id)),
    'the two can still talk during a brief visit');
  assert.equal(menuHas(visitor, state, 'social', friend), false);
  assert.equal(menuHas(friend, state, 'social', visitor), false);

  visitor.observations = { ovenStores: { source: 'oven inspection', site: 'oven', place: 'Common oven', minute: world.minute,
    flour: 5, wood: 0 } };
  const purposeful = [...availableActions(visitor, state)].filter(([, action]) => action.friendId === friend.id);
  assert.ok(purposeful.some(([, action]) => action.verb === 'ask' && action.item === 'wood'));
  const share = purposeful.find(([, action]) => action.verb === 'share');
  assert.ok(share);
  assert.ok(startChosen(visitor, state, share[0], { id: '2' }));
  assert.ok(advance(state, 2).some(event => event.outcome?.verb === 'share' && event.outcome.delivered));

  const finishedAt = visitor.lastDropIns[friend.id];
  world.minute = finishedAt + 59;
  assert.equal(menuHas(visitor, state, 'social', friend), false);
  world.minute++;
  assert.ok(menuHas(visitor, state, 'social', friend));
});

test('a workplace drop-in ends when its counterpart leaves, including before the visitor arrives', () => {
  for (const startsAt of ['wood', 'hall']) {
    const { state, visitor, friend, put } = setting();
    put(visitor, startsAt, { kind: 'waiting', phase: 'waiting', remaining: 0, since: state.world.minute });
    const start = startChosen(visitor, state, visitId(friend, 'wood'), { id: '1' });
    assert.equal(start.action.kind, 'social');
    if (startsAt === 'wood') {
      advance(state);
      assert.equal(visitor.action.phase, 'working');
    }
    const position = { ...visitor.position };
    friend.action = { ...friend.action, target: 'green', phase: 'travelling' };
    advance(state);
    assert.equal(visitor.action.kind, 'waiting');
    assert.deepEqual(visitor.position, position);
    assert.ok(!menuHas(visitor, state, 'social', friend), 'leaving the workplace does not move a visit along with them');
    state.world.minute = 1440 + 1080;
    put(friend, 'green', { kind: 'leisure' });
    const later = availableActions(visitor, state).get(visitId(friend, 'green'));
    assert.equal(later.remaining, 28);
    assert.ok(keep(visitor, state, later, 'evening'));
  }
});

test('a stored routine for an ordinary visit cannot start a daytime workplace drop-in', () => {
  const { state, visitor, friend } = setting(1440 + 419);
  const id = visitId(friend, 'wood');
  const ordinaryVisit = availableActions(visitor, state).get(id);
  assert.equal(ordinaryVisit.remaining, 28);
  keep(visitor, state, ordinaryVisit, 'earlier');
  state.world.minute++;
  visitor.decidedAt = state.world.minute;
  const menu = availableActions(visitor, state);
  assert.equal(menu.get(id).remaining, 12);
  assert.equal(consider(visitor, state, menu, ordinaryVisit).follow, undefined);
});
