import test from 'node:test';
import assert from 'node:assert/strict';
import { actionBody } from './decisions.mjs';
import { shapeActionMenu } from './engine/action-menu.mjs';
import { book, byId, matterChoices, mattersOf, openMatter, prepareGift, tickMatters, feel, bond, fresh, talk, configureHappenings } from './engine/happenings.mjs';
import { judge, PUBLIC } from './engine/chronicle.mjs';
import { beginIncident } from './engine/incidents.mjs';
import { meet } from './engine/encounters.mjs';
import { place } from './engine/roads.mjs';
import './engine/storylines.mjs';
import './engine/threads.mjs';
import { availableActions, createVillage, locationsOf, startChosen, stepVillage } from './sim.mjs';

const DAY = 1440;
const lively = () => createVillage(undefined, { happenings: true });
const advance = (state, minutes = 1) => stepVillage(state, { externalActions: true, minutes });
const waiting = (actor, site, minute) => {
  actor.position = { x: site.at[0], y: site.at[1] };
  actor.action = { kind: 'waiting', phase: 'waiting', target: site.id, remaining: 0, since: minute };
};
// Busy at something in one place for a good while yet.
const settled = (actor, site, minutes = 180, kind = 'idle') => {
  actor.position = { x: site.at[0], y: site.at[1] };
  actor.action = { kind, phase: 'working', label: 'Busy', target: site.id, remaining: minutes };
};
const offered = (actor, state) => { const found = new Map(); matterChoices(actor, state, (id, action) => found.set(id, action)); return found; };
const happened = (events, kind) => events.filter(e => e.outcome?.happening === kind);

test('a village without the switch records no happenings', () => {
  const state = createVillage();
  const events = stepVillage(state, { minutes: 2 * DAY });
  assert.equal(state.world.haps, undefined);
  assert.ok(state.actors.every(a => a.needs.tedium === undefined && !a.moods && !a.keepsakes));
  assert.ok(!events.some(e => e.outcome?.happening));
});

test('a lively village is the same village every time, and survives being stored', () => {
  const run = () => { const state = lively(); return [state, stepVillage(state, { minutes: 3 * DAY })]; };
  const [first, a] = run(), [, b] = run();
  assert.deepEqual(a.map(e => e.text), b.map(e => e.text));
  assert.ok(a.some(e => e.outcome?.happening && e.salience >= 3), 'something worth telling happened');
  assert.ok(first.actors.every(x => Number.isFinite(x.needs.tedium) && x.needs.tedium >= 0 && x.needs.tedium <= 100));
  // What the database gives back carries on exactly as the village in memory would.
  const stored = JSON.parse(JSON.stringify(first));
  assert.deepEqual(stepVillage(stored, { minutes: DAY }).map(e => e.text), stepVillage(first, { minutes: DAY }).map(e => e.text));
});

test('a quarrel can be mended once tempers have cooled, and not in the small hours', () => {
  const state = lively(), { world, map, actors } = state, [a, b] = actors, hall = place(map, 'hall');
  world.minute = 9 * 60;
  for (const x of actors) waiting(x, hall, world.minute);
  const rift = openMatter(state, 'rift', { owner: a, other: b, hours: 96, data: { cause: 'a hedge cut back too hard' } });
  assert.equal(offered(a, state).size, 0, 'tempers are still hot');
  world.minute += 301;
  for (const x of actors) waiting(x, hall, world.minute);
  const id = 'matter:' + rift.id + ':peace';
  assert.ok(offered(a, state).has(id) && offered(b, state).has(id));
  assert.equal(offered(actors[2], state).size, 0, 'it is nobody else’s quarrel');
  const { menu } = shapeActionMenu(a, state, availableActions(a, state));
  assert.ok(menu.has(id), 'an open matter is never trimmed from the menu');
  const prompt = JSON.parse(actionBody(a, world, menu, locationsOf(map, actors))).input[0].content[0].data;
  assert.match(prompt.openMatters.join(' '), /At odds with .+ hedge/);
  assert.ok(startChosen(a, state, id, { id: 'peace' }));
  const events = [];
  for (let i = 0; i < 40 && a.action.kind === 'matter'; i++) { waiting(b, hall, world.minute); events.push(...advance(state)); }
  const told = happened(events, 'peace');
  assert.equal(told.length, 1);
  assert.equal(Boolean(book(world).matters[rift.id]), told[0].outcome.tone !== 'warm', 'the rift closes only if the hand is taken');
  world.minute = Math.floor(world.minute / DAY) * DAY + DAY + 60;
  assert.equal(offered(b, state).size, 0, 'nobody goes calling at one in the morning');
});

test('neighbours who come running save a burning roof, and are remembered for it', () => {
  const state = lively(), { world, map, actors } = state, events = [], emit = (type, text, actorIds, outcome, site) => events.push({ type, text, actorIds, outcome, site });
  world.minute = 10 * 60;
  for (const x of actors) waiting(x, place(map, x.home), world.minute);
  assert.ok(beginIncident('fire', state, emit));
  const fire = Object.values(book(world).matters).find(m => m.kind === 'fire'), owner = byId(state, fire.owner);
  const helpers = actors.filter(x => x !== owner && fire.data.open.includes(x.id)).slice(0, 3);
  assert.equal(helpers.length, 3);
  for (const x of helpers) assert.ok(startChosen(x, state, 'matter:' + fire.id + ':water', { id: 'water-' + x.id }));
  const before = helpers.map(x => owner.relationships?.[x.id] ?? 0);
  const later = advance(state, 61);
  const end = happened(later, 'fire').at(-1);
  assert.match(end.text, /had the fire in .+ thatch out with buckets/);
  assert.ok(end.salience >= 3);
  helpers.forEach((x, i) => assert.ok((owner.relationships[x.id] ?? 0) > before[i]));
  assert.equal(book(world).matters[fire.id], undefined);
  const story = book(world).talk.find(t => t.thread === fire.id);
  assert.deepEqual(new Set(story.heard), new Set([owner.id, ...helpers.map(x => x.id)]));
});

test('a roof nobody comes to is half lost', () => {
  const state = lively(), { world, map, actors } = state;
  world.minute = 10 * 60;
  for (const x of actors) waiting(x, place(map, x.home), world.minute);
  assert.ok(beginIncident('fire', state, () => {}));
  const fire = Object.values(book(world).matters).find(m => m.kind === 'fire');
  const events = [], emit = (type, text, actorIds, outcome) => events.push({ text, outcome });
  world.minute = fire.due;
  tickMatters(state, emit);
  assert.match(events.at(-1).text, /Nobody came\.$/);
  assert.equal(events.at(-1).outcome.tone, 'sour');
});

test('a child out after dark is searched for, and whoever finds them is owed thanks', () => {
  const state = lively(), { world, map, actors } = state, [mother, father, searcher] = actors;
  world.minute = 18 * 60;
  (world.cottages[mother.home].children ??= []).push({ name: 'Margery', sex: 'f', born: world.minute - 8 * 365.25 * DAY, parents: [mother.id, father.id] });
  for (const x of actors) waiting(x, place(map, 'hall'), world.minute);
  const events = [], emit = (type, text, actorIds, outcome) => events.push({ text, outcome });
  assert.ok(beginIncident('lostChild', state, emit));
  assert.equal(events.length, 0);
  let out = [];
  for (let i = 0; i < 100 && !out.length; i++) out = happened(advance(state), 'lostChild');
  assert.match(out[0].text, /^Margery, .+ girl, has not come home/);
  const m = Object.values(book(world).matters).find(x => x.kind === 'lostChild');
  // Send the searcher straight to where she is, with a lantern that misses nothing.
  m.data.spots = [m.data.at];
  world.haps.seed = 1;
  const id = 'matter:' + m.id + ':search';
  let found;
  for (let tries = 0; tries < 6 && !found; tries++) {
    delete m.data.searched[searcher.id];
    waiting(searcher, place(map, 'hall'), world.minute);
    assert.ok(startChosen(searcher, state, id, { id: 'search-' + tries }));
    for (let i = 0; i < 120 && searcher.action.kind === 'matter'; i++) found = happened(advance(state), 'lostChild').find(e => /found Margery/.test(e.text)) || found;
    m.due = world.minute + 120;
  }
  assert.ok(found, 'she is found where she was');
  assert.equal(book(world).matters[m.id], undefined);
  assert.ok(mattersOf(world, mother, 'thanks').some(t => t.other === searcher.id), 'her mother owes the finder a kindness');
});

test('feelings and open matters reach the model, and nothing is offered to the ill-timed', () => {
  const state = lively(), { world, map, actors } = state, [a, b] = actors;
  world.minute = 16 * 60;
  advance(state);
  for (const x of actors) waiting(x, place(map, 'hall'), world.minute);
  feel(a, 'sore', world.minute, 12, 'a short-weight loaf', b);
  bond(state, a, b, -5);
  configureHappenings(world, 'pilot');
  const gift = prepareGift(state, a, 'a wooden spoon', 'made with my own hands');
  const { menu } = shapeActionMenu(a, state, availableActions(a, state));
  const audit = {}, names = locationsOf(map, actors);
  const body = actionBody(a, world, menu, names, undefined, {}, audit);
  assert.equal(body, actionBody(a, world, menu, names));
  const seen = JSON.parse(body).input[0].content[0].data;
  assert.match(seen.openMatters[audit.happeningMatterIds.indexOf(gift.id)], /wooden spoon/);
  assert.match(seen.feelings[0], /towards .+: a short-weight loaf/);
  assert.ok(Number.isFinite(seen.needs.tedium));
  const pastimes = [...menu.keys()].filter(k => k.startsWith('pastime:'));
  assert.ok(pastimes.length <= 2);
  for (const k of pastimes) assert.match(menu.get(k).describe, /eases tedium/);
});

test('a claim is heard on the green, and each claimant remembers who took whose part', () => {
  const state = lively(), { world, map, actors } = state, [a, b, c, d, e] = actors, green = place(map, 'green');
  world.minute = 10 * 60;
  const m = openMatter(state, 'dispute', { owner: a, other: b, hours: 10, data: { claim: 'a ewe lamb with a torn ear-mark', place: 'green', at: 17 * 60 + 30, came: {}, sides: {}, asked: { [c.id]: 'a' }, open: actors.slice(2).map(x => x.id) } });
  for (const x of actors) waiting(x, green, world.minute);
  assert.deepEqual([...offered(c, state).keys()], ['matter:' + m.id + ':for-a', 'matter:' + m.id + ':for-b'], 'a neighbour may take either part');
  assert.match(offered(c, state).get('matter:' + m.id + ':for-a').describe, /has asked you to stand with them/);
  assert.equal(offered(a, state).size, 0, 'the claimants speak at the hearing, not before');
  const warmth = (x, y) => x.relationships?.[y.id] ?? 0, before = [warmth(b, c), warmth(b, e), warmth(a, c)];
  const events = [];
  for (const [who, response] of [[c, 'for-a'], [d, 'for-a'], [e, 'for-b']]) {
    assert.ok(startChosen(who, state, 'matter:' + m.id + ':' + response, { id: who.id + response }));
    for (let i = 0; i < 30 && who.action.kind === 'matter'; i++) { for (const x of [a, b]) waiting(x, green, world.minute); events.push(...advance(state)); }
  }
  assert.equal(happened(events, 'dispute').length, 3);
  assert.equal(offered(c, state).size, 0, 'a part once taken is taken');
  assert.ok(warmth(b, c) < before[0] && warmth(b, e) > before[1] && warmth(a, c) > before[2], 'each claimant warms to their own and cools towards the other’s');
  world.minute = 17 * 60 - 9;
  for (const x of [a, b]) { waiting(x, green, world.minute); assert.ok(startChosen(x, state, 'matter:' + m.id + ':plead', { id: x.id + 'plead' })); }
  const later = [];
  for (let i = 0; i < 120 && book(world).matters[m.id]; i++) later.push(...advance(state));
  const verdict = happened(later, 'dispute').at(-1);
  assert.match(verdict.text, new RegExp('^The village found for ' + a.name + ' against ' + b.name));
  assert.ok(verdict.salience >= 5 && verdict.actorIds.includes(e.id));
  assert.ok(a.moods.some(x => x.kind === 'proud') && b.moods.some(x => x.kind === 'sore' && x.about === a.id));
});

test('something unexplained in the night is left for the bold, and a plain answer ends it', () => {
  const state = lively(), { world, actors } = state, events = [];
  advance(state);
  world.minute = 8 * 60;
  waiting(actors[0], place(state.map, 'barn'), world.minute);
  assert.notEqual(beginIncident('mystery', state, (type, text, ids, outcome) => events.push({ type, text, outcome })), false);
  const m = Object.values(book(world).matters).find(x => x.kind === 'mystery'), site = place(state.map, m.data.place);
  assert.ok(m.data.open.length && events[0].outcome.notable >= 5);
  const watcher = byId(state, m.data.open[0]);
  waiting(watcher, site, world.minute);
  assert.equal(offered(watcher, state).size, 0, 'nobody keeps watch in the morning');
  world.minute = 19 * 60;
  waiting(watcher, site, world.minute);
  const id = 'matter:' + m.id + ':watch';
  assert.ok(offered(watcher, state).has(id));
  const timid = actors.find(x => !m.data.open.includes(x.id));
  if (timid) { waiting(timid, site, world.minute); assert.equal(offered(timid, state).size, 0); }
  assert.ok(startChosen(watcher, state, id, { id: 'watch' }));
  const seen = [];
  for (let i = 0; i < 60 && watcher.action.kind === 'matter'; i++) seen.push(...advance(state));
  const [found] = happened(seen, 'mystery');
  assert.match(found.text, / and found /);
  assert.equal(Boolean(book(world).matters[m.id]), found.outcome.tone === 'sour', 'a watcher who found nothing leaves it open');
});

test('a newcomer is called on, and a loaf goes round to a cottage without breakfast', () => {
  const state = lively(), { world, map, actors } = state;
  advance(state, DAY + 9 * 60 - state.world.minute % DAY);
  // The village's own record of an arrival opens the door to a welcome.
  const comer = actors.at(-1), caller = actors.find(x => x.home !== comer.home), hall = place(map, 'hall');
  stepVillage(state, { externalActions: true, minutes: 0 });
  const open = () => Object.values(book(world).matters);
  openMatter(state, 'newcomer', { owner: null, hours: 46, data: { id: comer.id, name: comer.name, called: [], open: actors.filter(x => x !== comer && x.home !== comer.home).map(x => x.id) }, nudge: false });
  const welcome = open().find(x => x.kind === 'newcomer');
  for (const x of [comer, caller]) waiting(x, hall, world.minute);
  const id = 'matter:' + welcome.id + ':call';
  assert.ok(offered(caller, state).has(id) && !offered(comer, state).has(id));
  assert.ok(startChosen(caller, state, id, { id: 'call' }));
  const events = [];
  for (let i = 0; i < 40 && caller.action.kind === 'matter'; i++) { waiting(comer, hall, world.minute); events.push(...advance(state)); }
  assert.match(happened(events, 'newcomer')[0].text, /was the first to call on /);
  assert.ok(comer.moods.some(x => x.kind === 'grateful' && x.about === caller.id));
  assert.ok(mattersOf(world, comer, 'thanks').length, 'the welcome is owed a return');
  // A loaf given is a loaf the giver no longer has.
  const homes = Object.keys(world.cottages), poor = homes.find(h => actors.some(x => x.home === h)), giver = actors.find(x => x.home !== poor && world.cottages[x.home]);
  world.cottages[giver.home].larder = 4; world.cottages[poor].larder = 0;
  const hungry = openMatter(state, 'hungry', { owner: null, hours: 12, data: { home: poor, whose: 'the Barrows’', open: actors.filter(x => x.home !== poor).map(x => x.id) }, nudge: false });
  waiting(giver, hall, world.minute);
  const loaf = 'matter:' + hungry.id + ':loaf';
  const donor = world.cottages[giver.home], recipient = world.cottages[poor];
  const child = { born: world.minute - DAY * 380 };
  const previous = donor.children;
  donor.children = [child, child, child, child];
  assert.ok(!offered(giver, state).has(loaf), 'the four loaves are needed at home');
  donor.children = previous;
  Object.assign(recipient, { hungry: 1, children: [child], larder: 1 });
  assert.ok(!offered(giver, state).has(loaf), 'restocking the larder ends the need for a gift');
  recipient.larder = 0;
  assert.ok(offered(giver, state).has(loaf));
  assert.ok(startChosen(giver, state, loaf, { id: 'loaf' }));
  const total = () => world.cottages[giver.home].larder + world.cottages[poor].larder, was = total();
  const given = [];
  for (let i = 0; i < 60 && giver.action.kind === 'matter'; i++) given.push(...advance(state));
  assert.equal(happened(given, 'hungry').length, 1);
  assert.equal(world.cottages[poor].larder >= 1, true);
  assert.ok(total() <= was, 'no bread is made by the giving');
  assert.ok(!book(world).matters[hungry.id]);
});

test('a private outing must be chosen and witnessed before someone can follow it', () => {
  const state = lively(), { world, actors, map } = state, emitted = [];
  world.minute = 18 * 60;
  for (const x of actors) waiting(x, place(map, 'hall'), world.minute);
  beginIncident('secret', state, (...args) => emitted.push(args));
  const m = Object.values(book(world).matters).find(x => x.kind === 'secret');
  const owner = byId(state, m.owner), follower = actors.find(a => a !== owner), site = place(map, m.data.place);
  const id = 'matter:' + m.id + ':';
  assert.equal(emitted.length, 0);
  assert.ok(!offered(follower, state).has(id + 'follow'));
  waiting(owner, site, world.minute);
  waiting(follower, site, world.minute);
  assert.ok(startChosen(owner, state, id + 'practice', { id: 'practice' }));
  const visit = advance(state, 60);
  assert.ok(happened(visit, 'secret').some(e => e.text.includes(follower.name + ' saw ' + owner.name)));
  assert.ok(happened(visit, 'secret').every(e => e.outcome.actionTraceId === 'practice'));
  assert.ok(offered(follower, state).has(id + 'follow'));
  const next = structuredClone(state);
  waiting(owner, place(map, owner.home), world.minute);
  assert.ok(startChosen(follower, state, id + 'follow', { id: 'watch' }));
  assert.ok(happened(advance(state, 30), 'secret').some(e => e.text.includes('saw nothing') && e.outcome.actionTraceId === 'watch'));
  assert.ok(book(world).matters[m.id]);
  next.world.minute += 1440;
  const host = byId(next, owner.id), guest = byId(next, follower.id);
  for (const x of [host, guest]) waiting(x, site, next.world.minute);
  assert.ok(startChosen(host, next, id + 'practice', { id: 'second' }));
  // The owner finishes before the watcher does. Their earlier overlap is enough.
  advance(next, 48);
  assert.ok(startChosen(guest, next, id + 'follow', { id: 'watch' }));
  assert.ok(happened(advance(next, 30), 'secret').some(e => e.text.includes('found ' + host.name) && e.outcome.actionTraceId === 'watch'));
  assert.equal(book(next.world).matters[m.id], undefined);
  assert.ok(!book(next.world).say?.some(request => request.kind === 'secret'));
});

test('confiding about a private outing records who told the friend', () => {
  const state = lively(), { world, map, actors: [owner, friend] } = state;
  world.minute = 16 * 60;
  const hall = place(map, 'hall');
  waiting(owner, hall, world.minute);
  settled(friend, hall);
  bond(state, owner, friend, 100, { earned: true });
  const m = openMatter(state, 'secret', { owner, hours: 72,
    data: { which: 0, place: 'wood', placeName: 'Coppice', visits: 1, open: [], went: [] } });
  assert.ok(startChosen(owner, state, 'matter:' + m.id + ':tell', { id: 'confidence' }));
  const event = happened(advance(state, 20), 'secret').find(e => e.outcome.thread === m.id);
  assert.equal(event.outcome.toldBy, owner.id);
  assert.equal(event.outcome.learnedBy, friend.id);
  assert.equal(event.outcome.actionTraceId, 'confidence');
  assert.ok(friend.memories.some(memory => memory.thread === m.id && memory.toldBy === owner.id));
});

test('an anonymous gift has to be delivered and discovered before a resident can watch for its giver', () => {
  const state = lively(), { world, actors: [owner, giver], map } = state;
  world.minute = 420;
  delete owner.spouse;
  delete giver.spouse;
  const site = place(map, owner.home);
  const m = openMatter(state, 'admirer', { owner, other: giver, hours: 96, data: { left: [], found: 0 } });
  const id = 'matter:' + m.id + ':';
  waiting(owner, place(map, 'hall'), world.minute);
  waiting(giver, site, world.minute);
  assert.equal(offered(owner, state).has(id + 'watch'), false);
  assert.ok(startChosen(giver, state, id + 'leave', { id: 'gift' }));
  advance(state, 15);
  assert.equal(m.data.left.length, 1);
  assert.equal(m.data.found, 0);
  waiting(owner, site, world.minute);
  advance(state);
  assert.equal(m.data.found, 1);
  assert.ok(offered(owner, state).has(id + 'watch'));
  waiting(giver, place(map, 'hall'), world.minute);
  assert.ok(startChosen(owner, state, id + 'watch', { id: 'watch' }));
  assert.equal(happened(advance(state, 32), 'admirer').length, 0);
  assert.ok(book(world).matters[m.id]);
});

test('a leaked confidence that never reaches its owner cannot cause a confrontation', () => {
  const state = lively(), { world, actors: [owner, other], map } = state;
  world.minute = 600;
  for (const actor of [owner, other]) waiting(actor, place(map, 'hall'), world.minute);
  const m = openMatter(state, 'slip', { owner, other, hours: 72, data: { via: 'a neighbour' } });
  world.minute += 240;
  assert.equal(offered(owner, state).has('matter:' + m.id + ':confront'), false);
  m.data.learned = true;
  assert.ok(offered(owner, state).has('matter:' + m.id + ':confront'));
});

test('only a participant or previous listener can pass along a tale', () => {
  const { world, actors: [a, b, c] } = lively();
  talk(world, 'an otter was seen', [a.id]);
  world.minute += 120;
  assert.equal(fresh(world, b, c).length, 0);
  const [story] = fresh(world, a, b);
  story.heard.push(b.id);
  assert.equal(fresh(world, b, c)[0].id, story.id);
  assert.equal(fresh(world, a, b).length, 0);
});

test('a neighbour present for a quarrel can tell it, while a sleeper and an absent neighbour cannot', () => {
  const state = lively(), { world, actors: [a, b, witness, sleeper, absent, listener], map } = state;
  const hall = place(map, 'hall');
  world.minute = 600;
  for (const actor of [a, b, witness, sleeper]) waiting(actor, hall, world.minute);
  settled(sleeper, hall, 180, 'rest');
  waiting(absent, hall, world.minute);
  absent.position.x += 30;
  waiting(listener, hall, world.minute);
  listener.position.x += 50;
  feel(a, 'sore', world.minute, 30, 'a quarrel', b);
  feel(b, 'sore', world.minute, 30, 'a quarrel', a);
  const events = [], emit = (type, text, ids, outcome) => events.push({ text, outcome });
  for (let i = 0; i < 80 && !happened(events, 'quarrel').length; i++) meet(a, b, state, { site: hall, where: ' at the Hall' }, emit);
  const [argument] = happened(events, 'quarrel');
  const story = book(world).talk.find(item => item.thread === argument.outcome.thread);
  world.minute += 120;
  assert.ok(fresh(world, witness, listener).includes(story));
  for (const actor of [sleeper, absent]) assert.ok(!fresh(world, actor, listener).includes(story));
  assert.ok(argument.outcome.memoryRecipients.includes(witness.id));
});

test('a rumour names the neighbour who actually carried it to its subject', () => {
  const state = lively(), { world, actors, map } = state, events = [];
  const emit = (type, text, ids, outcome) => events.push({ text, outcome, ids });
  world.minute = 9 * 60;
  assert.notEqual(beginIncident('rumour', state, emit), false);
  const m = Object.values(book(world).matters).find(x => x.kind === 'rumour');
  const item = book(world).talk.find(t => t.id === m.data.talk);
  const source = byId(state, m.other), subject = byId(state, m.owner), hall = place(map, 'hall');
  for (const actor of actors) waiting(actor, hall, world.minute);
  world.minute += 120;
  const carry = (a, b) => {
    for (let i = 0; i < 80 && !item.heard.includes(b.id); i++) meet(a, b, state, { site: hall, where: ' at the Hall' }, emit);
    return item.heard.includes(b.id);
  };
  const neighbours = actors.filter(a => a !== subject && a !== source && carry(source, a));
  tickMatters(state, emit);
  assert.equal(m.stage, 'open');
  const teller = neighbours.find(a => carry(a, subject));
  assert.ok(teller);
  tickMatters(state, emit);
  assert.equal(m.stage, 'heard');
  assert.ok(events.at(-1).text.includes('has heard from ' + teller.name + ' what is being said'));
  assert.deepEqual(events.at(-1).ids, [subject.id, teller.id]);
  assert.equal(events.at(-1).outcome.learnedBy, subject.id);
  assert.equal(events.at(-1).outcome.toldBy, teller.id);
  const delivered = events.find(e => e.outcome?.thread === m.id && e.outcome.learnedBy === subject.id);
  assert.equal(delivered.outcome.toldBy, teller.id);
});

test('the same pilot deadline survives restarts and clears an in-flight activity at the boundary', () => {
  const state = lively(), { world, actors: [actor, other] } = state;
  configureHappenings(world, 'pilot');
  const end = world.happeningsPilot.end;
  assert.equal(end - world.minute, 7 * DAY);
  world.minute = end - 1;
  configureHappenings(world, 'pilot');
  const m = openMatter(state, 'thanks', { owner: actor, other, data: { forWhat: 'helping' } });
  actor.action = { kind: 'matter', matterId: m.id, response: 'return', target: other.home, label: 'Visiting', phase: 'working', remaining: 1 };
  actor.needs.tedium = 94;
  assert.equal(advance(state).some(e => e.outcome?.happening), false);
  assert.equal(world.happenings, undefined);
  assert.equal(actor.needs.tedium, undefined);
  assert.ok(!availableActions(actor, state).has('matter:' + m.id + ':return'));
  assert.equal(actor.action.kind === 'matter', false);
  configureHappenings(world, 'pilot');
  assert.equal(world.happenings, undefined);
  assert.equal(world.happeningsPilot.end, end);
});

test('firsthand discoveries, opposing stances and broken promises remain public while repeated reports fade', () => {
  const { world } = lively();
  const reports = [
    ['observation', { discoveredForage: 'hazels' }],
    ['civic', { civic: 'position', proposalKey: 'cottage', position: 'support' }],
    ['civic', { civic: 'position', proposalKey: 'cottage', position: 'oppose' }],
    ['social', { verb: 'broken', requestId: 'bake' }],
    ['social', { verb: 'share', fact: { id: 'oven-1' } }],
    ['social', { verb: 'share', fact: { id: 'oven-1' } }]
  ].map(([type, outcome], i) => ({ type, outcome, minute: world.minute + i, text: 'Entry ' + String.fromCharCode(65 + i) }));
  judge(world, reports);
  assert.deepEqual(reports.map(e => e.salience >= PUBLIC), [true, true, true, true, true, false]);
});

test('a strayed beast is kept by whoever takes it in until its owner comes', () => {
  const state = lively(), { world, actors } = state, events = [], emit = (type, text, actorIds, outcome) => events.push({ type, text, actorIds, outcome });
  advance(state);
  world.minute = 9 * 60;
  const green = place(state.map, 'green');
  for (const x of actors) waiting(x, green, world.minute);
  assert.notEqual(beginIncident('stray', state, emit), false);
  const m = Object.values(book(world).matters).find(x => x.kind === 'stray'), keeper = byId(state, m.data.open[0]), other = byId(state, m.data.open[1]);
  const id = 'matter:' + m.id + ':take';
  assert.ok(offered(keeper, state).has(id) && offered(other, state).has(id));
  assert.ok(startChosen(keeper, state, id, { id: 'take' }));
  const taken = [];
  for (let i = 0; i < 40 && keeper.action.kind === 'matter'; i++) taken.push(...advance(state));
  assert.match(happened(taken, 'stray')[0].text, / caught the strayed /);
  assert.equal(offered(other, state).size, 0, 'it is spoken for');
  assert.equal(m.owner, keeper.id);
  const later = advance(state, m.data.comesAt - world.minute + 1);
  const end = happened(later, 'stray').at(-1);
  assert.match(end.text, /came looking for his|came for his|slipped the tether/);
  assert.equal(book(world).matters[m.id], undefined);
});

test('an errand is run to where the person is, and holds once the two have met', () => {
  const state = lively(), { world, map, actors: [debtor, creditor] } = state, hall = place(map, 'hall'), green = place(map, 'green');
  world.minute = 10 * 60;
  waiting(debtor, hall, world.minute);
  const thanks = () => openMatter(state, 'thanks', { owner: debtor, other: creditor, hours: 60, data: { forWhat: 'a mended gate' }, nudge: false });
  let m = thanks(), id = 'matter:' + m.id + ':return';
  world.minute += 240;
  // Nobody sets out after someone who is about to move on, or who is already on the road.
  settled(creditor, green, 2);
  assert.equal(offered(debtor, state).has(id), false);
  settled(creditor, green);
  creditor.action.phase = 'travelling';
  assert.equal(offered(debtor, state).has(id), false);
  settled(creditor, green);
  assert.equal(offered(debtor, state).get(id).target, green.id, 'the creditor is on the green, away from home');
  assert.ok(startChosen(debtor, state, id, { id: 'thanks' }));
  const events = [];
  for (let i = 0; i < 200 && debtor.action.kind === 'matter'; i++) {
    // Once the two have met, the one called on is free to go about their day.
    if (debtor.action.met != null) settled(creditor, hall);
    events.push(...advance(state));
  }
  assert.equal(happened(events, 'thanks').length, 1);
  assert.equal(happened(events, 'missedMeeting').length, 0);
  assert.equal(book(world).matters[m.id], undefined);
  // Someone who has gone before the caller arrives was not met, and the errand stays open.
  m = thanks(); id = 'matter:' + m.id + ':return';
  world.minute += 240;
  m.since = world.minute - 240;
  waiting(debtor, hall, world.minute);
  settled(creditor, green);
  assert.ok(startChosen(debtor, state, id, { id: 'thanks-again' }));
  settled(creditor, place(map, creditor.home));
  const missed = [];
  for (let i = 0; i < 200 && debtor.action.kind === 'matter'; i++) missed.push(...advance(state));
  assert.equal(happened(missed, 'thanks').length, 0);
  assert.equal(happened(missed, 'missedMeeting').length, 1);
  assert.ok(book(world).matters[m.id]);
});

test('a neighbour laid up in bed can be looked in on where they lie', () => {
  const state = lively(), { world, map, actors: [owner, caller] } = state, cottage = place(map, owner.home);
  world.minute = 10 * 60;
  const m = openMatter(state, 'laidUp', { owner, hours: 26, data: { why: 'is ill at home', open: [caller.id], came: [] }, nudge: false });
  waiting(caller, place(map, 'hall'), world.minute);
  const id = 'matter:' + m.id + ':visit';
  settled(owner, cottage, 1, 'rest');
  assert.equal(offered(caller, state).has(id), false, 'the patient will be up before the visitor arrives');
  settled(owner, cottage, 300, 'rest');
  const visit = offered(caller, state).get(id);
  assert.equal(visit.target, cottage.id);
  assert.ok(startChosen(caller, state, id, { id: 'visit' }));
  const events = [];
  for (let i = 0; i < 200 && caller.action.kind === 'matter'; i++) { settled(owner, cottage, 300, 'rest'); events.push(...advance(state)); }
  assert.match(happened(events, 'laidUp')[0].text, / looked in on /);
  assert.equal(happened(events, 'missedMeeting').length, 0);
  assert.deepEqual(m.data.came, [caller.id]);
});

test('telling a dream counts when the listener was beside the speaker at the choice and leaves before the end', () => {
  const state = lively(), { world, map, actors: [speaker, listener] } = state, hall = place(map, 'hall');
  world.minute = 9 * 60;
  for (const actor of [speaker, listener]) waiting(actor, hall, world.minute);
  const matter = openMatter(state, 'dream', { owner: speaker, other: listener, data: { dream: 'the river rising' } });
  assert.ok(startChosen(speaker, state, 'matter:' + matter.id + ':tell', { id: 'dream' }));
  settled(listener, place(map, listener.home));
  const events = advance(state, 20);
  assert.equal(happened(events, 'dream').length, 1);
  assert.equal(happened(events, 'missedMeeting').length, 0);
  assert.equal(book(world).matters[matter.id], undefined);
});

test('a trick is only a thought until the joker goes and plays it on an unwatched cottage', () => {
  const state = lively(), { world, map, actors } = state, hall = place(map, 'hall');
  world.minute = 7 * 60;
  for (const x of actors) waiting(x, hall, world.minute);
  const begun = [];
  assert.ok(beginIncident('joke', state, (type, text, actorIds, outcome) => begun.push({ text, outcome })));
  assert.equal(begun.length, 0, 'nothing has happened yet');
  const m = Object.values(book(world).matters).find(x => x.kind === 'joke');
  assert.equal(m.stage, 'planned');
  const joker = byId(state, m.other), victim = byId(state, m.owner), cottage = place(map, victim.home), id = 'matter:' + m.id + ':play';
  assert.equal(offered(victim, state).size, 0, 'the one it is meant for knows nothing of it');
  waiting(victim, cottage, world.minute);
  assert.equal(offered(joker, state).has(id), false, 'not with somebody at home to see');
  waiting(victim, hall, world.minute);
  const visitor = actors.find(person => person !== joker && person.home !== victim.home);
  waiting(visitor, cottage, world.minute);
  assert.equal(offered(joker, state).has(id), false, 'a visitor can see the trick too');
  waiting(visitor, hall, world.minute);
  const child = {};
  settled(child, cottage, 30, 'chore');
  const household = world.cottages[victim.home];
  (household.children ??= []).push(child);
  assert.equal(offered(joker, state).has(id), false, 'a child doing chores can see it');
  household.children.pop();
  assert.equal(offered(joker, state).get(id).target, victim.home);
  assert.ok(startChosen(joker, state, id, { id: 'trick' }));
  const played = [];
  for (let i = 0; i < 200 && joker.action.kind === 'matter'; i++) played.push(...advance(state));
  assert.equal(happened(played, 'joke').length, 1);
  assert.ok(happened(played, 'joke')[0].text.startsWith(joker.name + ' '));
  assert.equal(m.stage, 'undiscovered');
  waiting(joker, hall, world.minute);
  waiting(victim, cottage, world.minute);
  assert.match(happened(advance(state), 'joke')[0].text, / discovered the .+ at home\.$/);
  assert.equal(m.stage, 'unknown');
});

test('a trick that is never played leaves no trace, and one played under its owner’s eye is known at once', () => {
  const state = lively(), { world, map, actors: [victim, joker] } = state, hall = place(map, 'hall'), cottage = place(map, victim.home);
  world.minute = 7 * 60;
  for (const x of state.actors) waiting(x, hall, world.minute);
  const plan = hours => openMatter(state, 'joke', { owner: victim, other: joker, hours, stage: 'planned', nudge: false,
    data: { deed: 'put a dead mole in my dinner pail', said: 'put a dead mole in ' + victim.name + '’s dinner pail', short: 'mole in the dinner pail', round: 0 } });
  const idle = plan(1);
  assert.equal(happened(advance(state, 62), 'joke').length, 0);
  assert.equal(book(world).matters[idle.id], undefined);
  const m = plan(30);
  for (const x of state.actors) waiting(x, hall, world.minute);
  assert.ok(startChosen(joker, state, 'matter:' + m.id + ':play', { id: 'trick' }));
  const played = [];
  for (let i = 0; i < 200 && joker.action.kind === 'matter'; i++) {
    if (joker.action.phase === 'working') waiting(victim, joker.action.seenByVictim ? hall : cottage, world.minute);
    played.push(...advance(state));
  }
  assert.match(happened(played, 'joke')[0].text, / came home in time to see who did it\.$/);
  assert.equal(m.stage, 'known');
  assert.equal(victim.action.target, hall.id, 'the victim left again before the joker finished');
});
