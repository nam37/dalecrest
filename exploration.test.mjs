import assert from 'node:assert/strict';
import test from 'node:test';
import { availableActions, createVillage, locationsOf, startChosen, stepVillage } from './sim.mjs';
import { actionBody } from './decisions.mjs';
import { recentExploration, springRecord } from './admin-salt.mjs';
import { shapeActionMenu } from './engine/action-menu.mjs';
import { meet } from './engine/encounters.mjs';
import { explorationWalk } from './engine/exploration.mjs';
import { FELL, SEAM, SPRING } from './engine/fell-paths.mjs';
import { book, fresh } from './engine/happenings.mjs';
import { introduce, recordChoice } from './engine/interests.mjs';
import { finishPastime, likes, pastimeProfile } from './engine/pastimes.mjs';
import { place } from './engine/roads.mjs';
import { finishSalt, noticeBrine, saltMotions } from './engine/salt.mjs';
import { defaultSaltPlan, validateSaltPlan } from './engine/salt-plan.mjs';
import { weatherAt } from './engine/seasons.mjs';
import { choiceExplanation, doing, residentCaption } from './public/card.js';
import { publicResident } from './village-feed.mjs';

const DAY = 1440, initial = createVillage(26111, { happenings: true, interests: true });
const walker = s => s.actors.find(a => a.id === 'robin');
const walkId = 'pastime:explore:' + FELL;
const quiet = () => {};

function fixture(plan = {}, day = 10) {
  const s = structuredClone(initial), w = s.world;
  w.minute = day * DAY + 600;
  w.saltPlan = validateSaltPlan({ ...defaultSaltPlan(), enabled: true, springChance: 100, ...plan }, w);
  w.saltRevision = 1;
  w.supplies.bread = 28;
  stepVillage(s, { minutes: 0 });
  for (const a of s.actors) {
    Object.assign(a.needs, { cold: 5, hunger: 12, fatigue: 10, loneliness: 8 });
    a.action = { kind: 'waiting', target: a.home, remaining: 0, phase: 'waiting', since: w.minute };
    const [x, y] = place(s.map, a.home).at;
    a.position = { x, y };
    a.lastWorkDay = day;
  }
  return s;
}

// Let the ordinary neglected-interest rule make room on a full menu.
function offered(s) {
  const a = walker(s), diagnostics = {};
  let all = availableActions(a, s, diagnostics);
  for (let i = 0; i < 3 && !diagnostics.pastimes.shown.includes('explore'); i++) {
    recordChoice(a, { ...diagnostics.pastimes, minute: s.world.minute - 10 + i }, null);
    all = availableActions(a, s, diagnostics);
  }
  const { menu } = shapeActionMenu(a, s, all, diagnostics.ownTrade);
  const id = [...menu.keys()].find(k => k.startsWith('pastime:explore:'));
  assert.ok(id);
  return { id, menu, diagnostics, action: menu.get(id) };
}

function depart(s) {
  const { id, diagnostics } = offered(s);
  const start = startChosen(walker(s), s, id, { id: 'choice1', pastimes: diagnostics.pastimes });
  assert.ok(start);
  return start.action;
}

const tick = (s, minutes = 1) => stepVillage(s, { minutes, externalActions: true, allowImmigration: false });
function arrive(s) {
  const action = depart(s);
  for (let i = 0; i < 150 && action.phase === 'travelling'; i++) tick(s);
  assert.equal(action.arrived, s.world.minute);
  assert.equal(action.remaining, 39);
}
function motions(s, a) {
  const keys = [];
  saltMotions(a, s, (type, score, key) => keys.push(key));
  return keys;
}

test('curiosity leaves four starting interests intact and the choice gives no hint of brine', () => {
  const s = fixture(), a = walker(s), w = s.world;
  assert.deepEqual(likes(a), ['pipe', 'swim', 'sing', 'butts']);
  const before = JSON.stringify(a), seed = w.seed;
  const first = {};
  availableActions(a, s, first);
  assert.ok(first.pastimes.eligible.includes('explore'));
  assert.ok(!first.pastimes.shown.includes('explore'));
  assert.equal(JSON.stringify(a), before);
  const { id, menu, diagnostics, action } = offered(s);
  assert.equal(id, walkId);
  assert.equal(action.saltTask, 'scout');
  assert.equal(diagnostics.pastimes.exploration, FELL);
  assert.equal([...menu.values()].filter(o => o.kind === 'pastime').length, 2);
  assert.deepEqual(availableActions(a, s).get(id), action);
  assert.equal(w.seed, seed);
  assert.equal(a.interestHistory.decisions.length, 3);
  const body = JSON.parse(actionBody(a, w, menu, locationsOf(s.map, s.actors), weatherAt(w.minute, s.map.seed).text));
  const option = body.questions[0].choices.find(o => o.value === id);
  assert.match(option.description, /Lower fell.*usual rounds.*40 village minutes/);
  assert.doesNotMatch(option.description, /spring|salt|brine|scout|crust/i);
  assert.equal(place(s.map, SPRING), undefined);
  assert.equal(w.salt.tried.scout, 0);
  assert.equal(publicResident(a, w).interests, undefined);
});

test('a hunt, ramble, own walk or named story can spark curiosity and fade', () => {
  const s = fixture(), a = s.actors[0], now = s.world.minute, day = Math.floor(now / DAY);
  const walk = () => explorationWalk(a, s, { rain: 0, snow: 0 });
  assert.equal(walk(), undefined);
  a.outings = { hunt: day - 2 };
  assert.match(walk().reason, /game trails/);
  a.outings.hunt--;
  assert.equal(walk(), undefined);
  a.interestHistory = { decisions: [], sessions: [{ key: 'ramble', minute: now - DAY }], introductions: {} };
  assert.match(walk().reason, /farther/);
  a.interestHistory.sessions[0].key = 'explore';
  assert.match(walk().reason, /else/);
  a.interestHistory.sessions[0].minute = now - 7 * DAY;
  assert.equal(walk(), undefined);
  introduce(a, 'explore', now - 5, 'Robin told me about the riverbank.');
  assert.match(walk().reason, /Robin/);
  a.interestHistory.introductions.explore.minute = now - 7 * DAY;
  assert.equal(walk(), undefined);
});

test('a walker prefers unvisited ground and can revisit the oldest place after the interest fades', () => {
  const s = fixture(), a = walker(s), w = s.world;
  const visits = (a.observations ??= {}).explored = {
    [FELL]: { minute: w.minute - DAY * 9, visits: 1 },
    wood: { minute: w.minute - DAY * 8, visits: 1 },
  };
  assert.equal(explorationWalk(a, s, {}).target, 'fishing-bank');
  visits['fishing-bank'] = { minute: w.minute - DAY * 7, visits: 1 };
  const before = structuredClone(visits);
  const suggested = explorationWalk(a, s, {});
  assert.equal(suggested.target, FELL);
  assert.match(suggested.reason, /go back/);
  assert.deepEqual(visits, before);
  assert.equal(publicResident(a, w).interests, undefined);
  arrive(s);
  const events = tick(s, 39);
  assert.equal(events.find(e => e.outcome?.exploration).outcome.exploration.returning, true);
  assert.equal(visits[FELL].visits, 2);
  assert.equal(a.interestHistory.sessions.length, 1);
  assert.equal(Object.keys(visits).length, 3);
});

test('needs, obligations, weather, darkness and the feature switches can rule out an outing', () => {
  for (const block of [
    (a, w) => { w.explorationEnabled = false; }, (a, w) => { w.interests = false; },
    (a, w) => { w.happenings = false; }, a => { a.needs.cold = 45; },
    a => { a.needs.hunger = 50; }, a => { a.needs.fatigue = 65; },
    (a, w) => { a.helpBook = { task: { helperId: a.id, status: 'accepted', due: w.minute + 60 } }; },
    a => { a.lastWorkDay = -1; }, a => { a.pastimes = { day: 10, sat: 2 }; },
  ]) {
    const s = fixture(), a = walker(s), d = {};
    block(a, s.world);
    availableActions(a, s, d);
    assert.ok(!d.pastimes?.eligible.includes('explore'), String(block));
  }
  const s = fixture(), a = walker(s);
  for (const sky of [{ rain: 0.8 }, { snow: 0.6 }]) assert.equal(explorationWalk(a, s, sky), undefined);
  for (const flag of ['child', 'illness']) assert.equal(explorationWalk({ ...a, [flag]: true }, s, {}), undefined);
  s.world.minute = 10 * DAY + 22 * 60;
  assert.equal(explorationWalk(a, s, {}), undefined);
  assert.equal(explorationWalk({ ...a, home: 'missing' }, fixture(), {}), undefined);
});

test('a saved walk must actually reach the fell, finish and produce one attributable discovery', () => {
  let s = fixture();
  const action = depart(s);
  assert.equal(action.phase, 'travelling');
  const shown = publicResident(walker(s), s.world);
  assert.equal(doing(shown, { [FELL]: { name: 'Lower fell' } }), 'Walking to the lower fell');
  assert.match(choiceExplanation(shown.action), /restless by nature/);
  assert.equal(residentCaption(shown).why, choiceExplanation(shown.action));
  assert.equal(shown.action.saltTask, undefined);
  assert.equal(shown.action.describe, undefined);
  assert.equal(action.saltTask, 'scout');
  assert.ok(!availableActions(s.actors[0], s).has('salt:scout:1'));
  tick(s, 5);
  assert.equal(walker(s).interestHistory.sessions.length, 0);
  s = JSON.parse(JSON.stringify(s));
  for (let i = 0; i < 150 && !walker(s).action.arrived; i++) tick(s);
  assert.equal(doing(walker(s)), 'Exploring the Lower fell');
  tick(s, 38);
  assert.equal(s.world.salt.tried.scout, 0);
  assert.equal(walker(s).interestHistory.sessions.length, 0);
  s = JSON.parse(JSON.stringify(s));
  const a = walker(s), w = s.world, lastAction = a.action;
  const events = tick(s);
  const find = events.filter(e => e.outcome?.salt?.found);
  assert.equal(find.length, 1);
  assert.equal(find[0].outcome.salt.method, 'exploration');
  assert.equal(find[0].outcome.actionTraceId, 'choice1');
  assert.ok(find[0].salience >= 3);
  assert.equal(events.find(e => e.outcome?.exploration).outcome.exploration.found, true);
  assert.deepEqual(w.salt.spring, { minute: w.minute, by: a.name, id: a.id, method: 'exploration' });
  assert.deepEqual(w.salt.springSearches, { exploration: 1 });
  assert.ok(place(s.map, SPRING));
  assert.ok(!place(s.map, SEAM));
  assert.equal(a.observations.spring.site, SPRING);
  assert.equal(a.observations.explored[FELL].visits, 1);
  assert.ok(a.memories.some(m => m.source === 'witnessed' && m.text.includes('brine')));
  assert.deepEqual(motions(s, a), ['salt:house']);
  assert.deepEqual(motions(s, s.actors[0]), []);
  assert.deepEqual(w.salt.built, {});
  assert.equal(w.supplies.salt, 0);
  assert.equal(a.wellbeingChange.stamina, -4);
  assert.equal(a.wellbeingChange.morale, 3);
  assert.equal(a.interestHistory.sessions.length, 1);
  assert.equal(a.interestHistory.sessions[0].compared, true);
  const profile = publicResident(a, w);
  assert.equal(profile.observations, undefined);
  assert.equal(profile.interests[0].name, 'Exploration');
  assert.match(profile.interests[0].detail, /Last explored the lower fell/);
  a.action = lastAction;
  finishPastime(a, s, assert.fail);
  finishSalt(a, s, assert.fail);
  assert.equal(a.interestHistory.sessions.length, 1);
  assert.equal(w.salt.tried.scout, 1);
});

test('turning back, changing destination or spending too little time there earns no credit', () => {
  const travelling = fixture();
  depart(travelling);
  tick(travelling, 3);
  const a = walker(travelling);
  a.action.remaining = 0;
  tick(travelling);
  assert.equal(a.interestHistory.sessions.length, 0);
  assert.ok(!a.observations?.explored);
  assert.ok(availableActions(travelling.actors[0], travelling).has('salt:scout:1'));
  const s = fixture();
  arrive(s);
  const b = walker(s);
  b.action.remaining = 0;
  finishPastime(b, s, assert.fail);
  b.action.arrived -= 39;
  b.position.x += 1;
  finishPastime(b, s, assert.fail);
  assert.equal(b.interestHistory.sessions.length, 0);
  assert.ok(!b.observations?.explored);
  assert.equal(s.world.salt.tried.scout, 0);
});

test('a miss is a real outing, shares the daily limit, and leaves the spring hidden', () => {
  const s = fixture({ springChance: 0 }), w = s.world, a = walker(s);
  arrive(s);
  const events = tick(s, 39);
  const e = events.find(e => e.outcome?.exploration);
  assert.deepEqual(e.outcome.exploration, { target: FELL, returning: false, found: false });
  assert.equal(e.outcome.actionTraceId, 'choice1');
  assert.doesNotMatch(e.text, /salt|brine/i);
  assert.equal(a.wellbeingChange.morale, 3);
  assert.equal(a.interestHistory.sessions.length, 1);
  assert.equal(a.saltSearch.count, 1);
  assert.ok(!a.observations?.spring && !place(s.map, SPRING));
  assert.equal(explorationWalk(a, s, {}), undefined);
  assert.ok(!availableActions(a, s).has('salt:scout:1'));
  w.saltPlan.springChance = 100;
  a.action = { kind: 'work', target: FELL };
  noticeBrine(a, s, assert.fail);
  a.action = { kind: 'salt', target: FELL, saltTask: 'scout', saltRevision: 1, phase: 'working', remaining: 0 };
  finishSalt(a, s, assert.fail);
  assert.equal(w.salt.tried.scout, 1);
  w.minute += DAY;
  assert.notEqual(explorationWalk(a, s, {}).target, FELL);
  a.action = { kind: 'work', target: FELL };
  noticeBrine(a, s, quiet);
  assert.equal(w.salt.spring.method, 'foraging');
  assert.deepEqual(w.salt.springSearches, { exploration: 1, foraging: 1 });
  assert.deepEqual(pastimeProfile(a.interestHistory, w.minute + 6 * DAY), []);
});

test('the route remains available without a search when Saltworks or scouting is closed or guards fail', () => {
  for (const plan of [{ enabled: false }, { scout: false }, { scoutMinutes: 41 }, { minFood: 10 }, { end: 11 }]) {
    const s = fixture(plan);
    const { id, action } = offered(s);
    assert.equal(id, walkId);
    assert.equal(action.saltTask, undefined, JSON.stringify(plan));
    arrive(s);
    const events = tick(s, 39);
    assert.equal(events.find(e => e.outcome?.exploration).outcome.exploration.found, undefined);
    assert.equal(walker(s).interestHistory.sessions.length, 1);
    assert.ok(!s.world.salt?.tried.scout);
  }
  const s = fixture({ crew: 1 });
  s.actors[0].action = { kind: 'salt', saltTask: 'boil', remaining: 12 };
  assert.equal(offered(s).action.saltTask, undefined);
  const t = fixture();
  walker(t).saltSearch = { day: 10, count: 1 };
  assert.equal(offered(t).action.saltTask, undefined);
});

test('a published revision, food shortage or closure during the walk invalidates only the search', () => {
  const ready = fixture();
  arrive(ready);
  tick(ready, 38);
  for (const change of [
    w => w.saltRevision++, w => { w.saltPlan.enabled = false; }, w => { w.saltPlan.scout = false; },
    w => { w.supplies.bread = w.supplies.preserved = 0; }
  ]) {
    const s = structuredClone(ready);
    change(s.world);
    tick(s);
    assert.equal(s.world.salt.tried.scout, 0);
    assert.ok(walker(s).observations.explored[FELL]);
  }
});

test('two walkers at the fell in one minute produce a single discovery and one witness', () => {
  const s = fixture(), a = walker(s), b = s.actors[0];
  arrive(s);
  tick(s, 38);
  // Replay a save with overlapping reservations. Normal menus already exclude the second.
  b.position = { ...a.position };
  b.action = { ...a.action, decisionTraceId: 'choice2' };
  const events = tick(s);
  assert.equal(events.filter(e => e.outcome?.exploration).length, 2);
  assert.equal(events.filter(e => e.outcome?.salt?.found).length, 1);
  assert.equal(s.world.salt.tried.scout, 1);
  assert.equal(s.map.places.filter(p => p.id === SPRING).length, 1);
  assert.equal([a, b].filter(p => p.observations?.spring).length, 1);
  assert.equal(s.world.salt.spring.id, b.id);
});

test('hearing about the expedition can spark a walk but does not make the listener a witness', () => {
  const s = fixture(), w = s.world, a = walker(s), b = s.actors[0];
  arrive(s);
  tick(s, 39);
  assert.ok(!b.interestHistory?.introductions?.explore);
  assert.ok(!fresh(w, a, b).some(story => story.walk));
  w.minute += 121;
  assert.ok(fresh(w, a, b).some(story => story.walk === FELL));
  book(w).seed = 7919; // A conversation in which Robin shares his account.
  meet(a, b, s, { where: 'on the green', site: 'green' }, quiet);
  const memory = b.memories.at(-1);
  assert.equal(memory.source, 'told');
  assert.equal(memory.toldBy, a.id);
  assert.match(memory.text, /brine spring/);
  assert.match(explorationWalk(b, s, {}).reason, /Robin Marsh told me/);
  assert.ok(!b.observations?.spring);
  assert.equal(b.interestHistory.sessions.length, 0);
  assert.deepEqual(motions(s, b), []);
  assert.ok(!fresh(w, a, b).some(story => story.walk));
});

test('river and wood visits earn interest without a salt check and a cold walk can disappoint', () => {
  for (const [day, target, morale] of [[0, 'fishing-bank', 3], [30, 'wood', -2]]) {
    const s = fixture({}, day), a = walker(s);
    arrive(s);
    assert.equal(a.action.target, target);
    tick(s, 38);
    if (morale < 0) a.needs.cold = 65;
    tick(s);
    assert.equal(a.wellbeingChange.stamina, -2);
    assert.equal(a.wellbeingChange.morale, morale);
    assert.equal(s.world.salt.tried.scout, 0);
    assert.equal(a.observations.explored[target].visits, 1);
    assert.equal(a.interestHistory.sessions[0].site, target);
  }
});

test('Saltworks records distinguish a walk, a scouting trip, foraging and earlier unclassified searches', () => {
  assert.deepEqual(springRecord(), { spring: 'Undiscovered', springSearches: 'None yet' });
  const legacy = { spring: { by: 'Agnes Reed', minute: 15000 }, tried: { scout: 2 } };
  assert.match(springRecord(legacy).springSearches, /Earlier searches 2/);
  assert.doesNotMatch(springRecord(legacy).spring, /Exploring|Scouting|Picking/);
  const s = fixture();
  arrive(s);
  assert.deepEqual(recentExploration(s), { eligible: 4, shown: 1, chosen: 1, walks: 0, fell: 0, people: [] });
  tick(s, 39);
  const record = springRecord(s.world.salt);
  assert.match(record.spring, /Robin Marsh.*Exploring/);
  assert.match(record.springSearches, /1 total.*Exploring 1.*Scouting 0.*Picking bilberries 0/);
  assert.deepEqual(recentExploration(s).people, [{ name: 'Robin Marsh', days: 1, last: 'Lower fell' }]);
  assert.equal(recentExploration(s).fell, 1);
  s.world.minute += 7 * DAY;
  assert.deepEqual(recentExploration(s), { eligible: 0, shown: 0, chosen: 0, walks: 0, fell: 0, people: [] });
});
