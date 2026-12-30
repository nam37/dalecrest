import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { createVillage, stepVillage } from './sim.mjs';
import { foodLosses, recoverFood, recoveryReceipt } from './food-recovery.mjs';
import { addStock, batchTotal, refillRecoveredFood, sharedFood, takeStock } from './engine/fresh-food.mjs';
import { HUNGER, foodReserve, winterGrainTarget } from './engine/nutrition.mjs';
import { expandFoodShelves } from './engine/village-work.mjs';
import { MAX_CHILL } from './engine/seasons.mjs';
import { assessArrivalFood, currentFood } from './engine/arrival-food.mjs';
import { saltFood } from './engine/salt.mjs';
import { villageWelfare } from './admin-welfare.mjs';
import { readSuppliesReport } from './admin-commodities.mjs';
import { publicVillage } from './village-feed.mjs';

const day = 1440, foundation = createVillage();
const step = (state, minutes = 1) => stepVillage(state, { minutes, externalActions: true, allowImmigration: false });
const sample = { cooked: 625, fish: 122, meat: 118, apples: 1 };
const journal = [
  { minute: 8356, kind: 'work', outcome: { stockDelta: { fish: 2 } } },
  { minute: 8402, kind: 'work', outcome: { stockDelta: { fish: -2, wood: -1, cooked: 3 } } },
  { minute: 8482, kind: 'meal', description: 'Alice Brook ate a cooked meal at the hall.' },
  { minute: 8614, kind: 'meal', description: 'Elena Atwood ate a cooked meal at the hall.' },
  { minute: 9000, kind: 'village', description: 'Some fresh fish, game or cooked food spoiled in the hall’s stores overnight.' },
  // Aggregate later quantities for the test. No grant is hard-coded in the command.
  { minute: 10440, kind: 'village', outcome: { spoiled: { cooked: 624 } } },
  { minute: 15322, kind: 'village', outcome: { spoiled: { fish: 122, meat: 118 } } },
  { minute: 16300, kind: 'village', outcome: { larderSpoiled: { apples: 1 } } },
].map((event, i) => ({ id: String(i + 1), description: '', ...event }));

function village(credited) {
  const state = structuredClone(foundation);
  state.world.minute = 20 * day - 1;
  if (credited) state.world.foodRecovery = { credited: { ...credited }, remaining: { ...credited } };
  return state;
}

test('recover only documented food and reject an ambiguous or corrupt journal', () => {
  const { world } = village(), initial = structuredClone(world);
  assert.deepEqual(foodLosses(world, journal), { lastLossId: '8', records: 4, inferredCooked: 1,
    larders: { apples: 1 }, credited: sample });
  assert.deepEqual(world, initial);
  assert.equal(foodLosses(world, journal.slice(5)).credited.cooked, 624);
  assert.throws(() => foodLosses(world, journal.slice(1)), /early journal/);
  assert.throws(() => foodLosses(world, [...journal, journal.at(-1)]), /order/);
  const event = { ...journal[4], minute: 10440 };
  assert.throws(() => foodLosses(world, [event]), /unquantified/);
  for (const spoiled of [{}, null, { wood: 2 }, { cooked: -1 }, { fish: 1.5 }, { meat: '3' }, { imaginary: 1 }])
    assert.throws(() => foodLosses(world, [{ ...event, outcome: { spoiled } }]), /event/);
  assert.deepEqual(foodLosses(world, [{ ...event, outcome: { spoiled: { peas: 2 }, larderSpoiled: { peas: 3 } } }]).credited, { peas: 5 });
});

test('the refund moves once from reserve to shelf, never into production or directly into a second meal', () => {
  const state = village(), { world } = state;
  addStock(world, 'cooked', 1, { livestock: 1 });
  const before = foodReserve(state, 1);
  const plan = foodLosses(world, journal);
  world.foodRecovery = { ...plan, remaining: { ...plan.credited } };
  const after = foodReserve(state, 1);
  assert.ok(Math.abs((after.readyDays - before.readyDays) * after.dailyNeed - (625 * HUNGER.cooked + HUNGER.apples)) < 1e-8);
  assert.ok(Math.abs((after.unpreparedDays - before.unpreparedDays) * after.dailyNeed - 600 * HUNGER.cooked) < 1e-8);
  const events = step(state);
  assert.ok(!events.some(e => e.outcome?.stockDelta || e.outcome?.spoiled));
  assert.deepEqual(world.foodRecovery.remaining, { cooked: 618, fish: 116, meat: 112 });
  assert.deepEqual(world.commodityBalances.at(-1).recovered, { cooked: 7, fish: 6, meat: 6, apples: 1 });
  assert.equal(sharedFood(world).cooked, 626);
  assert.equal(world.supplies.cooked, 8);
  assert.equal(foodReserve(state, 1).readyDays, after.readyDays);
  assert.equal(foodReserve(state, 1).unpreparedDays, after.unpreparedDays);
  assert.deepEqual(takeStock(world, 'cooked', 1), { livestock: 1 });
  assert.equal(sharedFood(world).cooked, 625);
  assert.equal(publicVillage(state).world.foodRecovery, undefined);
  const report = villageWelfare(state);
  assert.deepEqual(report.food.current, currentFood(state));
  assert.equal(saltFood(state).readyDays, report.food.current.readyDays);
  assert.equal(report.food.recovery.find(row => row.credited === 625).waiting, 617);
  assert.equal(assessArrivalFood(state).readyDays, currentFood(state, 1).readyDays);
  const saved = JSON.parse(JSON.stringify(state));
  for (const [item, n] of Object.entries(sample)) {
    for (let left = n; left > 0; left--) {
      const w = saved.world;
      assert.equal(sharedFood(w)[item], left);
      assert.ok(w.supplies[item] > 0 && w.supplies[item] <= w.capacity[item]);
      assert.equal(batchTotal(w.freshFood[item]), w.supplies[item]);
      const sources = takeStock(w, item, 1);
      if (item === 'cooked') assert.deepEqual(sources, { unknown: 1 });
    }
    assert.equal(saved.world.supplies[item], 0);
  }
  step(saved, 3);
  assert.deepEqual(saved.world.foodRecovery.remaining, {});
  assert.deepEqual(saved.world.foodRecovery.credited, sample);
  assert.equal(sharedFood(saved.world).cooked, 0);
});

test('existing shelf stock, in-flight deliveries and unfinished pots keep their places', () => {
  const state = village(sample), { world, actors } = state;
  addStock(world, 'meat', world.capacity.meat, { game: 1 });
  actors[0].action = { carrying: { fish: 11 } };
  actors[1].action = { kind: 'work', job: 'cookFish', remaining: 10 };
  actors[2].action = { kind: 'skillWork', benefit: { output: 'cooked', quantity: 4 }, batches: 2, remaining: 10 };
  refillRecoveredFood(state);
  assert.equal(world.supplies.fish, 1);
  assert.equal(world.supplies.cooked, 3);
  assert.equal(world.foodRecovery.remaining.meat, sample.meat);
  actors[0].action = actors[1].action = actors[2].action = { kind: 'waiting', remaining: 0 };
  refillRecoveredFood(state);
  assert.equal(world.supplies.fish, 6);
  assert.equal(world.supplies.cooked, 8);
  assert.equal(sharedFood(world).cooked, sample.cooked);
});

test('a growing village can store a fortnight of cold-weather meals without conjuring food or shrinking upgraded shelves', () => {
  const { world } = village();
  const actors = Array.from({ length: 18 }, () => ({}));
  Object.values(world.cottages)[0].children = Array.from({ length: 8 }, () => ({ born: -1000000 }));
  Object.assign(world.capacity, { preserved: 72, cooked: 16 });
  const before = { ...world.supplies };
  expandFoodShelves(world, actors);
  const need = foodReserve({ world, actors }, MAX_CHILL).dailyNeed;
  assert.deepEqual(world.supplies, before);
  assert.equal(world.capacity.preserved, 548);
  assert.equal(world.capacity.cooked, 35);
  assert.equal(winterGrainTarget(world, actors), 714);
  assert.ok(world.capacity.preserved * HUNGER.preserved >= 14 * need);
  assert.ok(world.capacity.cooked * HUNGER.cooked >= need);
  world.capacity.preserved += 6;
  expandFoodShelves(world, actors.slice(1));
  assert.equal(world.capacity.preserved, 554);
  actors.push({});
  expandFoodShelves(world, actors);
  assert.ok(world.capacity.preserved * HUNGER.preserved >= 14 * foodReserve({ world, actors }, MAX_CHILL).dailyNeed);
});

test('the only extra delivery fills the barn to 640 once, after the refund and existing stock', () => {
  for (const [before, added] of [[0, 596], [20, 576], [596, 0], [600, 0]]) {
    const state = village(), { world } = state;
    world.capacity.grain = 640;
    world.supplies.grain = before;
    const ready = currentFood(state).readyDays;
    const plan = { credited: { grain: 44 } };
    world.foodRecovery = recoveryReceipt(world, plan);
    assert.deepEqual(world.foodRecovery.grainDelivery, { before, added, target: 640 });
    assert.deepEqual(plan.credited, { grain: 44 });
    assert.equal(world.foodRecovery.remaining.grain, 44 + added);
    step(state);
    assert.equal(world.supplies.grain, 640);
    assert.equal(world.foodRecovery.remaining.grain ?? 0, Math.max(0, before + 44 - 640));
    const report = villageWelfare(state).food;
    assert.deepEqual(report.barn, { grain: 640, capacity: 640, winterTarget: winterGrainTarget(world, state.actors),
      flour: world.supplies.flour });
    assert.equal(report.grainDelivery.added, added);
    assert.equal(report.recovery[0].credited, 44);
    assert.equal(currentFood(state).readyDays, ready);
    takeStock(world, 'grain', 10);
    step(state);
    assert.equal(world.supplies.grain, before + 44 + added - 10);
    assert.deepEqual(world.foodRecovery.remaining, {});
    assert.equal(world.arrivalFoodHistory?.days.at(-1)?.grain ?? 0, 0);
  }
  const { world } = village();
  assert.throws(() => recoveryReceipt(world, { credited: { grain: 44 } }), /barn/);
  assert.equal(recoveryReceipt(world, foodLosses(world, journal)).grainDelivery, undefined);
});

test('the barley credit goes to the barn once, never directly to the table', () => {
  const state = village({ grain: 44 }), { world } = state;
  const before = foodReserve(state, 0);
  const grain = world.supplies.grain;
  step(state, 2);
  assert.equal(world.supplies.grain, grain + 44);
  assert.equal(foodReserve(state, 0).readyDays, before.readyDays);
  assert.equal(foodReserve(state, 0).unpreparedDays, before.unpreparedDays);
  assert.deepEqual(world.foodRecovery.remaining, {});
});

test('consecutive dawns preserve food and children share a recovered breakfast', () => {
  const state = village({ cooked: 25 }), { world, actors: [parent] } = state;
  const home = world.cottages[parent.home];
  home.larder = world.supplies.bread = 0;
  home.children = Array.from({ length: 10 }, (_, i) => ({
    name: 'Child ' + i, sex: 'f', born: world.minute - 6 * 365 * day, parents: [],
  }));
  for (let i = 0; i < 2; i++) {
    world.minute = (20 + i) * day + 359;
    const events = step(state);
    assert.equal(events.filter(e => e.outcome?.meal?.food === 'cooked').length, 10);
    assert.equal(events.find(e => e.outcome?.foodReserve).outcome.missedBreakfasts, 0);
    assert.equal(sharedFood(world).cooked, 25 - 10 * (i + 1));
    assert.ok(!events.some(e => e.outcome?.spoiled || e.outcome?.larderSpoiled));
  }
});

test('raw refunds wait for fuel and cook in multiple shifts without being counted as ready food', () => {
  const state = village({ fish: 16 }), { world } = state;
  Object.assign(world.supplies, { bread: 26, preserved: 18, grain: 0, flour: 0, wood: 30 });
  const ready = currentFood(state).readyDays;
  const trial = assessArrivalFood(state);
  assert.equal(trial.points.provisions, 40 * HUNGER.cooked);
  world.supplies.wood = 0;
  assert.equal(assessArrivalFood(state).points.provisions, 0);
  assert.equal(currentFood(state).readyDays, ready);
  assert.equal(world.foodRecovery.remaining.fish, 16);
});

const adminUrl = process.env.DALECREST_TEST_ADMIN_URL;
test('Postgres preview is read-only, rejects stale approval and serializes competing applications', { skip: !adminUrl }, async () => {
  const admin = new pg.Client({ connectionString: adminUrl });
  const name = 'dalecrest_recovery_' + randomUUID().replaceAll('-', '');
  let created = false, db, other;
  await admin.connect();
  try {
    await admin.query('CREATE DATABASE ' + name);
    created = true;
    const url = new URL(adminUrl);
    url.pathname = '/' + name;
    db = new pg.Client({ connectionString: url.href });
    other = new pg.Client({ connectionString: url.href });
    await Promise.all([db.connect(), other.connect()]);
    await db.query(`CREATE SCHEMA dalecrest;
      CREATE TABLE dalecrest.world (id int PRIMARY KEY, state jsonb NOT NULL);
      CREATE TABLE dalecrest.events (id bigserial PRIMARY KEY, minute bigint, kind text, description text, outcome jsonb)`);
    const state = village();
    const read = async () => (await db.query('SELECT state FROM dalecrest.world WHERE id=1')).rows[0].state;
    const insert = e => db.query('INSERT INTO dalecrest.events(minute,kind,description,outcome) VALUES ($1,$2,$3,$4)',
      [e.minute, e.kind, e.description, e.outcome]);
    await db.query('INSERT INTO dalecrest.world VALUES (1,$1)', [state.world]);
    for (const e of journal.slice(0, -1)) await insert(e);
    const initial = await read(), preview = await recoverFood(db);
    assert.equal(preview.status, 'preview');
    assert.deepEqual(await read(), initial);
    await insert(journal.at(-1));
    await assert.rejects(recoverFood(db, preview.lastLossId), /preview again/);
    assert.deepEqual(await read(), initial);
    const plan = await recoverFood(db);
    assert.deepEqual(plan.credited, sample);
    const results = await Promise.all([db, other].map(c => recoverFood(c, plan.lastLossId)));
    assert.deepEqual(results.map(r => r.status).sort(), ['already applied', 'applied']);
    state.world = await read();
    assert.deepEqual(state.world.foodRecovery.remaining, sample);
    const { foodRecovery, ...unchanged } = state.world;
    assert.deepEqual(unchanged, initial);
    step(state);
    await db.query('UPDATE dalecrest.world SET state=$1', [state.world]);
    const report = await readSuppliesReport(db);
    const meals = report.at(-1).items.find(item => item.id === 'cooked');
    assert.equal(meals.stocked, 8);
    assert.equal(meals.opening + meals.stocked, meals.closing);
    const used = await read();
    assert.equal((await recoverFood(db, plan.lastLossId)).status, 'already applied');
    assert.deepEqual(await read(), used);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM dalecrest.events')).rows[0].n, journal.length);
  } finally {
    await Promise.all([db?.end(), other?.end()]);
    if (created) await admin.query('DROP DATABASE ' + name + ' WITH (FORCE)');
    await admin.end();
  }
});
