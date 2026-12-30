import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { recordPage } from './record-pages.mjs';
import { recordPath } from './public/record-links.js';
import { writeResident } from './resident-store.mjs';
import { prepareChildren, tickChildren } from './engine/children.mjs';
import { tick, collectBallots } from './engine/civic.mjs';
import { YEAR } from './engine/calendar.mjs';
import { weatherAt } from './engine/seasons.mjs';
import { place } from './engine/roads.mjs';
import { saltSchema, runSaltCommand } from './admin-salt.mjs';
import { prepareSalt, saltFood } from './engine/salt.mjs';
import { defaultSaltPlan } from './engine/salt-plan.mjs';

const adminUrl = process.env.DALECREST_TEST_ADMIN_URL;
const ignore = () => {};

test('a morning ballot uses the decision queue once, preserves ongoing work, and survives the moot archive', { skip: !adminUrl }, async () => {
  const admin = new pg.Client({ connectionString: adminUrl });
  const name = 'dalecrest_round_test_' + randomUUID().replaceAll('-', '');
  let db, created = false;
  await admin.connect();
  try {
    await admin.query('CREATE DATABASE ' + name);
    created = true;
    const url = new URL(adminUrl);
    url.pathname = '/' + name;
    Object.assign(process.env, { DATABASE_URL: url.href, PLANNER_PROVIDER: 'openai', VILLAGE_SEED: '26111',
      VILLAGE_SECONDS_PER_MINUTE: '30', VILLAGE_HAPPENINGS: '1', VILLAGE_INTERESTS: '1', VILLAGE_PERSONAL_AGENCY: 'full' });
    db = await import('./db.mjs');
    await db.initialize();
    const q = (sql, args) => db.pool.query(sql, args);
    const state = await db.snapshot({ withMap: true }), { world: w, actors, map } = state;
    const at = 10 * 1440 + 1140;
    const page = async () => (await recordPage(db.pool, recordPath('/moots/moot-' + at), new URLSearchParams())).body;
    const move = (a, target, kind) => {
      const [x, y] = place(map, target).at;
      a.position = { x, y };
      a.action = { target, kind, label: 'Existing activity', phase: 'working', remaining: 80, since: w.minute };
      Object.assign(a.needs, { hunger: 10, cold: 5, fatigue: 10, loneliness: 10 });
    };
    w.minute = at;
    w.cottages[actors[0].home].children = [9, 12].map((age, i) => ({
      name: 'Pupil ' + i, born: at - age * YEAR, parents: [actors[0].id] }));
    prepareChildren(state);
    w.proposals = [{ key: 'well', kind: 'well', by: actors[0].id, since: at - 100, heard: [],
      supporters: actors.slice(0, 4).map(a => a.id) }];
    w.moot = { at, tries: 0 };
    actors.slice(0, 2).forEach(a => move(a, 'hall', 'meeting'));
    tick(state, ignore, () => 0.43);
    w.minute += 40;
    const notices = [];
    tick(state, (kind, text, ids, details) => notices.push([w.minute, kind, ids, text, details]), () => 0.43);
    assert.equal(w.ballotRound.ballots.length, 2);
    for (const notice of notices) await q('INSERT INTO dalecrest.events(minute,kind,actor_ids,description,outcome) VALUES ($1,$2,$3,$4,$5)', notice);
    for (const a of actors) move(a, a.home, 'work');
    const save = async () => {
      await q('UPDATE dalecrest.world SET state=$1', [state.world]);
      for (const actor of state.actors) await writeResident(db.pool, actor);
    };
    const visit = async choice => {
      const ticket = await db.claimAction(480000);
      assert.ok(ticket?.body);
      const { questions: [question], input } = JSON.parse(ticket.body);
      const who = input[0].content[0].data.name;
      const actor = state.actors.find(a => a.name === who);
      const values = question.choices.map(c => c.value);
      assert.deepEqual(values.map(v => v.split(':').at(-1)), ['support','oppose','abstain']);
      const selected = values.find(v => v.endsWith(':' + choice));
      await db.recordReply(ticket.id, { status: 200, requestId: 'fixture-' + ticket.id, redacted: false,
        body: JSON.stringify({ answers: [{ type: 'choice', name: question.name, choice: selected }], usage: { total_tokens: 200 } }) });
      return { ticket, actor };
    };
    w.minute = w.ballotRound.start;
    for (; w.minute < w.ballotRound.end; w.minute++) {
      tickChildren(state, weatherAt(w.minute, map.seed), ignore);
      collectBallots(state, true);
      if (Object.keys(w.ballotRound.visits).length) break;
    }
    assert.ok(w.minute < w.ballotRound.end);
    await save();
    const live = await page();
    assert.equal(live.status, 'collecting');
    assert.ok(live.notes.some(note => note.text.startsWith('Only 2 came to the hall')));
    assert.equal(live.closedAt, undefined);
    assert.equal(live.due, w.ballotRound.end);
    assert.equal(live.items[0].votes.length, 2);
    assert.equal((await db.claimAction(1)).budgetLimited, true);
    const { ticket, actor } = await visit('oppose');
    const action = structuredClone(actor.action);
    assert.equal((await db.applyRecordedDecision(ticket.id)).status, 'applied');
    assert.equal(await db.applyRecordedDecision(ticket.id), undefined);
    const saved = await db.snapshot({ withMap: true });
    const answer = saved.world.ballotRound.ballots.at(-1);
    assert.equal(answer.choice, 'oppose');
    assert.equal(answer.via, 'messenger');
    assert.equal(answer.trace.traceId, ticket.id);
    assert.deepEqual(saved.actors.find(b => b.id === actor.id).action, action);
    const { rows: [trace] } = await q(`SELECT t.end_reason, t.ended_minute, t.token_charge, e.place->>'id' AS site
      FROM dalecrest.decision_traces t JOIN dalecrest.events e ON e.outcome->>'traceId'=t.id::text
      WHERE t.id=$1 AND e.outcome->>'civic'='ballot'`, [ticket.id]);
    assert.equal(trace.end_reason, 'ballot_returned');
    assert.equal(Number(trace.ended_minute), w.minute);
    assert.ok(trace.token_charge > 0);
    assert.equal(trace.site, answer.site);
    const partial = await page();
    assert.equal(partial.respondents[0].id, actor.id);
    assert.equal(partial.attendees.length, 2);
    assert.equal(partial.items[0].votes.at(-1).via, 'messenger');
    // Rehydrate the actual round. Return two more answers, then let one expire.
    Object.assign(state, saved);
    const restored = state.world;
    let late;
    for (; restored.minute < restored.ballotRound.end && !late; restored.minute++) {
      tickChildren(state, weatherAt(restored.minute, map.seed), ignore);
      collectBallots(state, true);
      await save();
      while (Object.keys(restored.ballotRound.visits).length > restored.ballotRound.ballots.length - 2) {
        const { ticket: next } = await visit('support');
        if (restored.ballotRound.ballots.length === 5) { late = next; break; }
        assert.equal((await db.applyRecordedDecision(next.id)).status, 'applied');
        restored.ballotRound = (await db.snapshot()).world.ballotRound;
      }
    }
    assert.ok(late);
    restored.minute = restored.ballotRound.end - 1;
    await save();
    assert.equal((await db.applyRecordedDecision(late.id)).status, 'superseded');
    await q('UPDATE dalecrest.world SET next_tick=now()');
    await db.advance();
    const closed = await page();
    assert.equal(closed.status, 'resolved');
    assert.equal(closed.closedAt, live.due);
    assert.equal(closed.items[0].status, 'agreed');
    assert.equal(closed.items[0].votes.length, 5);
    assert.equal(closed.attendees.length, 2);
    assert.equal(closed.respondents.length, 3);
    await q("UPDATE dalecrest.world SET state=jsonb_set(state, '{mootHistory}', '[]')");
    const archived = await page();
    assert.equal(archived.status, closed.status);
    assert.equal(archived.closedAt, closed.closedAt);
    assert.deepEqual(archived.items, closed.items);
    assert.deepEqual(archived.respondents, closed.respondents);
    assert.ok(!JSON.stringify(archived).includes('traceId'));
    const resident = await recordPage(db.pool, recordPath('/residents/' + actor.id), new URLSearchParams());
    assert.match(resident.body.person.commitments.history[0].text, /Voted against/);
    assert.deepEqual(Object.keys(resident.body.person.commitments.history[0]).sort(), ['minute','text']);
    // Read Saltworks through the same admin command as the browser.
    const current = await db.snapshot({ withMap: true });
    current.world.saltPlan = { ...defaultSaltPlan(), enabled: true };
    prepareSalt(current.world, current.map);
    current.world.proposals = [{ key: 'salt:house', kind: 'salt', saltWork: { title: 'a salt boiling house' },
      supporters: [actors[0].id], positions: { [actor.id]: { position: 'oppose' } } }];
    await q(saltSchema);
    await q('UPDATE dalecrest.world SET state=$1', [current.world]);
    const config = await runSaltCommand(db.pool, 'salt-config', {}, 'test');
    assert.deepEqual(config.food, saltFood(current));
    assert.deepEqual(config.motions, [{ title: 'a salt boiling house', supporters: 1, needed: 3, opposed: 1, stage: 'Under discussion' }]);
  } finally {
    await db?.pool.end();
    if (created) await admin.query('DROP DATABASE ' + name + ' WITH (FORCE)');
    await admin.end();
  }
});
