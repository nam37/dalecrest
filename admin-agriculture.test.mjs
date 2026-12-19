import test from 'node:test';
import assert from 'node:assert/strict';
import { createVillage } from './sim.mjs';
import { runCatalogCommand } from './admin-catalog.mjs';

// Model the JSON round trip and independent world reads made by the host helper.
function records() {
  const live = createVillage();
  live.world.mortal = false;
  const history = [], previews = new Map();
  const db = { async query(sql, args = []) {
    let rows = [];
    if (sql.includes('FROM dalecrest.world')) rows = [{ state: live.world }];
    else if (sql.includes('FROM dalecrest.map')) rows = [{ state: live.map }];
    else if (sql.includes('FROM dalecrest.actors')) rows = live.actors.map(state => ({ state, parts: {} }));
    else if (sql.includes('INSERT INTO dalecrest.agriculture_previews')) {
      const [name, token, proposal] = args;
      previews.set(name, { token, proposal: structuredClone(proposal) });
    } else if (sql.includes('FROM dalecrest.agriculture_previews')) rows = [previews.get(args[0])];
    else if (sql.includes('INSERT INTO dalecrest.agriculture_revisions')) {
      const [revision, minute, operator, reason, before, config, restored] = args;
      history.unshift({ revision, minute, operator, reason, before, config, restored });
    } else if (sql.includes('FROM dalecrest.agriculture_revisions')) {
      rows = args.length ? history.filter(h => h.revision === args[0]) : history;
    } else if (sql.includes('UPDATE dalecrest.world')) live.world = args[0];
    else if (sql.includes('FROM dalecrest.catalog_revisions')) rows = [{ before: {} }];
    else assert.fail(sql);
    return { rows: JSON.parse(JSON.stringify(rows)) };
  } };
  return { live, db, history, call: (op, body = {}, name = 'alice') =>
    runCatalogCommand(db, 'agriculture-' + op, body, name) };
}

test('private agriculture trials bind publication to the tested settings and preserve the village on rollback', async () => {
  const { live, db, history, call } = records();
  const initial = structuredClone(live);
  const { revision: expected, catalogRevision, config: draft, sites } = await call('config');
  assert.ok(sites.some(s => s.id === draft.crops[0].site));
  draft.enabled = true;
  const body = { expected, catalogRevision, draft };
  await assert.rejects(call('preview', { ...body, catalogRevision: 1 }), { status: 409 });
  await assert.rejects(call('preview', { ...body, draft: { ...draft, plots: -1 } }), { status: 400 });
  const { trial, hash, outlook } = await call('preview', body);
  assert.equal(trial.days, 3);
  assert.ok(Number.isFinite(trial.current.workerHours) && Number.isFinite(trial.draft.lowReserves));
  assert.ok(Number.isFinite(outlook.poor.extraDays));
  assert.deepEqual(live, initial);
  const publish = { ...body, hash, reason: ' Test turnips ' };
  await assert.rejects(call('publish', publish, 'bob'), { status: 409 });
  await assert.rejects(call('publish', { ...publish, reason: ' ' }), { status: 400 });
  await assert.rejects(call('publish', { ...publish, draft: { ...draft, plots: 1 } }), { status: 409 });
  assert.equal((await call('publish', publish)).revision, 1);
  assert.equal(history[0].reason, 'Test turnips');
  assert.equal(history[0].operator, 'alice');
  assert.equal(live.world.mortal, false);
  await assert.rejects(call('publish', publish), { status: 409 });
  await assert.rejects(runCatalogCommand(db, 'preview', { expected: 1, restore: 1 }), { status: 409 });
  const id = 'custom-turnips';
  live.world.supplies[id] = 4;
  (live.world.freshFood ??= {})[id] = [{ quantity: 4, expires: live.world.minute + 7000 }];
  const undo = { expected: 1, catalogRevision: 1, restore: 1 };
  const preview = await call('preview', undo);
  assert.equal(preview.config.enabled, false);
  await call('publish', { ...undo, reason: 'Retire', hash: preview.hash });
  assert.equal(history[0].restored, 1);
  assert.equal(live.world.catalogRevision, 2);
  assert.equal(live.world.customCommodities[id].active, false);
  assert.equal(live.world.supplies[id], 4);
  assert.equal(live.world.freshFood[id][0].expires, initial.world.minute + 7000);
  assert.deepEqual(live.actors, initial.actors);
});
