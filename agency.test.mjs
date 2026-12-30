import test from 'node:test';
import assert from 'node:assert/strict';
import { availableActions, createVillage, locationsOf, startChosen, stepVillage } from './sim.mjs';
import { shapeActionMenu } from './engine/action-menu.mjs';
import { agencyLevel, configureAgency } from './engine/agency-mode.mjs';
import { recordChoice } from './engine/interests.mjs';
import { remember, memoryKey } from './engine/memory.mjs';
import { place } from './engine/roads.mjs';
import { weatherAt } from './engine/seasons.mjs';
import { activePursuit, choosePursuit, notePlace, offerPursuit, pursuitKey } from './engine/pursuits.mjs';
import { finishPastime } from './engine/pastimes.mjs';
import { finishWalkStory, walkStoryChoices } from './engine/walk-stories.mjs';
import { defaultSaltPlan, validateSaltPlan } from './engine/salt-plan.mjs';
import { FELL } from './engine/fell-paths.mjs';
import { actionBody, recalledFor } from './decisions.mjs';
import { publicResident, publicVillage } from './village-feed.mjs';
import { doing, residentCaption } from './public/card.js';
import { outlookDay, personalRecall } from './engine/personal-recall.mjs';
import { inspectOven } from './engine/observations.mjs';
import { noticeForRequests, reviewUpdate } from './engine/request-review.mjs';
import { conversationChoices, finishConversation } from './engine/exchanges.mjs';
import { personalActivity, recordHunger, supplyDecision } from './engine/own-time.mjs';
import { consider, keep } from './engine/standing.mjs';
import { villageWelfare } from './admin-welfare.mjs';

const DAY = 1440;
const seed = createVillage(26111, { happenings: true, interests: true, personalAgency: true });
const actor = (s, id = 'robin') => s.actors.find(a => a.id === id);
const tick = (s, minutes = 1) => stepVillage(s, { minutes, externalActions: true, allowImmigration: false });
const noop = () => {};
function at(a, s, id) {
  const [x, y] = place(s.map, id).at;
  a.position = { x, y };
  a.action = { kind: 'waiting', phase: 'waiting', since: s.world.minute, target: id, remaining: 0 };
}
function fixture() {
  const s = structuredClone(seed), w = s.world;
  w.minute = DAY * 10 + 600;
  w.saltPlan = validateSaltPlan({ ...defaultSaltPlan(), enabled: true, springChance: 0 }, w);
  w.saltRevision = 1;
  w.supplies.bread = 32;
  tick(s, 0);
  for (const a of s.actors) {
    at(a, s, a.home);
    Object.assign(a.needs, { hunger: 10, cold: 0, fatigue: 15, loneliness: 10 });
    a.lastWorkDay = 9;
    a.instructions = {};
  }
  return s;
}
function offered(a, state) {
  const diagnostics = {}, feasible = availableActions(a, state, diagnostics);
  const shaped = shapeActionMenu(a, state, feasible, diagnostics.ownTrade);
  return { ...shaped, diagnostics, walk: [...shaped.menu.keys()].find(k => k.startsWith('pastime:explore:')) };
}
function firstWalk(s) {
  const a = actor(s);
  let offer = offered(a, s);
  for (let i = 0; i < 4 && !offer.walk; i++) {
    recordChoice(a, { ...offer.diagnostics.pastimes, minute: s.world.minute - 5 + i }, null);
    offer = offered(a, s);
  }
  assert.ok(offer.walk);
  assert.ok(startChosen(a, s, offer.walk, { id: '10' }));
  const events = [];
  for (let i = 0; i < 200 && a.action.remaining > 0; i++) events.push(...tick(s));
  assert.equal(events.filter(e => e.outcome?.exploration).length, 1);
  return a.action.target;
}
function anotherMorning(s) {
  const w = s.world, a = actor(s);
  do { w.minute = (Math.floor(w.minute / DAY) + 1) * DAY + 600; }
  while (Array.from({ length: 3 }, (_, i) => weatherAt(w.minute + 60 * i, s.map.seed)).some(x => x.rain || x.snow));
  at(a, s, a.home);
  Object.assign(a.needs, { hunger: 12, cold: 5, fatigue: 15, loneliness: 15 });
  return a;
}

test('switches preserve ordinary choices, and a new save has no invented pursuit', () => {
  const s = fixture(), a = actor(s), w = s.world;
  assert.equal(offerPursuit(a, w), undefined);
  const original = structuredClone(a);
  const { audit } = offered(a, s);
  assert.equal(audit.ownTime.offered, true);
  assert.deepEqual(a, original);
  for (const [mode, level] of [['routines', 1], ['recall', 2], ['1', 3], ['0', 0]]) {
    configureAgency(w, mode);
    assert.equal(agencyLevel(w), level);
    assert.equal(offerPursuit(a, w), undefined);
  }
  assert.equal(agencyLevel({ ...w, personalAgency: 'full', happenings: false }), 0);
  assert.equal(agencyLevel({ ...w, personalAgency: 'full', interests: false }), 0);
  assert.equal(agencyLevel(createVillage(26111, { happenings: true, interests: true }).world), 0);
});

test('one witnessed walk can survive an interruption, another day, forgetting, a save and a fresh return choice', () => {
  let s = fixture(), a = actor(s), w = s.world;
  const goals = structuredClone(a.goalBook), neighbour = actor(s, 'mabel');
  const target = firstWalk(s), offer = offerPursuit(a, w);
  assert.equal(target, FELL);
  assert.equal(offerPursuit(neighbour, w), undefined);
  assert.equal(choosePursuit(neighbour, w, offer, 'follow-' + target, 1), undefined);
  assert.equal(choosePursuit(a, w, offer, 'keep', 1), undefined);
  const purpose = 'I want to think about my sister up there.';
  const started = choosePursuit(a, w, offer, 'follow-' + target, 1, purpose);
  assert.equal(started.action, 'start');
  assert.equal(choosePursuit(a, w, offer, 'follow-' + target, 1), undefined);
  const { origin } = a.agency.pursuit;
  assert.ok(a.memories.some(m => memoryKey(a, m) === origin.key));
  assert.deepEqual(a.goalBook, goals);
  a = anotherMorning(s);
  const outing = offered(a, s);
  assert.ok(outing.menu.get(outing.walk)?.pursuitKey);
  assert.equal(outing.menu.get(outing.walk).target, target);
  assert.equal(startChosen(a, s, outing.walk, { id: '11' }).action.pastime, 'explore');
  const before = w.salt.tried.scout;
  const home = w.cottages[a.home];
  home.children = [{ id: 'testchild', name: 'Pip', born: w.minute - 5 * 365 * DAY }];
  home.hungry = 1;
  home.larder = 0;
  const morale = a.morale;
  const events = tick(s);
  assert.ok(events.some(e => e.outcome?.interruptedWalk));
  assert.equal(a.action.kind, 'waiting');
  assert.ok(a.morale < morale);
  assert.equal(a.agency.pursuit.visits, 0);
  assert.match(a.agency.pursuit.wait, /children/);
  const delayed = offerPursuit(a, w).current;
  assert.equal(delayed.purpose, purpose);
  assert.equal(delayed.origin.key, origin.key);
  assert.match(delayed.interrupted.text, /children/);
  assert.equal(w.salt.tried.scout, before);
  assert.equal(offered(a, s).walk, undefined);
  assert.ok([...availableActions(a, s).values()].some(o => o.job === 'fetchBread' || o.householdBreakfast));
  home.hungry = 0;
  home.larder = 4;
  for (let i = 0; i < 70; i++) remember(a, w.minute, 'Later event ' + i, [a.id], 'life');
  assert.ok(!a.memories.some(m => memoryKey(a, m) === origin.key));
  delete a.agency.moments;
  s = JSON.parse(JSON.stringify(s));
  a = anotherMorning(s);
  w = s.world;
  const { walk, menu, audit, context } = offered(a, s);
  assert.ok(walk);
  const body = actionBody(a, w, menu, locationsOf(s.map, s.actors), 'Clear', context, audit);
  const data = JSON.parse(body).input[0].content[0].data;
  assert.equal(data.personalPlan.intention, purpose);
  assert.equal(data.personalPlan.experience, origin.text);
  assert.deepEqual(audit.pursuit.basis, [origin.key, delayed.interrupted.key]);
  assert.equal(menu.get(walk).target, target);
  assert.doesNotMatch(menu.get(walk).describe, /salt|spring|brine/i);
  assert.ok(startChosen(a, s, walk, { id: '12' }));
  const shown = publicResident(a, w);
  assert.match(shown.action.walkEvidence, /“I want/);
  const hidden = publicResident(a, { ...w, personalAgency: false });
  assert.equal(hidden.action.walkEvidence, undefined);
  assert.equal(hidden.pursuit, undefined);
  assert.match(shown.action.walkEvidence, /children/);
  assert.equal(shown.pursuit.status, 'active');
  assert.equal(shown.agency, undefined);
  assert.equal(shown.action.pursuitKey, undefined);
  assert.doesNotMatch(JSON.stringify(shown), /my sister|pursuitTopic|saltTask/);
  assert.equal(publicVillage(s).world.personalAgency, undefined);
  const returning = [];
  for (let i = 0; i < 200 && a.action.remaining; i++) returning.push(...tick(s));
  const result = returning.filter(e => e.outcome?.exploration);
  assert.equal(result.length, 1);
  assert.equal(result[0].outcome.exploration.pursuit, pursuitKey(a, a.agency.pursuit));
  assert.equal(a.agency.pursuit.visits, 1);
  assert.equal(a.agency.pursuit.wait, undefined);
  assert.equal(a.agency.pursuit.delay, undefined);
  assert.equal(w.salt.tried.scout, before + 1);
  const saved = structuredClone(a);
  finishPastime(a, s, () => assert.fail('completed twice'));
  assert.deepEqual(a, saved);
  assert.equal(w.salt.tried.scout, before + 1);
  assert.equal(choosePursuit(a, w, offerPursuit(a, w), 'finish', 2).status, 'finished');
  assert.equal(activePursuit(a, w), undefined);
  const last = a.agency.pursuit.last;
  for (let day = 1; day <= 8; day++) {
    w.minute += DAY;
    experience(a, s, 'wood');
  }
  const { history } = publicResident(a, w).pursuit;
  assert.ok(history.some(e => e.text === last.text && e.minute === last.minute));
  assert.ok(history.some(e => e.text === origin.text && e.minute === origin.minute));
  assert.ok(history.every((e, i) => !i || e.minute <= history[i-1].minute));
  assert.doesNotMatch(JSON.stringify(history), /my sister|witnessId|walk-/);
});

function experience(a, s, site, kind = 'explore') {
  at(a, s, site);
  a.action = { kind: 'pastime', pastime: kind, target: site, phase: 'working', remaining: 0 };
  remember(a, s.world.minute, a.name + ' followed a path near ' + place(s.map, site).name + '.', [a.id], 'social', { happening: 'pastime' });
  notePlace(a, s.world, site);
  at(a, s, a.home);
}
test('a same-minute work record or an unrelated remark cannot turn into a sighting', () => {
  const s = fixture(), a = actor(s), w = s.world;
  a.action = { kind: 'pastime', pastime: 'ramble', target: 'wood', phase: 'working' };
  remember(a, w.minute, 'Robin checked the oven.', [a.id], 'work');
  notePlace(a, w, 'wood');
  notePlace(a, w, 'wood', 'mabel');
  remember(a, w.minute, 'Someone else spoke to Mabel.', ['mabel', 'hugh'], 'social',
    { happening: 'walkStory', toldBy: 'mabel' });
  notePlace(a, w, 'wood', 'mabel');
  remember(a, w.minute, 'Robin followed a woodland path.', [a.id], 'social', { happening: 'pastime' });
  notePlace(a, w, 'fishing-bank');
  assert.equal(offerPursuit(a, w), undefined);
  notePlace(a, w, 'wood');
  assert.ok(offerPursuit(a, w));
});

test('a plan can get a second chance after lunch without taking every other pastime slot', () => {
  for (const picked of [null, 'pipe']) {
    const s = fixture(), a = actor(s), w = s.world;
    experience(a, s, 'wood');
    choosePursuit(a, w, offerPursuit(a, w), 'follow-wood', 5);
    const choices = () => offered(a, s).diagnostics.pastimes;
    const first = choices();
    assert.equal(first.preferredWalk, true);
    assert.deepEqual(first.shown, ['pipe', 'explore']);
    assert.deepEqual(choices(), first, 'rebuilding the menu did not use the opportunity');
    recordChoice(a, first, picked, 11);
    assert.ok(!choices().preferredWalk);
    w.minute += 120;
    const lunch = choices();
    assert.equal(!!lunch.preferredWalk, !picked);
    recordChoice(a, lunch, null, 12);
    assert.ok(!choices().preferredWalk);
    assert.equal(a.agency.pursuit.visits, 0);
  }
});

test('a moot records one interruption, without a visit, a search or a second penalty', () => {
  const s = fixture(), a = actor(s), w = s.world;
  experience(a, s, 'wood');
  choosePursuit(a, w, offerPursuit(a, w), 'follow-wood', 5);
  const chosen = offered(a, s).walk;
  assert.ok(startChosen(a, s, chosen, { id: '41' }));
  const before = w.salt.tried.scout;
  w.moot = { at: w.minute + 36, tries: 0 };
  const events = tick(s, 3);
  const endings = events.filter(e => e.outcome?.interruptedWalk && e.actorIds.includes(a.id));
  assert.equal(endings.length, 1);
  assert.equal(endings[0].outcome.actionTraceId, '41');
  assert.equal(a.agency.pursuit.visits, 0);
  assert.match(a.agency.pursuit.delay.text, /moot/);
  assert.equal(w.salt.tried.scout, before);
  assert.equal(a.agency.trail.filter(e => e.kind === 'interrupted').length, 1);
  assert.ok(!events.some(e => e.outcome?.exploration && e.actorIds.includes(a.id)));
});

test('a funded outlook survives a slow reply without repeating an old routine over it', () => {
  const s = fixture(), w = s.world, a = actor(s);
  experience(a, s, 'wood');
  choosePursuit(a, w, offerPursuit(a, w), 'follow-wood', 19);
  a.decidedAt = w.minute;
  const rest = { kind: 'rest', target: a.home, remaining: 60, label: 'Resting' };
  keep(a, s, rest, 'earlier');
  const menu = new Map([['rest', rest], ['walk', { kind: 'pastime', pastime: 'explore', pursuitKey: pursuitKey(a, a.agency.pursuit) }]]);
  const result = consider(a, s, menu, rest);
  assert.equal(result.fresh, 'time for a personal plan');
  a.action = { kind: 'waiting', since: w.minute, why: result.fresh };
  a.agency.outlookDay = outlookDay(w.minute);
  w.minute++;
  assert.equal(consider(a, s, menu, rest).fresh, result.fresh);
  menu.delete('walk');
  assert.equal(consider(a, s, menu, rest).follow.id, 'rest');
});

test('a resident can revise, pause, resume or abandon a plan and old instructions cannot restart it', () => {
  const s = fixture(), w = s.world, a = actor(s);
  experience(a, s, 'wood', 'ramble');
  const choose = (id, offer = offerPursuit(a, w)) => choosePursuit(a, w, offer, id, w.minute++);
  const g = choose('follow-wood');
  assert.equal(g.version, 1);
  const old = offered(a, s).walk;
  assert.ok(old?.includes('walk-'));
  assert.ok(!offerPursuit(a, w).options.some(o => o.id === 'finish'));
  const pending = offerPursuit(a, w);
  experience(a, s, 'fishing-bank', 'birds');
  assert.equal(choose('pause', pending), undefined);
  const next = choose('follow-fishing-bank');
  assert.deepEqual([next.action, next.goal, next.version], ['revise', g.goal, 2]);
  assert.match(a.agency.pursuit.text, /wildlife/);
  assert.equal(startChosen(a, s, old, { id: 'stale' }), null);
  assert.equal(choose('pause').status, 'paused');
  assert.equal(activePursuit(a, w), undefined);
  assert.equal(choose('resume').status, 'active');
  const history = structuredClone(a.agency);
  configureAgency(w, false);
  assert.equal(offerPursuit(a, w), undefined);
  assert.equal(publicResident(a, w).pursuit, undefined);
  assert.deepEqual(a.agency, history);
  configureAgency(w, true);
  const stale = offerPursuit(a, w);
  assert.equal(choose('abandon').status, 'abandoned');
  assert.equal(choose('resume', stale), undefined);
  assert.equal(offerPursuit(a, w), undefined);
  assert.deepEqual(a.agency.versions.map(g => g.version), [1, 2, 3, 4]);
  assert.equal(a.agency.pursuit.version, 5);
  assert.equal(a.agency.pursuit.visits, 0);
});

test('a listener can ask, the witness can decline, and a third person learns nothing', () => {
  const s = fixture(), w = s.world, a = actor(s), b = actor(s, 'mabel'), other = actor(s, 'hugh');
  experience(a, s, 'wood');
  at(b, s, a.home);
  a.relationships[b.id] = 95;
  const story = (who, type) => {
    const choices = [];
    walkStoryChoices(who, s, (_, action) => choices.push(action));
    return choices.find(x => x.verb === type);
  };
  a.helpBook = { busy: { helperId: a.id, status: 'accepted', due: w.minute + 500 } };
  assert.equal(story(a, 'tellWalk'), undefined);
  a.helpBook = {};
  const share = story(a, 'tellWalk');
  assert.equal(share.friendId, b.id);
  const warmth = b.relationships[a.id];
  const events = [];
  a.action = { ...share, phase: 'working', remaining: 0 };
  const speaking = publicResident(a, w);
  assert.match(doing(speaking), /^Sharing their walk/);
  assert.match(residentCaption(speaking).line, /is sharing their walk/);
  assert.equal(residentCaption(speaking).why, a.agency.places.wood.text);
  assert.equal(speaking.action.walkStory, undefined);
  finishWalkStory(a, s, (...args) => events.push(args));
  finishWalkStory(a, s, () => assert.fail('story applied twice'));
  assert.equal(events.length, 1);
  assert.equal(b.agency.places.wood.witnessId, a.id);
  assert.equal(b.memories.at(-1).source, 'told');
  assert.equal(b.observations?.explored, undefined);
  assert.equal(offerPursuit(other, w), undefined);
  assert.ok(b.relationships[a.id] > warmth);
  assert.ok(offerPursuit(b, w).options.some(o => o.id === 'follow-wood'));
  b.action = { ...story(b, 'askWalk'), phase: 'working', remaining: 0 };
  finishWalkStory(b, s, noop);
  assert.equal(a.agency.question.from, b.id);
  w.minute += DAY;
  assert.ok(story(a, 'answerWalk'));
  const answered = structuredClone(s);
  const guide = actor(answered), listener = actor(answered, 'mabel');
  const source = listener.agency.places.wood.key;
  guide.action = { ...story(a, 'answerWalk'), phase: 'working', remaining: 0 };
  assert.match(doing(publicResident(guide, answered.world)), /^Showing .+ the way to the coppice/);
  assert.match(residentCaption(publicResident(guide, answered.world)).why, /asked .+ about the way to the coppice/);
  assert.equal(publicResident(guide, { ...w, personalAgency: false }).action.walkEvidence, undefined);
  finishWalkStory(guide, answered, noop);
  const answer = guide.memories.at(-1).text;
  assert.match(answer, /showed .+ the way to the coppice\. It lies south-west of the village green\./);
  assert.equal(listener.agency.places.wood.key, source, 'directions leave the original story intact');
  assert.equal(listener.observations?.explored, undefined);
  for (const who of [guide, listener]) {
    const history = publicResident(who, answered.world).pursuit.history;
    assert.equal(history.filter(e => e.text === answer).length, 1);
    assert.ok(history.some(e => e.text.includes('asked ' + guide.name)));
    assert.equal(history.filter(e => e.text.includes('about a walk to the coppice')).length, 1);
  }
  answered.world.minute += DAY;
  walkStoryChoices(listener, answered, () => assert.fail('directions prompted a repeat question'));
  assert.equal(guide.agency.question, undefined);
  a.action = { ...story(a, 'passWalk'), phase: 'working', remaining: 0 };
  assert.match(doing(publicResident(a, w)), /they prefer to keep the walk to themselves/);
  const before = structuredClone(b.relationships);
  finishWalkStory(a, s, noop);
  assert.deepEqual(b.relationships, before);
  assert.equal(a.agency.question, undefined);
  assert.equal(offerPursuit(other, w), undefined);
});

test('telling a friend about a second destination does not renew the first story', () => {
  const s = fixture(), w = s.world, a = actor(s), b = actor(s, 'mabel');
  at(b, s, a.home);
  const share = () => {
    const choices = [];
    walkStoryChoices(a, s, (_, action) => choices.push(action));
    return choices.find(o => o.verb === 'tellWalk');
  };
  for (const site of ['wood', 'fishing-bank']) {
    experience(a, s, site);
    a.action = { ...share(), phase: 'working', remaining: 0 };
    assert.equal(a.action.walkStory.site, site);
    finishWalkStory(a, s, noop);
    w.minute += DAY;
  }
  assert.equal(share(), undefined);
  experience(a, s, 'wood');
  assert.equal(share().walkStory.site, 'wood');
});

test('unsafe routes, care and prior promises take precedence, and an old offer is checked at departure', () => {
  const s = fixture(), a = actor(s), w = s.world;
  experience(a, s, 'wood');
  choosePursuit(a, w, offerPursuit(a, w), 'follow-wood', 4);
  const { walk, menu, audit, context } = offered(a, s);
  assert.ok(walk);
  const body = () => JSON.parse(actionBody(a, w, menu, {}, 'Clear', context, audit)).input[0].content[0].data;
  assert.ok(body().personalPlan);
  a.helpBook = { busy: { helperId: a.id, status: 'accepted', due: w.minute + 80 } };
  assert.equal(startChosen(a, s, walk, { id: 'late' }), null);
  assert.equal(offered(a, s).audit.ownTime.possible, false);
  a.helpBook = {};
  a.needs.hunger = 85;
  assert.equal(startChosen(a, s, walk, { id: 'late' }), null);
  a.needs.hunger = 12;
  a.illness = { severity: 5 };
  assert.equal(offered(a, s).walk, undefined);
  delete a.illness;
  const other = [...menu.keys()].find(key => key !== walk && key.startsWith('pastime:'));
  assert.ok(startChosen(a, s, other, { id: 'pass' }));
  at(a, s, a.home);
  assert.equal(body().personalPlan, undefined);
  assert.equal(a.agency.pursuit.visits, 0);
  w.minute = 10 * DAY + 1240;
  assert.equal(offered(a, s).walk, undefined);
});

function requestsFor(a, s) {
  const menu = new Map();
  conversationChoices(a, s, menu);
  return [...menu.values()];
}

test('a missed visit preserves news, a delivery quiets it, and proof can still reach the requester', () => {
  const s = fixture(), w = s.world, a = actor(s), friend = actor(s, 'hugh'), listener = actor(s, 'agnes');
  const worker = actor(s, 'oswin');
  const fact = { topic: 'work', id: 'work-oswin-' + (w.minute - 10), minute: w.minute - 10,
    observer: worker.name, observerId: worker.id, text: 'Three logs cut.', produced: { wood: 3 }, stock: {},
    kept: true, requestId: 'mabel-oswin-wood-500', forId: 'mabel' };
  a.reports = { work: { fact, fromId: worker.id, from: worker.name, heardAt: w.minute } };
  const share = id => requestsFor(a, s).find(o => o.verb === 'share' && o.friendId === id && o.fact.id === fact.id);
  at(friend, s, a.home);
  a.action = share(friend.id);
  assert.ok(a.action);
  at(friend, s, 'wood');
  finishConversation(a, s, noop);
  assert.equal(a.told?.[friend.id]?.work, undefined);
  at(listener, s, a.home);
  a.action = share(listener.id);
  assert.ok(a.action);
  finishConversation(a, s, noop);
  assert.equal(a.told[listener.id].work, fact.id);
  assert.equal(listener.reports.work.fact.id, fact.id);
  at(friend, s, a.home);
  w.minute += 45;
  assert.equal(share(friend.id), undefined);
  assert.ok(requestsFor(listener, s).some(o => o.verb === 'share' && o.friendId === friend.id && o.fact.id === fact.id));
  assert.ok(share('mabel'));
  delete fact.forId;
  assert.ok(share('mabel'), 'receipts from before the pilot can still reach the person who asked');
  a.helpBook = { busy: { id: 'q', askerId: friend.id, helperId: a.id, status: 'accepted', due: w.minute + 80, item: 'wood', job: 'cut' } };
  assert.ok(share(friend.id));
  a.helpBook.busy.status = 'released';
  assert.equal(share(friend.id), undefined);
  configureAgency(w, '0');
  assert.ok(share(friend.id), 'ordinary choices return with the switch off');
  configureAgency(w, '1');
  a.reports.work.fact = { ...fact, id: 'work-oswin-' + w.minute, minute: w.minute };
  assert.ok(requestsFor(a, s).some(o => o.verb === 'share' && o.friendId === friend.id && o.fact.id === a.reports.work.fact.id));
});

test('a second zero, even from a different oven, is confirmation. A deadline, conflicting report or delivery is news', () => {
  const s = fixture(), a = actor(s), w = s.world, now = w.minute;
  const r = { id: 'r', askerId: a.id, helperId: 'oswin', status: 'asked', item: 'flour', job: 'mill',
    terms: 'grind some barley', since: now - 20, due: now + DAY, basedOn: { count: 0, minute: now - 25 } };
  a.helpBook = { r };
  const read = (minute, count, id = 'oven-b-' + minute) => noticeForRequests(a,
    { id, topic: 'oven', observerId: 'other', minute, site: 'second-oven', text: 'A count.', flour: count },
    minute, 'Other', 291, true);
  read(now, 0);
  assert.equal(r.update.count, 0);
  assert.equal(a.lastRequestNews, undefined);
  assert.equal(reviewUpdate(a, r, now, true), undefined);
  assert.equal(reviewUpdate(a, r, now, false).count, 0);
  assert.equal(reviewUpdate(a, r, r.due - 40, true).count, 0);
  assert.ok(availableActions(a, s).size > 4);
  read(now, 3, 'oven-a-' + now);
  assert.equal(reviewUpdate(a, r, now, true).count, 3);
  w.minute++;
  read(w.minute, 0);
  assert.equal(reviewUpdate(a, r, w.minute, true).count, 0);
  assert.equal(a.lastRequestNews, w.minute);
  assert.ok([...availableActions(a, s).values()].every(o => o.update));
  a.needs.hunger = 90;
  assert.ok([...availableActions(a, s).values()].some(o => o.kind === 'food'));
  const next = w.minute + 1;
  noticeForRequests(a, { id: 'new-flour', topic: 'work', minute: next, produced: { flour: 4 }, text: 'Four delivered.' }, next, 'Miller', 30, true);
  assert.equal(reviewUpdate(a, r, next, true).added, 4);
});

test('explaining an empty mill costs no trust, prevents another futile request and respects later evidence', () => {
  const s = fixture(), w = s.world, a = actor(s, 'mabel'), b = s.actors.find(x => x.trade === 'mill');
  w.supplies.grain = w.supplies.flour = 0;
  at(a, s, 'oven'); at(b, s, 'oven');
  inspectOven(a, place(s.map, 'oven'), w, noop);
  const ask = () => requestsFor(a, s).find(o => o.verb === 'ask' && o.item === 'flour' && o.friendId === b.id);
  assert.equal(ask(), undefined, 'an empty barn gives no reason to request grinding');
  w.supplies.grain = 2;
  const first = ask();
  assert.ok(first);
  a.action = first;
  finishConversation(a, s, noop);
  w.supplies.grain = 0; // A different shift took the last batch before the miller answered.
  const before = [a.trust?.[b.id], a.relationships[b.id]];
  const response = requestsFor(b, s).filter(o => o.requestId && o.friendId === a.id);
  assert.deepEqual(response.map(o => o.verb), ['decline']);
  assert.match(response[0].obstacle, /barley/);
  assert.equal(response[0].label.includes('0'), false);
  b.action = response[0];
  finishConversation(b, s, noop);
  assert.deepEqual([a.trust?.[b.id], a.relationships[b.id]], before);
  assert.match(Object.values(a.helpBook)[0].obstacle, /barley/);
  w.minute += 370;
  inspectOven(a, place(s.map, 'oven'), w, noop);
  assert.equal(ask(), undefined);
  w.supplies.grain = 18;
  assert.equal(ask(), undefined, 'a change outside her knowledge cannot alter her options');
  a.observations.grain = { minute: w.minute, grain: 18 };
  assert.ok(ask());
});

test('selective recall uses a relevant personal memory in the same space, preserving fresh news and commitments', () => {
  const s = fixture(), w = s.world, a = actor(s), now = w.minute;
  const old = { id: 3, minute: now - 180, requestId: 'over', actorIds: [a.id], text: 'The request about the flour was closed and is old news.' };
  const appointment = { ...old, id: 4, minute: now - 10, missedMeeting: 'mabel', text: 'Mabel had gone home.' };
  const vital = { ...old, id: 5, requestId: 'live', text: 'A promise to help a friend.' };
  a.helpBook = { live: { status: 'accepted' } };
  a.decidedAt = now - 20;
  const walk = { id: 1, minute: now - 2 * DAY, kind: 'social', happening: 'pastime', place: a.action.target,
    actorIds: [a.id], text: 'A long walk by the river.' };
  const audit = {}, chosen = [old, appointment, vital];
  const older = [{ ...walk, id: 12, actorIds: ['mabel'] }, { ...walk, id: 13, minute: now + 1 },
    { ...walk, id: 14, text: '…'.repeat(24) }];
  assert.deepEqual(personalRecall(a, w, chosen, older), chosen);
  const result = personalRecall(a, w, chosen, [...older, walk], audit);
  assert.deepEqual(result.map(m => m.id).sort(), [1, 4, 5]);
  assert.equal(audit.recall.reason, 'same place');
  assert.equal(audit.recall.replaced, a.id + ':3');
  assert.equal(audit.recall.selected, a.id + ':1');
  a.memories = chosen;
  assert.equal(recalledFor(a, w, [walk], {}).length, 3);
  configureAgency(w, 'routines');
  assert.deepEqual(personalRecall(a, w, chosen, [walk]), chosen);
});

test('Welfare measures weekly time and voluntary participation separately from food, without counting older missing records as zeroes', () => {
  const s = fixture(), w = s.world, d = Math.floor(w.minute / DAY) - 1, start = d * DAY + 450;
  const starts = [{ actor: 'robin', basis: 'fresh', start, end: start + 80, kind: 'pastime',
    ownTime: { possible: true, offered: true, purpose: 'interest' }, waited: 2, score: { stamina: 89, morale: 60 } },
    { actor: 'mabel', basis: 'fresh', start, end: start + 20, kind: 'inspect',
      ownTime: { possible: true, offered: false, provision: true } },
    { actor: 'other', basis: 'fresh', start, end: start + 60, kind: 'work' }];
  const events = [start - DAY, start, start + 10].map(at => ({ at, ids: ['robin'],
    outcome: { actionTraceId: '20', exploration: { target: 'wood', pursuit: 'robin:walk-1:2' } } }));
  const { weeks: [earlier, recent] } = villageWelfare(s, events, starts).history;
  assert.equal(earlier.opportunity, null);
  assert.deepEqual([recent.people, recent.participants, recent.known, recent.fresh], [2, 1, 2, 3]);
  assert.deepEqual([recent.opportunity, recent.interests, recent.supply, recent.wait], [30, 40, .5, 1]);
  assert.deepEqual([recent.walks, recent.returned, recent.follow], [3, 1, 3]);
  assert.deepEqual([recent.samePlace, recent.repeatPlan, recent.otherInterests], [1, 1, 40]);
  events[0].outcome.exploration = { target: 'fishing-bank', pursuit: 'robin:walk-1:1' };
  starts[0].job = 'explore';
  const changed = villageWelfare(s, events, starts).history.weeks.at(-1);
  assert.deepEqual([changed.returned, changed.samePlace, changed.repeatPlan, changed.otherInterests], [1, 0, 0, 0]);
  assert.equal(recent.hungry, null);
  assert.equal(recent.longHunger, null);
  assert.equal(recent.monitoredDays, 0);
  assert.equal(personalActivity({ kind: 'work', job: 'fish' }), undefined);
  assert.equal(personalActivity({ kind: 'pastime', pastime: 'angle' }), 'interest');
  assert.equal(supplyDecision({ kind: 'conversation', verb: 'tellWalk' }), false);
});

test('two hours of hunger can span midnight and a restart, and the private count survives switching off', () => {
  let s = fixture(), w = s.world;
  configureAgency(w, false);
  const midnight = 9 * DAY;
  for (let minute = midnight - DAY; minute < midnight + DAY; minute++) {
    w.minute = minute;
    if (minute === midnight) {
      assert.equal(w.hungerWatch.days[8].episodes, 0);
      s = JSON.parse(JSON.stringify(s));
      w = s.world;
    }
    actor(s).needs.hunger = minute < midnight - 119 || minute === midnight + 300 ? 84 : 85;
    recordHunger(s);
    recordHunger(s);
    if (minute === midnight) assert.equal(w.hungerWatch.days[9].episodes, 1);
  }
  w.minute++;
  const recent = villageWelfare(s).history.weeks.at(-1);
  assert.equal(recent.longHunger, 2);
  assert.equal(recent.monitoredDays, 2);
  assert.equal(recent.hungry, null);
  assert.equal(publicVillage(s).world.hungerWatch, undefined);
  w.minute += 18 * DAY;
  recordHunger(s);
  assert.equal(Object.keys(w.hungerWatch.days).length, 1);
  assert.equal(w.hungerWatch.since.robin, w.minute);
  assert.equal(villageWelfare(s).history.weeks.at(-1).longHunger, null);
});

test('the running clock records prolonged hunger once and a gap cannot complete a streak', () => {
  const s = fixture(), w = s.world, a = actor(s);
  a.needs.hunger = 85;
  tick(s, 119);
  assert.equal(w.hungerWatch.days[10].episodes, 0);
  w.minute++;
  tick(s);
  assert.equal(w.hungerWatch.days[10].episodes, 0);
  tick(s, 119);
  assert.equal(w.hungerWatch.days[10].episodes, 1);
  tick(s, 10);
  assert.equal(w.hungerWatch.days[10].episodes, 1);
  a.needs.hunger = 20;
  tick(s);
  assert.equal(w.hungerWatch.since.robin, undefined);
});

test('turning the pilot off also restores the usual expiry of an existing meal instruction', () => {
  const s = fixture(), a = actor(s), w = s.world;
  const food = { kind: 'food', label: 'Eating', target: a.home };
  const menu = new Map([['meal', food]]);
  keep(a, s, food, 'yesterday');
  w.minute += 2 * DAY + 30;
  a.decidedAt = w.minute;
  a.needs.hunger = 60;
  assert.equal(consider(a, s, menu, food).follow.id, 'meal');
  configureAgency(w, false);
  assert.equal(consider(a, s, menu, food).fresh, 'instruction lapsed');
});

test('a pressing meal can precede a standing sleep instruction without authorising a new meal', () => {
  const s = fixture(), a = actor(s), w = s.world;
  w.minute = 10 * DAY + 1350;
  a.needs.hunger = 78;
  a.decidedAt = w.minute;
  const menu = availableActions(a, s);
  const [rest, food] = ['rest', 'food'].map(kind => [...menu.values()].find(o => o.kind === kind));
  assert.ok(rest && food);
  keep(a, s, rest, 'sleep');
  assert.equal(consider(a, s, menu, rest).follow, undefined);
  keep(a, s, food, 'meal');
  assert.equal(consider(a, s, menu, rest).follow.routine, 'meal');
  configureAgency(w, false);
  assert.equal(consider(a, s, menu, rest).follow.routine, 'sleep');
});
