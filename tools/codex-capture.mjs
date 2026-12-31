// Run on the game host, redirect stdout to a private file. See docs/codex-trials.md.
// This module has no writes to the game. The simulation itself never imports pg.
import pg from 'pg';
import { readResidents } from '../resident-store.mjs';
import { personalArchive } from '../knowledge.mjs';
import { clockPace } from '../engine/clock.mjs';
import { villageTime } from '../engine/calendar.mjs';
import { hourlyActionBudget } from '../action-turns.mjs';
import { goalBudget, goalDailyBudget } from '../goal-reviews.mjs';
import { sheetReady } from '../engine/character-sheet.mjs';

if (process.stdout.isTTY || !process.argv.includes('--private-snapshot') || !process.env.DATABASE_URL) {
  throw new Error('Set DATABASE_URL and redirect --private-snapshot to a private file on the game host.');
}
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
await db.connect();
try {
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await db.query("SET LOCAL statement_timeout = '8s'");
  const { rows: [{ world, map, at }] } = await db.query(`SELECT w.state AS world, m.state AS map, now() AS at
    FROM dalecrest.world w JOIN dalecrest.map m ON m.id = w.id WHERE w.id=1`);
  const actors = await readResidents(db);
  const archive = {};
  const extendedArchive = {};
  for (const actor of actors) {
    archive[actor.id] = await personalArchive(db, actor, world.minute);
    extendedArchive[actor.id] = await personalArchive(db, actor, world.minute,true);
  }
  const { rows: actions } = await db.query(`SELECT id, model, actor_id, decision_since, observed_minute, status,
      menu_audit ? 'doorstep' AS doorstep, token_charge, extract(epoch FROM requested_at-now())::float8 AS at
    FROM dalecrest.decision_traces
    WHERE (requested_at > now()-interval '1 hour' OR (model='gpt-6.1-terra' AND requested_at > now()-interval '24 hours'))
      AND (decision_since IS NOT NULL OR token_charge IS NOT NULL)
    ORDER BY id`);
  const { rows: reviews } = await db.query(`SELECT id, model, actor_id, observed_minute, status, token_charge,
      extract(epoch FROM requested_at-now())::float8 AS at
    FROM dalecrest.goal_reviews WHERE requested_at > now()-interval '24 hours' ORDER BY id`);
  const { rows: [ids] } = await db.query(`SELECT
    (SELECT max(id) FROM dalecrest.decision_traces) AS action,
    (SELECT max(id) FROM dalecrest.goal_reviews) AS review,
    (SELECT max(id) FROM dalecrest.events) AS event`);
  await db.query('ROLLBACK');
  const pace = clockPace(world.minute, process.env);
  const meta = { at, start: world.minute, date: villageTime(world.minute), adults: actors.length,
    children: Object.values(world.cottages ?? {}).reduce((n, c) => n + (c.children?.length ?? 0), 0),
    agency: world.personalAgency, mode: world.mindRebuild, sheets: actors.filter(a => sheetReady(a, world)).length,
    happenings: !!world.happenings, interests: !!world.interests, pace, hourlyActionBudget, goalBudget, goalDailyBudget,
    enriched:true, planner: process.env.PLANNER_PROVIDER, waiting: actors.filter(a => a.action.kind === 'waiting').length,
    // Older abandoned attempts still cost tokens but cannot be in flight.
    pending: [...actions.filter(r=>r.at > -3600), ...reviews.filter(r => r.at > -600)].filter(r => ['requested','received'].includes(r.status)).length };
  console.error(JSON.stringify(meta));
  process.stdout.write(JSON.stringify({ version: 1, meta, world, actors, map, archive, extendedArchive, actions, reviews, ids }));
} finally {
  await db.end();
}
