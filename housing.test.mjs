import test from 'node:test';
import assert from 'node:assert/strict';
import { availableActions, createVillage, welcomeResidents } from './sim.mjs';
import { affairs, ballotOffers, concerns, labour, recordBallot, tick } from './engine/civic.mjs';
import { enactCivicChoice } from './engine/civic-news.mjs';
import { SPARE_COTTAGE, uncoveredHouseholds } from './engine/housing.mjs';
import { vacantCottages } from './engine/households.mjs';
import { dawnLives } from './engine/lives.mjs';
import { noteExperiences } from './engine/wellbeing.mjs';
import { actionBody } from './decisions.mjs';

const day = 1440, original = createVillage();
function village(extra = 1) {
  const state = structuredClone(original);
  welcomeResidents(state, state.actors.length + extra);
  for (const a of state.actors.slice(8)) a.action = { kind: 'idle', phase: 'working', target: a.home };
  return state;
}
const advance = (state, minute) => {
  state.world.minute = minute;
  tick(state, () => {}, () => 0.5, undefined, { externalBallots: true });
};
const raise = (state, actor, key) => {
  const action = availableActions(actor, state).get('civic:raise:' + key);
  assert.ok(action);
  actor.action = action;
  enactCivicChoice(actor, state, () => {});
};
function vote(state, choices) {
  const { actors, world } = state;
  const at = world.moot.at;
  for (const a of actors.slice(0, choices.length)) {
    a.action = { kind: 'meeting', phase: 'working', target: 'hall', remaining: 70 };
  }
  advance(state, at);
  for (const [i, choice] of choices.entries()) {
    if (!choice) continue;
    const actor = actors[i];
    while (ballotOffers(actor, state).length) {
      const offer = ballotOffers(actor, state).find(b => b.choice === choice);
      assert.ok(recordBallot(actor, state, offer, { source: 'test' }));
    }
  }
  advance(state, at + 100);
  return world.mootHistory.at(-1).items;
}

test('a quiet lodger gets a hearing with no invented supporters and a tied objection passes', () => {
  const state = village(), { world, actors } = state;
  advance(state, 1020);
  assert.equal(world.proposals[0].by, null);
  assert.deepEqual(world.proposals[0].supporters, []);
  assert.equal(affairs(state).talk[0].needed, 0);
  const [result] = vote(state, ['oppose', 'oppose', 'abstain', 'abstain']);
  assert.equal(result.presumed, true);
  assert.equal(result.status, 'agreed');
  assert.equal(world.projects[0].for, actors.at(-1).id);
  assert.deepEqual(world.projects[0].backers, []);
  advance(state, 1020 + day);
  assert.equal(world.proposals.length, 0);
});

test('voters see the housing custom and wait on the ballot, including after a save', () => {
  const state = village();
  advance(state, 1020 + 9 * day);
  state.actors[0].action = { kind: 'meeting', phase: 'working', target: 'hall', remaining: 70 };
  advance(state, state.world.moot.at);
  const saved = JSON.parse(JSON.stringify(state)), voter = saved.actors[0];
  const menu = availableActions(voter, saved);
  const { ballot } = JSON.parse(actionBody(voter, saved.world, menu)).input[0].content[0].data;
  assert.equal(ballot.daysInLodgings, 9);
  assert.match(ballot.rule, /more than half.*oppose/);
  assert.deepEqual([...menu.values()].map(a => a.choice), ['support', 'oppose', 'abstain']);
});

test('a couple who met as lodgers have one claim and take one vacancy together', () => {
  const state = village(2), { actors } = state;
  const [a, b] = actors.slice(-2);
  a.spouse = b.id;
  b.spouse = a.id;
  assert.equal(uncoveredHouseholds(state).length, 1);
  actors[0].home = actors[1].home;
  const [home] = vacantCottages(state);
  advance(state, 1020);
  assert.equal(state.world.proposals.length, 0);
  dawnLives(state, () => {}, () => 0.5, () => {});
  assert.equal(a.home, home.id);
  assert.equal(b.home, home.id);
});

test('a majority veto sticks through the cooling-off period while missing ballots and low turnout postpone', () => {
  for (const [choices, reason] of [
    [['oppose', 'oppose', 'oppose', 'support'], undefined],
    [['abstain', 'abstain', 'abstain', null], 'ballots outstanding'],
    [['support', 'support', 'support'], 'too few attended'],
  ]) {
    const state = village(), { world } = state;
    advance(state, 1020);
    const [item] = vote(state, choices);
    assert.equal(item.reason, reason);
    assert.equal(item.status, reason ? 'postponed' : 'rejected');
    assert.equal(world.projects.length, 0);
    if (!reason) {
      advance(state, 1020 + 2 * day);
      assert.equal(world.proposals.length, 0);
      advance(state, 1020 + 3 * day);
      assert.equal(world.proposals.length, 1);
    }
  }
});

test('a neighbour can sponsor a request, the waiting household keeps support, and the oldest gets the available crew', () => {
  let state = village(2);
  const carpenter = state.actors.find(a => a.trade === 'mend');
  const [young, old] = state.actors.slice(-2);
  old.arrived -= 9 * day;
  const key = 'cottage:' + old.id;
  const priority = id => concerns(carpenter, state).find(p => p.key === 'cottage:' + id).weight;
  assert.ok(priority(old.id) > priority(young.id));
  raise(state, carpenter, key);
  const p = state.world.proposals[0];
  assert.equal(p.by, carpenter.id);
  assert.ok(!availableActions(old, state).has('civic:raise:' + key));
  state.world.projects.push({ key: 'field', kind: 'field', id: 'field-1' }, { key: 'well', kind: 'well', id: 'well' });
  advance(state, 1020 + 8 * day);
  assert.equal(state.world.moot, null);
  state = JSON.parse(JSON.stringify(state));
  assert.deepEqual(state.world.proposals[0], p);
  state.world.projects.pop();
  advance(state, 1040 + 8 * day);
  const results = vote(state, ['abstain', 'abstain', 'abstain', 'abstain']);
  assert.equal(results[0].key, key);
  assert.equal(state.world.projects.at(-1).for, old.id);
  assert.equal(results[1].reason, 'all building crews committed');
});

test('a spare requires ordinary support and a majority, and covers at most one later household', () => {
  const state = village(0), { actors, world } = state;
  const carpenter = actors.find(a => a.trade === 'mend');
  raise(state, carpenter, SPARE_COTTAGE);
  advance(state, 1020);
  assert.equal(world.moot, null);
  world.proposals[0].supporters.push(actors[0].id);
  advance(state, 1040);
  assert.equal(vote(state, ['support', 'oppose', 'abstain', 'abstain'])[0].reason, 'no majority');
  advance(state, 1040 + 7 * day);
  assert.equal(vote(state, ['support', 'support', 'support', 'abstain'])[0].status, 'agreed');
  assert.equal(world.projects[0].for, undefined);
  assert.ok(!availableActions(carpenter, state).has('civic:raise:' + SPARE_COTTAGE));
  welcomeResidents(state, actors.length + 2);
  assert.deepEqual(uncoveredHouseholds(state), [actors.at(-1)]);
});

test('an empty home supersedes a request and a patient lodger can move in before the departure check', () => {
  const state = village(), { world, actors } = state, lodger = actors.at(-1);
  advance(state, 1020);
  actors[0].home = actors[1].home;
  const [free] = vacantCottages(state);
  advance(state, world.moot.at);
  assert.deepEqual(world.moot.agenda, []);
  world.minute += 61 * day;
  const events = [];
  dawnLives(state, (type, text, actorIds, outcome) => events.push({ actorIds, outcome }), () => 0, () => {});
  assert.equal(lodger.home, free.id);
  assert.ok(actors.includes(lodger));
  assert.equal(world.proposals.length, 0);
  lodger.morale = 60;
  noteExperiences(actors, world.minute, events);
  assert.equal(lodger.morale, 70);
});

test('finishing a cottage rewards the household and actual builders once each, including after a save', () => {
  const initial = village();
  advance(initial, 1020);
  vote(initial, ['support', 'support', 'support', 'support']);
  const site = initial.world.projects[0].id;
  initial.world.supplies.wood = 10;
  for (const a of [initial.actors[0], initial.actors.at(-1)]) {
    a.action = { target: site };
    labour(a, initial, () => {});
  }
  const state = JSON.parse(JSON.stringify(initial)), { actors, world } = state;
  const events = [], builder = actors[1], lodger = actors.at(-1);
  builder.action = { target: site };
  for (const a of actors) a.morale = 60;
  for (let i = 0; i < 25; i++) labour(builder, state, (type, text, actorIds, outcome) => events.push({ actorIds, outcome }));
  assert.equal(world.supplies.wood, 0);
  assert.equal(lodger.home, site);
  noteExperiences(actors, world.minute, events);
  assert.equal(lodger.morale, 70);
  assert.equal(actors[0].morale, 63);
  assert.equal(builder.morale, 63);
  assert.equal(actors[2].morale, 60);
});
