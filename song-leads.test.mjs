import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';
import { actionBody, interpretDecision } from './decisions.mjs';
import { shapeActionMenu } from './engine/action-menu.mjs';
import { memoryKey, remember } from './engine/memory.mjs';
import { takeFieldNotes } from './engine/reporting.mjs';
import { place } from './engine/roads.mjs';
import { availableActions, createVillage, locationsOf, startChosen, stepVillage } from './sim.mjs';
import { journalEntries, readRobinEntries } from './robin-journal.mjs';
import { readResident, readResidents, writeResident } from './resident-store.mjs';

const day = 1440;
const robinOf = village => village.actors.find(actor => actor.id === 'robin');
const hughOf = village => village.actors.find(actor => actor.id === 'hugh');
const minute = 17 * 60 + 30;
const leadDay = 1;

function position(village, actor, site) {
  const [x, y] = place(village.map, site).at;
  actor.position = { x, y };
}

function waiting(village, actor, site) {
  position(village, actor, site);
  actor.action = { kind: 'waiting', phase: 'waiting', target: site, remaining: 0, since: village.world.minute - 1,
    previous: { kind: 'report' }, reason: 'Will decide.' };
}

function watchedRound(village, at, label) {
  const robin = robinOf(village), hugh = hughOf(village);
  village.world.minute = at;
  position(village, robin, 'mill');
  position(village, hugh, 'mill');
  robin.action = { kind: 'report', phase: 'working', target: 'mill', remaining: 0, reason: 'Finish the round.' };
  hugh.action = { kind: label ? 'work' : 'rest', job: 'mill', label: label ?? 'Resting', phase: 'working', target: 'mill', remaining: 30, reason: 'At the mill.' };
  const fieldnotes = [];
  takeFieldNotes(robin, village, (...args) => fieldnotes.push(args));
  assert.equal(fieldnotes.length, 1);
  return { note: robin.memories.at(-1), event: fieldnotes[0] };
}

function seedLead(village) {
  const robin = robinOf(village), hugh = hughOf(village);
  const first = watchedRound(village, minute, 'Milling grain').note;
  const at = leadDay * day + minute;
  const { note } = watchedRound(village, at, 'Mending mill gear');
  assert.deepEqual(note.lead.basis, [memoryKey(robin, first)]);
  const answer = 'Hugh milled a small batch first because the grain was damp.';
  remember(hugh, at + 10, answer, [hugh.id], 'work');
  village.world.minute += 15;
  waiting(village, robin, 'mill');
  position(village, hugh, 'green');
  return { key: memoryKey(robin, note), note, answer };
}

function choose(village, predicate, id, ticks = 1, drafts = []) {
  const robin = robinOf(village);
  const { menu } = shapeActionMenu(robin, village, availableActions(robin, village));
  const option = [...menu].find(([, action]) => predicate(action));
  assert.ok(option, 'The requested lead action is missing from the visible menu');
  const body = JSON.parse(actionBody(robin, village.world, menu, locationsOf(village.map, village.actors)));
  const prompt = body.input[0].content[0].data;
  const question = body.questions[0];
  const reply = { status: 200, body: JSON.stringify({ answers: [{ name: question.name, type: 'choice', choice: option[0] }] }) };
  const decision = interpretDecision(prompt, reply, question);
  assert.equal(decision.status, 'valid');
  const turn = startChosen(robin, village, decision.focus, { id });
  assert.ok(turn);
  assert.equal(turn.routine, null);
  const events = stepVillage(village, { minutes: ticks, externalActions: true, songDrafts: drafts });
  return { events, prompt, question };
}

test('Robin pursues a field note across three dates and a saved state, preserving his previous draft', () => {
  let village = createVillage(undefined, { songwriting: true, songLeads: true });
  const { key, note, answer } = seedLead(village);
  const opening = choose(village, action => action.leadTask === 'open', '11');
  assert.ok(opening.question.choices.find(choice => choice.value === 'lead:open:' + key).description.includes(note.text));
  const opened = opening.events.find(event => event.outcome?.lead?.stage === 'opened');
  assert.equal(opened.outcome.lead.key, key);
  assert.equal(opened.outcome.lead.traceId, '11');

  village = JSON.parse(JSON.stringify(village));
  village.world.minute = (leadDay + 1) * day + minute;
  const robin = robinOf(village), hugh = hughOf(village);
  robin.memories = [];
  waiting(village, robin, 'mill');
  position(village, hugh, 'mill');
  const asked = choose(village, action => action.verb === 'ask_song_lead', '12', 2);
  assert.equal(asked.prompt.songLead.daysSinceNoticed, 1);
  assert.equal(asked.prompt.songLead.asked, false);
  const interview = asked.events.find(event => event.outcome?.lead?.stage === 'asked');
  assert.deepEqual(interview.actorIds, ['robin', 'hugh']);
  assert.equal(interview.outcome.lead.traceId, '12');
  assert.equal(interview.outcome.lead.accountSourceKey, memoryKey(hugh, hugh.memories.find(m => m.text === answer)));
  assert.equal([...availableActions(robin, village).values()].some(action => action.verb === 'ask_song_lead'), false);

  village.world.minute = (leadDay + 2) * day + minute;
  waiting(village, robin, 'green');
  robin.rounds.mill = village.world.minute - 30;
  robin.goalBook = robin.goalBook.filter(goal => goal.id !== 'songwriting');
  const manuscript = { minute: 900, lines: ['A verse already written'], sources: [{ key, minute: note.minute, kind: 'fieldnote' }] };
  robin.songwriting.title = 'An Earlier Song';
  robin.songwriting.verses = [manuscript];
  const drafts = [];
  const written = choose(village, action => action.songTask === 'lead', '13', 40, drafts);
  assert.match(written.prompt.songLead.account, /grain was damp/);
  assert.match(written.question.choices.find(choice => choice.value === 'compose:lead:' + key).description, /Put the current draft aside/);
  assert.equal(written.events.find(event => event.outcome?.lead?.stage === 'pursued').outcome.lead.traceId, '13');
  assert.equal(written.events.find(event => event.outcome?.song?.status === 'archive').outcome.song.manuscript.status, 'set_aside');
  assert.deepEqual(written.events.find(event => event.outcome?.song?.status === 'archive').outcome.song.manuscript.verses, [manuscript]);
  assert.equal(robin.songLeads.active, undefined);
  assert.equal(drafts.length, 1);
  assert.deepEqual(drafts[0].sources.map(source => source.key), [key, interview.outcome.lead.accountKey]);
  assert.equal(drafts[0].leadKey, key);
  const history = journalEntries([opened, interview, written.events.find(event => event.outcome?.lead?.stage === 'pursued')]
    .map(event => ({ minute: event.minute, kind: 'songLead', text: event.text })));
  assert.deepEqual(history.map(entry => entry.minute), [(leadDay + 2) * day, (leadDay + 1) * day, leadDay * day]);
});

test('a missed conversation leaves Robin’s lead available for a later visit or dismissal', () => {
  const village = createVillage(undefined, { songwriting: true, songLeads: true });
  const { key } = seedLead(village);
  const robin = robinOf(village), hugh = hughOf(village);
  choose(village, action => action.leadTask === 'open', '21');
  position(village, hugh, 'mill');
  const ask = [...availableActions(robin, village)].find(([, action]) => action.verb === 'ask_song_lead');
  assert.ok(startChosen(robin, village, ask[0], { id: '22' }));
  position(village, hugh, 'green');
  const missed = stepVillage(village, { minutes: 2, externalActions: true });
  assert.equal(missed.find(event => event.outcome?.verb === 'ask_song_lead').outcome.delivered, false);
  assert.equal(robin.songLeads.active.askedAt, undefined);
  assert.equal(availableActions(robin, village).has('compose:lead:' + key), false);
  const dropped = choose(village, action => action.leadTask === 'drop', '23');
  assert.equal(dropped.events.find(event => event.outcome?.lead?.stage === 'dropped').outcome.lead.key, key);
  assert.equal(availableActions(robin, village).has('lead:open:' + key), false);
  assert.equal(robin.songLeads.active, undefined);
});

test('the leads pilot reuses recent witnessed notes only when explicitly enabled for Robin', () => {
  const village = createVillage(undefined, { songwriting: true, songLeads: true });
  const { key, note } = seedLead(village);
  const robin = robinOf(village);
  delete village.world.songLeadsPilot;
  assert.equal(availableActions(robin, village).has('lead:open:' + key), false);
  village.world.songLeadsPilot = true;
  village.world.minute = note.minute + 2 * day + 30;
  assert.ok(availableActions(robin, village).has('lead:open:' + key));
  assert.equal([...availableActions(hughOf(village), village).keys()].some(id => id.startsWith('lead:')), false);
  village.world.minute += day;
  assert.equal(availableActions(robin, village).has('lead:open:' + key), false);
});

test('an observed change competes with normal after-round actions', () => {
  const village = createVillage(undefined, { songwriting: true, songLeads: true });
  const { key } = seedLead(village);
  const robin = robinOf(village);
  robin.needs = { hunger: 80, fatigue: 25, loneliness: 22, cold: 0 };
  const { menu } = shapeActionMenu(robin, village, availableActions(robin, village));
  assert.ok(menu.has('lead:open:' + key));
  assert.ok([...menu.values()].some(action => action.kind === 'food'));
  assert.ok([...menu.values()].some(action => action.kind === 'rest'));
  delete robin.action.previous;
  assert.equal(availableActions(robin, village).has('lead:open:' + key), false);
});

test('a quiet round cites two earlier comparable sightings and does not imply the worker was there', () => {
  const village = createVillage(undefined, { songwriting: true, songLeads: true });
  const robin = robinOf(village), hugh = hughOf(village);
  const first = watchedRound(village, minute, 'Milling grain').note;
  const second = watchedRound(village, day + minute, 'Milling grain').note;
  waiting(village, robin, 'mill');
  assert.equal([...availableActions(robin, village).keys()].some(key => key.startsWith('lead:open:')), false);
  const { note, event } = watchedRound(village, 2 * day + minute, null);
  const basis = [first, second].map(n => memoryKey(robin, n));
  assert.deepEqual(note.lead.basis, basis);
  assert.equal(note.lead.kind, 'quiet_round');
  assert.deepEqual(event[2], [robin.id]);
  assert.deepEqual(event[3].notebook, { kind: 'quiet_round', basis, personId: hugh.id });
  waiting(village, robin, 'mill');
  const opened = choose(village, action => action.leadTask === 'open', '31');
  assert.deepEqual(opened.events.find(entry => entry.outcome?.lead).outcome.lead.basis, basis);
  assert.equal(robin.songLeads.active.witnessId, hugh.id);
});

test('Robin can select a change by asking about it immediately when the person is still there', () => {
  const village = createVillage(undefined, { songwriting: true, songLeads: true });
  const { key } = seedLead(village);
  position(village, hughOf(village), 'mill');
  assert.equal(availableActions(robinOf(village), village).has('lead:open:' + key), false);
  const { events } = choose(village, action => action.leadTask === 'open_and_ask', '32', 2);
  assert.deepEqual(events.filter(event => event.outcome?.lead).map(({ outcome }) => [outcome.lead.stage, outcome.lead.key]),
    [['opened', key], ['asked', key]]);
});

const adminUrl = process.env.DALECREST_TEST_ADMIN_URL;

test('the persisted Decisions turn links a saved lead to a later interview and journal entry', { skip: !adminUrl }, async () => {
  const admin = new pg.Client({ connectionString: adminUrl });
  const name = 'dalecrest_lead_' + randomUUID().replaceAll('-', '');
  let db, created = false;
  await admin.connect();
  try {
    await admin.query('CREATE DATABASE ' + name);
    created = true;
    const url = new URL(adminUrl);
    url.pathname = '/' + name;
    process.env.DATABASE_URL = url.href;
    process.env.PLANNER_PROVIDER = 'openai';
    process.env.VILLAGE_SONGWRITING = '1';
    process.env.VILLAGE_SONG_LEADS = '1';
    db = await import('./db.mjs');
    await db.initialize();
    const { pool } = db;
    const { rows: [{ state: world }] } = await pool.query('SELECT state FROM dalecrest.world WHERE id=1');
    const village = { world, actors: await readResidents(pool), map: await db.currentMap() };
    const { key } = seedLead(village);
    const robin = robinOf(village);
    await pool.query('UPDATE dalecrest.world SET state=$1 WHERE id=1', [world]);
    await writeResident(pool, robin);
    await writeResident(pool, hughOf(village));

    const select = async predicate => {
      const claim = await db.claimAction(1e9);
      const option = JSON.parse(claim.body).questions[0].choices.find(predicate);
      assert.ok(option);
      const { rows: [trace] } = await pool.query('SELECT actor_id, observation_keys FROM dalecrest.decision_traces WHERE id=$1', [claim.id]);
      assert.equal(trace.actor_id, 'robin');
      assert.ok(trace.observation_keys.includes(key));
      await db.recordReply(claim.id, { status: 200, redacted: false, body: JSON.stringify({ answers: [
        { type: 'choice', name: 'next_action', choice: option.value },
      ] }) });
      assert.equal((await db.applyRecordedDecision(claim.id)).status, 'applied');
      return claim.id;
    };
    const tick = async () => {
      await pool.query('UPDATE dalecrest.world SET next_tick=now() WHERE id=1');
      await db.advance();
    };
    const opened = await select(option => option.value === 'lead:open:' + key);
    await tick();
    await db.initialize();

    const savedRobin = await readResident(pool, 'robin');
    const savedHugh = await readResident(pool, 'hugh');
    assert.equal(savedRobin.songLeads.active.key, key);
    const { rows: [{ state: tomorrow }] } = await pool.query('SELECT state FROM dalecrest.world WHERE id=1');
    tomorrow.minute = (leadDay + 1) * day + minute;
    waiting({ world: tomorrow, map: village.map }, savedRobin, 'mill');
    position(village, savedHugh, 'mill');
    savedRobin.action.since = leadDay * day + minute - 1;
    await writeResident(pool, savedRobin);
    await writeResident(pool, savedHugh);
    await pool.query('UPDATE dalecrest.world SET state=$1 WHERE id=1', [tomorrow]);
    const asked = await select(option => option.value.startsWith('lead:ask:'));
    await tick();
    await tick();

    const { rows: stages } = await pool.query("SELECT outcome->'lead' AS lead FROM dalecrest.events WHERE kind='song_lead' ORDER BY minute,id");
    assert.deepEqual(stages.map(({ lead }) => [lead.stage, lead.key, lead.traceId]), [['opened', key, opened], ['asked', key, asked]]);
    const journal = await readRobinEntries(pool, tomorrow.minute + 5);
    assert.equal(journal.days.filter(entry => entry.lines.some(line => line.kind === 'songLead')).length, 2);
  } finally {
    await db?.pool.end();
    if (created) await admin.query('DROP DATABASE ' + name);
    await admin.end();
  }
});
