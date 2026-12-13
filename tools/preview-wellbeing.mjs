// Run against an existing village before the first startup with these scores.
// Importing db.mjs and initializing the village would itself perform the upgrade.
import pg from 'pg';
import { readResidents } from '../resident-store.mjs';
import { wellbeingPreview } from '../wellbeing-history.mjs';
import { villageTime } from '../engine/calendar.mjs';

if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL to the existing village to preview.');
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const { rows: [world] } = await db.query("SELECT (state->>'minute')::float8 AS minute FROM dalecrest.world WHERE id=1");
  if (!world) throw new Error('There is no village to preview.');
  const actors = await readResidents(db);
  const missing = actors.filter(a => !Number.isFinite(a.stamina) || !Number.isFinite(a.morale));
  const rows = await wellbeingPreview(db, world.minute, missing);
  console.log(villageTime(world.minute) + ' · ' + rows.length + ' of ' + actors.length + ' residents need starting scores.');
  if (rows.length) console.table(rows.map(({ actor, samples, estimate }) => ({
    Resident: actor.name, 'Needs samples': samples,
    Stamina: Math.round(actor.stamina ?? estimate.stamina),
    Morale: Math.round(actor.morale ?? estimate.morale),
    'Last influence': estimate.wellbeingChange?.reason ?? 'Needs and activity only',
  })));
  await db.query('ROLLBACK');
} finally {
  await db.end();
}
