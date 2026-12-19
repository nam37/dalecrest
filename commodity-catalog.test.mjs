import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { runCatalogCommand } from './admin-catalog.mjs';
import { openCommodityBalance, closeCommodityBalance } from './engine/commodity-balances.mjs';
import { createVillage, availableActions, startChosen, stepVillage } from './sim.mjs';
import { place } from './engine/roads.mjs';

const draft = {
  name: 'Rose hips', slug: 'rose-hips', site: 'apple-orchard', worker: 'agnes', capacity: 8, firstMonth: 8, lastMonth: 10,
  harvest: 4, regrowDays: 3, duration: 25, shelfDays: 2, hungerRelief: 32, preserve: true,
};
const food = 'custom-rose-hips';
const harvest = 'work:gatherWild:apple-orchard:' + food;
const preserve = 'work:gatherWild:hall:' + food;

function at(state, actor, site) {
  const [x, y] = place(state.map, site).at;
  actor.position = { x, y };
  actor.action = { kind: 'waiting', phase: 'waiting', remaining: 0, target: site, since: state.world.minute };
  actor.needs.hunger = 70;
}

test('a catalog food is gathered, delivered, eaten, preserved and expired with the ordinary stock rules', () => {
  let state = createVillage();
  const { world, actors: [agnes] } = state;
  state.actors = [agnes];
  world.customCommodities = { [food]: { ...draft, id: food, freshMinutes: draft.shelfDays * 1440, active: true } };
  Object.assign(world.supplies, { [food]: 0, bread: 0, preserved: 0 });
  world.capacity[food] = draft.capacity;
  stepVillage(state, { minutes: 0 });
  at(state, agnes, 'apple-orchard');
  assert.ok(availableActions(agnes, state).has(harvest));
  assert.ok(startChosen(agnes, state, harvest, { id: 'preview-harvest' }));
  const first = stepVillage(state, { minutes: 28, externalActions: true });
  assert.equal(world.supplies[food], 0);
  assert.equal(agnes.action.carrying[food], 4);
  assert.ok(!first.some(event => event.outcome?.stockDelta?.[food]));
  state = JSON.parse(JSON.stringify(state));
  const reloaded = state.actors[0];
  state.world.customCommodities[food].active = false;
  const delivery = stepVillage(state, { minutes: 120, externalActions: true })
    .find(event => event.outcome?.job === 'harvestCatalogFood' && event.outcome.stockDelta?.[food]);
  assert.equal(delivery.outcome.stockDelta[food], 4, 'retiring a definition preserves a delivery in progress');
  assert.equal(state.world.supplies[food], 4);
  assert.equal(state.world.freshFood[food][0].expires, delivery.minute + 2 * 1440);
  at(state, reloaded, 'apple-orchard');
  assert.ok(!availableActions(reloaded, state).has(harvest));
  state.world.customCommodities[food].active = true;
  assert.ok(!availableActions(reloaded, state).has(harvest), 'the crop has not regrown');
  at(state, reloaded, 'hall');
  assert.ok(startChosen(reloaded, state, 'food:' + food + ':hall', { id: 'preview-meal' }));
  const meal = stepVillage(state, { minutes: 16, externalActions: true }).find(event => event.outcome?.meal?.food === food);
  assert.equal(meal.outcome.meal.hungerRelieved, 32);
  assert.equal(meal.outcome.commonUsed[food], 1);
  at(state, reloaded, 'hall');
  assert.ok(startChosen(reloaded, state, preserve, { id: 'preview-preserve' }));
  const prepared = [];
  for (let minute = 0; minute < 100 && !state.world.supplies.preserved; minute++) {
    prepared.push(...stepVillage(state, { minutes: 1, externalActions: true }));
  }
  assert.equal(prepared.filter(event => event.outcome?.job === 'preserveCatalogFood' && event.outcome.stockDelta?.[food] === -2).length, 1);
  assert.equal(state.world.supplies.preserved, 2);
  state.world.minute = state.world.freshFood[food][0].expires - 1;
  const spoiled = stepVillage(state, { minutes: 1, externalActions: true }).find(event => event.outcome?.spoiled?.[food]);
  assert.equal(spoiled.outcome.spoiled[food], 1);
  assert.equal(state.world.supplies[food], 0);
});

test('stock snapshots use actual counts at midnight and keep partial openings distinct', () => {
  const world = { minute: 1438, supplies: { fish: 8 } };
  openCommodityBalance(world);
  world.minute++;
  world.supplies.fish = 4;
  closeCommodityBalance(world);
  openCommodityBalance(world);
  world.supplies.fish = 2;
  assert.deepEqual(world.commodityBalances, [
    { day: 0, from: 1439, opening: { fish: 8 }, closing: { fish: 4 } },
    { day: 1, from: 1440, opening: { fish: 4 } },
  ]);
});

const adminUrl = process.env.DALECREST_TEST_ADMIN_URL;
test('catalog publication validates, audits, rejects stale previews and restores without touching stock', { skip: !adminUrl }, async () => {
  const admin = new pg.Client({ connectionString: adminUrl });
  const name = 'dalecrest_catalog_' + randomUUID().replaceAll('-', '');
  let pool;
  await admin.connect();
  try {
    await admin.query('CREATE DATABASE ' + name);
    const url = new URL(adminUrl);
    url.pathname = '/' + name;
    process.env.DATABASE_URL = url.href;
    const db = await import('./db.mjs');
    pool = db.pool;
    await db.initialize();
    async function publish(payload) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await runCatalogCommand(client, 'publish', payload, 'test-operator');
        await client.query('COMMIT');
        return result;
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      finally { client.release(); }
    }
    const review = payload => runCatalogCommand(pool, 'preview', payload);
    const config = await runCatalogCommand(pool, 'config');
    assert.ok(config.sites.some(site => site.id === draft.site));
    assert.equal(config.revision, 0);
    const change = { expected: 0, draft };
    await assert.rejects(review({ expected: 0, draft: { ...draft, site: 'missing' } }), { status: 400 });
    await assert.rejects(review({ expected: 0, draft: { ...draft, capacity: 2 } }), { status: 400 });
    const preview = await review(change);
    await assert.rejects(publish({ ...change, reason: 'Fixture', hash: 'stale' }), { status: 409 });
    assert.equal((await publish({ ...change, reason: 'Fixture first publish', hash: preview.hash })).revision, 1);
    await assert.rejects(publish({ ...change, reason: 'Stale', hash: preview.hash }), { status: 409 });
    await pool.query(`UPDATE dalecrest.world SET state=jsonb_set(state,'{supplies,custom-rose-hips}','3') WHERE id=1`);
    const restore = { expected: 1, restore: 1 };
    const earlier = await review(restore);
    assert.equal(earlier.changes[0].active, false);
    assert.equal((await publish({ ...restore, reason: 'Fixture restore', hash: earlier.hash })).revision, 2);
    const active = await runCatalogCommand(pool, 'config');
    assert.equal(active.foods[0].active, false);
    assert.equal(active.history[0].operator, 'test-operator');
    assert.equal(active.history[0].restored, 1);
    assert.equal((await pool.query('SELECT state FROM dalecrest.world WHERE id=1')).rows[0].state.supplies[food], 3);
    const agriculture = (op, payload) => runCatalogCommand(pool, 'agriculture-' + op, payload, 'test-operator');
    const panel = await agriculture('config');
    const farm = { expected: panel.revision, catalogRevision: panel.catalogRevision, draft: {...panel.config,enabled:true} };
    const test = await agriculture('preview',farm);
    assert.equal((await agriculture('config')).revision,0);
    assert.equal((await agriculture('publish',{...farm,hash:test.hash,reason:'Planting trial'})).revision,1);
    const catalog = await runCatalogCommand(pool,'skills-config',{},'test-operator');
    assert.ok(catalog.benefits.foods.some(item => item.id === 'custom-turnips'));
    const undo = {expected:1,catalogRevision:3,restore:1};
    const {hash} = await agriculture('preview',undo);
    await agriculture('publish',{...undo,hash,reason:'End trial'});
    assert.equal((await agriculture('config')).config.enabled,false);
  } finally {
    await pool?.end();
    await admin.query('DROP DATABASE IF EXISTS ' + name);
    await admin.end();
  }
});
