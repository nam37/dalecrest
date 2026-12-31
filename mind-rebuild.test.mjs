import test from 'node:test';
import assert from 'node:assert/strict';
import { availableActions, createVillage, locationsOf, stepVillage } from './sim.mjs';
import { configureMindRebuild, quietPilot } from './engine/agency-mode.mjs';
import { shapeActionMenu } from './engine/action-menu.mjs';
import { place } from './engine/roads.mjs';
import { conversationChoices, expireHelp, finishConversation, noteWork, recordPrivateReview, settleHelp, socialContext } from './engine/exchanges.mjs';
import { inspectOven, observeGrain } from './engine/observations.mjs';
import { keepShelves } from './engine/storehouse.mjs';
import { remember } from './engine/memory.mjs';
import { recalledFor } from './decisions.mjs';
import { startChosenAction } from './action-turns.mjs';
import { reviewRequest, settleReview } from './goal-reviews.mjs';
import { publicVillage, residentData } from './village-feed.mjs';

const seed = createVillage(26111, { happenings: true, interests: true, personalAgency: true });
const noop = () => {};
const actor = (s, id) => s.actors.find(a => a.id === id);
function move(s, a, site = 'oven') {
  const [x, y] = place(s.map, site).at;
  a.position = { x, y };
  a.action = { kind: 'waiting', phase: 'waiting', since: s.world.minute, remaining: 0, target: site };
}
function fixture(mode = 'quiet') {
  const s = structuredClone(seed), w = s.world;
  w.minute = 10 * 1440 + 600;
  configureMindRebuild(w, mode);
  stepVillage(s, { minutes: 0, externalActions: true, allowImmigration: false });
  Object.assign(w.supplies, { grain: 30, flour: 0, bread: 24, wood: 40 });
  for (const a of s.actors) {
    move(s, a, a.home);
    Object.assign(a.needs, { hunger: 10, cold: 0, fatigue: 12, loneliness: 12 });
    a.instructions = {};
  }
  const asker = actor(s, 'mabel'), helper = actor(s, 'hugh');
  move(s, asker);
  move(s, helper);
  return { s, w, asker, helper };
}
function offers(s, a) {
  const menu = new Map();
  conversationChoices(a, s, menu);
  return [...menu.values()];
}
const asks = (s, a) => offers(s, a).filter(o => o.verb === 'ask' && o.item === 'flour');
const reviews = (s, a) => offers(s, a).filter(o => o.update);
function perform(s, a, option, emit = noop) {
  assert.ok(option, 'expected an available option');
  a.action = option;
  if (option.kind === 'review') recordPrivateReview(a, s.world.minute, emit, s.world);
  else finishConversation(a, s, emit);
  move(s, a);
}
function count(s, a, flour) {
  s.world.supplies.flour = flour;
  inspectOven(a, place(s.map, 'oven'), s.world, noop);
}
function request({ s, w, asker, helper }) {
  count(s, asker, 0);
  perform(s, asker, asks(s, asker).find(o => o.friendId === helper.id));
  return Object.values(asker.helpBook)[0];
}

test('7I.0 starts off, scopes changes to named residents and does not publish private controls', () => {
  const { s, w, asker, helper } = fixture('0');
  const menu = a => shapeActionMenu(a, s, availableActions(a, s));
  const original = menu(asker);
  assert.equal(w.mindRebuild, undefined);
  for (const bad of [true, 'yes', 'quiet:', 'quiet:*,', 'quietly']) assert.equal(configureMindRebuild(w, bad), false);
  assert.ok(configureMindRebuild(w, 'quiet:mabel,robin'));
  assert.equal(menu(asker).audit.mindRebuild, 'quiet');
  assert.equal(menu(helper).audit.mindRebuild, undefined);
  assert.equal(publicVillage(s).world.mindRebuild, undefined);
  const example = structuredClone(asker);
  example.sheet = { version: 1, wants: ['private wish'] };
  example.observations = { settledAppeals: { flour: { count: 0 } } };
  assert.equal(residentData(example).sheet, undefined);
  assert.equal(residentData(example).observations.settledAppeals, undefined);
  assert.equal(publicVillage({ ...s, actors: [example] }).actors[0].sheet, undefined);
  assert.equal(example.sheet.wants[0], 'private wish');
  assert.ok(configureMindRebuild(w, '0'));
  assert.deepEqual(menu(asker), original);
  w.personalAgency = 'recall';
  configureMindRebuild(w, 'quiet');
  assert.equal(quietPilot(w, asker), false);
});

test('a delivered withdrawal settles the latest reading across millers, a reload and another day', () => {
  const f = fixture('quiet:mabel'), { s, w, asker } = f;
  const r = request(f);
  w.minute += 10;
  count(s, asker, 1);
  perform(s, asker, reviews(s, asker).find(o => o.verb === 'release'));
  assert.equal(asker.helpBook[r.id].status, 'released');
  assert.equal(w.helpRequests[r.id], undefined);
  const other = actor(s, 'robin');
  other.trade = 'mill';
  w.minute += 400;
  count(s, asker, 1);
  assert.equal(asks(s, asker).length, 0);
  const copy = JSON.parse(JSON.stringify(s)), a = actor(copy, asker.id);
  copy.world.minute += 1440;
  count(copy, a, 1);
  assert.equal(asks(copy, a).length, 0);
  configureMindRebuild(copy.world, '0');
  assert.ok(asks(copy, a).length, 'ordinary retry rules after switching off');
  w.minute++;
  count(s, asker, 4);
  assert.equal(asks(s, asker).length, 0);
  w.minute++;
  count(s, asker, 1);
  assert.equal(asks(s, asker).length, 2, '1 -> 4 -> 1 really changed');
});

test('a failed withdrawal leaves an open request, and the evidence remains available', () => {
  const f = fixture(), { s, w, asker, helper } = f;
  const r = request(f);
  w.minute++;
  count(s, asker, 2);
  const release = reviews(s, asker).find(o => o.verb === 'release');
  move(s, helper, helper.home);
  perform(s, asker, release);
  assert.equal(w.helpRequests[r.id].status, 'asked');
  assert.equal(asker.observations.settledAppeals, undefined);
  assert.equal(asks(s, asker).length, 0);
  move(s, helper);
  assert.ok(reviews(s, asker).some(o => o.verb === 'release'));
});

test('a real deadline reopens retained evidence once and urgent hunger still lets the resident eat', () => {
  const f = fixture(), { s, w, asker } = f;
  const r = request(f);
  w.minute++;
  count(s, asker, 1);
  perform(s, asker, reviews(s, asker).find(o => o.verb === 'retain'));
  w.minute += 50;
  count(s, asker, 1);
  assert.deepEqual(reviews(s, asker), []);
  asker.needs.hunger = 90;
  assert.ok([...availableActions(asker, s).values()].some(o => o.kind === 'food'));
  assert.equal(reviews(s, asker)[0].update.reason, 'hardship');
  perform(s, asker, reviews(s, asker).find(o => o.verb === 'defer'));
  assert.deepEqual(reviews(s, asker), []);
  w.minute = r.due - 90;
  const late = reviews(s, asker);
  assert.equal(late[0].update.reason, 'deadline');
  assert.equal(late[0].update.observedAt, r.since + 1);
  perform(s, asker, late.find(o => o.verb === 'retain'));
  assert.deepEqual(reviews(s, asker), []);
  assert.ok(!JSON.stringify(publicVillage(s)).includes('appealReview'));
});

test('a deadline can refer to the original dated evidence, without inventing a new count', () => {
  const f = fixture(), { s, w, asker } = f;
  const r = request(f);
  assert.deepEqual(reviews(s, asker), []);
  w.minute = r.due - 89;
  const option = reviews(s, asker).find(o => o.verb === 'defer');
  assert.equal(option.update.factId, r.evidence);
  assert.equal(option.update.observedAt, r.basedOn.minute);
  perform(s, asker, option);
  assert.equal(r.update, undefined);
  assert.deepEqual(reviews(s, asker), []);
  w.minute++;
  count(s, asker, 0);
  assert.deepEqual(reviews(s, asker), [], 'confirming the original count cannot trigger a second deadline');
  w.minute++;
  count(s, asker, 1);
  assert.ok(reviews(s, asker).length, 'new evidence during the same deadline still matters');
});

test('news of a delivery retires the old low reading until the asker sees a shortage again', () => {
  const f = fixture(), { s, w, asker, helper } = f;
  request(f);
  perform(s, helper, offers(s, helper).find(o => o.verb === 'decline'));
  w.minute++;
  noteWork(helper, w, 'Flour delivered.', { flour: 3 });
  perform(s, helper, offers(s, helper).find(o => o.verb === 'share' && o.friendId === asker.id && o.fact.produced));
  assert.equal(asks(s, asker).length, 0);
  w.minute++;
  count(s, asker, 0);
  assert.ok(asks(s, asker).length);
});

test('the barn check survives new hardship and an unseen refill. Handling the grain makes it known', () => {
  const f = fixture(), { s, w, asker, helper } = f;
  request(f);
  w.supplies.grain = 0;
  perform(s, helper, offers(s, helper).find(o => o.verb === 'decline'));
  w.minute += 400;
  count(s, asker, 0);
  assert.equal(asks(s, asker).length, 0);
  w.supplies.grain = 20;
  assert.equal(asks(s, asker).length, 0);
  observeGrain(asker, s, 'harvest');
  assert.ok(asks(s, asker).length);
  w.supplies.grain = 0;
  asker.needs.hunger = 90;
  assert.equal(asks(s, asker).length, 0);
  const { audit } = shapeActionMenu(asker, s, availableActions(asker, s));
  assert.ok(!Object.values(audit.protected).includes('oven_check'));
});

test('a declined request can reopen on personal hardship even on the original reading', () => {
  const f = fixture(), { s, w, asker, helper } = f;
  request(f);
  perform(s, helper, offers(s, helper).find(o => o.verb === 'decline'));
  w.minute++;
  assert.equal(asks(s, asker).length, 0);
  asker.needs.hunger = 80;
  perform(s, asker, asks(s, asker)[0]);
  perform(s, helper, offers(s, helper).find(o => o.verb === 'decline'));
  w.minute++;
  assert.equal(asks(s, asker).length, 0, 'still hungry is not another change');
});

test('both prompts skip identical counts, keep changed ones and preserve the underlying memories', () => {
  const { s, w, asker } = fixture();
  asker.memories = [];
  remember(asker, w.minute - 5, 'A neighbour showed me a new stitch.', [asker.id], 'social', { happening: 'pastime' });
  count(s, asker, 0);
  const first = asker.memories.at(-1);
  w.minute++;
  count(s, asker, 0);
  const again = asker.memories.at(-1);
  w.minute++;
  count(s, asker, 2);
  const changed = asker.memories.at(-1);
  const recent = () => recalledFor(asker, w, [], {}).map(m => m.id);
  const review = () => JSON.parse(JSON.parse(reviewRequest(asker, s, locationsOf(s.map, s.actors)).body).messages[0].content);
  const keys = () => review().observations.map(o => o.key);
  assert.deepEqual(recent(), [asker.memories[0].id, first.id, changed.id]);
  assert.ok(!keys().includes(asker.id + ':' + again.id));
  assert.ok(keys().includes(asker.id + ':' + changed.id));
  keepShelves(asker, w, s.actors);
  w.minute++;
  keepShelves(asker, w, s.actors);
  const repeatedShelf = asker.memories.at(-1);
  assert.equal(repeatedShelf.routineCount, true);
  assert.ok(!keys().includes(asker.id + ':' + repeatedShelf.id));
  w.minute++;
  w.supplies.bread = 0;
  keepShelves(asker, w, s.actors);
  assert.ok(keys().includes(asker.id + ':' + asker.memories.at(-1).id));
  assert.equal(asker.observations.storehouse.stock.bread, 0);
  const saved = structuredClone(asker);
  configureMindRebuild(w, '0');
  assert.ok(keys().includes(asker.id + ':' + again.id));
  assert.ok(keys().includes(asker.id + ':' + repeatedShelf.id));
  assert.deepEqual(asker, saved);
});

test('hearing an unchanged shelf count neither wakes the listener nor fills a slot in personal recall', () => {
  const { s, w, asker, helper } = fixture();
  keepShelves(asker, w, s.actors);
  w.minute++;
  keepShelves(helper, w, s.actors);
  const before = asker.lastSocialNews;
  const tell = () => perform(s, helper, offers(s, helper).find(o =>
    o.verb === 'share' && o.fact.topic === 'store' && o.friendId === asker.id));
  tell();
  assert.equal(asker.lastSocialNews, before);
  assert.equal(asker.reports.store.heardAt, w.minute);
  assert.ok(!recalledFor(asker, w, [], {}).includes(asker.memories.at(-1)));
  assert.equal(socialContext(asker, w.minute, new Map(), w).heard, undefined);
  w.minute++;
  w.supplies.bread = 0;
  keepShelves(helper, w, s.actors);
  tell();
  assert.equal(asker.lastSocialNews, w.minute);
  assert.ok(recalledFor(asker, w, [], {}).includes(asker.memories.at(-1)));
});

test('ordinary reports stay local, fresh shortages can reach the miller, and proof still reaches the asker', () => {
  const f = fixture(), { s, w, asker, helper } = f;
  const other = actor(s, 'robin');
  noteWork(other, w, 'Finished a shift.', { water: 4 });
  const news = () => offers(s, other).filter(o => o.verb === 'share' && o.friendId === asker.id);
  assert.equal(news().length, 0);
  move(s, other);
  assert.equal(news().length, 1);
  w.minute += 1441;
  assert.equal(news().length, 0);
  move(s, helper, helper.home);
  count(s, asker, 0);
  assert.ok(offers(s, asker).some(o => o.verb === 'share' && o.friendId === helper.id));
  move(s, helper);
  const r = request(f);
  perform(s, helper, offers(s, helper).find(o => o.verb === 'accept'));
  w.minute += 1;
  count(s, asker, 1);
  const release = reviews(s, asker).find(o => o.verb === 'release');
  helper.action = { commitmentId: r.id, job: 'mill' };
  const delta = { flour: r.quantity };
  noteWork(helper, w, 'Ground a batch for the baker.', delta);
  const events = [], emit = (...args) => events.push(args[3]);
  settleHelp(helper, s, delta, emit);
  settleHelp(helper, s, delta, emit);
  assert.equal(events.filter(e => e.verb === 'kept').length, 1);
  perform(s, asker, release);
  assert.equal(helper.helpBook[r.id].status, 'kept');
  w.minute += 1441;
  expireHelp(s, emit);
  move(s, helper, helper.home);
  noteWork(helper, w, 'Worked again.', { flour: 3 });
  const proof = offers(s, helper).find(o => o.fact?.kept && o.friendId === asker.id);
  move(s, helper);
  perform(s, helper, proof);
  assert.equal(asker.requestMemories.find(m => m.id === r.id).status, 'kept');
  assert.equal(helper.requestMemories.find(m => m.id === r.id).reportedToAsker, true);
  assert.ok(!offers(s, helper).some(o => o.fact?.kept && o.friendId === asker.id));
});

test('a switch supersedes unstarted actions and model reviews without rewriting goals or their evidence', async () => {
  const { s, w, asker } = fixture();
  const now = w.minute;
  asker.reviewDue = { since: now, why: 'needs direction' };
  const ticket = { actor_id: asker.id, decision_since: now, menu_audit: { mindRebuild: 'quiet' } };
  const claim = { actorId: asker.id, id: 123, since: now, mindRebuild: 'quiet' };
  configureMindRebuild(w, '0');
  const saved = structuredClone(s);
  const result = await startChosenAction(null, ticket, 'any', s, noop);
  assert.equal(result.status, 'superseded');
  const receipt = [];
  const db = { query: async (sql, args) => receipt.push({ sql, args }) };
  const reply = { status: 200, body: JSON.stringify({ stop_reason: 'end_turn', usage: { output_tokens: 3 },
    content: [{ type: 'text', text: JSON.stringify({ decisions: [], statement: '' }) }] }) };
  assert.equal((await settleReview(db, s, claim, reply, noop)).status, 'superseded');
  assert.equal(receipt.length, 1);
  assert.equal(receipt[0].args[1], 'superseded');
  assert.equal(receipt[0].args[4], 3);
  assert.deepEqual(s, saved);
  configureMindRebuild(w, 'quiet:mabel');
  const old = await startChosenAction(null, { ...ticket, menu_audit: {} }, 'any', s, noop);
  assert.equal(old.status, 'superseded');
});
