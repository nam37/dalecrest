import assert from 'node:assert/strict';
import test from 'node:test';
import { availableActions, createVillage, startChosen, stepVillage } from './sim.mjs';
import { reserveAction, startChosenAction } from './action-turns.mjs';
import { clearHappenings, configureHappenings, finishMatter, happeningsContext, keep, mattersOf, openMatter } from './engine/happenings.mjs';
import { interestMenu, localInterest, recordChoice } from './engine/interests.mjs';
import { finishPastime, pastimeContext, pastimeProfile } from './engine/pastimes.mjs';
import { publicVillage } from './village-feed.mjs';
import { hotState } from './resident-store.mjs';

const DAY = 1440;
function fixture(id = 'thomas', minute = 950) {
  const village = createVillage(26111, { happenings: true, interests: true });
  const actor = village.actors.find(a => a.id === id);
  village.world.minute = minute;
  Object.assign(actor.needs, { hunger: 25, fatigue: 25, cold: 0 });
  actor.action = { kind: 'waiting', since: minute, target: actor.home };
  return { actor, village, world: village.world };
}

function offer(actor, village) {
  const d = {}, menu = availableActions(actor, village, d);
  const shown = [...menu.values()].filter(a => a.kind === 'pastime').map(a => a.pastime);
  assert.deepEqual(shown, d.pastimes?.shown ?? []);
  return d.pastimes;
}

test('a neglected hobby gets one chance per day and only choices with alternatives affect preference', () => {
  const { actor, village, world } = fixture();
  const usual = offer(actor, village);
  assert.deepEqual(usual.eligible, ['whittle', 'stitch', 'brew']);
  assert.deepEqual(usual.shown, ['whittle', 'stitch']);
  assert.deepEqual(offer(actor, village), usual);
  assert.equal(actor.interestHistory, undefined);
  assert.equal(startChosen(actor, village, 'pastime:brew:' + actor.home, { id: 'never' }), null);
  assert.equal(actor.interestHistory, undefined);
  for (let i = 0; i < 3; i++) {
    assert.deepEqual(offer(actor, village).shown, usual.shown);
    assert.ok(startChosen(actor, village, 'leisure:green', { id: String(i) }));
    assert.equal(startChosen(actor, village, 'leisure:green', { id: String(i) }), null);
    actor.action = { kind: 'waiting', since: ++world.minute, target: actor.home };
  }
  assert.equal(actor.interestHistory.decisions.length, 3);
  assert.deepEqual(offer(actor, village).shown, ['whittle', 'brew']);
  recordChoice(actor, { minute: world.minute++, eligible: ['stitch'], shown: ['stitch'] }, 'stitch');
  assert.deepEqual(offer(actor, village).shown, ['whittle', 'brew']);
  recordChoice(actor, { ...usual, minute: world.minute++ }, 'stitch');
  assert.deepEqual(offer(actor, village).shown, ['stitch', 'brew']);
  const restored = JSON.parse(JSON.stringify(actor));
  assert.deepEqual(offer(restored, village), offer(actor, village));
  assert.ok(startChosen(actor, village, 'leisure:green', { id: 'swap' }));
  assert.equal(actor.interestHistory.decisions.at(-1).swapped, true);
  assert.deepEqual(offer(actor, village).shown, usual.shown);
  assert.deepEqual(interestMenu(actor, { ...world, minute: world.minute + DAY }, usual.eligible).shown, ['stitch', 'brew']);
  world.minute += 7 * DAY;
  assert.deepEqual(interestMenu(actor, world, usual.eligible).shown, usual.shown);
  recordChoice(actor, { ...usual, minute: world.minute }, null);
  assert.equal(actor.interestHistory.decisions.length, 1);
});

test('keep unfinished projects, respect the quarter threshold, needs and existing sitting limits', () => {
  const { actor, village, world } = fixture();
  const base = offer(actor, village), regular = base.shown;
  for (let i = 0; i < 4; i++) recordChoice(actor, { ...base, minute: world.minute++, shown: i ? regular : ['stitch', 'brew'] });
  assert.deepEqual(offer(actor, village).shown, regular);
  recordChoice(actor, { ...base, minute: world.minute++ });
  assert.ok(offer(actor, village).swapped);
  for (const [need, limit] of Object.entries({ hunger: 50, fatigue: 65, cold: 45 })) {
    actor.needs[need] = limit;
    assert.deepEqual(offer(actor, village).shown, regular);
    actor.needs[need] = 20;
  }
  actor.helpBook = { promise: { helperId: actor.id, status: 'accepted', due: world.minute + 120 } };
  assert.deepEqual(offer(actor, village).shown, regular);
  actor.helpBook.promise.status = 'kept';
  assert.ok(offer(actor, village).swapped);
  actor.pastimes = { n: {}, best: {}, work: { stitch: { item: 0, done: 2 } } };
  assert.deepEqual(offer(actor, village).shown, ['stitch', 'brew']);
  actor.pastimes.work.whittle = { item: 1, done: 1 };
  assert.deepEqual(offer(actor, village).shown, regular);
  delete actor.pastimes.work.stitch;
  actor.pastimes.work.brew = { since: 50 };
  delete actor.interestHistory;
  assert.deepEqual(offer(actor, village).shown, ['whittle', 'brew']);
  actor.pastimes.at = world.minute - 149;
  assert.equal(offer(actor, village), undefined);
  actor.pastimes.at--;
  assert.ok(offer(actor, village));
  Object.assign(actor.pastimes, { day: 0, sat: 2 });
  assert.equal(offer(actor, village), undefined);
});

test('Alice can try leisure fishing in a spare slot only when the bank and conditions allow', () => {
  const { actor, village, world } = fixture('alice');
  assert.deepEqual(offer(actor, village).shown, ['stitch']); // rain
  world.minute = 1081;
  assert.deepEqual(offer(actor, village).shown, ['stitch', 'angle']);
  const menu = availableActions(actor, village);
  assert.match(pastimeContext(actor, world, menu).pastimeMemories.join(), /enjoy fishing/);
  actor.needs.hunger = 50;
  assert.deepEqual(offer(actor, village).shown, ['stitch']);
  actor.needs.hunger = 20;
  actor.illness = { severity: 2 };
  assert.equal(offer(actor, village), undefined);
  delete actor.illness;
  world.minute = 1200;
  assert.deepEqual(offer(actor, village).shown, ['stitch']);
  world.minute = 1081;
  assert.equal(configureHappenings(world, '1', false).changed, true);
  assert.deepEqual(offer(actor, village).shown, ['stitch']);
  assert.equal(pastimeContext(actor, world, menu).pastimeMemories, undefined);
  assert.ok(startChosen(actor, village, 'pastime:stitch:' + actor.home, { id: 'only' }));
  assert.equal(actor.interestHistory.sessions.length, 0);
  finishPastime(actor, village, () => {});
  assert.equal(actor.interestHistory.sessions[0].compared, undefined);
  clearHappenings(world, village.actors);
  assert.equal(offer(actor, village), undefined);
  assert.equal(world.interests, undefined);
  const shown = publicVillage(village).actors.find(a => a.id === actor.id);
  assert.equal(shown.interests, undefined);
  assert.equal(shown.interestHistory, undefined);
});

test('a delayed reply counts the original alternatives once, even when the menu has changed', async () => {
  const { actor, village, world } = fixture('alice', 1079);
  let trace;
  const db = { query: async (sql, args) => {
    if (sql.includes('AS by_actor')) return { rows: [{ by_actor: {}, spent: 0, debt: 0 }] };
    if (sql.includes('INSERT INTO dalecrest.decision_traces')) {
      trace = { actor_id: args[0], observed_minute: args[1], request_body: args[4], decision_since: args[5], menu_audit: args[9], id: '41' };
      return { rows: [trace] };
    }
    return { rows: [] };
  } };
  await reserveAction(db, village, 100000);
  assert.deepEqual(trace.menu_audit.pastimes.shown, ['stitch']);
  assert.equal(actor.interestHistory, undefined);
  world.minute = 1081;
  assert.deepEqual(offer(actor, village).shown, ['stitch', 'angle']);
  const apply = id => startChosenAction(db, trace, id, village, async () => [{ id: '42' }]);
  assert.equal((await apply('pastime:angle:fishing-bank')).status, 'unavailable');
  assert.equal(actor.interestHistory, undefined);
  const chosen = 'pastime:stitch:' + actor.home;
  assert.equal((await apply(chosen)).status, 'applied');
  assert.equal((await apply(chosen)).status, 'superseded');
  assert.deepEqual(actor.interestHistory.decisions, [{ ...trace.menu_audit.pastimes, picked: 'stitch', traceId: '41' }]);
  assert.equal(actor.interestHistory.decisions[0].minute, 1079);
  assert.equal(hotState(actor).interestHistory, undefined);
});

test('a real gift can suggest a craft, and an unfinished piece can outlast that suggestion', () => {
  const { actor, village, world } = fixture();
  const to = village.actors.find(a => a.id === 'alice');
  Object.assign(to.needs, { hunger: 20, fatigue: 20, cold: 0 });
  actor.pastimes = { n: {}, best: {}, work: { whittle: { item: 0, done: 3 } } };
  actor.action = { kind: 'pastime', pastime: 'whittle', target: actor.home };
  finishPastime(actor, village, () => {});
  const gift = mattersOf(world, actor, 'gift')[0];
  const session = actor.interestHistory.sessions[0];
  assert.equal(session.finished, 'a spoon of cherry wood');
  assert.equal(session.mood, 'proud');
  assert.deepEqual(offer(to, village).shown, ['stitch']);
  actor.action = { kind: 'matter', matterId: gift.id, peerId: to.id, met: world.minute };
  finishMatter(actor, village, () => {});
  assert.deepEqual(offer(to, village).shown, ['stitch', 'whittle']);
  assert.match(pastimeContext(to, world, availableActions(to, village)).pastimeMemories.join(), /Thomas Pike gave me a spoon/);
  const untried = structuredClone(to);
  to.action = { kind: 'waiting', since: world.minute, target: to.home };
  assert.ok(startChosen(to, village, 'pastime:whittle:' + to.home, { id: 'gift' }));
  finishPastime(to, village, () => {});
  assert.equal(to.interestHistory.sessions[0].introduction.cause, 'Thomas Pike gave me a spoon of cherry wood.');
  world.minute += 7 * DAY;
  assert.ok(!offer(untried, village).shown.includes('whittle'));
  assert.ok(offer(to, village).shown.includes('whittle'));
});

const mittens = 'a pair of knitted mittens';

function finishMittens() {
  const { actor, village, world } = fixture('agnes', DAY + 950);
  const other = village.actors[1];
  keep(actor, mittens, world.minute - DAY, 'a gift from ' + other.name, other.id);
  actor.pastimes = { n: {}, best: {}, work: { stitch: { item: 3, done: 5 } } };
  actor.action = { kind: 'pastime', pastime: 'stitch', target: actor.home };
  finishPastime(actor, village, () => {});
  return JSON.parse(JSON.stringify(village));
}

test('after a reload Agnes gives the mittens she made and keeps the pair she was given', () => {
  const village = finishMittens(), { world, actors: [agnes, other] } = village;
  const [original, made] = agnes.keepsakes, [gift] = mattersOf(world, agnes, 'gift');
  assert.equal(made.name, mittens);
  assert.equal(original.from, other.id);
  agnes.action = { kind: 'matter', matterId: gift.id, peerId: other.id, met: world.minute };
  const events = [];
  finishMatter(agnes, village, (_, message) => events.push(message));
  finishMatter(agnes, village, (_, message) => events.push(message));
  assert.deepEqual(agnes.keepsakes, [original]);
  assert.equal(events.length, 1);
  assert.match(events[0], /knitted mittens, made with her own hands/);
  assert.ok(made.id);
  assert.equal(other.keepsakes.at(-1).id, made.id);
  assert.equal(other.keepsakes.at(-1).from, agnes.id);
});

test('losing the exact gift withdraws the offer and invalidates a delivery already started', () => {
  const village = finishMittens(), { world, actors: [agnes, other] } = village;
  const [gift] = mattersOf(world, agnes, 'gift'), choice = 'matter:' + gift.id + ':to-' + other.id;
  agnes.relationships[other.id] = 99;
  other.action = { kind: 'idle', target: agnes.home, phase: 'working', remaining: 180 };
  agnes.action = { kind: 'waiting', since: world.minute, target: agnes.home };
  agnes.position = { ...other.position };
  assert.ok(availableActions(agnes, village).has(choice));
  const before = structuredClone(other);
  // The keepsake list is bounded. Even an identical replacement is a different object.
  for (let i = 0; i < 7; i++) keep(agnes, 'a token ' + i, world.minute);
  keep(agnes, mittens, world.minute, 'made with my own hands');
  assert.equal(availableActions(agnes, village).has(choice), false);
  assert.ok(!happeningsContext(agnes, world).openMatters?.some(s => s.includes(mittens)));
  agnes.action = { kind: 'matter', matterId: gift.id, peerId: other.id, met: world.minute };
  finishMatter(agnes, village, () => assert.fail('no gift took place'));
  assert.equal(agnes.keepsakes.at(-1).name, mittens);
  assert.deepEqual(other, before);
  assert.equal(mattersOf(world, agnes, 'gift').length, 0);
});

test('legacy gift offers match by origin and minute, and leave ambiguous pairs alone', () => {
  for (const count of [0, 1, 2]) {
    const { actor, village, world } = fixture('agnes'), other = village.actors[1];
    keep(actor, mittens, world.minute - 1, 'made with my own hands');
    keep(actor, mittens, world.minute, 'a gift from ' + other.name, other.id);
    const prior = structuredClone(actor.keepsakes);
    for (let i = 0; i < count; i++) keep(actor, mittens, world.minute, 'made with my own hands');
    const gift = openMatter(village, 'gift', { owner: actor, data: { item: mittens, pastime: 'stitch' } });
    actor.action = { kind: 'matter', matterId: gift.id, peerId: other.id, met: world.minute };
    const before = structuredClone(actor.keepsakes);
    finishMatter(actor, village, () => {});
    assert.deepEqual(actor.keepsakes, count === 1 ? prior : before);
    assert.equal(other.keepsakes?.length ?? 0, count === 1 ? 1 : 0);
  }
});

test('gathering honey makes the new crock available without giving away an earlier gift', () => {
  const { actor, village, world } = fixture('agnes'), other = village.actors[1];
  const honey = 'a crock of wild honey';
  keep(actor, honey, world.minute - 1, 'a gift from ' + other.name, other.id);
  const original = actor.keepsakes[0];
  const nest = openMatter(village, 'honey', { owner: actor, data: { place: 'wood' } });
  world.haps.seed = 1; // The first draw succeeds.
  actor.action = { kind: 'matter', matterId: nest.id, response: 'take' };
  finishMatter(actor, village, () => {});
  const [gift] = mattersOf(world, actor, 'gift');
  assert.ok(gift.data.keepsakeId);
  actor.action = { kind: 'matter', matterId: gift.id, peerId: other.id, met: world.minute };
  finishMatter(actor, village, () => {});
  assert.deepEqual(actor.keepsakes, [original]);
  assert.equal(other.keepsakes.at(-1).id, gift.data.keepsakeId);
});

test('local choices can reflect the last outcome, without borrowing a mood from an unrelated event', () => {
  const { actor, village, world } = fixture('mabel');
  actor.action = { kind: 'pastime', pastime: 'pipe', target: actor.home };
  actor.moods = [{ kind: 'ashamed', since: world.minute, until: world.minute + 10 }];
  actor.pastimes = { n: { pipe: 3 }, best: {}, work: {} };
  finishPastime(actor, village, () => {});
  assert.equal(localInterest(actor, world.minute, 'pipe'), 0);
  world.minute += DAY;
  finishPastime(actor, village, () => {});
  assert.equal(localInterest(actor, world.minute, 'pipe'), 1);
  assert.equal(localInterest(actor, world.minute + 7 * DAY, 'pipe'), 0);
  assert.match(pastimeProfile(actor.interestHistory, world.minute)[0].detail, /proud/);
});

test('memories and public profiles describe completed returns without exposing menu history', () => {
  const { actor, village, world } = fixture();
  actor.action = { kind: 'pastime', pastime: 'brew', target: actor.home, decisionTraceId: 'private' };
  recordChoice(actor, { minute: world.minute, eligible: ['brew', 'whittle'], shown: ['brew', 'whittle'] }, 'brew', 'private');
  assert.deepEqual(pastimeProfile(actor.interestHistory, world.minute), []);
  finishPastime(actor, village, () => {});
  world.minute += 6 * DAY;
  const context = pastimeContext(actor, world, availableActions(actor, village));
  assert.match(context.pastimeMemories.join(), /6 days ago.*ready to open/);
  actor.action.decisionTraceId = 'second';
  finishPastime(actor, village, () => {});
  const shown = publicVillage(village).actors.find(a => a.id === actor.id);
  assert.equal(shown.interestHistory, undefined);
  assert.match(shown.interests[0].detail, /after 6 days.*2 different days.*over another pastime once/);
  assert.doesNotMatch(JSON.stringify(shown.interests), /private|whittle|favourite/);
  assert.deepEqual(pastimeProfile(actor.interestHistory, world.minute + 7 * DAY), []);
});

test('local choices also leave evidence, and observation leaves the original order intact', () => {
  const village = createVillage(26111, { happenings: true });
  stepVillage(village, { minutes: 2 * DAY });
  const decisions = village.actors.flatMap(a => a.interestHistory?.decisions ?? []);
  assert.ok(decisions.length > 0);
  for (const d of decisions) assert.deepEqual(d.shown, d.eligible.slice(0, 2));
  assert.ok(village.actors.some(a => a.interestHistory?.sessions.length));
});
