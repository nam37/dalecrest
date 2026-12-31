import assert from 'node:assert/strict';
import test from 'node:test';
import { createVillage, availableActions, startChosen, stepVillage, locationsOf } from './sim.mjs';
import { configureMindRebuild } from './engine/agency-mode.mjs';
import { buildSheet } from './engine/character-sheet.mjs';
import { finishMatter, keep, mattersOf, tickMatters } from './engine/happenings.mjs';
import { finishPastime, likes } from './engine/pastimes.mjs';
import { offerCraft, chooseCraft } from './engine/craft-projects.mjs';
import { reviewRequest, reviewReserve } from './goal-reviews.mjs';
import { remember } from './engine/memory.mjs';
import { FELL } from './engine/fell-paths.mjs';
import { offerPursuit, choosePursuit, notePlace, pursuitKey } from './engine/pursuits.mjs';
import { residentData, publicVillage } from './village-feed.mjs';

const DAY = 1440, mittens = 'a pair of knitted mittens';
const intend = { action: 'start', piece: 'stitch-3', goalId: 'wish', recipient: 'martin', purpose: 'I would like to thank Martin in my own way.' };
const fresh = s => JSON.parse(JSON.stringify(s));
const actorOf = (s, id = 'agnes') => s.actors.find(a => a.id === id);
function ready(s, later = 0) {
  s.world.minute += later;
  const a = actorOf(s);
  Object.assign(a.needs, { hunger: 25, fatigue: 25, cold: 0 });
  a.action = { kind: 'waiting', since: s.world.minute, target: a.home };
  return a;
}
function fixture() {
  const s = createVillage(26111, { happenings: true, interests: true });
  Object.assign(s.world, { minute: DAY + 960, personalAgency: 'full' });
  configureMindRebuild(s.world, 'projects');
  // The historical recipient arrived after the founding eight.
  Object.assign(actorOf(s, 'oswin'), { id: 'martin', name: 'Martin Turner' });
  const a = ready(s);
  a.pastimes = { n: {}, best: {}, work: { stitch: { item: 3, done: 4 } } };
  a.goalBook = [{ id: 'wish', version: 2, focus: 'social', status: 'active', kind: 'evidence', since: DAY,
    text: 'I would like to thank Martin.', about: 'martin', basis: [] }];
  a.relationships = Object.fromEntries(s.actors.map(t => [t.id, t.id === 'martin' ? 2 : 65]));
  keep(a, mittens, DAY - 3, 'a gift from Martin', 'martin').id = 'from-martin';
  a.sheet = { ...buildSheet(a, s.world), reviewed: true, reviewRevision: 1 };
  return s;
}
const offer = s => offerCraft(actorOf(s), s, likes);
function decide(s, choice = intend, id = 10) {
  return chooseCraft(actorOf(s), s, offer(s), choice, id);
}
function available(s, a = actorOf(s)) {
  return [...availableActions(a, s)].find(([,v]) => v.projectKey)?.[0];
}
function sit(s, trace, key = 'stitch') {
  const a = ready(s);
  const id = available(s);
  assert.ok(id?.startsWith('pastime:' + key + ':'), String(id));
  assert.ok(startChosen(a, s, id, { id: trace }));
  assert.equal(a.action.remaining, 45);
  s.world.minute += a.action.remaining;
  a.action.remaining = 0;
  finishPastime(a, s, () => {});
  finishPastime(a, s, () => {});
  return id;
}
function finish(s) {
  decide(s);
  sit(s, 11);
  ready(s, DAY - 45);
  sit(s, 12);
  return actorOf(s);
}
function meet(s, id) {
  const a = ready(s), t = actorOf(s, id);
  t.position = { ...a.position };
  t.action = { kind: 'work', phase: 'working', target: a.home, remaining: 45 };
  const key = available(s);
  assert.ok(key?.endsWith('to-' + id), String(key));
  assert.ok(startChosen(a, s, key, { id: 13 }));
  s.world.minute += 8;
  a.action.remaining = 0;
  return a;
}

test('a review may connect a gift to existing work, but an open aim alone assigns nothing', () => {
  const s = fixture(), a = actorOf(s), names = locationsOf(s.map, s.actors);
  const req = reviewRequest(a, s, names), body = JSON.parse(req.body);
  assert.deepEqual(JSON.parse(body.messages[0].content).handwork.pieces, [['stitch-3', mittens, '4/6']]);
  assert.ok(body.output_config.format.schema.properties.project);
  assert.ok(reviewReserve(req.body) < 30000);
  assert.equal(decide(s, { action: 'pass' }), undefined);
  assert.equal(a.agency?.craft, undefined);
  assert.equal(decide(s, { ...intend, piece: 'stitch-1' }), undefined);
  assert.equal(decide(s, { ...intend, recipient: 'invented' }), undefined);
  assert.equal(decide(s, { ...intend, purpose: 'Martin owes me a visit.' }), undefined);
  assert.equal(decide(s, { ...intend, goalId: 'no-such-goal' }), undefined);
  assert.deepEqual(a.pastimes.work.stitch, { item: 3, done: 4 });
  const offered = offer(s);
  a.goalBook[0].version++;
  assert.equal(chooseCraft(a, s, offered, intend, 9), undefined);
  const newer = offer(s);
  actorOf(s, 'martin').arrived = s.world.minute;
  assert.equal(chooseCraft(a, s, newer, intend, 10), undefined);
  configureMindRebuild(s.world, 'quiet');
  assert.equal(reviewRequest(a, s, names).craft, undefined);
  assert.equal(offer(s), undefined);
});

test('an urgent interruption preserves 4/6, a reload resumes it, and a meeting gives the new pair once', () => {
  let s = fixture(), a = actorOf(s);
  const offer1 = offer(s);
  assert.equal(decide(s).action, 'start');
  assert.equal(chooseCraft(a, s, offer1, intend, 10), undefined);
  const key = available(s);
  assert.ok(startChosen(a, s, key, { id: 9 }));
  const home = s.world.cottages[a.home];
  Object.assign(home, { hungry: 1, children: [{ id: 'child', born: -999999, parents: [a.id] }], larder: 0 });
  stepVillage(s, { minutes: 1, externalActions: true });
  assert.equal(a.agency.craft.done, 4);
  assert.match(a.agency.craft.obstacle, /children/);
  assert.equal(a.pastimes.work.stitch.done, 4);
  assert.equal(a.pastimes.sat, undefined);
  home.hungry = 0;
  s = fresh(s);
  a = ready(s);
  const first = sit(s, 11);
  assert.equal(a.pastimes.work.stitch.done, 5);
  assert.equal(a.agency.craft.done, 5);
  ready(s, DAY - 45);
  assert.equal(startChosen(a, s, first, { id: 11 }), null);
  sit(s, 12);
  assert.equal(a.agency.craft.done, 6);
  assert.equal(a.pastimes.work.stitch, undefined);
  assert.equal(a.keepsakes.length, 2);
  assert.equal(mattersOf(s.world, a, 'gift').length, 0);
  s = fresh(s);
  a = meet(s, 'martin');
  const t = actorOf(s, 'martin'), made = a.agency.craft.object;
  assert.equal(t.keepsakes?.some(k => k.id === made) ?? false, false);
  const events = [];
  for (let i = 0; i < 2; i++) finishMatter(a, s, (_, text) => events.push(text));
  assert.deepEqual(a.keepsakes.map(k => k.id), ['from-martin']);
  assert.equal(t.keepsakes.filter(k => k.id === made && k.from === a.id).length, 1);
  assert.equal(events.length, 1);
  assert.equal(a.agency.craft.outcome.to, t.id);
  assert.equal(a.agency.craft.status, 'finished');
});

test('change the recipient, miss a visit and retry without substituting anyone else', () => {
  const s = fixture(), a = finish(s);
  const id = a.agency.craft.object, first = a.agency.craft.offer;
  const before = meet(s, 'martin');
  assert.ok(before.action.met);
  delete a.action.met;
  actorOf(s, 'martin').position = { x: 999, y: 999 };
  const misses = [];
  finishMatter(a, s, (_, text) => misses.push(text));
  assert.match(misses[0], /did not meet/);
  assert.equal(a.keepsakes.at(-1).id, id);
  assert.equal(a.agency.craft.status, 'active');
  const stale = fresh(a.action);
  assert.equal(decide(s, { ...intend, action: 'revise', goalId: '', recipient: 'mabel',
    purpose: 'I would like Mabel to have warm hands.' }, 14).version, 2);
  assert.equal(s.world.haps.matters[first], undefined);
  assert.equal(a.agency.craft.object, id);
  a.action = { ...stale, met: s.world.minute };
  finishMatter(a, s, () => assert.fail('stale gift completed'));
  meet(s, 'mabel');
  const original = fresh(a.action);
  a.action.peerId = 'martin';
  finishMatter(a, s, () => assert.fail('wrong person received the gift'));
  a.action = original;
  finishMatter(a, s, () => {});
  assert.equal(actorOf(s, 'mabel').keepsakes.at(-1).id, id);
  assert.equal(a.agency.craft.outcome.to, 'mabel');
  assert.equal(a.keepsakes[0].id, 'from-martin');
});

test('a lapsed gift stays with its maker, may be offered again, and can be kept instead', () => {
  const s = fixture(), a = finish(s), p = a.agency.craft;
  for (let i = 0; i < 10; i++) keep(a, 'pebble', s.world.minute);
  assert.equal(a.keepsakes.length, 8);
  assert.equal(a.keepsakes[0].id, p.object);
  s.world.minute = s.world.haps.matters[p.offer].due;
  tickMatters(s, () => {});
  assert.equal(p.status, 'paused');
  assert.equal(mattersOf(s.world, a, 'projectGift').length, 0);
  assert.equal(decide(s, { action: 'resume' }, 14).status, 'active');
  assert.equal(mattersOf(s.world, a, 'projectGift').length, 1);
  assert.equal(decide(s, { action: 'keep' }, 15).status, 'finished');
  assert.equal(mattersOf(s.world, a, 'projectGift').length, 0);
  assert.equal(a.keepsakes.filter(k => k.id === p.object).length, 1);
  assert.equal(a.agency.craft.outcome.to, undefined);
  assert.equal(a.agency.craft.outcome.why, 'Kept the piece.');
});

test('pause, revise an outdated aim, or walk away without destroying any work', () => {
  const s = fixture(), a = actorOf(s);
  a.agency = { pursuit: { id: 'walk-2', version: 1, status: 'paused' } };
  decide(s);
  const earlier = available(s);
  assert.ok(earlier);
  assert.equal(decide(s, { action: 'pause' }, 11).status, 'paused');
  assert.equal(available(s), undefined);
  assert.equal([...availableActions(a, s).values()].some(v => v.pastime === 'stitch'), false);
  assert.equal(decide(s, { action: 'resume' }, 12).version, 3);
  assert.equal(startChosen(a, s, earlier, { id: 13 }), null);
  const before = available(s);
  assert.ok(before);
  a.goalBook[0].status = 'retired';
  assert.equal(available(s), undefined);
  assert.equal(decide(s, { ...intend, action: 'revise' }, 14), undefined);
  assert.equal(decide(s, { ...intend, goalId: '', recipient: 'self', action: 'revise',
    purpose: 'I like the quiet of working with wool.' }, 15).version, 4);
  assert.equal(decide(s, { action: 'let_go' }, 16).status, 'abandoned');
  assert.deepEqual(a.pastimes.work.stitch, { item: 3, done: 4 });
  assert.equal(a.agency.craftVersions.length, 4);
  assert.equal(a.agency.pursuit.status, 'paused');
  assert.equal(a.agency.craft.outcome.to, undefined);
  assert.equal(a.keepsakes.length, 1);
});

test('choosing a whistle before the first cut commits no time or materials until a real sitting', () => {
  const s = fixture(), a = actorOf(s);
  a.pastimes.work = {};
  a.interestHistory = { introductions: { whittle: { minute: s.world.minute - 1, cause: 'I have seen a wood carving.' } },
    sessions: [], decisions: [] };
  const choice = { action: 'start', piece: 'whittle-4', recipient: 'self', goalId: '', purpose: 'I want a whistle of my own.' };
  assert.equal(decide(s, choice).action, 'start');
  assert.equal(a.pastimes.work.whittle, undefined);
  const first = available(s);
  assert.match(first, /^pastime:whittle:/);
  configureMindRebuild(s.world, 'quiet');
  assert.equal(startChosen(a, s, first, { id: 17 }), null);
  assert.equal(offer(s), undefined);
  configureMindRebuild(s.world, 'projects');
  for (let i = 0; i < 3; i++) {
    if (i) ready(s, DAY - 45);
    sit(s, i + 18, 'whittle');
  }
  assert.equal(a.keepsakes.at(-1).name, 'a whistle of elder');
  assert.equal(a.agency.craft.status, 'finished');
  assert.equal(a.pastimes.work.whittle, undefined);
  assert.equal(mattersOf(s.world, a, 'gift').length, 0);
  assert.equal(mattersOf(s.world, a, 'projectGift').length, 0);
});

test('only the owner can see the purpose. A switched-off or stale job cannot earn a sitting', () => {
  const s = fixture(), a = actorOf(s);
  decide(s);
  assert.ok(startChosen(a, s, available(s), { id: 105 }));
  for (const mode of ['projects', 'quiet', '0']) {
    configureMindRebuild(s.world, mode);
    for (const data of [residentData(a), publicVillage(s)]) {
      assert.doesNotMatch(JSON.stringify(data), /in my own way|craftVersions|projectKey|craft-10/);
    }
  }
  s.world.minute += 45;
  const fatigue = a.needs.fatigue;
  finishPastime(a, s, () => assert.fail('completed with the switch off'));
  assert.equal(a.needs.fatigue, fatigue);
  assert.equal(a.pastimes.work.stitch.done, 4);
  configureMindRebuild(s.world, 'projects');
  a.goalBook[0].version++;
  finishPastime(a, s, () => assert.fail('completed with an outdated goal'));
  assert.equal(a.pastimes.work.stitch.done, 4);
});

test('an optional third sitting needs a fresh choice, the full break, capacity and time to finish', () => {
  const s = fixture(), a = actorOf(s);
  Object.assign(a, { stamina: 86, morale: 75 });
  a.pastimes.work.stitch.done = 2;
  a.lastWorkDay = 2;
  s.world.minute = 2 * DAY + 600;
  ready(s);
  decide(s);
  sit(s, 21);
  // The second is available only after the ordinary gap here.
  ready(s, 155);
  sit(s, 22);
  assert.equal(a.pastimes.sat, 2);
  assert.equal(a.agency.craft.done, 4);
  ready(s, 20);
  assert.equal(available(s), undefined);
  ready(s, 140);
  const third = available(s);
  assert.ok(third);
  const menu = availableActions(a, s);
  assert.equal(menu.get(third).continuation, true);
  assert.equal(menu.get(third).remaining, 45);
  assert.ok([...menu.values()].some(change => change.kind === 'rest'));
  assert.equal([...menu.values()].filter(c => c.kind === 'pastime').length, 1);
  for (const patch of [{ stamina: 30 }, { morale: 38 }, { illness: true },
    { helpBook: { b: { status: 'accepted', due: s.world.minute + 50, helperId: a.id } } }]) {
    const copy = fresh(s);
    Object.assign(actorOf(copy), patch);
    assert.equal(available(copy), undefined);
  }
  const late = fresh(s);
  late.world.minute = 2 * DAY + 21 * 60 + 3;
  assert.equal(available(late), undefined);
  const rest = fresh(s), idle = [...availableActions(actorOf(rest), rest)].find(([, c]) => c.kind === 'rest')[0];
  assert.ok(startChosen(actorOf(rest), rest, idle, { id: 24 }));
  assert.equal(actorOf(rest).agency.craft.done, 4);
  sit(s, 23);
  assert.equal(a.pastimes.sat, 3);
  assert.equal(a.agency.craft.done, 5);
  ready(s, 165);
  assert.equal(available(s), undefined);
});

test('a return to the fell and a piece of handwork can coexist, pause and end on their own evidence', () => {
  let s = fixture(), a = actorOf(s);
  function visit(p) {
    s.world.minute += 50;
    a.action = { kind: 'pastime', target: FELL, pastime: 'explore', remaining: 0,
      ...(p && { pursuitKey: pursuitKey(a, p) }) };
    remember(a, s.world.minute, 'Agnes walked on the lower fell.', [a.id], 'social', { happening: 'pastime' });
    notePlace(a, s.world, FELL);
  }
  visit();
  const plans = reviewRequest(a, s, locationsOf(s.map, s.actors));
  assert.ok(plans.craft && plans.personal);
  choosePursuit(a, s.world, plans.personal, 'follow-' + FELL, 21, 'I want to watch the light on the fields.');
  chooseCraft(a, s, plans.craft, intend, 21);
  assert.equal(a.agency.pursuit.visits, 0);
  assert.equal(a.agency.craft.done, 4);
  decide(s, { action: 'pause' }, 22);
  s = fresh(s);
  a = ready(s, DAY);
  visit(a.agency.pursuit);
  assert.equal(a.agency.pursuit.visits, 1);
  assert.equal(a.agency.craft.done, 4);
  assert.equal(a.agency.craft.status, 'paused');
  choosePursuit(a, s.world, offerPursuit(a, s.world), 'finish', 23);
  assert.equal(a.agency.pursuit.status, 'finished');
  assert.equal(decide(s, { action: 'resume' }, 24).status, 'active');
  sit(s, 25);
  assert.equal(a.agency.craft.done, 5);
  assert.equal(a.agency.pursuit.visits, 1);
});

test('a gift waiting for its recipient cannot launch a visit that urgent care would immediately stop', () => {
  const s = fixture(), a = finish(s), t = actorOf(s, 'martin');
  ready(s);
  t.position = { ...a.position };
  t.action = { kind: 'work', phase: 'working', target: a.home, remaining: 60 };
  const offer = available(s);
  assert.ok(offer?.endsWith('to-martin'));
  for (const hunger of [70, 80, 85, 92]) {
    a.needs.hunger = hunger;
    assert.equal(available(s), undefined);
    assert.equal(startChosen(a, s, offer, { id: 200 }), null);
    assert.ok([...availableActions(a,s).values()].some(action => action.kind === 'food'));
  }
  a.needs.hunger = 20;
  assert.equal(available(s), offer);
  assert.equal(a.keepsakes.filter(k => k.id === a.agency.craft.object).length, 1);
});
