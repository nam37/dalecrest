import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';
import { journalEntries, readRobinEntries } from './robin-journal.mjs';

const day = 1440;
const sight = (minute, person, site = 'Village green') =>
  ({ kind: 'note', minute, text: `At ${site}, Robin saw ${person} there on a visit.` });
const visit = (minute, name) => ({ kind: 'choice', detail: 'social', minute, text: 'Visiting ' + name });
const incident = (minute, text, salience = 4) => ({ id: String(minute), minute, kind: 'encounter', text, salience, public: true });
const fire = 'Edith Vale, Robin Marsh and Giles Underhill had the fire in Maud Barrow’s thatch out with buckets from the well before it took hold. The roof is scorched and whole.';
const intention = 'I mean to help Maud Barrow mend her roof, since we fought the fire together and her thatch is still scorched.';
const records = [
  sight(410, 'Alice Brook'), visit(415, 'Agnes Reed'), sight(440, 'Mabel Ash'),
  incident(700, fire, 7), { id: '8', minute: 720, kind: 'words', text: intention, public: true },
  sight(day + 435, 'Agnes Reed'), sight(day + 435, 'Mabel Ash'), visit(day + 460, 'Mabel Ash'),
  incident(day + 600, 'Robin Marsh found a bone comb in the grass near Village green and knew it for Alice Brook’s.', 3),
  incident(day + 650, 'Thomas Pike found a child’s shoe, dry as a leaf, walled up in the hall chimney. Thomas has it on the mantelshelf, and Robin has been round twice to look at it.', 5),
  visit(2 * day + 420, 'Maud Barrow'), sight(2 * day + 500, 'Giles Underhill', 'Fishing bank'),
  sight(2 * day + 540, 'Agnes Reed', 'Fishing bank'),
];

test('Robin’s encounters lead, with the exact statement, a later errand and no invented repair', () => {
  const [later, finds, roof] = journalEntries(records.toReversed());
  assert.deepEqual(roof.lines.map(line => line.kind), ['encounter', 'words']);
  assert.match(roof.lines[0].text, /Three of us carried water/);
  assert.equal(roof.lines[1].text, intention);
  assert.equal(roof.lines[1].source.href, '/days/1#event-8');
  assert.match(finds.lines[0].text, /bone comb in the grass by the village green/);
  assert.match(finds.lines[1].text, /Thomas Pike found a child’s shoe.*I’ve been round twice/);
  assert.deepEqual(later.lines.map(line => line.text), ['Two days since the fire in Maud Barrow’s thatch. I went looking for Maud.']);
  assert.equal(later.lines[0].additionalSources[0].href, '/days/1#event-700');
  assert.deepEqual(journalEntries(records, 2), [later]);
  const [unrelated] = journalEntries([...records, visit(day * 4, 'Maud Barrow')]);
  assert.doesNotMatch(unrelated.lines[0].text, /fire/);
});

test('a quiet round combines sightings, keeps both sources and prefers a change in work', () => {
  const notes = [sight(500, 'Alice Brook'), sight(501, 'Alice Brook'), sight(502, 'Mabel Ash')];
  const [entry] = journalEntries(notes);
  assert.equal(entry.lines.length, 1);
  assert.equal(entry.lines[0].text, 'I saw Alice Brook, then Mabel Ash on the village green.');
  assert.equal(entry.lines[0].source.text, notes[0].text);
  assert.deepEqual(entry.lines[0].additionalSources.map(s => s.text), [notes[2].text]);
  const change = { kind: 'note', minute: 850, text: 'At Watermill, Robin saw Hugh Fen grinding barley, after seeing the same person mending the wheel here yesterday.' };
  const [work] = journalEntries([...notes, change]);
  assert.match(work.lines[0].text, /Yesterday I saw Hugh Fen mending the wheel. Today I found Hugh grinding barley/);
});

test('remarks belong to their speaker, and the speaker can be the one who missed a meeting', () => {
  const missed = incident(700, 'Hugh Fen waited at Fishing bank for Robin Marsh, who had agreed to come and did not.');
  const remark = { id: '5', minute: 715, kind: 'remark', public: true, text: 'Robin Marsh: “I owe Hugh an apology.”', detail: '700' };
  const [entry] = journalEntries([missed, remark, { ...remark, text: 'Hugh Fen: “I waited an hour.”' },
    { ...remark, public: false, text: 'Robin Marsh: “Unpublished.”' }, { ...incident(690, fire), public: false }]);
  assert.equal(entry.lines.length, 2);
  assert.match(entry.lines[0].text, /Hugh Fen waited for me on the fishing bank/);
  assert.equal(entry.lines[1].text, 'I owe Hugh an apology.');
  assert.equal(entry.lines[1].source.href, '/days/1#event-5');
});

test('retelling an encounter keeps Robin’s role in a pair, an exchange or a crowd', () => {
  const [result, wager] = journalEntries([
    incident(550, 'Robin Marsh and Hugh Fen quarrelled at the watermill over the well bucket.'),
    incident(650, 'Robin Marsh wagered Edith Vale a jug of ale that it will rain before noon tomorrow.'),
    incident(day + 720, 'Noon came with no rain, and Edith Vale won the wager with Robin Marsh. Robin owes a jug of ale.'),
    incident(day + 740, 'Hugh Fen brought Robin Marsh back the whetstone he had lost.'),
    incident(day + 760, 'The village found for Alice Brook against Edith Vale. Seven stood with Alice.', 7),
  ]);
  assert.match(wager.lines[0].text, /^Hugh Fen and I quarrelled/);
  assert.match(result.lines[0].text, /Edith Vale won the wager with me. I owe a jug of ale./);
  assert.equal(result.lines[1].text, 'Hugh Fen brought me back the whetstone I had lost.');
});

test('activity labels belong to the worker, and adjacent work notes read as a single round', () => {
  const [entry] = journalEntries([
    { kind: 'note', minute: 500, text: 'At Storehouse, Robin saw Thomas Pike mending my shoes.' },
    { kind: 'note', minute: 600, text: 'At Fishing bank, Robin saw Mabel Ash gathering bait on the bank.' },
  ]);
  assert.deepEqual(entry.lines.map(line => line.text), [
    'I saw Thomas Pike mending their shoes at the storehouse.',
    'Mabel Ash was gathering bait on the fishing bank.',
  ]);
});

test('a count heard later retains its witness and observation time, even when an old report is retold today', () => {
  const news = (minute, text) => ({ ...incident(minute, text), kind: 'news' });
  const first = news(500, 'Robin Marsh told Mabel Ash what Robin Marsh witnessed on 1 August 1312 at 07:52. The storehouse held 11 loaves, no lengths of linen.');
  const later = news(750, 'Agnes Reed told Robin Marsh what Agnes Reed witnessed on 1 August 1312 at 12:07. The storehouse held 28 loaves, no lengths of linen.');
  const [entry] = journalEntries([first, later]);
  assert.match(entry.lines[0].text, /eleven loaves.*About noon, by Agnes Reed’s count, there were twenty-eight/);
  assert.equal(entry.lines[0].additionalSources[0].href, '/days/1#event-750');
  assert.deepEqual(journalEntries([first, { ...later, text: later.text.replace('1 August', '31 July') }]), []);
  const report = ' what Edith Vale witnessed on 1 August 1312 at 13:09. Common oven held 103 flour and 24 firewood.';
  const [relay] = journalEntries([news(800, 'Edith Vale told Robin Marsh' + report), news(805, 'Robin Marsh told Agnes Reed' + report)]);
  assert.match(relay.lines[0].text, /Edith Vale gave me .*I passed it on to Agnes Reed/);
});

const adminUrl = process.env.DALECREST_TEST_ADMIN_URL;
test('journal pagination can recall a public incident across a week boundary without publishing private talk', { skip: !adminUrl }, async () => {
  const admin = new pg.Client({ connectionString: adminUrl });
  const name = 'dalecrest_journal_' + randomUUID().replaceAll('-', '');
  await admin.connect();
  let db, created = false;
  try {
    await admin.query('CREATE DATABASE ' + name);
    created = true;
    const url = new URL(adminUrl);
    url.pathname = '/' + name;
    process.env.DATABASE_URL = url.href;
    db = await import('./db.mjs');
    await db.initialize();
    const add = (minute, kind, text, outcome, salience, who = 'robin') => db.pool.query(
      'INSERT INTO dalecrest.events(minute,kind,actor_ids,description,outcome,salience) VALUES ($1,$2,ARRAY[$3::text],$4,$5,$6)',
      [minute, kind, who, text, outcome, salience]);
    await add(700, 'social', fire, { happening: 'fire' }, 7);
    await add(day + 500, 'social', 'Robin Marsh found a private note.', { happening: 'secret' }, 2);
    await add(day + 510, 'social', 'Robin Marsh crossed the green.', {}, 6, 'agnes');
    await add(day + 520, 'intention', 'Robin Marsh: “My boots are soaked.”', { remark: { about: day + 510 } }, 6);
    await add(8 * day, 'social', 'Robin Marsh found a future note.', {}, 6);
    await db.pool.query(`INSERT INTO dalecrest.activity_log(actor_id,minute,basis,action)
      VALUES ('robin',$1,'fresh','{"kind":"social","label":"Visiting Maud Barrow"}')`, [2 * day + 420]);
    const page = await readRobinEntries(db.pool, 8 * day - 1);
    assert.equal(page.olderBefore, 1);
    assert.deepEqual(page.days.map(d => d.minute), [day * 2, day]);
    assert.match(page.days[0].lines[0].text, /Two days since the fire/);
    assert.deepEqual(page.days[1].lines.map(line => line.text), ['My boots are soaked.']);
    const older = await readRobinEntries(db.pool, 8 * day - 1, page.olderBefore);
    assert.equal(older.days[0].minute, 0);
    assert.equal(older.olderBefore, null);
  } finally {
    await db?.pool.end();
    if (created) await admin.query('DROP DATABASE ' + name);
    await admin.end();
  }
});
