import test from 'node:test';
import assert from 'node:assert/strict';
import { createVillage, stepVillage, availableActions, startChosen, locationsOf, welcomeResidents } from './sim.mjs';
import { actionBody } from './decisions.mjs';
import { shapeActionMenu } from './engine/action-menu.mjs';
import { saltFood, finishSalt } from './engine/salt.mjs';
import { defaultSaltPlan } from './engine/salt-plan.mjs';
import { foodOutlook } from './engine/arrival-food.mjs';
import { FELL, SPRING } from './engine/fell-paths.mjs';
import { place } from './engine/roads.mjs';
import { enactCivicChoice, finishAppeal, witnessProposal } from './engine/civic-news.mjs';
import { affairs, ballotOffers, collectBallots, recordBallot, tick } from './engine/civic.mjs';
import { completedWalk, explorationWalk, finishWalk } from './engine/exploration.mjs';
import { prepareChildren, tickChildren } from './engine/children.mjs';
import { YEAR } from './engine/calendar.mjs';
import { weatherAt } from './engine/seasons.mjs';
import { collectionVisit, dispatchMessengers } from './engine/moot-round.mjs';
import { publicVillage, publicResident } from './village-feed.mjs';
import { consider } from './engine/standing.mjs';

const DAY = 1440, none = () => {}, base = createVillage(26111, { happenings: true, interests: true, personalAgency: true });
function at(a, state, site, kind = 'waiting') {
  const [x, y] = place(state.map, site).at;
  a.position = { x, y };
  a.action = { kind, phase: kind === 'waiting' ? 'waiting' : 'working', label: 'An existing activity',
    since: state.world.minute, target: site, remaining: kind === 'waiting' ? 0 : 60 };
}
function fixture() {
  const state = structuredClone(base), { world: w, actors } = state;
  w.minute = 10 * DAY + 600;
  w.saltPlan = { ...defaultSaltPlan(), enabled: true, springChance: 100 };
  w.saltRevision = 1;
  w.supplies.bread = 28;
  stepVillage(state, { minutes: 0 });
  for (const a of actors) {
    Object.assign(a.needs, { hunger: 10, cold: 5, fatigue: 10, loneliness: 10 });
    at(a, state, a.home);
  }
  return state;
}
const menuFor = (actor, s) => shapeActionMenu(actor, s, availableActions(actor, s)).menu;
const view = (actor, s, audit = {}) => JSON.parse(actionBody(actor, s.world, menuFor(actor, s),
  locationsOf(s.map, s.actors), 'fair', {}, audit)).input[0].content[0].data;
const option = (a, state, verb) => [...menuFor(a, state)].find(([, o]) => o.verb === verb);

test('salt work uses the current Welfare reserve, including ready hall and larder food, with no raw or hypothetical meals', () => {
  const state = fixture(), { world: w } = state, a = state.actors[0];
  const scout = () => availableActions(a, state).has('salt:scout:1');
  for (const item of Object.keys(w.supplies)) w.supplies[item] = 0;
  for (const c of Object.values(w.cottages)) c.larder = 0;
  w.supplies.grain = w.supplies.fish = 100;
  assert.equal(scout(), false);
  w.supplies.cooked = 4;
  w.supplies.peas = 1;
  w.cottages[a.home].larder = 3;
  assert.equal(saltFood(state).readyDays, foodOutlook(state).current.readyDays);
  assert.equal(saltFood(state).minimum, 0.5);
  assert.equal(scout(), true);
  w.cottages[a.home].larder = 0;
  w.supplies.cooked = 0;
  assert.equal(scout(), false);
  w.saltPlan.minFood = 0;
  assert.equal(scout(), true);
});

test('a fall in the ready reserve during an outing leaves the search unspent and the find unknown', () => {
  const s = fixture(), w = s.world, a = s.actors[0];
  const action = availableActions(a, s).get('salt:scout:1');
  assert.ok(action);
  at(a, s, FELL, 'salt');
  Object.assign(a.action, action, { remaining: 0, phase: 'working' });
  for (const item of Object.keys(w.supplies)) w.supplies[item] = 0;
  for (const c of Object.values(w.cottages)) c.larder = 0;
  w.minute += w.saltPlan.scoutMinutes;
  finishSalt(a, s, none);
  assert.equal(w.salt.tried.scout, 0);
  assert.ok(!a.observations?.spring && !w.salt.spring);
});

function findSpring(state) {
  const a = state.actors[0];
  at(a, state, FELL, 'salt');
  Object.assign(a.action, { saltRevision: 1, saltTask: 'scout', remaining: 0 });
  finishSalt(a, state, none);
  at(a, state, 'hall');
  return a;
}

test('a witness can tell a neighbour even while work is suspended, but the neighbour must visit to verify the find', () => {
  const s = fixture(), w = s.world, [a, b] = s.actors;
  findSpring(s);
  const first = structuredClone(w.salt.spring), searches = w.salt.tried.scout;
  for (const item of Object.keys(w.supplies)) w.supplies[item] = 0;
  for (const c of Object.values(w.cottages)) c.larder = 0;
  at(a, s, 'green');
  at(b, s, 'green', 'leisure');
  assert.ok(!menuFor(a, s).has('civic:raise:salt:house:r1'));
  const [id, offer] = option(a, s, 'tellFind');
  assert.equal(offer.friendId, b.id);
  assert.ok(startChosen(a, s, id, { id: 'directions' }));
  w.minute += 10;
  finishAppeal(a, s, none);
  assert.equal(b.agency.heardFind.spring.by, a.id);
  assert.equal(b.observations?.spring, undefined);
  assert.equal(w.proposals.length, 0);
  w.supplies.bread = 28;
  at(b, s, 'green');
  assert.ok(!menuFor(b, s).has('civic:raise:salt:house:r1'));
  const outing = explorationWalk(b, s, { rain: 0, snow: 0 });
  assert.equal(outing.target, FELL);
  assert.equal(outing.checkReport, true);
  assert.equal(outing.saltTask, undefined);
  const heardAt = w.minute;
  at(b, s, FELL, 'pastime');
  Object.assign(b.action, { destination: 'Lower fell', pastime: 'explore', arrived: heardAt + 10, remaining: 0 });
  w.minute = heardAt + 48;
  assert.ok(!completedWalk(b, s));
  w.minute++;
  assert.ok(completedWalk(b, s));
  const stale = structuredClone(s);
  stale.world.minute += 8 * DAY;
  finishWalk(stale.actors[1], stale, none);
  assert.ok(!stale.actors[1].observations.spring);
  finishWalk(b, s, none);
  assert.equal(b.observations.spring.site, SPRING);
  assert.deepEqual(w.salt.spring, first);
  assert.equal(w.salt.tried.scout, searches);
  at(b, s, 'green');
  assert.ok(menuFor(b, s).has('civic:raise:salt:house:r1'));
});

test('a real witness remembers why brine matters, may propose and persuade, and gives nobody a vote or a discovery', () => {
  const s = fixture(), [a, b] = s.actors;
  assert.equal(view(b, s).commitments, undefined);
  findSpring(s);
  assert.equal(a.observations.spring.site, SPRING);
  const audit = {};
  assert.match(JSON.stringify(view(a, s, audit).commitments), /preserve more fish/);
  assert.deepEqual(audit.commitment.basis, [a.observations.spring.evidence]);
  assert.equal(view(b, s).commitments, undefined);
  assert.ok(!s.world.proposals.length);
  const raise = 'civic:raise:salt:house:r1';
  assert.ok(menuFor(a, s).has(raise));
  assert.ok(startChosen(a, s, raise, { id: 'raised' }));
  enactCivicChoice(a, s, none);
  const p = s.world.proposals.find(x => x.saltWork);
  assert.ok(p);
  at(a, s, 'green');
  at(b, s, 'green', 'leisure');
  const [id, offer] = option(a, s, 'appeal');
  assert.equal(offer.friendId, b.id);
  assert.ok(startChosen(a, s, id, { id: 'talk' }));
  const missed = structuredClone(s);
  at(missed.actors[1], missed, 'wood');
  finishAppeal(missed.actors[0], missed, none);
  assert.ok(!missed.world.proposals[0].heard.includes(b.id));
  finishAppeal(a, s, none);
  finishAppeal(a, s, none);
  assert.deepEqual(p.positions[a.id].appeals, [b.id]);
  assert.ok(!b.observations.spring && !p.positions[b.id]);
  const told = view(b, s).civicNews.find(item => item.proposalKey === p.key);
  assert.equal(told.source, 'told');
  assert.match(told.claim.benefit, /fish/);
  assert.deepEqual([...menuFor(b, s).values()].filter(o => o.proposalKey === p.key).map(o => o.position),
    ['support','oppose','undecided']);
  assert.equal(option(a, s, 'appeal'), undefined);
  const shown = publicResident(a, s.world);
  assert.ok(shown.commitments.history.some(row => row.text.includes('brine spring')));
  assert.ok(!shown.agency && !shown.action.appeal);
  const position = publicVillage(s).world.proposals[0].positions[a.id];
  assert.deepEqual(Object.keys(position), ['position','minute']);
  assert.deepEqual(p.positions[a.id].appeals, [b.id]);
  // A renewed motion can remind the witness of an earlier decision without
  // automatically resubmitting the question or carrying over its backers.
  s.world.minute += DAY;
  s.world.proposals = [];
  at(a, s, 'green');
  const recalled = view(a, s).commitments.find(row => row.earlierMotion);
  assert.match(recalled.earlierMotion, /put forward a salt boiling house/);
  assert.equal(s.world.proposals.length, 0);
});

function scheduled(s, kinds = ['well']) {
  const { world: w, actors } = s;
  const at = w.minute - w.minute % DAY + 1140;
  w.proposals = kinds.map(kind => ({
    key: kind, kind, by: actors[0].id, since: w.minute, supporters: actors.slice(0,4).map(a => a.id),
    heard: [], positions: Object.fromEntries(actors.slice(0,5).map((a, i) =>
      [a.id, { position: i === 4 ? 'oppose' : 'support', minute: w.minute }]))
  }));
  w.moot = { at, tries: 0 };
  for (const p of w.proposals) for (const a of actors.slice(0,5)) witnessProposal(a, p, s);
}
const run = (s, emit = none, externalBallots = true) => tick(s, emit, () => 0.43, undefined, { externalBallots });

test('both sides can choose a dated plan, cancel or change their vote, and an earlier stance never creates an automatic ballot', () => {
  for (const i of [0, 4]) {
    const s = fixture();
    scheduled(s);
    const a = s.actors[i], w = s.world, [id] = option(a, s, 'planAttendance');
    assert.ok(startChosen(a, s, id, { id: 'plan' }));
    enactCivicChoice(a, s, none);
    at(a, s, a.home);
    const cancelled = structuredClone(s), c = cancelled.actors[i];
    assert.ok(startChosen(c, cancelled, option(c, cancelled, 'cancelAttendance')[0], { id: 'change' }));
    enactCivicChoice(c, cancelled, none);
    assert.equal(c.agency.mootPlan.status, 'cancelled');
    assert.ok(!option(c, cancelled, 'planAttendance'));
    w.minute = w.moot.at - 35;
    assert.match(view(a, s).commitments.find(e => e.attending).attending, /19:00/);
    const attendance = () => consider(a, s, availableActions(a, s), a.action);
    assert.equal(attendance().follow.instruction.trace, 'plan');
    const old = w.proposals[0].since;
    w.proposals[0].since++;
    assert.ok(!attendance().follow);
    w.proposals[0].since = old;
    a.needs.hunger = 85;
    assert.ok(!attendance().follow);
    a.needs.hunger = 20;
    stepVillage(s, { minutes: 35, externalActions: true, allowImmigration: false });
    assert.equal(a.agency.mootPlan.status, 'kept');
    assert.ok(w.moot.attendees.includes(a.id));
    assert.equal(w.moot.ballots.length, 0);
    const votes = ballotOffers(a, s);
    assert.deepEqual(votes.map(o => o.choice), ['support','oppose','abstain']);
    assert.equal(view(a, s).commitments[0].myPosition, i === 4 ? 'oppose' : 'support');
    assert.ok(recordBallot(a, s, votes[Number(i !== 4)], { source: 'decisions', traceId: 'changed' }));
  }
});

test('missing a planned evening or losing the motion leaves an accurate record and no standing instruction', () => {
  for (const withdrawn of [false, true]) {
    const s = fixture(), w = s.world, a = s.actors[0];
    scheduled(s);
    startChosen(a, s, option(a, s, 'planAttendance')[0], { id: 'plan' });
    enactCivicChoice(a, s, none);
    if (withdrawn) w.proposals = [];
    at(a, s, a.home, 'rest');
    w.minute = w.moot.at;
    run(s);
    w.minute += 40;
    run(s);
    assert.equal(a.agency.mootPlan.status, withdrawn ? 'lapsed' : 'missed');
    assert.equal(a.agency.commitments.at(-1).phase, a.agency.mootPlan.status);
    assert.equal(w.mootHistory.at(-1).ballots.length, 0);
  }
});

function evening(kinds = ['well'], ages = [7, 9, 11, 12], attendance = 2) {
  const s = fixture(), { world: w, actors } = s;
  scheduled(s, kinds);
  const home = w.cottages[actors[0].home];
  home.children = ages.map((age, i) => ({ name: 'Pupil ' + i, born: w.minute - age * YEAR, parents: [actors[0].id] }));
  prepareChildren(s);
  w.minute = w.moot.at;
  for (const a of actors.slice(0,attendance)) at(a, s, 'hall', 'meeting');
  run(s);
  for (const a of actors.slice(0,attendance)) for (const key of kinds) {
    const offer = ballotOffers(a, s)[0];
    assert.equal(offer.proposalKey, key);
    assert.ok(recordBallot(a, s, offer, { traceId: 'original-' + a.id + key, source: 'decisions' }));
  }
  w.minute += 40;
  run(s);
  return s;
}
function morning(s, external = true) {
  const w = s.world;
  const sky = weatherAt(w.minute, s.map.seed);
  tickChildren(s, sky, none);
  collectBallots(s, external);
}
function startRound(s) {
  const w = s.world;
  assert.ok(w.ballotRound);
  assert.equal(w.moot, null);
  assert.equal(w.mootHistory?.length ?? 0, 0);
  assert.deepEqual(w.projects, []);
  for (const a of s.actors) at(a, s, a.home, 'work');
  w.minute = w.ballotRound.start;
}
function noon(s, emit = none) {
  s.world.minute = s.world.ballotRound.end;
  run(s, emit);
  assert.ok(!s.world.ballotRound);
  return s.world.mootHistory.at(-1);
}

test('the two actual children reach occupied doors, only adults answer, and the same ballot cannot be replayed or counted as attendance', () => {
  const s = evening(), { world: w } = s;
  startRound(s);
  const before = structuredClone(w.ballotRound.ballots);
  const responses = [];
  for (; w.minute < w.ballotRound.end; w.minute++) {
    morning(s);
    for (const a of s.actors) {
      const visit = collectionVisit(a, s);
      if (!visit) continue;
      const child = Object.values(w.cottages).flatMap(c => c.children ?? []).find(b => b.id === visit.child);
      assert.ok(!ballotOffers(child, s).length);
      assert.equal(child.action.kind, 'messenger');
      assert.deepEqual(child.position, a.position);
      assert.ok(!w.ballotRound.attendees.includes(a.id));
      const choices = [...menuFor(a, s).keys()];
      assert.equal(choices.length, 3);
      const action = a.action;
      const delayed = structuredClone(s);
      delayed.world.minute = visit.until;
      assert.equal(startChosen(delayed.actors.find(b => b.id === a.id), delayed, choices[0], { id: 'late' }), null);
      const result = startChosen(a, s, choices[0], { id: 'new-' + a.id });
      assert.equal(result.ballot.via, 'messenger');
      assert.equal(a.action, action);
      assert.equal(startChosen(a, s, choices[0], { id: 'again' }), null);
      responses.push(a.id);
    }
  }
  assert.equal(w.ballotRound.messengers.length, 2);
  assert.ok(!w.ballotRound.messengers.some(child => child.id === 'child-1'));
  assert.ok(responses.length >= 2);
  assert.equal(publicVillage(s).world.ballotRound, undefined);
  const { round } = affairs(s);
  assert.equal(round.attended, 2);
  assert.equal(round.collected, responses.length);
  assert.equal(round.messengers.length, 2);
  assert.ok(!round.visits && !round.electorate);
  const copy = JSON.parse(JSON.stringify(s)), result = noon(s);
  assert.equal(result.items[0].status, 'agreed');
  assert.deepEqual(result.attendees, s.actors.slice(0,2).map(a => a.id));
  assert.deepEqual(result.ballots.slice(0,2), before);
  assert.equal(result.collected, responses.length);
  assert.equal(result.items[0].participants, responses.length + 2);
  assert.deepEqual(JSON.parse(JSON.stringify(noon(copy))), JSON.parse(JSON.stringify(result)));
  assert.equal(w.projects.length, 1);
  run(s);
  assert.equal(w.projects.length, 1);
  assert.equal(w.mootHistory.length, 1);
  assert.ok(!affairs(s).round);
  assert.ok(!JSON.stringify(affairs(s).mootHistory).includes('traceId'));
});

test('a resting adult can answer after waking, and messengers go back to their own day after their last stop', () => {
  const s = evening(), w = s.world;
  startRound(s);
  for (const a of s.actors) at(a, s, a.home, 'rest');
  for (let i = 0; i < 15; i++, w.minute++) morning(s, false);
  assert.equal(w.ballotRound.messengers.length, 0);
  const voter = s.actors[2];
  at(voter, s, voter.home, 'work');
  for (; w.minute < w.ballotRound.end - 1; w.minute++) morning(s, false);
  assert.deepEqual(Object.keys(w.ballotRound.visits), [voter.id]);
  assert.equal(w.ballotRound.ballots.length, 3);
  assert.ok(!Object.values(w.cottages).some(c => c.children?.some(b => b.action.kind === 'messenger')));
});

test('a later motion under the same key cannot inherit last night’s ballots', () => {
  const s = evening(), w = s.world;
  startRound(s);
  w.proposals[0].since = w.minute;
  for (; w.minute < w.ballotRound.end; w.minute++) morning(s, false);
  assert.equal(w.ballotRound.messengers.length, 0);
  const result = noon(s);
  assert.equal(result.items[0].reason, 'motion withdrawn');
  assert.equal(w.projects.length, 0);
  assert.ok(!w.moot);
  assert.equal(w.proposals.length, 1);
});

test('a lodger’s cottage still needs a quorum and a complete roll, and a majority can veto it by messenger', () => {
  for (const outcome of ['agreed', 'rejected', 'incomplete']) {
    const s = fixture(), w = s.world;
    welcomeResidents(s, s.actors.length + 1);
    const [first, second] = s.actors, lodger = s.actors.at(-1);
    w.cottages[first.home].children = [{ name: 'Pupil', born: w.minute - 9 * YEAR, parents: [first.id] }];
    prepareChildren(s);
    w.minute = 10 * DAY + 1020;
    run(s);
    assert.equal(w.proposals[0].key, 'cottage:' + lodger.id);
    w.minute = w.moot.at;
    for (const a of [first, second]) at(a, s, 'hall', 'meeting');
    run(s);
    const vote = (a, choice) => recordBallot(a, s, ballotOffers(a, s).find(b => b.choice === choice), { source: 'test' });
    assert.ok(vote(first, 'oppose'));
    if (outcome !== 'incomplete') assert.ok(vote(second, 'oppose'));
    w.minute += 100;
    run(s);
    startRound(s);
    for (const a of [first, second]) at(a, s, a.home, 'rest');
    let answers = 0;
    for (; w.minute < w.ballotRound.end && answers < 2; w.minute++) {
      morning(s);
      for (const a of s.actors) if (answers < 2 && collectionVisit(a, s)) {
        assert.ok(vote(a, outcome === 'rejected' && !answers ? 'oppose' : 'abstain'));
        answers++;
      }
    }
    assert.equal(answers, 2);
    const [item] = noon(s).items;
    assert.equal(item.presumed, true);
    assert.equal(item.participants, 4);
    if (outcome === 'incomplete') assert.equal(item.reason, 'ballots outstanding');
    else assert.equal(item.status, outcome);
    assert.equal(w.projects.length, Number(outcome === 'agreed'));
  }
});

test('children keep school, health, family and delivery priorities, and newcomers cannot join an old electorate', () => {
  const s = evening(['well'], [10,11]), w = s.world, home = w.cottages[s.actors[0].home];
  startRound(s);
  const [first, second] = home.children;
  const sky = { rain: 0, snow: 0 };
  const send = (lesson, workshop) => dispatchMessengers(s, sky, lesson, workshop, none);
  assert.ok(!send({ teacher: 'agnes' }));
  home.hungry = true;
  assert.equal(send().size, 0);
  delete home.hungry;
  first.illness = { since: w.minute };
  const before = second.action;
  second.action = { kind: 'carrying' };
  assert.equal(send().size, 0);
  second.action = before;
  assert.equal(send(null, { child: second }).size, 0);
  assert.equal(w.ballotRound.messengers.length, 0);
  delete first.illness;
  for (const a of s.actors.slice(2)) a.arrived = w.minute;
  for (; w.minute < w.ballotRound.end; w.minute++) morning(s, false);
  assert.deepEqual(w.ballotRound.visits, {});
  assert.equal(noon(s).items[0].reason, 'too few attended');
});

test('a disabled pilot keeps ordinary evening results and a rollback closes any outstanding round once', () => {
  const s = evening();
  s.world.personalAgency = 'recall';
  run(s);
  assert.ok(!s.world.ballotRound);
  assert.equal(s.world.mootHistory.at(-1).items[0].reason, 'too few attended');
  run(s);
  assert.equal(s.world.mootHistory.length, 1);
  const saved = fixture();
  scheduled(saved);
  saved.world.personalAgency = 'recall';
  assert.equal(option(saved.actors[0], saved, 'planAttendance'), undefined);
});

test('a morning without messengers keeps the original retry, and a quorate or empty sitting never calls a round', () => {
  for (const s of [evening(['well'], []), evening(['well'], [6]), evening([], [10,12]), evening(['well'], [10,12], 4)]) {
    assert.ok(!s.world.ballotRound);
    assert.equal(s.world.mootHistory.length, 1);
  }
  const s = evening(), w = s.world;
  startRound(s);
  for (; w.minute < w.ballotRound.end; w.minute++) {
    tickChildren(s, { rain: 1, snow: 0 }, none);
    collectBallots(s, false);
  }
  const result = noon(s);
  assert.deepEqual(result.messengers, []);
  assert.equal(result.items[0].reason, 'too few attended');
  assert.equal(w.moot.tries, 1);
  assert.equal(w.moot.at, 11 * DAY + 1140);
});

test('morning quorum and majorities are per motion, by actual answers, including opposition and abstention', () => {
  const s = evening(['well','allowance']), w = s.world;
  startRound(s);
  let returned = 0;
  for (; w.minute < w.ballotRound.end; w.minute++) {
    morning(s);
    for (const a of s.actors) if (collectionVisit(a, s) && !w.ballotRound.ballots.some(b => b.actorId === a.id)) {
      const [support, oppose, abstain] = ballotOffers(a, s);
      if (returned < 2) assert.ok(recordBallot(a, s, returned ? abstain : oppose, { traceId: a.id }));
      returned++;
    }
  }
  const result = noon(s);
  assert.equal(result.items[0].reason, 'no majority');
  assert.equal(result.items[0].abstain, 1);
  assert.equal(result.items[0].oppose, 1);
  assert.equal(result.items[1].reason, 'too few attended');
  assert.equal(result.items[1].participants, 2);
  assert.equal(w.projects.length, 0);
});
