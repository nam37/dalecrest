import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { availableActions, createVillage, locationsOf, startChosen, stepVillage, welcomeResidents } from './sim.mjs';
import { startChosenAction } from './action-turns.mjs';
import { noteExperiences, startWellbeing, sustain } from './engine/wellbeing.mjs';
import { shapeActionMenu } from './engine/action-menu.mjs';
import { place } from './engine/roads.mjs';
import { consider, keep } from './engine/standing.mjs';
import { reviewInput } from './engine/goals.mjs';
import { actionBody, wellbeingGuidance } from './decisions.mjs';
import { whyText } from './public/card.js';
import { estimateWellbeing, wellbeingPreview } from './wellbeing-history.mjs';
import { readResident, writeResident } from './resident-store.mjs';
import { recordPage } from './record-pages.mjs';
import { publicResident } from './village-feed.mjs';
import { changeText } from './public/wellbeing.js';

const DAY = 1440;
const resident = () => ({ id: 'mabel', needs: { hunger: 30, fatigue: 24, loneliness: 26, cold: 0 } });
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' should be close to ' + b);

test('founders and arrivals carry two reserves separate from the list of needs', () => {
  const village = createVillage();
  welcomeResidents(village, 10);
  assert.equal(village.actors.length, 10);
  for (const actor of village.actors) {
    for (const stat of ['stamina', 'morale']) {
      assert.ok(actor[stat] > 0 && actor[stat] <= 100);
      assert.equal(actor.needs[stat], undefined);
    }
  }
  const [first, second] = village.actors;
  first.stamina = 0;
  second.morale = 0;
  delete second.stamina;
  stepVillage(village, { minutes: 0 });
  assert.equal(first.stamina, 0);
  assert.equal(second.morale, 0);
  assert.ok(Number.isFinite(second.stamina));
});

test('all four needs influence both scores, but fatigue and loneliness have different weights', () => {
  const base = resident();
  startWellbeing(base);
  const cost = {};
  for (const key of Object.keys(base.needs)) {
    const actor = structuredClone(base);
    actor.needs[key] += 50;
    sustain(actor, 1440);
    assert.ok(actor.stamina < base.stamina && actor.morale < base.morale);
    cost[key] = { stamina: base.stamina - actor.stamina, morale: base.morale - actor.morale };
  }
  assert.ok(cost.fatigue.stamina > cost.loneliness.stamina);
  assert.ok(cost.loneliness.morale > cost.fatigue.morale);
});

test('a shift and a fulfilled goal can leave a resident tired and encouraged', () => {
  const actor = resident();
  startWellbeing(actor);
  const before = { ...actor, id: 'edith' };
  actor.action = { kind: 'work', phase: 'working' };
  sustain(actor, 100);
  noteExperiences([actor, before], 100, [{ actorIds: [actor.id], outcome: { goal: { status: 'met' } } }]);
  assert.ok(actor.stamina < before.stamina);
  assert.equal(actor.morale, before.morale + 5);
  assert.equal(before.wellbeingChange, undefined);
  const tired = actor.stamina;
  actor.action = { kind: 'rest', phase: 'working' };
  sustain(actor, 60);
  assert.ok(actor.stamina > tired && actor.morale > before.morale);
  assert.equal(changeText(actor, 100), 'Met a goal · +5 morale');
  assert.equal(changeText(actor, 100 + DAY), '');
  assert.equal(changeText(actor, 99), '');
});

test('pastimes count once on completion, with different effects for effort and disappointment', () => {
  const actor = { ...resident(), stamina: 50, morale: 50, interestHistory: { sessions: [], decisions: [{ picked: 'birds' }] } };
  const events = [{ actorIds: [actor.id], outcome: { happening: 'pastime', tone: 'warm' } }];
  noteExperiences([actor], 50, []);
  assert.equal(actor.morale, 50);
  actor.interestHistory.sessions.push({ minute: 60, key: 'birds', introduction: { cause: 'A new pastime' } });
  noteExperiences([actor], 60, events);
  assert.deepEqual([actor.stamina, actor.morale], [54, 54]);
  noteExperiences([actor], 61, []);
  assert.deepEqual([actor.stamina, actor.morale], [54, 54]);
  actor.interestHistory.sessions.push({ minute: 500, key: 'swim' });
  noteExperiences([actor], 500, events);
  assert.deepEqual([actor.stamina, actor.morale], [54, 56]);
  actor.interestHistory.sessions.push({ minute: 900, key: 'pipe' });
  events[0].outcome.tone = 'sour';
  noteExperiences([actor], 900, events);
  assert.deepEqual([actor.stamina, actor.morale], [54, 54]);
  assert.equal(publicResident(actor).interestHistory, undefined);
});

test('the village awards a real sitting at whittling only when Thomas finishes it', () => {
  const village = createVillage(26111, { happenings: true, interests: true });
  const actor = village.actors.find(a => a.id === 'thomas');
  village.world.minute = 950;
  Object.assign(actor.needs, { hunger: 25, fatigue: 25, cold: 0 });
  actor.action = { kind: 'waiting', since: 950, target: actor.home };
  const choices = [...availableActions(actor, village).keys()];
  actor.stamina = 50;
  actor.morale = 0;
  assert.deepEqual([...availableActions(actor, village).keys()], choices);
  assert.ok(startChosen(actor, village, 'pastime:whittle:' + actor.home, { id: 'whittle' }));
  assert.equal(actor.morale, 0);
  for (let n = 0; n < 180 && !actor.interestHistory?.sessions?.length; n++) {
    stepVillage(village, { minutes: 1, externalActions: true });
  }
  const session = actor.interestHistory.sessions.at(-1);
  assert.equal(session.key, 'whittle');
  assert.equal(session.minute, village.world.minute);
  assert.equal(actor.wellbeingChange.minute, session.minute);
  assert.equal(actor.wellbeingChange.stamina, 4);
  assert.ok(actor.wellbeingChange.morale > 0);
});

test('Hugh can make four different choices in the same afternoon while urgent needs still come first', () => {
  const base = createVillage(26111, { happenings: true, interests: true });
  base.world.minute = 950;
  const tryDay = (stamina, morale, needs) => {
    const village = structuredClone(base), hugh = village.actors.find(a => a.id === 'hugh');
    Object.assign(hugh, { stamina, morale });
    // Leave a clear incentive to rest when depleted even without an
    // extra summer wood errand in the afternoon's choices.
    Object.assign(hugh.needs, { hunger: 25, fatigue: 30, cold: 0, loneliness: 20, tedium: 30 }, needs);
    stepVillage(village, { minutes: 1 });
    return hugh.action;
  };
  assert.equal(tryDay(80, 80).job, 'harvest');
  assert.equal(tryDay(20, 80).kind, 'rest');
  assert.match(tryDay(20, 80).reason, /strength/);
  assert.equal(tryDay(80, 20).job, 'fish');
  assert.match(tryDay(80, 20).reason, /spirits/);
  assert.equal(tryDay(20, 20).pastime, 'whittle');
  for (const [need, kind] of Object.entries({ hunger: 'food', cold: 'rest', fatigue: 'rest', loneliness: 'social' })) {
    for (const stamina of [0, 100]) for (const morale of [0, 100]) {
      assert.equal(tryDay(stamina, morale, { [need]: 93 }).kind, kind, need);
    }
  }
});

test('fresh choices and goal reviews see personal reserves, with quiet interests limited to those on offer', () => {
  const village = createVillage(26111, { happenings: true, interests: true });
  village.world.minute = 950;
  const actor = village.actors.find(a => a.id === 'thomas');
  Object.assign(actor, { stamina: 0, morale: 72.7 });
  Object.assign(actor.needs, { hunger: 25, fatigue: 25, cold: 0 });
  actor.action = { kind: 'waiting', since: 950, target: actor.home };
  const feasible = availableActions(actor, village);
  const { menu, audit, context } = shapeActionMenu(actor, village, feasible);
  const request = JSON.parse(actionBody(actor, village.world, menu, {}, undefined, context, audit));
  const data = request.input[0].content[0].data;
  assert.deepEqual(data.wellbeing, { stamina: 0, morale: 73 });
  assert.deepEqual(reviewInput(actor, village).wellbeing, data.wellbeing);
  assert.equal(data.needs.stamina, undefined);
  assert.equal(data.needs.morale, undefined);
  assert.equal(audit.protected['rest:' + actor.home], 'low_stamina');
  assert.ok(data.quietPastimes.includes(menu.get('pastime:whittle:' + actor.home).label));
  assert.match(request.questions[0].instructions, /Low stamina favors rest/);
  assert.doesNotMatch(request.questions[0].instructions, /Low morale/);
  assert.match(wellbeingGuidance({ stamina: 75, morale: 30 }), /Low morale favors familiar company/);
  assert.match(wellbeingGuidance({ stamina: 20, morale: 10 }), /restore strength and spirits/);
  assert.match(wellbeingGuidance({ stamina: 75, morale: 85 }), /demanding goal/);
  assert.equal(wellbeingGuidance(undefined), '');
  assert.deepEqual(request.questions[0].choices.map(c => c.value), [...menu.keys()]);
  const ballot = new Map([['vote', { kind: 'ballot', label: 'Abstain' }]]);
  assert.doesNotMatch(JSON.parse(actionBody(actor, village.world, ballot)).questions[0].instructions, /stamina|morale/i);
});

test('discouragement makes room for the warmest reachable friend without displacing a due meal or duties', () => {
  const village = createVillage(), [actor, first, close] = village.actors;
  village.world.minute = 720;
  actor.morale = 40;
  actor.relationships[first.id] = 10;
  actor.relationships[close.id] = 80;
  const requests = Array.from({ length: 11 }, (_, i) => ['promise:' + i, { kind: 'work', commitmentId: 'r' + i }]);
  const feasible = new Map([...requests, ['work', { kind: 'work' }],
    ['call', { kind: 'social', friendId: first.id, target: first.home }],
    ['friend', { kind: 'social', friendId: close.id, target: close.home }]]);
  const choose = () => shapeActionMenu(actor, village, feasible);
  assert.equal(choose().audit.protected.friend, 'low_morale');
  actor.morale = 80;
  assert.equal(choose().menu.has('friend'), false);
  actor.morale = 0;
  actor.needs.hunger = 80;
  feasible.set('meal', { kind: 'food' });
  assert.deepEqual([...choose().menu.keys()], [...requests.map(([id]) => id), 'meal']);
});

test('a break cannot crowd fishing, hunting or the hearth out of the last winter slot', () => {
  const village = createVillage(), [actor] = village.actors;
  village.world.minute = 136208;
  Object.assign(village.world.supplies, { bread: 0, preserved: 0, meat: 0, game: 0 });
  Object.assign(actor, { stamina: 39, morale: 70 });
  Object.assign(actor.needs, { hunger: 35, fatigue: 45, cold: 10 });
  const duties = Array.from({ length: 9 }, (_, i) => ['duty' + i, { kind: 'work', commitmentId: 'd' + i }]);
  for (const job of ['fish', 'hunt', 'fetchWood']) {
    village.world.cottages[actor.home].woodpile = job === 'fetchWood' ? 0 : 3;
    const choices = new Map([...duties, ['break', { kind: 'rest', target: actor.home }],
      ['task', { kind: 'work', job, target: 'hall' }]]);
    const { menu, audit } = shapeActionMenu(actor, village, choices);
    assert.equal(audit.protected.task, job === 'fetchWood' ? 'winter_hearth' : 'winter_supplies');
    assert.equal(audit.protected.break, 'low_stamina');
    assert.deepEqual([...menu.keys()], [...choices.keys()]);
  }
});

test('low morale leaves a meal available even when hunger is below 50', () => {
  const village = createVillage(), [actor, friend] = village.actors;
  village.world.minute = 136208;
  Object.assign(village.world.supplies, { bread: 0, preserved: 18 });
  village.world.cottages[actor.home].woodpile = 3;
  actor.relationships[friend.id] = 80;
  actor.stamina = 70;
  const duties = Array.from({ length: 9 }, (_, i) => ['duty' + i, { kind: 'work', commitmentId: 'd' + i }]);
  const feasible = new Map([...duties, ['meal', { kind: 'food', meal: 'preserved' }],
    ['visit', { kind: 'social', friendId: friend.id, target: friend.home }]]);
  for (const illness of [undefined, { severity: 1 }]) {
    actor.illness = illness;
    actor.needs.hunger = illness ? 39 : 49;
    for (const morale of [70, 30]) {
      actor.morale = morale;
      const { menu } = shapeActionMenu(actor, village, feasible);
      assert.ok(menu.has('meal'));
      assert.ok(duties.every(([id]) => menu.has(id)));
    }
  }
});

test('a decline before another shift prompts a fresh choice once, without interrupting a meal or sleep', () => {
  const village = createVillage(), [actor] = village.actors;
  village.world.minute = 720;
  const work = { kind: 'work', job: 'harvest', target: 'fields', label: 'Gathering barley' };
  const meal = { kind: 'food', meal: 'draw', target: 'storehouse' };
  const rest = { kind: 'rest', target: actor.home };
  const menu = new Map([['work', work], ['food', meal], ['rest', rest]]);
  for (const [stat, limit] of [['stamina', 40], ['morale', 50]]) {
    actor.morale = actor.stamina = 75;
    keep(actor, village, work, 'first');
    actor[stat] = limit + 1;
    assert.ok(consider(actor, village, menu, work).follow);
    actor[stat] = limit;
    const { fresh } = consider(actor, village, menu, work);
    assert.equal(fresh, 'low ' + stat + ' before another shift');
    assert.match(whyText(fresh), /another shift/);
    keep(actor, village, work, 'renewed');
    assert.ok(consider(actor, village, menu, work).follow);
  }
  actor.stamina = actor.morale = 0;
  actor.needs.hunger = 55;
  keep(actor, village, meal, 'food');
  assert.equal(consider(actor, village, menu, work).follow.routine, 'meal');
  village.world.minute = 1300;
  keep(actor, village, rest, 'bed');
  assert.equal(consider(actor, village, menu, rest).follow.routine, 'sleep');
});

test('Agnes finishes the same harvest before a drop in either score brings her back for a decision', () => {
  const base = createVillage();
  base.world.minute = 720;
  // A morale of 50.6 displays as 51. It slips to 50 over this shift.
  for (const [stamina, morale, dip] of [[70, 70], [42, 70, 'stamina'], [70, 50.6, 'morale']]) {
    const village = structuredClone(base), agnes = village.actors.find(a => a.id === 'agnes');
    Object.assign(agnes, { stamina, morale, action: { kind: 'waiting', since: 720, target: agnes.home } });
    Object.assign(agnes.needs, { hunger: 25, fatigue: 47, loneliness: 65, cold: 0 });
    const [id, work] = [...availableActions(agnes, village)].find(([, action]) => action.job === 'harvest');
    const [x, y] = place(village.map, work.target).at;
    agnes.position = { x, y };
    const { action } = startChosen(agnes, village, id, { id: '42' });
    const records = [];
    stepVillage(village, { minutes: action.remaining, externalActions: true, records });
    const [decision] = records.filter(r => r.actorId === agnes.id);
    if (dip) {
      assert.equal(agnes.action.kind, 'waiting');
      assert.equal(agnes.action.why, 'low ' + dip + ' before another shift');
      assert.equal(decision.reason, agnes.action.why);
    } else {
      assert.equal(agnes.action.job, 'harvest');
      assert.equal(decision.basis, 'standing');
    }
  }
});

test('a delayed work choice can start but its repeat remembers the scores actually offered', async () => {
  const village = createVillage(), [actor] = village.actors;
  village.world.minute = 720;
  actor.action = { kind: 'waiting', since: 720, target: actor.home };
  actor.stamina = actor.morale = 60;
  const menu = availableActions(actor, village);
  const work = [...menu].find(([, a]) => a.job === 'harvest')[0];
  const trace = { actor_id: actor.id, id: '28', observed_minute: 720, decision_since: 720,
    request_body: actionBody(actor, village.world, menu, locationsOf(village.map, village.actors)) };
  village.world.minute++;
  actor.stamina = 38;
  const db = { query: async () => ({ rows: [] }) };
  const result = await startChosenAction(db, trace, work, village, async () => [{ id: '29' }]);
  assert.equal(result.status, 'applied');
  assert.equal(actor.action.choiceId, work);
  assert.equal(actor.stamina, 38);
  assert.equal(consider(actor, village, menu, actor.action).fresh, 'low stamina before another shift');
});

test('a known personal interest can make an ordinary shift rewarding, subject to the score limits', () => {
  const hugh = { ...resident(), id: 'hugh', stamina: 72, morale: 99 };
  const mabel = { ...resident(), stamina: 72, morale: 99 };
  const catchFish = a => ({ actorIds: [a.id], outcome: { status: 'completed', job: 'fish' } });
  noteExperiences([hugh, mabel], 200, [catchFish(hugh), catchFish(mabel)]);
  assert.equal(hugh.morale, 100);
  assert.equal(hugh.wellbeingChange.morale, 1);
  assert.equal(mabel.morale, 99);
  hugh.stamina = 2;
  hugh.morale = 1;
  noteExperiences([hugh], 201, [{ actorIds: ['hugh'], outcome: { life: 'ill' } }]);
  assert.deepEqual([hugh.stamina, hugh.morale], [0, 0]);
});

test('hearing news or recapping an encounter does not count the feeling twice', () => {
  const a = { ...resident(), stamina: 50, morale: 50 };
  const event = happening => ({ actorIds: [a.id], outcome: { happening, tone: 'sour' } });
  noteExperiences([a], 100, [event('quarrel')]);
  assert.equal(a.morale, 48);
  noteExperiences([a], 101, [event('nightfall'), event('rumour')]);
  assert.equal(a.morale, 48);
  assert.equal(a.wellbeingChange.minute, 100);
});

test('a legacy estimate excludes another lifetime, expires old records and counts a settled goal once', () => {
  const now = 10 * DAY, a = resident();
  const base = estimateWellbeing(a, now);
  const met = { id: 'g1', version: 3, status: 'met', settled: now };
  a.goalHistory = [met];
  const expected = estimateWellbeing(a, now);
  assert.equal(expected.morale, base.morale + 5);
  const history = [
    { minute: now, outcome: { goal: met } },
    { minute: now + 1, outcome: { life: 'ill' } },
    { minute: now - 7 * DAY - 1, outcome: { life: 'born' } },
    { minute: now - 3 * DAY, kind: 'rest' },
  ];
  const original = structuredClone(a);
  assert.deepEqual(estimateWellbeing(a, now, history.slice(0, 3)), expected);
  assert.deepEqual(a, original);
  a.arrived = now - 30;
  assert.deepEqual(estimateWellbeing(a, now, [...history, { minute: now - 31, outcome: { life: 'ill' } }]), expected);
});

test('historical rest, work, needs and completed pastimes use the ongoing rules', () => {
  const actor = resident(), now = 1000;
  actor.arrived = 700;
  actor.interestHistory = { sessions: [{ minute: 790, key: 'whittle', finished: 'a spoon', mood: 'proud' }] };
  const history = [
    { minute: 700, needs: actor.needs, kind: 'work' },
    { minute: 790, outcome: { happening: 'pastime', tone: 'warm' } },
    { minute: 850, needs: actor.needs, kind: 'rest' },
  ];
  const expected = estimateWellbeing(actor, now, history);
  const active = structuredClone(actor);
  startWellbeing(active);
  for (let minute = 701; minute <= now; minute++) {
    active.action = { kind: minute <= 850 ? 'work' : 'rest' };
    sustain(active);
    noteExperiences([active], minute, minute === 790 ? [{ actorIds: [active.id], outcome: history[1].outcome }] : []);
  }
  close(active.stamina, expected.stamina);
  close(active.morale, expected.morale);
  assert.deepEqual({ ...active.wellbeingChange, estimated: true }, expected.wellbeingChange);
  assert.equal(changeText(expected, now), 'Finished a personal project · +4 stamina, +6 morale (estimated)');
  assert.ok(estimateWellbeing(actor, now, history.slice(0, 2)).stamina < expected.stamina);
});

test('a lone work entry can only account for three hours when records are sparse', () => {
  const a = resident(), work = { minute: 100, kind: 'work' };
  const gap = estimateWellbeing(a, 600, [work]);
  const ended = estimateWellbeing(a, 600, [work, { minute: 280, kind: 'waiting' }]);
  close(gap.stamina, ended.stamina);
  assert.ok(gap.stamina > estimateWellbeing(a, 600, [work, { minute: 260, kind: 'work' }]).stamina);
});

const adminUrl = process.env.DALECREST_TEST_ADMIN_URL;
test('PostgreSQL previews then seeds just the missing scores and preserves them on restart', { skip: !adminUrl }, async () => {
  const admin = new pg.Client({ connectionString: adminUrl });
  const name = 'dalecrest_wellbeing_' + randomUUID().replaceAll('-', '');
  await admin.connect();
  let db, created = false;
  try {
    await admin.query('CREATE DATABASE ' + name);
    created = true;
    const url = new URL(adminUrl);
    url.pathname = '/' + name;
    process.env.DATABASE_URL = url.href;
    process.env.PLANNER_PROVIDER = 'openai';
    process.env.VILLAGE_HAPPENINGS = '1';
    process.env.VILLAGE_INTERESTS = '1';
    db = await import('./db.mjs');
    await db.initialize();
    const { pool } = db;
    const a = await readResident(pool, 'agnes');
    delete a.stamina;
    delete a.morale;
    a.interestHistory = { sessions: [{ minute: 350, key: 'birds' }] };
    a.goalHistory = [{ id: 'g1', version: 1, settled: 410, status: 'met' }];
    await writeResident(pool, a);
    await pool.query(`
      UPDATE dalecrest.actors SET state=(state-'stamina') || '{"morale":0}' WHERE id='hugh';
      INSERT INTO dalecrest.activity_log(actor_id,minute,basis,action)
        VALUES ('agnes',250,'standing','{"kind":"work"}'), ('agnes',320,'waiting','{"kind":"work"}');
      WITH t AS (INSERT INTO dalecrest.decision_traces(actor_id,model,endpoint,observed_minute,request_body,
        applied_minute,status,state_at_application) VALUES ('agnes','fixture','fixture',330,'{}',330,'applied',
        '{"needs":{"fatigue":78,"hunger":60,"loneliness":20,"cold":25}}') RETURNING id)
        INSERT INTO dalecrest.decision_steps(trace_id,minute,kind,details)
          SELECT id,340,'arrived','{"needs":{"fatigue":80,"hunger":62,"loneliness":22,"cold":27},"action":{"kind":"rest","phase":"working"}}'
          FROM t;
      INSERT INTO dalecrest.events(minute,kind,actor_ids,description,outcome) VALUES
        (410,'goal','{agnes}','Met a goal','{"goal":{"id":"g1","version":1,"status":"met"}}'),
        (411,'life','{hugh}','Unrelated event','{"life":"ill"}');
    `);
    const client = await pool.connect();
    let preview;
    try {
      await client.query('BEGIN READ ONLY');
      [preview] = await wellbeingPreview(client, 420, [a]);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
    assert.equal(preview.samples, 2);
    assert.equal(preview.estimate.wellbeingChange.reason, 'Met a goal');
    assert.ok(preview.estimate.stamina < estimateWellbeing(a, 420).stamina);
    assert.equal((await readResident(pool, a.id)).stamina, undefined);
    await db.initialize();
    const saved = await readResident(pool, a.id);
    assert.deepEqual(saved, { ...a, ...preview.estimate });
    const hugh = await readResident(pool, 'hugh');
    assert.equal(hugh.morale, 0);
    assert.equal(hugh.wellbeingChange, undefined);
    const page = await recordPage(pool, { kind: 'residents', id: a.id }, new URLSearchParams());
    for (const key of ['stamina', 'morale', 'wellbeingChange']) {
      assert.deepEqual(page.body.person[key], saved[key]);
    }
    await db.initialize();
    assert.deepEqual(await readResident(pool, a.id), saved);
    assert.equal((await db.snapshot()).world.minute, 420);
  } finally {
    if (db) await db.pool.end();
    if (created) await admin.query('DROP DATABASE ' + name);
    await admin.end();
  }
});
