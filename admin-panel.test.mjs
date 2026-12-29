import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createAdminServer } from './admin.mjs';
import { keyDigest, passwordHash } from './admin-auth.mjs';
import { commodityStatus } from './admin-commodities.mjs';

const password = 'fixture password for dalecrest';
const agentKey = 'a'.repeat(43);
const wait = () => new Promise(resolve => setTimeout(resolve, 15));

test('operators can verify and restore the live pace and read-only credentials cannot change it', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'dalecrest-admin-test-'));
  const hash = await passwordHash(password);
  const reservation = createServer().listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const port = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  const origin = 'http://127.0.0.1:' + port;
  let mode = '1x', unblock, setCalls = [];
  const catalogCalls = [];
  const options = {
    publicOrigin: origin, preview: true, auditFile: path.join(directory, 'audit.ndjson'),
    credentials: { accounts: [{ name: 'operator', role: 'operator', password: hash }, { name: 'monitor', role: 'monitor', password: hash }],
      agentKeys: [{ name: 'fixture', digest: keyDigest(agentKey) }] },
    clock: {
      health: async () => ({ clock: { mode } }),
      async set(next, expected) {
        setCalls.push([next, expected]);
        assert.equal(expected, mode);
        if (next === '2x') await new Promise(resolve => { unblock = resolve; });
        if (next === 'day-night' && expected === '1x') throw new Error('The helper rejected the change.');
        mode = next;
      },
    },
    async catalog(command, payload, operator) {
      catalogCalls.push({ command, payload, operator });
      return { command };
    },
  };
  let server;
  async function start() {
    server = await createAdminServer(options);
    server.listen(port, '127.0.0.1');
    await once(server, 'listening');
  }
  const close = () => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  function request(route, { cookie, body, headers = {}, method } = {}) {
    return fetch(origin + route, { method: method ?? (body ? 'POST' : 'GET'), headers: {
      ...(body && { Origin: origin, 'Content-Type': 'application/json' }),
      ...(cookie && { Cookie: cookie }), ...headers,
    }, ...(body && { body: JSON.stringify(body) }) });
  }
  async function login(name) {
    const response = await request('/api/session', { body: { name, password } });
    assert.equal(response.status, 200);
    const cookie = response.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly; SameSite=Strict/);
    return cookie.split(';')[0];
  }
  async function awaitStatus(cookie, id, status) {
    for (let attempt = 0; attempt < 70; attempt++) {
      const { changes } = await (await request('/api/changes', { cookie })).json();
      const change = changes.find(entry => entry.id === id);
      if (change?.status === status) return change;
      await wait();
    }
    assert.fail('Expected clock change status ' + status);
  }
  try {
    await start();
    assert.equal((await request('/')).status, 200);
    assert.equal((await request('/api/status')).status, 401);
    assert.equal((await request('/api/agent')).status, 401);
    assert.equal((await request('/api/session', { body: { name: 'operator', password: 'wrong' } })).status, 401);
    assert.equal((await request('/api/session', { body: { name: 'operator', password }, headers: { Origin: 'https://elsewhere.example' } })).status, 403);
    const agent = { Authorization: 'Bearer fixture.' + agentKey };
    assert.equal((await request('/api/agent', { headers: agent })).status, 200);
    assert.equal((await request('/api/agent', { headers: agent, body: {} })).status, 405);
    assert.equal((await request('/api/status', { headers: agent })).status, 401);
    const proposed = { mode: '2x', expected: '1x', reason: 'Check the queue at a faster pace.' };
    const monitor = await login('monitor');
    assert.equal((await request('/api/welfare')).status, 401);
    assert.equal((await request('/api/welfare', { headers: agent })).status, 401);
    assert.equal((await request('/api/welfare?publish=true', { cookie: monitor })).status, 200);
    assert.deepEqual(catalogCalls.pop(), { command: 'welfare', payload: {}, operator: undefined });
    assert.equal((await request('/api/welfare', { cookie: monitor, body: {} })).status, 404);
    assert.equal((await request('/api/daily-costs')).status, 401);
    assert.equal((await request('/api/daily-costs?before=21', { cookie: monitor })).status, 200);
    assert.deepEqual(catalogCalls.pop(), { command: 'daily-costs', payload: { before: '21' }, operator: undefined });
    assert.equal((await request('/api/interactions?view=resident')).status, 401);
    assert.equal((await request('/api/interactions?view=resident', { headers: agent })).status, 401);
    assert.equal((await request('/api/interactions?view=resident&resident=mabel', { cookie: monitor })).status, 200);
    assert.deepEqual(catalogCalls.at(-1), { command: 'interactions', payload: { view: 'resident', resident: 'mabel' }, operator: undefined });
    assert.equal((await request('/api/commodities/activity?item=fish&day=4', { cookie: monitor })).status, 200);
    assert.equal((await request('/api/commodities/catalog', { cookie: monitor })).status, 403);
    assert.equal((await request('/api/skills', { cookie: monitor })).status, 403);
    assert.equal((await request('/api/agriculture', { cookie: monitor })).status, 403);
    assert.equal((await request('/api/buildings', { cookie: monitor })).status, 403);
    assert.equal((await request('/api/fair', { cookie: monitor })).status, 403);
    assert.equal((await request('/api/salt', { cookie: monitor })).status, 403);
    for (const op of ['save', 'preview', 'publish']) {
      assert.equal((await request('/api/buildings/' + op, { cookie: monitor, body: {} })).status, 403);
      assert.equal((await request('/api/fair/' + op, { cookie: monitor, body: {} })).status, 403);
      assert.equal((await request('/api/salt/' + op, { cookie: monitor, body: {} })).status, 403);
    }
    for (const op of ['preview', 'publish']) {
      assert.equal((await request('/api/agriculture/' + op, { cookie: monitor, body: {} })).status, 403);
    }
    for (const op of ['save', 'discard', 'test', 'publish']) {
      assert.equal((await request('/api/skills/' + op, { cookie: monitor, body: {} })).status, 403);
    }
    assert.equal((await request('/api/commodities/publish', { cookie: monitor, body: {} })).status, 403);
    assert.equal((await request('/api/commodities/activity?item=fish&day=4', { headers: agent })).status, 401);
    assert.equal((await request('/api/clock', { cookie: monitor, body: proposed })).status, 403);
    assert.equal((await request('/api/clock', { headers: agent, body: proposed })).status, 401);
    let operator = await login('operator');
    assert.equal((await request('/api/buildings', { cookie: operator })).status, 200);
    assert.deepEqual(catalogCalls.pop(), { command:'buildings-config',payload:{},operator:'operator' });
    assert.equal((await request('/api/fair', { cookie: operator })).status, 200);
    assert.deepEqual(catalogCalls.pop(), {command:'fair-config',payload:{},operator:'operator'});
    assert.equal((await request('/api/salt', { cookie: operator })).status, 200);
    assert.deepEqual(catalogCalls.pop(), {command:'salt-config',payload:{},operator:'operator'});
    for (const op of ['save', 'preview', 'publish']) {
      const body = { expected: 0, operator:'imposter', draft:{name:'x'.repeat(8500)} };
      assert.equal((await request('/api/buildings/' + op, { cookie: operator, body })).status, 200);
      assert.deepEqual(catalogCalls.pop(), { command:'buildings-'+op,payload:body,operator:'operator' });
      assert.equal((await request('/api/fair/' + op, { cookie: operator, body })).status, 200);
      assert.deepEqual(catalogCalls.pop(), {command:'fair-'+op,payload:body,operator:'operator'});
      assert.equal((await request('/api/salt/' + op, { cookie: operator, body })).status, 200);
      assert.deepEqual(catalogCalls.pop(), {command:'salt-'+op,payload:body,operator:'operator'});
    }
    assert.equal((await request('/api/agriculture', { cookie: operator })).status, 200);
    assert.deepEqual(catalogCalls.pop(), { command: 'agriculture-config', payload: {}, operator: 'operator' });
    for (const op of ['preview', 'publish']) {
      const body = { expected: 0, operator: 'imposter', draft: { name: 'x'.repeat(8500) } };
      assert.equal((await request('/api/agriculture/' + op, { cookie: operator, body })).status, 200);
      assert.deepEqual(catalogCalls.pop(), { command: 'agriculture-' + op, payload: body, operator: 'operator' });
    }
    assert.equal((await request('/api/skills', { cookie: operator })).status, 200);
    assert.deepEqual(catalogCalls.pop(), { command: 'skills-config', payload: {}, operator: 'operator' });
    assert.equal((await request('/api/skills/publish', { cookie: operator, body: {}, headers: { Origin: 'https://elsewhere.example' } })).status, 403);
    for (const op of ['save', 'discard', 'test', 'publish']) {
      const body = { expected: 3, operator: 'imposter', id: 'carving', ...(op === 'save' && { data: 'x'.repeat(5000) }) };
      assert.equal((await request('/api/skills/' + op, { cookie: operator, body })).status, 200);
      assert.deepEqual(catalogCalls.pop(), { command: 'skills-' + op, payload: body, operator: 'operator' });
    }
    assert.equal((await request('/api/welfare', { cookie: operator })).status, 200);
    assert.equal((await request('/api/welfare', { cookie: operator, body: {} })).status, 404);
    assert.equal(catalogCalls.filter(c => c.command === 'welfare').length, 0, 'second reader shares the cached report');
    assert.equal((await request('/api/commodities/catalog', { cookie: operator })).status, 200);
    assert.equal((await request('/api/commodities/preview', { cookie: operator, body: {}, headers: { Origin: 'https://elsewhere.example' } })).status, 403);
    assert.equal((await request('/api/commodities/preview', { cookie: operator, body: { expected: 0 } })).status, 200);
    assert.equal((await request('/api/commodities/publish', { cookie: operator, body: { expected: 0, operator: 'imposter' } })).status, 200);
    assert.deepEqual(catalogCalls.at(-1), { command: 'publish', payload: { expected: 0, operator: 'imposter' }, operator: 'operator' });
    assert.equal((await request('/api/clock', { cookie: operator, body: proposed, headers: { Origin: 'https://elsewhere.example' } })).status, 403);
    assert.equal((await request('/api/clock', { cookie: operator, body: { ...proposed, mode: '4x' } })).status, 400);
    assert.equal((await request('/api/clock', { cookie: operator, body: { ...proposed, expected: 'day-night' } })).status, 409);
    const accepted = await request('/api/clock', { cookie: operator, body: proposed });
    assert.equal(accepted.status, 202);
    const { change } = await accepted.json();
    assert.equal(change.requestedBy, 'operator');
    assert.equal((await request('/api/clock', { cookie: operator, body: proposed })).status, 409);
    assert.equal((await awaitStatus(operator, change.id, 'applying')).before, '1x');
    unblock();
    assert.equal((await awaitStatus(operator, change.id, 'verified')).effective, '2x');
    const agentStatus = await (await request('/api/agent', { headers: agent })).json();
    assert.equal(agentStatus.changes[0].effective, '2x');
    assert.equal(agentStatus.changes[0].reason, undefined);

    await close();
    await start();
    assert.equal((await request('/api/changes', { cookie: operator })).status, 401);
    operator = await login('operator');
    const restored = await request('/api/clock', { cookie: operator, body: {
      mode: '1x', expected: '2x', reason: 'End the trial.', revert: change.id,
    } });
    assert.equal(restored.status, 202);
    const { change: restore } = await restored.json();
    assert.equal((await awaitStatus(operator, restore.id, 'verified')).reverts, change.id);
    const failed = await request('/api/clock', { cookie: operator, body: { mode: 'day-night', expected: '1x', reason: 'Test a rejected change.' } });
    assert.equal(failed.status, 202);
    const { change: rejection } = await failed.json();
    assert.equal((await awaitStatus(operator, rejection.id, 'failed')).effective, '1x');
    assert.deepEqual(setCalls, [['2x', '1x'], ['1x', '2x'], ['day-night', '1x']]);
    const slow = { mode: 'real-time', expected: 'day-night', reason: 'Watch the Salmon Festival.' };
    mode = 'day-night';
    assert.equal((await request('/api/clock', { cookie: await login('monitor'), body: slow })).status, 403);
    assert.equal((await request('/api/clock', { cookie: operator, body: { ...slow, expected: '2x' } })).status, 409);
    const { change: slower } = await (await request('/api/clock', { cookie: operator, body: slow })).json();
    assert.equal((await awaitStatus(operator, slower.id, 'verified')).effective, 'real-time');
    assert.equal((await request('/api/clock', { cookie: operator, body: slow })).status, 409);
    const { change: resume } = await (await request('/api/clock', { cookie: operator, body: {
      mode: 'day-night', expected: 'real-time', reason: 'Festival over.', revert: slower.id,
    } })).json();
    assert.equal((await awaitStatus(operator, resume.id, 'verified')).effective, 'day-night');
    assert.deepEqual(setCalls.slice(-2), [['real-time', 'day-night'], ['day-night', 'real-time']]);
    assert.equal((await request('/api/logout', { cookie: operator, body: {} })).status, 200);
    assert.equal((await request('/api/status', { cookie: operator })).status, 401);
  } finally {
    unblock?.();
    if (server?.listening) await close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('the admin prefix scopes the page, browser session and agent API', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'dalecrest-admin-prefix-test-'));
  let server;
  try {
    const reservation = createServer().listen(0, '127.0.0.1');
    await once(reservation, 'listening');
    const port = reservation.address().port;
    await new Promise(resolve => reservation.close(resolve));
    const host = '127.0.0.1:' + port;
    const origin = 'https://' + host;
    const commodities = commodityStatus({ minute: 1200,
      supplies: { bread: 9, leather: 3, willow: 1, bilberries: 3, apples: 2, cloth: 1 },
      capacity: { bread: 32, leather: 12, willow: 2, bilberries: 8, apples: 22, cloth: 12 },
      cottages: { home: { larder: 2, produce: { apples: [{ quantity: 3 }] } } },
      alehouseTrial: { site: 'alehouse-test', nextAt: 1120, batch: { readyAt: 1000 }, current: { cups: 3 } } });
    assert.deepEqual(commodities.stocks.find(item => item.id === 'apples'),
      { id: 'apples', name: 'Apples', unit: 'apples', storage: 'hall', amount: 2, capacity: 22, larders: 3 });
    assert.equal(commodities.stocks.find(item => item.id === 'cloth').low, true);
    assert.equal(commodities.ale.state, 'serving');
    assert.equal(commodities.ale.remaining, 5);
    const reports = { tokens: [{ openai: 20 }], breadReport: [{ date: '1 August 1312', partial: true, bread: 4 }],
      leatherReport: [{ date: '1 August 1312', partial: true, leatherStocked: 1 }],
      wildFoodReport: [{ date: '1 August 1312', partial: true, items: [{ id: 'bilberries', stocked: 3 }] }],
      basketReport: [{ date: '1 August 1312', partial: true, basketsFinished: 1 }],
      suppliesReport: [{ date: '1 August 1312', partial: true, items: [{ id: 'apples', stocked: 3 }] }],
      aleReport: [{ date: '1 August 1312', partial: true, brewed: 1, held: 0, missed: 0, served: 0 }] };
    server = await createAdminServer({
      publicOrigin: origin, basePath: '/admin', auditFile: path.join(directory, 'audit.ndjson'),
      credentials: {
        accounts: [{ name: 'operator', role: 'operator', password: await passwordHash(password) }],
        agentKeys: [{ name: 'fixture', digest: keyDigest(agentKey) }],
      },
      clock: { health: async () => ({ clock: { mode: '1x' }, commodities }), metrics: async () => reports },
    });
    server.listen(port, '127.0.0.1');
    await once(server, 'listening');
    const request = (route, options) => fetch('http://' + host + route, { ...options, redirect: 'manual' });
    const redirect = await request('/admin');
    assert.equal(redirect.status, 308);
    assert.equal(redirect.headers.get('location'), '/admin/');
    const page = await request('/admin/');
    assert.equal(page.status, 200);
    const markup = await page.text();
    assert.match(markup, /src="\.\/admin\.js"/);
    assert.match(markup, /id="commodities-heading">Commodities/);
    assert.match(markup, /value="real-time">Real time · 1:1/);
    assert.match(markup, /aria-label="Daily wild food activity"/);
    assert.match(markup, /aria-label="Daily basketmaking activity"/);
    assert.match(markup, /aria-label="Daily common supplies activity"/);
    assert.match(markup, /aria-label="Daily alehouse activity"/);
    assert.equal((await request('/admin/admin.js')).status, 200);
    assert.match(markup, /href="#welfare">Village Welfare/);
    assert.match(markup, /href="#reports">Reports/);
    assert.match(markup, /id="traffic-heading">Public page loads/);
    assert.match(markup, /aria-label="Public page loads by section"/);
    assert.equal((await request('/admin/welfare.js')).status, 200);
    assert.equal((await request('/admin/welfare.css')).status, 200);
    assert.equal((await request('/admin/commodity-tools.js')).status, 200);
    assert.equal((await request('/admin/skills.js')).status, 200);
    assert.equal((await request('/admin/agriculture.js')).status, 200);
    assert.match(markup, /href="#buildings" hidden>Buildings/);
    assert.equal((await request('/admin/buildings.js')).status, 200);
    assert.match(markup, /href="#fair" hidden>Salmon Fair/);
    assert.equal((await request('/admin/fair.js')).status, 200);
    assert.match(markup, /href="#salt" hidden>Saltworks/);
    assert.equal((await request('/admin/salt.js')).status, 200);
    assert.equal((await request('/admin/skills.css')).status, 200);
    assert.equal((await request('/admin/charts.js')).status, 200);
    const chartLibrary = await request('/admin/echarts.js');
    assert.equal(chartLibrary.status, 200);
    assert.ok((await chartLibrary.arrayBuffer()).byteLength > 1000);
    assert.equal((await request('/admin/admin.css')).status, 200);
    assert.equal((await request('/')).status, 404);
    assert.equal((await request('/api/agent')).status, 404);
    assert.equal((await request('/administrator')).status, 404);

    const login = await request('/admin/api/session', {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'operator', password }),
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie');
    assert.match(cookie, /^__Secure-dalecrest-admin=[^;]+; Path=\/admin\/; HttpOnly; SameSite=Strict; .*; Secure$/);
    const session = { Cookie: cookie.split(';')[0] };
    const status = await request('/admin/api/status', { headers: session });
    assert.equal(status.status, 200);
    assert.deepEqual((await status.json()).health.commodities, commodities);
    const metrics = await request('/admin/api/metrics', { headers: session });
    assert.equal(metrics.status, 200);
    assert.deepEqual(await metrics.json(), reports);

    const headers = { Authorization: 'Bearer fixture.' + agentKey };
    assert.equal((await request('/admin/api/agent', { headers })).status, 200);
    assert.equal((await request('/admin/api/agent', { headers, method: 'POST' })).status, 405);
    assert.equal((await request('/admin/api/status', { headers })).status, 401);
    assert.equal((await request('/admin/api/metrics', { headers })).status, 401);
    const agentMetrics = await request('/admin/api/agent/metrics', { headers });
    assert.equal(agentMetrics.status, 200);
    assert.deepEqual(await agentMetrics.json(), reports);
    assert.equal((await request('/admin/api/agent/metrics', { headers, method: 'POST' })).status, 405);
    assert.equal((await request('/admin/api/agent/metrics')).status, 401);
    assert.equal((await request('/admin/api/agent/metrics', { headers: session })).status, 401);
    // The agent key opens only its own two addresses.
    assert.equal((await request('/admin/api/agent/metrics/extra', { headers })).status, 401);
    assert.equal((await request('/api/agent/metrics', { headers })).status, 404);
  } finally {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});
