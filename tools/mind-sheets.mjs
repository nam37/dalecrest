// Operator-only, run inside the application. No free text leaves the
// database. A separately reviewed cohort can be enabled or paused.
import pg from 'pg';
import { inspectSheet, reviewSheets } from '../character-sheets.mjs';
import { readResidents } from '../resident-store.mjs';

const [verb = 'check', date, ...ids] = process.argv.slice(2);
if (!process.env.DATABASE_URL || !['check', 'enable', 'pause'].includes(verb) ||
    (verb === 'check' ? date != null : !/^\d+$/.test(date) || !ids.length || !ids.every(id => /^[a-z0-9_-]+$/.test(id))))
  throw new Error('Use check, or enable / pause followed by the inspected minute and resident IDs.');
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  await db.query(verb === 'check' ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN');
  await db.query("SET LOCAL lock_timeout = '3s'");
  const changed = verb !== 'check' ? await reviewSheets(db, ids, Number(date), verb === 'enable') : 0;
  const { rows: [{ state }] } = await db.query('SELECT state FROM dalecrest.world WHERE id=1');
  const actors = await readResidents(db);
  const people = actors.map(a => inspectSheet(a, state));
  const issues = people.filter(p => p.issues.length).map(p => [p.id, p.issues]);
  const tally = key => people.filter(p => p[key]).length;
  const report = { changed, minute: state.minute, adults: people.length, valid: people.length - issues.length, issues,
    reviewed: tally('reviewed'), coverage: Object.fromEntries(['sessions','family','gifts','voice','opinions',
      'preferences','habits','concerns','wants'].map(key => [key, tally(key)])),
    group: people.filter(p => p.selected || ids.includes(p.id)) };
  if (issues.length && verb === 'enable') throw new Error('Check the sheet audit before enabling.');
  await db.query('COMMIT');
  console.log(JSON.stringify(report));
  if (issues.length) process.exitCode = 1;
} catch (error) {
  await db.query('ROLLBACK');
  throw error;
} finally {
  await db.end();
}
