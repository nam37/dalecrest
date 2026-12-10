import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { availableActions, createVillage, stepVillage } from './sim.mjs';
import { composeEdition, dailyArchive, publishNextDaily, queueEditions, searchDaily } from './daily.mjs';
import { chooseDailyIllustration, dailyIllustrationImage } from './engine/daily-illustrations.mjs';
import { readAdminMetrics } from './admin-metrics.mjs';
import { runCatalogCommand } from './admin-catalog.mjs';
import { dailyUsage, requestDailyCopy, terraModel } from './daily-editor.mjs';

test('edition prices use provider-specific cache and output accounting', () => {
  const usage = { input_tokens: 100, output_tokens: 25 };
  assert.deepEqual(dailyUsage('openai', terraModel, { ...usage, input_tokens_details: { cached_tokens: 20, cache_write_tokens: 10 } }),
    { input: 100, output: 25, read: 20, write: 10, usd: 0.0002085 });
  assert.equal(dailyUsage('openai', terraModel, { input_tokens: 300000, output_tokens: 100 }).usd, 0.60075);
  assert.deepEqual(dailyUsage('anthropic', 'claude-sonnet-5-5', { ...usage, cache_read_input_tokens: 20, cache_creation_input_tokens: 10,
    cache_creation: { ephemeral_1h_input_tokens: 2 } }), { input: 130, output: 25, read: 20, write: 10, usd: 0.00048 });
  assert.equal(dailyUsage('anthropic', 'custom-model', usage).usd, null);
  assert.equal(dailyUsage('openai', terraModel, {}), null);
});

test('an incomplete or refused Terra edition retains its reported usage', async () => {
  for (const [status, content, expected] of [
    ['incomplete', [{ type: 'output_text', text: '{' }], /did not finish/],
    ['completed', [{ type: 'refusal', refusal: 'No copy' }], /no edition text/],
  ]) {
    const billed = [];
    await assert.rejects(requestDailyCopy({ provider: 'openai', model: terraModel, key: 'fixture',
      recordUsage: usage => billed.push(usage), request: async () => Response.json({ status,
        output: [{ type: 'message', role: 'assistant', content }], usage: { input_tokens: 70, output_tokens: 20 } }) }), expected);
    assert.deepEqual(billed.map(({ input, output }) => [input, output]), [[70, 20]]);
  }
});

test('Robin takes the reporting job in a saved village and writes only about people at his beat', () => {
  const village = createVillage(), robin = village.actors.find(a => a.id === 'robin');
  const hall = village.map.places.find(p => p.id === 'hall');
  const thomas = village.actors.find(a => a.id === 'thomas');
  const home = robin.home, relationships = structuredClone(robin.relationships);
  Object.assign(robin, { trade: 'harvest', role: 'Field hand', workplace: 'fields' });
  stepVillage(village, { minutes: 0 });
  assert.equal(robin.trade, 'report');
  assert.equal(robin.home, home);
  assert.deepEqual(robin.relationships, relationships);
  const round = availableActions(robin, village).get('report:hall');
  assert.ok(round);
  robin.action = { ...round, phase: 'working', remaining: 3 };
  robin.position = { x: hall.at[0], y: hall.at[1] };
  thomas.action = { kind: 'work', job: 'mend', target: 'hall', label: 'Mending the hall', phase: 'working', remaining: 9 };
  const notes = stepVillage(village, { minutes: 3 }).filter(e => e.type === 'fieldnote');
  assert.equal(notes.length, 1);
  assert.deepEqual(notes[0].actorIds, ['robin', 'thomas']);
  assert.equal(notes[0].place.id, 'hall');
  assert.match(notes[0].text, /mending the hall/);
  assert.equal(robin.memories.find(m => m.kind === 'fieldnote').text, notes[0].text);
  assert.equal(robin.daysWorked, 1);
});

test('the editor is given the day as a neighbour would tell it, without the archive’s housekeeping', async () => {
  const survey = { id: '9', minute: 1081, kind: 'village', text: 'The parish was surveyed, and every lane, field and cottage of Dalecrest set down on a new map.' };
  const loaves = { id: '12', minute: 1440 + 546, kind: 'work', text: 'Mabel Ash drew five loaves.', workSite: 'oven', placeId: 'storehouse' };
  const note = { id: '13', minute: 1440 + 1283, kind: 'fieldnote', text: 'At the mill, Robin saw Hugh Fen grinding barley.' };
  const flour = { id: '7', minute: 730, kind: 'work', text: 'Hugh Fen ground two measures of barley into three of flour.' };
  const prior = { headline: 'Parish Surveyed', lead: [{ text: 'The parish was surveyed.', sources: ['9'] }],
    briefs: [{ text: 'Hugh ground barley.', sources: ['7'] }], sinceYesterday: [], sources: [survey, flour],
    illustration: { subject: 'mill', sourceId: '7' } };
  let input;
  const request = async (_url, options) => {
    const body = JSON.parse(options.body);
    assert.match(body.system, /Robin Marsh/);
    assert.equal(body.max_tokens, 16384);
    input = JSON.parse(body.messages[0].content);
    const copy = { headline: 'Five Loaves', lead: [{ text: 'Mabel baked.', sources: ['7', '12'] }],
      briefs: [{ text: 'I saw Hugh at the stones.', sources: ['13'] }],
      sinceYesterday: [{ text: 'Hugh is at the mill again.', sources: ['7', '13'] }] };
    return Response.json({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(copy) }] });
  };
  const edition = await composeEdition({ day: 2, records: [{ ...survey, id: '10', minute: 1500 }, loaves, note], prior }, { key: 'fixture', request });
  assert.deepEqual(input.villageRecords, [{ id: '12', kind: 'work', text: loaves.text, when: '2 August, in the middle of the morning' }]);
  assert.equal(input.robinsNotebook[0].when, '2 August, late at night');
  assert.equal(input.previousEdition.headline, undefined);
  assert.equal(input.previousEdition.illustration, undefined);
  assert.deepEqual(input.previousEdition.lead, []);
  assert.deepEqual(input.previousEdition.sources, [{ id: '7', kind: 'work', text: flour.text, when: '1 August, around midday' }]);
  assert.deepEqual(edition.sources.map(s => s.id), ['7', '12', '13']);
  assert.deepEqual(edition.illustration, { subject: 'oven', sourceId: '12' });
  assert.equal(edition.sources[1].workSite, undefined);
  // A follow-up to the housekeeping record has nothing left to cite.
  const stale = async () => Response.json({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ headline: 'Five Loaves',
    lead: [{ text: 'Mabel baked.', sources: ['12'] }], briefs: [{ text: 'I saw Hugh.', sources: ['13'] }],
    sinceYesterday: [{ text: 'No word on the survey.', sources: ['9'] }] }) }] });
  await assert.rejects(composeEdition({ day: 2, records: [loaves, note], prior }, { key: 'fixture', request: stale }), /unsourced/);
});

test('lead art favours corroborating citations and links to the strongest record', () => {
  const records = [
    { id: '1', kind: 'social', text: 'Mabel asked about the barley strips.' },
    { id: '2', kind: 'work', text: 'Agnes brought in three measures.', placeId: 'field-18' },
    { id: '3', kind: 'work', text: 'Hugh ground barley into flour.' },
    { id: '4', kind: 'civic', text: 'The moot assembled at the village hall.' },
    { id: '5', kind: 'intention', text: 'Agnes hopes to mend the oven.' },
  ];
  const lead = [{ sources: ['1', '3'] }, { sources: ['3', '2'] }];
  assert.deepEqual(chooseDailyIllustration(lead, records), { subject: 'fields', sourceId: '2' });
  assert.deepEqual(chooseDailyIllustration(lead, [...records].reverse()), { subject: 'fields', sourceId: '2' });
  assert.equal(chooseDailyIllustration([{ sources: ['5'] }], records), null);
});

test('lead artwork resolves the saved asset or picks a variant for older editions', () => {
  const orchard = { id: '1', kind: 'work', placeId: 'apple-orchard', text: 'Agnes tended the trees.' };
  const wood = { id: '2', kind: 'fieldnote', text: 'Robin visited workers in the coppice.' };
  const cottage = { id: '3', kind: 'build', placeId: 'cottage-18', text: 'The roof went on.' };
  const barn = { id: '4', kind: 'observation', text: 'Agnes tallied the barley in the barn.' };
  const sources = [orchard, wood, cottage, barn];
  assert.deepEqual(chooseDailyIllustration([{ sources: ['1'] }], sources), { subject: 'orchard', sourceId: '1' });
  assert.deepEqual(chooseDailyIllustration([{ sources: ['2'] }], sources), { subject: 'wood', sourceId: '2' });
  assert.deepEqual(chooseDailyIllustration([{ sources: ['3'] }], sources), { subject: 'cottage', sourceId: '3' });
  assert.deepEqual(chooseDailyIllustration([{ sources: ['4'] }], sources), { subject: 'granary', sourceId: '4' });
  const oven = { subject: 'oven', sourceId: '1' };
  assert.equal(dailyIllustrationImage(1, oven).src, '/daily-art/oven.webp');
  assert.equal(dailyIllustrationImage(2, oven).src, '/daily-art/oven-workbench.webp');
  assert.equal(dailyIllustrationImage(3, oven).src, '/daily-art/oven-cooling-rack.webp');
  assert.equal(dailyIllustrationImage(2, { ...oven, asset: '/daily-art/oven.webp' }).src, '/daily-art/oven.webp');
  assert.equal(dailyIllustrationImage(1, null), null);
});

const adminUrl = process.env.DALECREST_TEST_ADMIN_URL;
test('the morning press persists one sourced edition per day and follows yesterday across a restart', { skip: !adminUrl }, async () => {
  const admin = new pg.Client({ connectionString: adminUrl });
  const name = 'dalecrest_press_' + randomUUID().replaceAll('-', '');
  let db, created = false;
  await admin.connect();
  try {
    await admin.query('CREATE DATABASE ' + name);
    created = true;
    const url = new URL(adminUrl);
    url.pathname = '/' + name;
    process.env.DATABASE_URL = url.href;
    process.env.PLANNER_PROVIDER = 'openai';
    process.env.VILLAGE_SECONDS_PER_MINUTE = '1';
    db = await import('./db.mjs');
    // Upgrade a pre-rotation ledger in place, including its historical constraint and data.
    await db.pool.query(`CREATE SCHEMA dalecrest;
      CREATE TABLE dalecrest.daily_model_usage(day integer NOT NULL, attempt integer NOT NULL, requested_at timestamptz NOT NULL,
        token_charge integer NOT NULL CHECK (token_charge > 0), PRIMARY KEY(day, attempt, requested_at));
      INSERT INTO dalecrest.daily_model_usage VALUES (300,1,now()-interval '1 year',800)`);
    await db.initialize();
    const { pool } = db;
    const { rows: [oldUsage] } = await pool.query('SELECT provider,token_charge,input_tokens,estimated_usd FROM dalecrest.daily_model_usage WHERE day=300');
    assert.deepEqual(oldUsage, { provider: 'anthropic', token_charge: 800, input_tokens: null, estimated_usd: null });
    const add = async (minute, kind, text, outcome = null) => (await pool.query(`INSERT INTO dalecrest.events(minute,kind,actor_ids,description,outcome)
      VALUES ($1,$2,'{}',$3,$4) RETURNING id`, [minute, kind, text, outcome])).rows[0].id;
    const note = await add(720, 'fieldnote', 'Robin saw Mabel waiting at the oven.');
    const wager = await add(800, 'social', 'Two neighbours made a wager about the rain.', { happening: 'wager' });
    const remark = await add(801, 'intention', 'Hugh: “I shall bring my bucket.”', { remark: { about: 800 } });
    const intention = await add(802, 'intention', 'Hugh intends to visit the mill.');
    const tally = await add(803, 'work', 'Mabel counted the shelves at the storehouse: 12 loaves.');
    const oven = await add(804, 'observation', 'Hugh checked the oven.', { flour: 4, wood: 2 });
    const relay = await add(805, 'social', 'Hugh passed on the count.', { verb: 'share', delivered: true, fact: { topic: 'oven' } });
    const blocked = await add(806, 'work', 'Mabel had to stop when the flour ran out.', { status: 'blocked', job: 'bake' });
    // A public record beyond the browser's hundred-event window is still eligible.
    await pool.query(`INSERT INTO dalecrest.events(minute,kind,actor_ids,description)
      SELECT 1000, 'meal', '{}', 'A loaf was taken.' FROM generate_series(1,105)`);
    await add(1439, 'civic', 'The moot agreed to build a well.');
    const update = await add(1440, 'build', 'Work started on the new well.');
    await queueEditions(pool, null, 1799);
    assert.equal((await dailyArchive(pool, null)).body.pending, null);
    await pool.query("UPDATE dalecrest.world SET state=state || '{\"minute\":1799}'::jsonb,next_tick=now()");
    await db.advance();
    await db.initialize();
    assert.equal((await dailyArchive(pool, null)).body.pending, 1);
    let calls = 0;
    const keys = { openaiKey: 'terra-fixture', key: 'sonnet-fixture' };
    const editor = (valid, follow = false) => async (url, options) => {
      calls++;
      const body = JSON.parse(options.body);
      assert.equal(url, follow ? 'https://api.anthropic.com/v1/messages' : 'https://api.openai.com/v1/responses');
      assert.equal(body.model, follow ? 'claude-sonnet-5-5' : terraModel);
      if (follow) assert.equal(options.headers['x-api-key'], keys.key);
      else {
        assert.equal(options.headers.Authorization, 'Bearer ' + keys.openaiKey);
        assert.equal(body.text.format.strict, true);
        assert.equal(body.text.format.schema.additionalProperties, false);
        assert.match(body.instructions, /Robin Marsh/);
        assert.equal(body.store, false);
      }
      const input = JSON.parse(follow ? body.messages[0].content : body.input);
      if (!follow) {
        const tallies = [tally, oven, relay];
        assert.deepEqual(input.supportingStockCounts.map(r => r.id), tallies);
        assert.ok(input.villageRecords.every(r => !tallies.includes(r.id)));
        assert.ok(input.villageRecords.some(r => r.id === blocked));
        assert.equal(input.villageRecords.find(r => r.id === wager).happening, 'wager');
        assert.equal(input.villageRecords.find(r => r.id === remark).spokenRemark, true);
        assert.equal(input.villageRecords.find(r => r.id === intention).spokenRemark, undefined);
      }
      let lead, sinceYesterday = [];
      if (follow) {
        assert.equal(input.previousEdition.headline, 'Mabel at the oven');
        assert.ok(input.villageRecords.some(r => r.id === update));
        lead = [{ text: 'Work began on the well.', sources: [update] }];
        const priorWell = input.previousEdition.briefs[0].sources[0];
        sinceYesterday = [{ text: 'Work started on the well the moot agreed to build.', sources: [priorWell, update] }];
      } else {
        assert.equal(input.previousEdition, null);
        assert.equal(input.robinsNotebook[0].id, note);
        assert.ok(input.villageRecords.length > 100);
        assert.ok(!input.villageRecords.some(r => r.id === update));
        lead = [{ text: 'Mabel waited at the oven.', sources: [valid ? note : 'unknown'] }];
      }
      const meeting = input.villageRecords.find(r => r.kind === 'civic');
      const copy = { headline: follow ? 'Work on the well' : 'Mabel at the oven', lead, sinceYesterday,
        briefs: meeting ? [{ text: meeting.text, sources: [meeting.id] }] : [] };
      if (!follow) return Response.json({ status: 'completed', output: [{ type: 'reasoning' },
        { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: JSON.stringify(copy) }] }],
        usage: { input_tokens: 150, input_tokens_details: { cached_tokens: 20, cache_write_tokens: 10 },
          output_tokens: 25, output_tokens_details: { reasoning_tokens: 10 } } });
      return Response.json({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(copy) }],
        usage: { input_tokens: 100, output_tokens: 25, cache_read_input_tokens: 50 } });
    };
    await assert.rejects(publishNextDaily(pool, { ...keys, request: editor(false) }), /unsourced/);
    assert.equal((await dailyArchive(pool, null)).body.issue, null);
    await publishNextDaily(pool, { ...keys, request: editor(true) });
    assert.equal(calls, 1, 'retry cooldown');
    await pool.query('UPDATE dalecrest.daily_editions SET retry_at=now()');
    await publishNextDaily(pool, { key: keys.key, openaiKey: '', request: () => assert.fail('Retry switched providers') });
    await Promise.all([1, 2].map(() => publishNextDaily(pool, { ...keys, request: editor(true) })));
    assert.equal(calls, 2, 'one editor claimed the edition');
    await queueEditions(pool, 1802, 3240);
    await publishNextDaily(pool, { ...keys, request: editor(true, true) });
    await queueEditions(pool, 3240, 4680);
    const { issue: latest, pending } = (await dailyArchive(pool, null)).body;
    assert.equal(latest.older, 1);
    assert.equal(latest.day, 2);
    assert.deepEqual(latest.publishedDays, [2, 1]);
    assert.equal(pending, 3);
    let polls = 0;
    const unchanged = (await dailyArchive({ query: (...args) => { polls++; return pool.query(...args); } }, null, '2')).body;
    assert.equal(polls, 1);
    assert.deepEqual(unchanged.issue, { ...latest, edition: null });
    assert.equal(unchanged.pending, pending);
    assert.deepEqual((await dailyArchive(pool, null, '1')).body.issue, latest);
    assert.equal(latest.edition.sinceYesterday[0].sources.length, 2);
    assert.deepEqual(latest.edition.illustration, { subject: 'well', sourceId: update, asset: '/daily-art/well-buckets.webp' });
    const { rows: [stored] } = await pool.query('SELECT edition FROM dalecrest.daily_editions WHERE day=1');
    assert.deepEqual(stored.edition.illustration, { subject: 'oven', sourceId: note, asset: '/daily-art/oven.webp' });
    await pool.query("UPDATE dalecrest.daily_editions SET edition=edition-'illustration' WHERE day=1");
    const first = (await dailyArchive(pool, '1')).body.issue;
    assert.equal(first.newer, 2);
    assert.deepEqual(first.publishedDays, [2, 1]);
    assert.deepEqual(first.edition.illustration, { subject: 'oven', sourceId: note });
    await pool.query('UPDATE dalecrest.daily_editions SET edition=$1 WHERE day=1', [stored.edition]);
    assert.equal((await dailyArchive(pool, '3')).status, 404);
    assert.equal((await dailyArchive(pool, 'oops')).status, 400);
    assert.deepEqual((await pool.query('SELECT day, attempt, token_charge FROM dalecrest.daily_model_usage ORDER BY day,attempt')).rows,
      [{ day: 1, attempt: 1, token_charge: 175 }, { day: 1, attempt: 2, token_charge: 175 },
        { day: 2, attempt: 1, token_charge: 175 }, { day: 300, attempt: 1, token_charge: 800 }]);
    const { rows: [bucket] } = await pool.query(`SELECT ((now() AT TIME ZONE 'America/New_York')::date - 1)::text AS date,
      ((now() AT TIME ZONE 'America/New_York')::date - 1 + time '12:00') AT TIME ZONE 'America/New_York' AS start`);
    await pool.query(`INSERT INTO dalecrest.activity_log(actor_id, minute, basis, recorded_at)
      VALUES ('chart-fixture',1700,'waiting',$1::timestamptz),
             ('chart-fixture',1701,'fresh',$1::timestamptz + interval '20 seconds'),
             ('chart-fixture',1702,'standing',$1::timestamptz + interval '30 seconds')`, [bucket.start]);
    await pool.query(`INSERT INTO dalecrest.decision_traces(actor_id,model,endpoint,request_body,observed_minute,requested_at,token_charge)
      VALUES ('chart-fixture','model','https://example.test','{}',1701,$1,70)`, [bucket.start]);
    const metrics = await readAdminMetrics(pool);
    assert.equal(metrics.tokens.length, 14);
    assert.equal(metrics.tokens.find(row => row.date === bucket.date).openai, 70);
    assert.equal(metrics.tokens.reduce((sum, row) => sum + row.anthropic, 0), 175);
    assert.equal(metrics.tokens.reduce((sum, row) => sum + row.openai, 0), 420);
    const costs = async before => runCatalogCommand(pool, 'daily-costs', { before });
    assert.deepEqual((await costs()).editions, [
      { day: 2, editor: 'claude-sonnet-5-5', published: true, attempts: 1, measured: 1, priced: 1, recorded: 1,
        input: 150, output: 25, total: 175, usd: 0.000455 },
      { day: 1, editor: terraModel, published: true, attempts: 2, measured: 2, priced: 2, recorded: 2,
        input: 300, output: 50, total: 350, usd: 0.000517 },
    ]);
    assert.equal(metrics.waits.find(row => row.date === bucket.date).p95, 20);
    assert.deepEqual(metrics.activities.actors.find(actor => actor.id === 'chart-fixture').starts.at(-1), { fresh: 1, standing: 1 });

    const olderSearchIssue = { headline: 'Village news', lead: [{ text: 'Talk turned to the alehouse.' }] };
    const newerSearchIssue = {
      headline: 'News from the Alehouse',
      lead: Array.from({ length: 17 }, () => ({ text: 'At the alehouse, the matter was settled.' })),
      briefs: [{ text: 'The tally includes %_ by the ALEHOUSE.' }],
      sinceYesterday: [{ text: 'There was more news of the alehouse.' }],
      sources: [{ id: '321', text: 'Robin made a note of the alehouse.' }],
    };
    await pool.query(`INSERT INTO dalecrest.daily_editions(day, edition, published_at)
      VALUES (4, $1, now()), (5, $2, now())`, [olderSearchIssue, newerSearchIssue]);
    await add(3500, 'fieldnote', 'An alehouse was mentioned in an unpublished record.');
    const pageOne = (await searchDaily(pool, '  aleHOUSE  ')).body;
    assert.equal(pageOne.query, 'aleHOUSE');
    assert.equal(pageOne.matches.length, 20);
    assert.equal(pageOne.hasMore, true);
    assert.equal(pageOne.matches[0].match, 'Alehouse');
    assert.deepEqual([pageOne.matches[0].anchor, pageOne.matches[1].anchor, ...pageOne.matches.slice(-2).map(hit => hit.anchor)],
      ['headline', 'lead-1', 'briefs-1', 'since-yesterday-1']);
    const pageTwo = (await searchDaily(pool, 'alehouse', '2')).body;
    assert.equal(pageTwo.hasMore, false);
    assert.deepEqual(pageTwo.matches.map(hit => [hit.day, hit.anchor]), [[5, 'record-321'], [4, 'lead-1']]);
    const literal = (await searchDaily(pool, '%_')).body.matches;
    assert.deepEqual(literal.map(hit => [hit.anchor, hit.match]), [['briefs-1', '%_']]);
    assert.equal((await searchDaily(pool, '   ')).status, 400);
    assert.equal((await searchDaily(pool, 'alehouse', '0')).status, 400);

    const ovenAgain = await add(3600, 'fieldnote', 'Robin saw Mabel at the common oven again.');
    const copy = { headline: 'Back at the oven', lead: [{ text: 'Mabel was at the oven again.', sources: [ovenAgain] }],
      briefs: [], sinceYesterday: [] };
    const request = async () => Response.json({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(copy) }] });
    await publishNextDaily(pool, { key: 'fixture', openaiKey: '', request });
    const repeated = (await dailyArchive(pool, '3')).body.issue;
    assert.deepEqual(repeated.edition.illustration, { subject: 'oven', sourceId: ovenAgain, asset: '/daily-art/oven-workbench.webp' });
    assert.equal(repeated.model, 'claude-sonnet-5-5', 'a single-key installation can still publish');
    await pool.query(`UPDATE dalecrest.daily_editions SET attempts=2 WHERE day=3`);
    await pool.query(`INSERT INTO dalecrest.daily_model_usage(day,attempt,requested_at,token_charge) VALUES(3,1,now(),100)`);
    const legacy = (await costs(4)).editions[0];
    assert.deepEqual([legacy.attempts, legacy.recorded, legacy.total, legacy.input, legacy.output, legacy.usd], [2, 1, 100, null, null, null]);
    await pool.query(`INSERT INTO dalecrest.daily_editions(day,attempts) SELECT d,1 FROM generate_series(10,34) d`);
    const newestCosts = await costs();
    const earlierCosts = await costs(newestCosts.next);
    assert.equal(newestCosts.editions.length, 20);
    assert.equal(newestCosts.next, 15);
    assert.equal(earlierCosts.editions[0].day, 14);
    assert.equal(earlierCosts.next, null);
    await assert.rejects(costs('invalid'), /Invalid edition/);
  } finally {
    if (db) await db.pool.end();
    if (created) await admin.query('DROP DATABASE ' + name);
    await admin.end();
  }
});
