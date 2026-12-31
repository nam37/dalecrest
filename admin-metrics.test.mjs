import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { readAdminMetrics, readDecisionReports, readTrace, reasonGroup, summarizeDecisions } from './admin-metrics.mjs';
import { readAleReport, readBasketReport, readBreadReport, readCommodityMonitoring, readLeatherReport, readSuppliesReport,
  readWildFoodReport } from './admin-commodities.mjs';
import { runCatalogCommand } from './admin-catalog.mjs';
import { readAiSpending } from './ai-spending.mjs';
import { countPageLoad, readPageLoads } from './page-loads.mjs';
import { EventEmitter } from 'node:events';
import { craftCommodities } from './engine/commodities.mjs';

// A stored request and reply in the shape the village sends and the provider returns.
const menu = ['work:mill:mill', 'leisure:green', 'rest:home'];
const request = (choices = menu) => JSON.stringify({ model: 'gpt-6-luna',
  input: [{ role: 'user', content: [{ type: 'input_json', data: { name: 'Robin', note: '"questions": is only text here' } }] }],
  questions: [{ type: 'choice', name: 'next_action', choices: choices.map(value => ({ value, description: value })), instructions: 'Choose.' }] });
const questionsOf = body => body.slice(body.indexOf('"questions":'));
const reply = (odds, choice = menu[0]) => JSON.stringify({ model: 'gpt-6-luna', answers: [{ type: 'choice', name: 'next_action', choice,
  ...(odds && { probabilities: odds.map((probability, i) => ({ value: menu[i], probability })) }), confidence: 0.3 }] });

test('a stored decision gives the chosen option’s place in the menu and the gap between the two likeliest', () => {
  assert.deepEqual(readTrace({ choice: 'leisure:green', questions: questionsOf(request()), reply: reply([0.44, 0.55, 0.01], 'leisure:green') }),
    { position: 2, size: 3, margin: 0.11 });
  assert.deepEqual(readTrace({ choice: 'rest:home', questions: questionsOf(request()), reply: reply(null) }),
    { position: 3, size: 3, margin: null });
  assert.equal(readTrace({ choice: 'elsewhere', questions: questionsOf(request()), reply: reply([1, 0, 0]) }), null);
  assert.equal(readTrace({ choice: 'rest:home', questions: null, reply: reply([1, 0, 0]) }), null);
  assert.equal(readTrace({ choice: 'rest:home', questions: questionsOf(request()), reply: 'not json' }), null);
});

test('decision reports group reasons, count close calls per resident and tally menu positions', () => {
  assert.equal(reasonGroup('would run into my promise to Mabel Ash to cut wood'), 'would run into a promise');
  assert.equal(reasonGroup(null), '(not recorded)');
  const trace = (id, name, choice, odds) => ({ id, name, choice, questions: questionsOf(request()), reply: reply(odds, choice) });
  const summary = summarizeDecisions({
    reasons: [{ reason: 'no instruction applies', count: 3 }, { reason: 'would run into my promise to Agnes Reed to draw water', count: 1 },
      { reason: 'would run into my promise to Hugh Fen to cut wood', count: 2 }, { reason: null, count: 1 }],
    repeats: [{ finished: 'work', fresh: 4, sameAgain: 3 }],
    traces: [
      trace('robin', 'Robin Marsh', 'work:mill:mill', [0.55, 0.44, 0.01]),
      trace('robin', 'Robin Marsh', 'leisure:green', [0.25, 0.5, 0.25]),
      trace('robin', 'Robin Marsh', 'work:mill:mill', [0.9, 0.05, 0.05]),
      trace('agnes', 'Agnes Reed', 'rest:home', null),
      { id: 'agnes', name: 'Agnes Reed', choice: 'rest:home', questions: null, reply: '{}' },
    ],
  });
  assert.deepEqual(summary.freshReasons, [{ reason: 'no instruction applies', count: 3 }, { reason: 'would run into a promise', count: 3 },
    { reason: '(not recorded)', count: 1 }]);
  assert.deepEqual(summary.repeats, [{ finished: 'work', fresh: 4, sameAgain: 3 }]);
  assert.deepEqual(summary.closeCalls.all, { decisions: 3, within10: 0, within20: 1, within30: 2, medianMargin: 0.25 });
  assert.equal(summary.closeCalls.unreadable, 1);
  assert.equal(summary.closeCalls.withoutOdds, 1);
  assert.deepEqual(summary.closeCalls.residents.map(r => [r.id, r.decisions]), [['agnes', 0], ['robin', 3]]);
  assert.equal(summary.closeCalls.residents[1].medianMargin, 0.25);
  assert.deepEqual(summary.menuPosition, [{ position: 1, offered: 4, chosen: 2 }, { position: 2, offered: 4, chosen: 1 },
    { position: 3, offered: 4, chosen: 1 }]);
  assert.deepEqual(summarizeDecisions({}).menuPosition, []);
});

const adminUrl = process.env.DALECREST_TEST_ADMIN_URL;
test('decision reports read the activity log and stored decisions in PostgreSQL', { skip: !adminUrl }, async () => {
  const admin = new pg.Client({ connectionString: adminUrl });
  const name = 'dalecrest_reports_' + randomUUID().replaceAll('-', '');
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
    const { pool } = db;
    // Published metadata can identify the final legacy Daily request. A retry,
    // unpublished day or a different provider cannot borrow the editor's price.
    const check = await pool.connect();
    try {
      await check.query('BEGIN');
      await check.query(`INSERT INTO dalecrest.daily_editions(day,attempts,model,edition,published_at,editor_provider) VALUES
        (901,2,'claude-sonnet-5-5','{}',now(),null), (902,1,'claude-sonnet-5-5',null,null,null),
        (903,1,'gpt-6.1-terra','{}',now(),'openai'), (904,1,'claude-sonnet-5-5','{}',now(),'anthropic')`);
      await check.query(`INSERT INTO dalecrest.daily_model_usage(day,attempt,requested_at,token_charge,model) VALUES
        (901,1,now(),111,null), (901,2,now(),1000000,null), (902,1,now(),222,null),
        (903,1,now(),333,null), (904,1,now(),1000000,'claude-haiku-5-5')`);
      const totals = (await readAiSpending(check)).anthropic.monthToDate;
      assert.deepEqual(totals, { tokens: 2000666, blendedTokens: 2000000, unpricedTokens: 666, usd: 3.95 });
    } finally {
      await check.query('ROLLBACK');
      check.release();
    }
    const log = (actor, minute, basis, action, reason, ago) => pool.query(`INSERT INTO dalecrest.activity_log(actor_id,minute,basis,action,reason,recorded_at)
      VALUES ($1,$2,$3,$4,$5,now() - make_interval(secs => $6))`, [actor, minute, basis, action, reason, ago]);
    const mill = { kind: 'work', job: 'mill', target: 'mill' }, green = { kind: 'leisure', target: 'green' };
    // Ann finished at the mill and chose the mill again. Ben finished on the green and chose the mill.
    await log('ann', 10, 'waiting', mill, 'instruction ran its course', 600);
    await log('ann', 11, 'fresh', mill, null, 590);
    await log('ben', 10, 'waiting', green, 'would run into my promise to Ann to grind barley', 500);
    await log('ben', 11, 'fresh', mill, null, 490);
    await log('ben', 20, 'standing', green, null, 480);
    // Two days ago: outside the window.
    await log('ann', 1, 'waiting', green, 'no instruction applies', 2 * 86400);
    await log('ann', 2, 'fresh', green, null, 2 * 86400 - 10);
    // A resident has one decision in force. Each new one ends the last, as the village records it.
    const trace = async (actor, choice, odds, ago, extra = {}) => {
      await pool.query(`UPDATE dalecrest.decision_traces SET ended_minute=10, end_reason='replaced'
        WHERE actor_id=$1 AND status='applied' AND ended_minute IS NULL`, [actor]);
      await pool.query(`INSERT INTO dalecrest.decision_traces
        (actor_id,model,endpoint,request_body,observed_minute,requested_at,token_charge,decision_since,choice,response_body,status)
        VALUES ($1,'gpt-6-luna','https://example.test',$2,10,now() - make_interval(secs => $3),300,10,$4,$5,'applied')`,
        [actor, extra.request ?? request(), ago, choice, reply(odds, choice)]);
    };
    await trace('ann', 'work:mill:mill', [0.55, 0.44, 0.01], 300);
    await trace('ben', 'leisure:green', [0.1, 0.8, 0.1], 200);
    await trace('ben', 'leisure:green', [0.1, 0.8, 0.1], 3 * 86400);
    await trace('ben', 'rest:home', [0.3, 0.3, 0.4], 100, { request: 'not a request' });

    const reports = await readDecisionReports(pool);
    assert.equal(reports.hours, 24);
    assert.equal(reports.truncated, false);
    assert.deepEqual(reports.freshReasons, [{ reason: 'instruction ran its course', count: 1 }, { reason: 'would run into a promise', count: 1 }]);
    assert.deepEqual(reports.repeats, [{ finished: 'leisure', fresh: 1, sameAgain: 0 }, { finished: 'work', fresh: 1, sameAgain: 1 }]);
    assert.deepEqual(reports.closeCalls.all, { decisions: 2, within10: 0, within20: 1, within30: 1, medianMargin: 0.405 });
    assert.equal(reports.closeCalls.unreadable, 1);
    assert.deepEqual(reports.closeCalls.residents.map(r => [r.id, r.decisions]), [['ann', 1], ['ben', 1]]);
    assert.deepEqual(reports.menuPosition, [{ position: 1, offered: 2, chosen: 1 }, { position: 2, offered: 2, chosen: 1 },
      { position: 3, offered: 2, chosen: 0 }]);

    await trace('robin', 'work:mill:mill', [0.55, 0.44, 0.01], 50);
    await trace('past', 'work:mill:mill', [0.55, 0.44, 0.01], 20 * 86400);
    await trace('future', 'work:mill:mill', [0.55, 0.44, 0.01], -1800);
    await pool.query(`INSERT INTO dalecrest.decision_traces
      (actor_id,model,endpoint,request_body,observed_minute,token_charge)
      SELECT 'extra-' || n,'gpt-6-luna','https://example.test','{}',10,100 FROM generate_series(1,7) AS g(n)`);
    await pool.query(`INSERT INTO dalecrest.goal_reviews(actor_id,observed_minute,why,model,request_body,token_charge)
      VALUES ('robin',10,'needs direction','claude-haiku','{}',900)`);
    await pool.query(`INSERT INTO dalecrest.song_drafts(session_id,session,requested_at,token_charge)
      VALUES ('test-song','{"actorId":"robin"}',now(),200)`);
    await pool.query(`INSERT INTO dalecrest.remarks(id,job,status,requested_at,token_charge) VALUES
      ('voiced','{"actorId":"robin"}','applied',now(),70), ('invalid','{"actorId":"robin"}','invalid',now(),30),
      ('waiting','{"actorId":"robin"}','queued',NULL,NULL), ('old','{"actorId":"robin"}','applied',now() - interval '20 days',80)`);
    await pool.query(`INSERT INTO dalecrest.daily_model_usage(day,attempt,requested_at,token_charge) VALUES (1,1,now(),460)`);

    await pool.query(`UPDATE dalecrest.world SET state = (state - ARRAY['breadReportCoverage','leatherReportCoverage',
      'wildFoodReportCoverage','basketReportCoverage','suppliesReportCoverage']) || '{"breadReportingSince":421}' WHERE id=1`);
    assert.deepEqual(await readBreadReport(pool), [], 'history before measured coverage has no inferred totals');
    assert.deepEqual(await readLeatherReport(pool), [], 'bread reporting does not imply leather coverage');
    assert.deepEqual(await readWildFoodReport(pool), []);
    assert.deepEqual(await readBasketReport(pool), []);
    assert.deepEqual(await readSuppliesReport(pool), []);
    assert.deepEqual(await readAleReport(pool), []);
    const day = 1440;
    await pool.query(`UPDATE dalecrest.world SET state = state || $1::jsonb WHERE id=1`,
      [JSON.stringify({ minute: 4 * day + 5, breadReportCoverage: [
        { from: day + 10, through: 3 * day - 1 }, { from: 4 * day, through: 4 * day + 1 }, { from: 4 * day + 5, through: 4 * day + 5 }
      ], leatherReportCoverage: [
        { from: day + 11, through: 3 * day - 1 }, { from: 4 * day, through: 4 * day + 1 }, { from: 4 * day + 5, through: 4 * day + 5 }
      ], wildFoodReportCoverage: [{ from: day + 11, through: 3 * day - 1 }, { from: 4 * day, through: 4 * day + 5 }],
      basketReportCoverage: [{ from: 2 * day, through: 3 * day - 1 }, { from: 4 * day, through: 4 * day + 5 }],
      suppliesReportCoverage: [{ from: 2 * day, through: 3 * day - 1 }, { from: 4 * day, through: 4 * day + 5 }],
      commodityBalances: [{ day: 2, from: 2 * day, opening: { fish: 3 }, closing: { fish: 3 } }] })]);
    await pool.query(`UPDATE dalecrest.actors SET state=state || $1::jsonb WHERE id='robin'`,
      [JSON.stringify({ shoeWear: 160, shoeWorn: { since: 4 * day - 55 }, wildHarvests: [3 * day] })]);
    await pool.query(`INSERT INTO dalecrest.resident_parts(actor_id,part,value) VALUES ('robin','observations',$1)
      ON CONFLICT (actor_id,part) DO UPDATE SET value=excluded.value`, [{ wildPatches: { 'wood-lane-juniper': { ripe: true } } }]);
    const monitoring = await readCommodityMonitoring(pool);
    assert.deepEqual(monitoring.footwear, [{ name: 'Robin Marsh', status: 'waiting', wait: { minutes: 60, lowerBound: false } }]);
    assert.equal(monitoring.wildPatches.find(patch => patch.site === 'Wood Lane clearing').status, 'available');
    assert.ok(monitoring.wildPatches.some(patch => patch.status === 'undiscovered'));
    assert.ok(monitoring.wildPatches.some(patch => patch.status === 'out of season'));
    assert.deepEqual(monitoring.baskets, { eligible: 1, openOrders: 0 });
    const event = (minute, kind, outcome) => pool.query(`INSERT INTO dalecrest.events(minute,kind,actor_ids,description,outcome)
      VALUES ($1,$2,'{}','Fixture',$3)`, [minute, kind, outcome]);
    const work = (minute, job, stockDelta, status = 'completed') => event(minute, 'work', { job, stockDelta, status });
    await work(day + 9, 'harvest', { grain: 3 });
    await work(day + 10, 'harvest', { grain: 3 });
    await work(day + 11, 'mill', { grain: -2, flour: 2 });
    await work(3 * day - 1, 'bake', { flour: -2, wood: -1 }, 'produced');
    await work(4 * day, 'bake', { bread: 2 });
    await work(day + 13, 'bake', { bread: 5 }, 'blocked');
    await event(day + 14, 'meal', { meal: { food: 'bread', portions: 1 } });
    await event(3 * day + 1, 'meal', { meal: { food: 'bread', portions: 1 } });
    await event(4 * day + 1, 'meal', { meal: { food: 'peas', portions: 1 } });
    await event(4 * day + 3, 'meal', { meal: { food: 'bread', portions: 1 } });
    await event(4 * day + 6, 'meal', { meal: { food: 'bread', portions: 1 } });

    await work(day + 10, 'dressGame', { hide: 2 }); // Still before the leather report began.
    await work(day + 11, 'dressGame', { game: -1, meat: 3, hide: 1 });
    await event(day + 12, 'work', { job: 'repairShoes', status: 'completed', stockDelta: { leather: -1 },
      repairWait: { minutes: 60, lowerBound: false } });
    await event(day + 13, 'work', { job: 'repairShoes', status: 'blocked', stockDelta: { leather: -1 },
      repairWait: { minutes: 600, lowerBound: false } });
    await work(3 * day - 1, 'tanHide', { hide: -1, water: -2 }, 'produced');
    await work(4 * day, 'tanHide', { leather: 1 }); // Tanned on an earlier date.
    await event(4 * day + 1, 'work', { job: 'tanHide', status: 'blocked', stockDelta: {}, delivery: { undelivered: { leather: 1 } } });
    await event(4 * day + 1, 'work', { job: 'cobbleShoes', status: 'completed', stockDelta: { leather: -1 },
      repairWait: { minutes: 123, lowerBound: true } });
    await work(4 * day + 5, 'collectShoes', {});

    await work(day + 10, 'gatherWild', { juniper: 9 }); // Before coverage.
    await work(day + 12, 'gatherWild', { juniper: 1 });
    await work(day + 12, 'gatherWild', { bilberries: 3 });
    await work(day + 13, 'cookMeat', { juniper: -1 });
    await work(day + 14, 'fetchBilberries', { bilberries: -2 });
    await event(day + 15, 'meal', { meal: { food: 'bilberries', child: 'Pupil', portions: 1 } });
    await event(day + 16, 'village', { larderSpoiled: { bilberries: 1 } });
    await event(day + 17, 'village', { spoiled: { bilberries: 1 } });
    await work(3 * day, 'gatherWild', { hazelnuts: 5 }); // Uncovered day.

    await work(2 * day, 'cutWillow', { willow: 1 });
    await work(2 * day + 1, 'weaveBasket', { willow: -1 });
    await work(2 * day + 2, 'weaveBasket', { willow: -1 }, 'blocked');
    const askBasket = terms => ({ verb: 'ask', terms: { job: 'weaveBasket', site: 'cottage-1', ...terms } });
    await event(2 * day + 1, 'social', askBasket());
    await event(2 * day + 2, 'social', askBasket());
    await event(2 * day + 3, 'social', askBasket({ site: 'cottage-2' }));
    await event(2 * day + 4, 'social', askBasket({ job: 'cobbleShoes', site: 'cottage-3' }));
    await event(3 * day, 'social', askBasket({ site: 'cottage-4' }));
    await event(3 * day - 1, 'work', { job: 'gatherWild', status: 'produced', stockDelta: {},
      basketUse: { household: 'cottage-1', crop: 'hazelnuts', extraHandfuls: 1, usesLeft: 2 } });
    await event(4 * day, 'work', { job: 'gatherWild', status: 'completed', stockDelta: { hazelnuts: 1 },
      delivery: { undelivered: { hazelnuts: 1 } } });
    await event(4 * day + 1, 'meal', { meal: { food: 'hazelnuts', wildStorage: 'hall', portions: 1 } });
    await event(4 * day + 1, 'village', { spoiled: { hazelnuts: 1 } });
    await event(4 * day + 2, 'work', { job: 'cutWillow', status: 'blocked', stockDelta: {}, delivery: { undelivered: { willow: 1 } } });

    await work(2 * day - 1, 'fish', { fish: 2 }); // Earlier stock is outside the report.
    await work(2 * day, 'fish', { fish: 2 });
    await work(2 * day + 1, 'cookFish', { fish: -2, cooked: 3 });
    await work(2 * day + 2, 'fish', { fish: 2 }, 'blocked');
    await work(3 * day - 1, 'trade', { cloth: -1 }, 'produced');
    await work(3 * day - 1, 'mend', { repair: 2 });
    await event(3 * day - 1, 'visit', { rent: { cloth: 1, grain: 2 } });
    await event(3 * day - 1, 'village', { commonUsed: { repair: 1, cloth: 1, hay: 3 }, spoiled: { cooked: 2 } });
    await work(3 * day, 'harvestApples', { apples: 4 }); // Coverage gap.
    await work(4 * day, 'trade', { preserved: 2 });
    await work(4 * day, 'fetchPreserved', { preserved: -1 });
    await event(4 * day, 'meal', { meal: { food: 'preserved', portions: 1 } });
    await event(4 * day + 1, 'meal', { meal: { food: 'preserved', portions: 1 }, commonUsed: { preserved: 1 } });
    await event(4 * day + 1, 'work', { job: 'harvestApples', status: 'completed', stockDelta: { apples: 3 }, delivery: { undelivered: { apples: 2 } } });
    await event(4 * day + 2, 'village', { larderSpoiled: { apples: 1 } });
    await event(4 * day + 4, 'work', { job: 'takeMutton', status: 'blocked', delivery: { undelivered: { mutton: 4 } } });
    await work(3 * day - 1, 'brewAle', { grain: -1, water: -1, wood: -1 });
    await work(3 * day, 'brewAle', { grain: -1 }, 'completed'); // Coverage gap.
    await work(4 * day, 'brewAle', { grain: -1 }, 'blocked');
    await event(4 * day + 1, 'civic', { alehouse: 'opened' });
    await event(4 * day + 3, 'civic', { alehouse: 'held', cups: 4 });
    await event(4 * day + 5, 'civic', { alehouse: 'missed' });

    await event(2 * day + 29, 'work', { job: 'dipCandles', status: 'produced', stockDelta: { wax: -1 } });
    await event(2 * day + 30, 'work', { job: 'dipCandles', status: 'completed', stockDelta: { candles: 4 } });
    await event(2 * day + 31, 'village', { craft: 'candle', commonUsed: { candles: 1 } });

    const initial = await readPageLoads(pool);
    assert.deepEqual(initial.daily, [{ date: initial.started, loads: 0, partial: true }]);
    assert.deepEqual(initial.sections, []);
    const writes = [];
    const writer = { query(...args) { const write = pool.query(...args); writes.push(write); return write; } };
    for (const statusCode of [200, 304, 200, 404, 503]) {
      const res = Object.assign(new EventEmitter(), { statusCode });
      countPageLoad(writer, { method: 'GET', headers: { accept: 'text/html' } }, res, '/');
      res.emit('finish');
    }
    await Promise.all(writes);
    await pool.query(`INSERT INTO dalecrest.page_loads(day, section, loads)
      SELECT (now() AT TIME ZONE 'America/New_York')::date - days, section, loads FROM
        (VALUES (6, 'Village', 4), (7, 'Village', 5), (18, 'Dalecrest Daily', 2)) AS t(days, section, loads)`);
    const { pageLoads, tokens, residentTokens, remarks, breadReport, leatherReport, wildFoodReport, basketReport, suppliesReport, aleReport } = await readAdminMetrics(pool);
    assert.equal(pageLoads.daily.length, 14);
    assert.deepEqual(pageLoads.daily.map(d => d.loads), [0,0,0,0,0,0,5,4,0,0,0,0,0,3]);
    assert.deepEqual(pageLoads.sections, [
      { section: 'Village', today: 3, week: 7, total: 12 },
      { section: 'Dalecrest Daily', today: 0, week: 0, total: 2 },
    ]);
    const emptySupply = { stocked: 0, workUsed: 0, toLarders: 0, otherUsed: 0, spoiled: 0, larderSpoiled: 0, meals: 0, undelivered: 0,
      opening: null, closing: null, reconciledFromOpening: false };
    const supply = (day, id) => suppliesReport[day].items.find(item => item.id === id);
    assert.equal(suppliesReport[0].items.length, 9 + Object.keys(craftCommodities).length);
    assert.deepEqual(supply(0, 'wax'), { id: 'wax', ...emptySupply, workUsed: 1 });
    assert.deepEqual(supply(0, 'candles'), { id: 'candles', ...emptySupply, stocked: 4, otherUsed: 1 });
    assert.equal(suppliesReport[0].partial, false);
    assert.equal(suppliesReport[1].gap, true);
    assert.equal(suppliesReport[2].partial, true);
    assert.deepEqual(supply(0, 'fish'), { id: 'fish', ...emptySupply, stocked: 2, workUsed: 2, opening: 3, closing: 3, reconciledFromOpening: true });
    assert.deepEqual(supply(0, 'cooked'), { id: 'cooked', ...emptySupply, stocked: 3, spoiled: 2 });
    assert.deepEqual(supply(0, 'cloth'), { id: 'cloth', ...emptySupply, workUsed: 1, otherUsed: 2 });
    assert.deepEqual(supply(0, 'repair'), { id: 'repair', ...emptySupply, stocked: 2, otherUsed: 1 });
    assert.deepEqual(supply(0, 'hay'), { id: 'hay', ...emptySupply, otherUsed: 3 });
    assert.deepEqual(supply(2, 'preserved'), { id: 'preserved', ...emptySupply, stocked: 2, toLarders: 1, otherUsed: 1, meals: 2 });
    assert.deepEqual(supply(2, 'peas'), { id: 'peas', ...emptySupply, meals: 1 });
    assert.deepEqual(supply(2, 'apples'), { id: 'apples', ...emptySupply, stocked: 3, larderSpoiled: 1, undelivered: 2 });
    assert.deepEqual(supply(2, 'mutton'), { id: 'mutton', ...emptySupply, undelivered: 4 });
    const movements = await runCatalogCommand(pool, 'activity', { item: 'fish', day: 2 });
    assert.equal(movements.records.length, 3);
    assert.ok(movements.records.every(event => event.at && event.description === 'Fixture'));
    assert.deepEqual(aleReport.map(({ date, ...row }) => row), [
      { partial: false, brewed: 1, held: 0, missed: 0, served: 0 },
      { gap: true },
      { partial: true, brewed: 0, held: 1, missed: 1, served: 4 },
    ]);
    const emptyFood = { stocked: 0, undelivered: 0, toLarders: 0, seasoned: 0, hallEaten: 0, larderEaten: 0, hallSpoiled: 0, larderSpoiled: 0 };
    assert.deepEqual(wildFoodReport.map(({ date, ...row }) => row), [
      { partial: true, items: [{ id: 'juniper', ...emptyFood, stocked: 1, seasoned: 1 },
        { id: 'bilberries', ...emptyFood, stocked: 3, toLarders: 2, larderEaten: 1, hallSpoiled: 1, larderSpoiled: 1 }, { id: 'hazelnuts', ...emptyFood }] },
      { partial: false, items: ['juniper', 'bilberries', 'hazelnuts'].map(id => ({ id, ...emptyFood })) },
      { gap: true },
      { partial: true, items: [{ id: 'juniper', ...emptyFood }, { id: 'bilberries', ...emptyFood },
        { id: 'hazelnuts', ...emptyFood, stocked: 1, undelivered: 1, hallEaten: 1, hallSpoiled: 1 }] },
    ]);
    assert.deepEqual(basketReport.map(({ date, ...row }) => row), [
      { partial: false, rodsStocked: 1, rodsUndelivered: 0, rodsUsed: 1, basketsFinished: 1, basketUses: 1, extraHandfuls: 1, householdsAsked: 2 },
      { gap: true },
      { partial: true, rodsStocked: 0, rodsUndelivered: 1, rodsUsed: 0, basketsFinished: 0, basketUses: 0, extraHandfuls: 0, householdsAsked: 0 },
    ]);
    assert.deepEqual(leatherReport.map(({ date, ...row }) => row), [
      { partial: true, hidesDressed: 1, hidesTanned: 0, waterUsed: 0, leatherStocked: 0, leatherUndelivered: 0, leatherUsed: 1,
        selfRepairs: 1, benchRepairs: 0, shoesCollected: 0, timedRepairs: 1, medianRepairWait: 60 },
      { partial: false, hidesDressed: 0, hidesTanned: 1, waterUsed: 2, leatherStocked: 0, leatherUndelivered: 0, leatherUsed: 0,
        selfRepairs: 0, benchRepairs: 0, shoesCollected: 0, timedRepairs: 0, medianRepairWait: null },
      { gap: true },
      { partial: true, hidesDressed: 0, hidesTanned: 0, waterUsed: 0, leatherStocked: 1, leatherUndelivered: 1, leatherUsed: 1,
        selfRepairs: 0, benchRepairs: 1, shoesCollected: 1, timedRepairs: 0, medianRepairWait: null },
    ]);

    assert.deepEqual(breadReport.map(({ date, ...row }) => row), [
      { partial: true, harvested: 3, milled: 2, flour: 2, flourUsed: 0, fuelUsed: 0, bread: 0, eaten: 1 },
      { partial: false, harvested: 0, milled: 0, flour: 0, flourUsed: 2, fuelUsed: 1, bread: 0, eaten: 0 },
      { gap: true },
      { partial: true, harvested: 0, milled: 0, flour: 0, flourUsed: 0, fuelUsed: 0, bread: 2, eaten: 0 },
    ]);
    assert.equal(tokens.length, 14);
    assert.equal(tokens.reduce((sum, day) => sum + day.openai, 0), 2200);
    assert.equal(tokens.reduce((sum, day) => sum + day.anthropic, 0), 1660);
    assert.deepEqual(remarks, { requested: 2, published: 1, tokens: 100 });
    assert.deepEqual(residentTokens.slice(0, 3), [
      { id: 'robin', name: 'Robin Marsh', openai: 300, anthropic: 1200, total: 1500 },
      { id: 'ben', name: 'ben', openai: 900, anthropic: 0, total: 900 },
      { id: 'ann', name: 'ann', openai: 300, anthropic: 0, total: 300 },
    ]);
    assert.deepEqual(residentTokens.slice(3).map(row => row.id), ['extra-1', 'extra-2', 'extra-3', 'extra-4', 'extra-5']);
  } finally {
    await db?.pool.end();
    if (created) await admin.query('DROP DATABASE ' + name + ' WITH (FORCE)');
    await admin.end();
  }
});
