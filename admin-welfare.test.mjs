import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { createVillage } from './sim.mjs';
import { runCatalogCommand } from './admin-catalog.mjs';
import { villageWelfare } from './admin-welfare.mjs';
import { assessArrivalFood } from './engine/arrival-food.mjs';
import { newcomerPlan } from './engine/people.mjs';
import { foodReserve } from './engine/nutrition.mjs';
import { chill, dayTemp } from './engine/seasons.mjs';
import { restDay } from './engine/workday.mjs';

const DAY = 1440, initial = createVillage();
function village(day = 110) {
  const state = structuredClone(initial), { world } = state;
  world.minute = day * DAY + 540;
  world.lastArrival = 0;
  Object.assign(world.supplies, { bread: 26, wood: 30, preserved: 18, grain: 16, flour: 8 });
  world.arrivalFoodHistory = { start: (day - 14) * DAY, minute: world.minute,
    days: Array.from({ length: 14 }, (_, i) => ({ day: day - 14 + i, wood: 10, salmon: 10, casts: 1, fish: 2, game: 1 })) };
  return state;
}

test('current demand excludes the traveller, and repeated trials leave the save and arrival decision intact', () => {
  for (const day of [20, 110]) {
    const state = village(day), before = structuredClone(state), { world, map } = state;
    const report = villageWelfare(state);
    assert.deepEqual(state, before);
    assert.deepEqual(villageWelfare(state), report);
    assert.deepEqual(report.food.current, foodReserve(state, chill(dayTemp(world.minute, map.seed))));
    assert.equal(report.arrival.eligible, Boolean(newcomerPlan(state)));
    assert.equal(report.arrival.inSeason, day === 20);
    assert.equal(report.food.entry.readyDays, assessArrivalFood(state).readyDays);
    assert.ok(report.food.current.readyDays > report.food.entry.readyDays);
    const s = report.food.scenarios;
    assert.equal(Object.keys(s).length, 6);
    assert.deepEqual(report.food.firewood, { cautious: 5, observed: 10 });
    assert.ok(s.recentWood.minimum >= s.expected.minimum);
    assert.equal(report.food.historyDays, 14);
    assert.ok(s.expected.minimum >= s.poorFishing.minimum && s.expected.minimum >= s.noSalmon.minimum);
    if (day === 20) assert.deepEqual(s.noSalmon, s.expected);
    else assert.ok(s.expected.days > 20);
    for (const trial of Object.values(s)) {
      assert.ok(trial.minimum >= 0 && trial.lowDay >= 0 && trial.lowDay <= trial.days);
      assert.equal(trial.shortDate == null, trial.minimum >= 1);
    }
  }
});

test('the firewood comparison uses working days, keeps quiet days and cannot change admission', () => {
  const state = village(), history = state.world.arrivalFoodHistory;
  const work = history.days.filter(d => !restDay(d.day * DAY));
  for (const d of history.days) d.wood = 0;
  work[0].wood = 42;
  const entry = assessArrivalFood(state);
  const { food } = villageWelfare(state);
  assert.deepEqual(food.firewood, { cautious: 21 / work.length, observed: 42 / work.length });
  assert.deepEqual(assessArrivalFood(state), entry);
  history.days = history.days.slice(-6);
  const partial = villageWelfare(state).food;
  assert.equal(partial.firewood, null);
  assert.equal(partial.scenarios.recentWood, undefined);
});

test('firewood coverage separates private supplies, the shared oven, lodging and recorded work', () => {
  const state = village(), { world, actors } = state;
  for (const c of Object.values(world.cottages)) c.woodpile = 9;
  const [a, b] = actors;
  b.home = a.home; // One empty cottage and one two-person hearth.
  actors[2].home = 'hall';
  world.cottages[a.home].woodpile = 0;
  world.supplies.wood = 25;
  const prev = world.minute - DAY;
  const work = (job, status, wood, at = prev) => ({ at, kind: 'work', ids: [], outcome: { job, status, stockDelta: { wood } } });
  const events = [
    work('cut', 'completed', 6), work('cut', 'blocked', 0), work('cut', 'completed', 6, world.minute),
    work('cut', 'completed', 6, prev - 14 * DAY), work('fetchWood', 'blocked', 0),
    work('deliverWood', 'produced', -3), work('deliverWood', 'completed', 1),
    { at: prev, kind: 'village', outcome: { hearths: 7, lit: 5 } },
    { at: prev, kind: 'village', outcome: { foodReserve: { readyDays: 3, hallDays: 1, storehouseDays: 1, larderDays: 1 } } },
  ];
  const before = structuredClone(state);
  const w = villageWelfare(state, events).firewood;
  assert.deepEqual(state, before);
  assert.equal(w.homes, 6);
  assert.equal(w.private, 45);
  assert.equal(w.ready, 5);
  assert.equal(w.days, 6, 'four common bundles per severe day for two low hearths and the oven');
  assert.equal(w.gap, 3);
  assert.deepEqual(w.low, [{ name: a.name, pile: 0 }]);
  assert.deepEqual(w.recent, { days: 14, dawns: 1, cold: 2, cut: 1, gathered: 6, blocked: 1, carried: 0, helped: 1, failed: 1 });
  assert.equal(w.next.cooking, 14);
  assert.equal(w.next.shared * 5, w.next.private * 2);
  assert.equal(villageWelfare(state).firewood.recent.dawns, 0);
});

test('a shortage today takes precedence over future catches and alerts identify the affected adults', () => {
  const state = village(), a = state.actors[0];
  Object.assign(state.world.supplies, { bread: 0, preserved: 0 });
  state.world.coldHearths = [a.home];
  a.hardship = { hungry: 4 };
  a.illness = { cause: 'hungry', severity: 1 };
  a.needs.hunger = 85;
  const { watch, food, arrival } = villageWelfare(state);
  assert.deepEqual(watch.find(row => row.name === a.name),
    { name: a.name, hungry: true, dawns: 4, ill: true, sick: true, cold: true, discouraged: false });
  assert.equal(food.scenarios.expected.shortOnDay, 0);
  assert.equal(food.entry.reason, 'hunger');
  assert.equal(arrival.eligible, false);
});

test('one household per couple, presumed approval and protection from the patience check are distinct', () => {
  const state = village(), { world, actors } = state, [a, b] = actors;
  a.home = 'hall';
  a.arrived = world.minute - 61 * DAY;
  const key = 'cottage:' + a.id;
  world.proposals = [{ key, kind: 'cottage', supporters: [] }];
  state.map.places = state.map.places.filter(p => p.kind !== 'cottage' || actors.some(a => a.home === p.id));
  const first = () => villageWelfare(state).housing.queue[0];
  assert.equal(first().risk, 'eligible');
  assert.equal(first().plan, 'Awaiting a moot');
  world.proposals[0].supporters = ['one', 'two'];
  assert.equal(first().risk, null);
  world.proposals = [];
  world.projects = [{ key, kind: 'cottage', for: a.id, id: 'new', since: a.arrived, done: 5.5, need: 22, used: 4, wood: 10 }];
  world.supplies.wood = 0;
  const work = villageWelfare(state).housing.works[0];
  assert.equal(work.blocked, true);
  assert.equal(work.labour, 16.5);
  assert.equal(work.wood, 6);
  assert.equal(first().risk, null);
  world.projects = [];
  a.spouse = b.id;
  b.spouse = a.id;
  b.home = 'hall';
  const { housing, arrival } = villageWelfare(state);
  assert.equal(housing.queue.length, 1);
  assert.equal(housing.queue[0].risk, null);
  assert.equal(arrival.occupied, 2);
  assert.equal(arrival.open, false);
});

test('history clips time, distinguishes missing data, counts structured moves without helpers, and tracks sustained low morale', () => {
  const state = village(40), { world, actors: [a] } = state;
  a.morale = 43;
  world.departed = [{ minute: 35 * DAY, how: 'unhoused' }, { minute: DAY, how: 'hungry' }];
  const events = [
    { at: 12 * DAY, kind: 'arrival', ids: ['visitor'] },
    { at: 16 * DAY, kind: 'build', ids: ['visitor', a.id], outcome: { housing: { movedIn: ['visitor'] } } },
    { at: 16 * DAY, kind: 'arrival', ids: ['two'] },
    { at: 18 * DAY, kind: 'life', ids: ['two'], outcome: { life: 'moved' } },
    { at: 40 * DAY + 360, kind: 'village', outcome: { foodReserve: { readyDays: 4, hallDays: 1, storehouseDays: 1.5, larderDays: 1.5 }, hungryAdults: 1, missedBreakfasts: 2 } },
    { at: world.minute, kind: 'work', outcome: { status: 'completed', stockDelta: { wood: -1, fish: 4, cooked: 2 } } },
    { at: world.minute, kind: 'meal', outcome: { meal: { portions: 1 } } },
    { at: world.minute, kind: 'village', outcome: { spoiled: { cooked: 3 }, larderSpoiled: { peas: 2 } } },
  ];
  const starts = [37, 38, 39].map(d => ({ actor: a.id, start: d * DAY + 1, kind: 'pastime', score: { stamina: 51, morale: 47 } }));
  starts.push({ actor: a.id, start: 40 * DAY - 20, end: 40 * DAY + 10, kind: 'festival' });
  const { history: h } = villageWelfare(state, events, starts);
  assert.equal(h.days.length, 30);
  assert.equal(h.arrivals, 2);
  assert.equal(h.wait, 3);
  assert.deepEqual(h.exits, { unhoused: 1 });
  assert.equal(h.days[0].ready, undefined);
  assert.equal(h.days.at(-2).time.pastimes, 180);
  assert.equal(h.days.at(-2).time.festival, 20);
  const today = h.days.at(-1);
  assert.equal(today.time.festival, 10);
  assert.deepEqual([today.made, today.eaten, today.spoiled, today.shared, today.missed], [2, 1, 5, 2.5, 2]);
  assert.deepEqual(h.discouraged, [a.name]);
  assert.deepEqual(villageWelfare(state, events, starts.slice(1)).history.discouraged, []);
});

const adminUrl = process.env.DALECREST_TEST_ADMIN_URL;
test('the panel reads an isolated PostgreSQL snapshot without disclosing prompts or mutating any state', { skip: !adminUrl }, async () => {
  const admin = new pg.Client({ connectionString: adminUrl });
  const name = 'dalecrest_welfare_' + randomUUID().replaceAll('-', '');
  let db, created = false;
  await admin.connect();
  try {
    await admin.query('CREATE DATABASE ' + name);
    created = true;
    const url = new URL(adminUrl);
    url.pathname = '/' + name;
    process.env.DATABASE_URL = url.href;
    db = await import('./db.mjs');
    await db.initialize();
    const client = await db.pool.connect();
    try {
      const { rows: [{ minute, wood }] } = await client.query(`SELECT (state->>'minute')::int AS minute,
        (state #>> '{supplies,wood}')::int AS wood FROM dalecrest.world WHERE id=1`);
      const prompt = JSON.stringify({ input: [{ content: [{ data: { wellbeing: { stamina: 71, morale: 52 }, goal: 'private sample' } }] }] });
      await client.query(`WITH sample AS (
        INSERT INTO dalecrest.decision_traces(actor_id,model,endpoint,request_body,observed_minute)
        VALUES ('robin','fixture','local',$1,$2) RETURNING id)
        INSERT INTO dalecrest.activity_log(actor_id,minute,basis,action,trace_id)
        SELECT 'robin',$2,'fresh','{"kind":"social"}',id FROM sample`, [prompt, minute - 19]);
      await client.query(`INSERT INTO dalecrest.events(minute,kind,actor_ids,description,outcome)
        VALUES (403,'meal','{robin}','test','{"meal":{"portions":1}}')`);
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const report = await runCatalogCommand(client, 'welfare', {});
      assert.equal(report.firewood.shared, wood);
      assert.equal(report.firewood.recent.dawns, 0);
      assert.equal(report.history.days.at(-1).morale, 52);
      assert.equal(report.history.days.at(-1).eaten, 1);
      assert.equal(report.history.days.at(-1).time.social, 19);
      assert.doesNotMatch(JSON.stringify(report), /private sample/);
      assert.ok(Buffer.byteLength(JSON.stringify(report)) < 128 * 1024);
      await client.query('COMMIT');
    } finally { client.release(); }
  } finally {
    await db?.pool.end();
    if (created) await admin.query('DROP DATABASE ' + name + ' WITH (FORCE)');
    await admin.end();
  }
});
