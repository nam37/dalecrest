import test from 'node:test';
import assert from 'node:assert/strict';
import { actionBody } from './decisions.mjs';
import { ALEHOUSE_EVENINGS, ALEHOUSE_MOTION, alehouseJobs, trialReviewAt } from './engine/alehouse.mjs';
import { shapeActionMenu } from './engine/action-menu.mjs';
import { dateOf } from './engine/calendar.mjs';
import { recordBallot, tick } from './engine/civic.mjs';
import { civicContext, civicObservationKeys, witnessProposal } from './engine/civic-news.mjs';
import { place } from './engine/roads.mjs';
import { addPlace } from './engine/sites.mjs';
import { availableActions, createVillage, locationsOf, startChosen, stepVillage } from './sim.mjs';

const DAY = 1440;
const advance = (state, minutes = 1) => stepVillage(state, { externalActions: true, minutes });
const civicTick = state => tick(state, () => {}, () => 0.5, undefined, { externalBallots: true });
const waiting = (actor, site, minute) => {
  actor.position = { x: site.at[0], y: site.at[1] };
  actor.action = { kind: 'waiting', phase: 'waiting', target: site.id, remaining: 0, since: minute };
};
function setup() {
  const state = createVillage(), { actors, world, map } = state;
  const hall = place(map, 'hall');
  const site = addPlace(map, 'alehouse', { x: hall.x + 4, y: hall.y + 4, w: 4, d: 2.5, a: 0,
    at: [hall.x + 4, hall.y + 2.6] }, { name: 'The Barley Mow' });
  const keeper = actors.find(actor => actor.traits.includes('gregarious'));
  actors.forEach(actor => waiting(actor, hall, world.minute));
  return { state, site, keeper, hall };
}

function putMotion({ state, site, keeper }, day = 0) {
  const { world } = state;
  const oldTrial = world.alehouseTrial;
  world.minute = day * DAY + 18 * 60;
  waiting(keeper, site, world.minute);
  assert.ok(startChosen(keeper, state, 'leisure:' + site.id, { id: 'visit' }));
  advance(state, 50);
  assert.equal(keeper.lastAlehouseVisit.site, site.id);
  waiting(keeper, site, world.minute);
  const choice = 'civic:raise:' + ALEHOUSE_MOTION;
  const { menu } = shapeActionMenu(keeper, state, availableActions(keeper, state));
  const prompt = JSON.parse(actionBody(keeper, world, menu, locationsOf(state.map, state.actors)));
  assert.match(prompt.questions[0].choices.find(row => row.value === choice).description, /volunteer to host/);
  assert.ok(startChosen(keeper, state, choice, { id: 'propose' }));
  advance(state);
  const proposal = world.proposals.find(item => item.kind === ALEHOUSE_MOTION);
  assert.deepEqual([proposal.site, proposal.by], [site.id, keeper.id]);
  assert.equal(world.alehouseTrial, oldTrial);
  for (const actor of state.actors.filter(actor => actor !== keeper).slice(0, 4)) {
    witnessProposal(actor, proposal, state);
    waiting(actor, site, world.minute);
    const support = [...availableActions(actor, state)].find(([, action]) => action.proposalKey === ALEHOUSE_MOTION && action.position === 'support');
    assert.ok(startChosen(actor, state, support[0], { id: 'support-' + actor.id }));
  }
  advance(state);
  return proposal;
}

function holdMoot({ state, hall }, ballots) {
  const { world } = state;
  world.moot = { at: world.minute, tries: 0 };
  state.actors.slice(0, ballots.length).forEach(actor => {
    waiting(actor, hall, world.minute);
    actor.action = { kind: 'meeting', phase: 'working', target: hall.id, remaining: 100 };
  });
  civicTick(state);
  assert.equal(world.moot.agenda[0]?.kind, ALEHOUSE_MOTION);
  state.actors.slice(0, ballots.length).forEach((actor, index) => {
    const menu = availableActions(actor, state);
    const action = [...menu.values()].find(item => item.choice === ballots[index]);
    assert.ok(action);
    const body = JSON.parse(actionBody(actor, world, menu, locationsOf(state.map, state.actors)));
    assert.equal(body.input[0].content[0].data.civicNews.find(item => item.proposalKey === ALEHOUSE_MOTION).claim.weeklyOn, 'Saturday');
    assert.ok(recordBallot(actor, state, action, { source: 'decisions', traceId: 'ballot-' + index }));
  });
  world.minute += 40;
  civicTick(state);
  return world.mootHistory.at(-1);
}

test('a resident can volunteer for an alehouse trial, and quorum and a majority must authorize it', () => {
  const fixture = setup();
  const { state, keeper } = fixture, { world } = state;
  assert.ok(!availableActions(keeper, state).has('civic:raise:' + ALEHOUSE_MOTION));
  putMotion(fixture);
  for (const [ballots, expected] of [
    [['support', 'support'], 'too few attended'],
    [['support', 'support', 'oppose', 'abstain'], 'no majority'],
  ]) {
    const failed = { ...fixture, state: structuredClone(state) };
    assert.equal(holdMoot(failed, ballots).items[0].reason, expected);
    assert.equal(failed.state.world.alehouseTrial, undefined);
  }
  const moot = holdMoot(fixture, ['support', 'support', 'support', 'oppose']);
  assert.equal(moot.items[0].status, 'enacted');
  assert.equal(world.alehouseTrial.keeper, keeper.id);
  assert.equal(world.alehouseTrial.mootId, moot.id);
  assert.equal(dateOf(world.alehouseTrial.nextAt).weekday, 'Saturday');
  assert.equal(world.alehouseTrial.nextAt % DAY, 18 * 60);
});

test('a saved trial spends surplus once, counts actual guests, and ends after three opportunities', () => {
  const fixture = setup();
  putMotion(fixture);
  holdMoot(fixture, ['support', 'support', 'support', 'oppose']);
  const state = JSON.parse(JSON.stringify(fixture.state));
  const { world } = state, trial = world.alehouseTrial, first = trial.nextAt;
  const keeper = state.actors.find(actor => actor.id === trial.keeper);
  const guest = state.actors.find(actor => actor !== keeper), site = place(state.map, trial.site);
  const brew = 'work:brewAle:' + site.id, host = 'work:hostAlehouse:' + site.id;
  world.minute = first - 2 * DAY;
  state.actors.forEach(actor => waiting(actor, site, world.minute));
  Object.assign(world.supplies, { grain: 1, flour: 0, bread: 0, cooked: 0, preserved: 0, wood: 8, water: 8 });
  assert.ok(!availableActions(keeper, state).has(brew));
  world.supplies.grain = 50;
  assert.ok(!availableActions(guest, state).has(brew));
  assert.ok(startChosen(keeper, state, brew, { id: 'brew' }));
  const stock = Object.fromEntries(['grain', 'water', 'wood'].map(key => [key, world.supplies[key]]));
  const dry = structuredClone(state);
  dry.world.supplies.grain = 1;
  const brewTime = alehouseJobs.brewAle.duration;
  assert.ok(advance(dry, brewTime).some(event => event.outcome?.job === 'brewAle' && event.outcome.status === 'blocked'));
  assert.equal(dry.world.alehouseTrial.batch, undefined);
  assert.equal(dry.world.supplies.wood, stock.wood);
  const brewEvents = advance(state, brewTime);
  assert.equal(brewEvents.filter(event => event.outcome?.job === 'brewAle' && event.outcome.status === 'completed').length, 1);
  for (const key of Object.keys(stock)) assert.equal(world.supplies[key], stock[key] - 1);
  assert.ok(!availableActions(keeper, state).has(brew));
  assert.ok(!availableActions(keeper, state).has(host));
  world.minute = first;
  state.actors.forEach(actor => waiting(actor, site, world.minute));
  assert.ok(startChosen(keeper, state, host, { id: 'host' }));
  assert.ok(advance(state).some(event => event.outcome?.alehouse === 'opened'));
  const visit = 'leisure:hostedEvening:' + site.id;
  assert.ok(startChosen(guest, state, visit, { id: 'guest' }));
  const held = advance(state, alehouseJobs.hostAlehouse.duration).find(event => event.outcome?.alehouse === 'held');
  assert.deepEqual(held.actorIds, [guest.id]);
  assert.equal(held.outcome.cups, 1);
  assert.equal(trial.nextAt, first + 7 * DAY);
  assert.ok(!availableActions(guest, state).has(visit));
  for (let i = 1; i < ALEHOUSE_EVENINGS; i++) {
    world.minute = trial.nextAt + 120;
    const events = advance(state);
    assert.ok(events.some(event => event.outcome?.alehouse === 'missed'));
    if (i === ALEHOUSE_EVENINGS - 1) assert.ok(events.some(event => event.outcome?.alehouse === 'finished'));
  }
  assert.equal(trial.nextAt, null);
  assert.deepEqual(trial.evenings.map(item => item.status), ['held', 'missed', 'missed']);
});

test('a finished trial can be put to a fresh vote after a week and a recent visit, without losing the old results', () => {
  const fixture = setup(), { state, keeper, site } = fixture, { world } = state;
  const trial = world.alehouseTrial = { site: site.id, keeperName: 'Old keeper', mootId: 'moot-old', nextAt: null,
    evenings: [{ status: 'held', attendees: [], cups: 0 }, { status: 'held', attendees: ['agnes'], cups: 1 },
      { status: 'missed', reason: 'the keeper did not open the alehouse', endedAt: 14 * DAY + 1201 }] };
  const review = trialReviewAt(trial);
  assert.equal(review, 21 * DAY + 1201);
  const canVolunteer = () => availableActions(keeper, state).has('civic:raise:' + ALEHOUSE_MOTION);
  world.minute = review - 1;
  keeper.lastAlehouseVisit = { site: site.id, minute: world.minute };
  assert.ok(!canVolunteer());
  world.minute = review + 90;
  assert.ok(!canVolunteer(), 'an old visit does not keep raising the question');
  putMotion(fixture, 22);
  const routine = new Map([['rest', { kind: 'rest' }]]);
  assert.equal(civicContext(keeper, world, routine).civicNews, undefined);
  assert.ok(civicObservationKeys(keeper, world, routine).length < civicObservationKeys(keeper, world).length);
  const meeting = new Map([['meeting:hall', { kind: 'meeting' }]]);
  assert.deepEqual(civicContext(keeper, world, meeting).civicNews, civicContext(keeper, world).civicNews);
  const defeated = structuredClone(fixture);
  assert.equal(holdMoot(defeated, ['support', 'oppose', 'oppose', 'abstain']).items[0].reason, 'no majority');
  assert.deepEqual(defeated.state.world.alehouseTrial, trial);
  const passed = holdMoot(fixture, ['support', 'support', 'support', 'oppose']);
  const renewed = world.alehouseTrial;
  assert.equal(renewed.mootId, passed.id);
  assert.equal(renewed.keeper, keeper.id);
  assert.deepEqual(renewed.evenings, []);
  assert.equal(dateOf(renewed.nextAt).weekday, 'Saturday');
  assert.equal(trialReviewAt(renewed), null);
  assert.deepEqual(renewed.previous, { keeperName: trial.keeperName, mootId: trial.mootId, evenings: trial.evenings });
  keeper.lastAlehouseVisit = { site: site.id, minute: world.minute };
  assert.ok(!canVolunteer(), 'no parallel trial');
});

test('a new moot and a no-quorum retry leave a booked pub evening clear', () => {
  const { state } = setup(), { world, actors } = state;
  world.minute = 12 * 60;
  world.proposals = [{ key: 'allowance', kind: 'allowance', since: world.minute, supporters: actors.map(a => a.id) }];
  world.alehouseTrial = { nextAt: 18 * 60 };
  civicTick(state);
  assert.equal(world.moot.at, DAY + 19 * 60);
  // A meeting already announced is kept, even when the next opening falls on the retry date.
  world.alehouseTrial.nextAt = 2 * DAY + 18 * 60;
  world.minute = world.moot.at;
  civicTick(state);
  assert.ok(world.moot.agenda);
  world.minute += 40;
  civicTick(state);
  assert.deepEqual(world.moot, { at: 3 * DAY + 19 * 60, tries: 1 });
});
