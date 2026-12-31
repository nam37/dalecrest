import pg from 'pg';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatDate } from './engine/calendar.mjs';
import { clockPace, DAY_START, NIGHT_START } from './engine/clock.mjs';
import { hourlyActionBudget } from './action-turns.mjs';
import { goalBudget, goalDailyBudget, readReviewSpend } from './goal-reviews.mjs';
import { readTickTimings, readTableSizes } from './tick-telemetry.mjs';
import { commodityStatus, readCommodityMonitoring } from './admin-commodities.mjs';

const fixedModes = new Map([[60000, 'real-time'], [30000, '1x'], [15000, '2x']]);
const variable = { VILLAGE_CLOCK_MODE: 'day-night' };

export function effectiveMode({ world, tickMinutes, tickMs, clockPeriod }) {
  if (tickMinutes !== 1) return null;
  if (clockPeriod === null) return fixedModes.get(tickMs) ?? null;
  const pace = clockPace(world.minute, variable);
  return pace.period === clockPeriod && pace.seconds * 1000 === tickMs ? 'day-night' : null;
}

// Count time on both sides of each dawn and dusk, even when the gathering
// is several village days away. Rates come from the simulation clock.
function dayNightMs(minute) {
  const days = Math.floor(minute / 1440);
  const daylight = days * (NIGHT_START - DAY_START) +
    Math.max(0, Math.min(minute % 1440, NIGHT_START) - DAY_START);
  return 1000 * (daylight * clockPace(DAY_START, variable).seconds +
    (minute - daylight) * clockPace(NIGHT_START, variable).seconds);
}

export function festivalTimes(village, now = Date.now()) {
  const { minute, festival, happenings } = village.world;
  if (!happenings || !festival || minute >= festival.ends) return;
  const current = effectiveMode(village);
  if (!current) return;
  const windows = {};
  for (const [ms, mode] of [...fixedModes, [null, 'day-night']]) {
    // Keeping the pace preserves the pending tick. A change starts a full
    // interval from this minute once the village app has restarted.
    const pending = mode === current && Number.isFinite(village.nextTickInMs);
    const from = pending ? minute + 1 : minute;
    const base = now + (pending ? village.nextTickInMs : 0);
    const at = target => base + (ms ? (target - from) * ms : dayNightMs(target) - dayNightMs(from));
    windows[mode] = { start: minute < festival.starts ? at(festival.starts) : null, end: at(festival.ends) };
  }
  return { title: festival.title, windows };
}

export async function readAdminHealth(db, village, { revision, lastBackup } = {}) {
  const festival = festivalTimes(village);
  const { rows: [usage] } = await db.query(`SELECT
    coalesce(sum(token_charge),0)::float8 AS tokens,
    count(*) FILTER (WHERE status IN ('requested','received'))::int AS pending,
    (SELECT count(*)::int FROM dalecrest.actors WHERE state#>>'{reviewDue,since}' IS NOT NULL) AS due,
    (SELECT min((state#>>'{reviewDue,since}')::bigint)::float8 FROM dalecrest.actors) AS earliest,
    (SELECT greatest(0, extract(epoch FROM statement_timestamp() - next_tick) * 1000)::float8
       FROM dalecrest.world WHERE id=1) AS overdue
    FROM dalecrest.decision_traces WHERE requested_at > now()-interval '1 hour'`);
  const { spent, daySpent } = await readReviewSpend(db);
  const waiting = village.actors.filter(actor => actor.action.kind === 'waiting');
  const oldest = waiting.reduce((minute, actor) => Math.min(minute, actor.action.since ?? village.world.minute), village.world.minute);
  // A release older than the telemetry tables, or a slow catalogue, leaves these out rather than the whole report.
  const ticks = await readTickTimings(db).catch(() => null);
  const storage = await readTableSizes(db).catch(() => null);
  const monitoring = await readCommodityMonitoring(db).catch(() => null);
  return {
    checkedAt: new Date().toISOString(),
    clock: {
      minute: village.world.minute,
      date: formatDate(village.world.minute, 'full'),
      mode: effectiveMode(village),
      period: village.clockPeriod ?? null,
      tickMs: village.tickMs,
      tickMinutes: village.tickMinutes,
      overdueMs: usage.overdue,
      ...(festival && { festival }),
    },
    residents: village.actors.length,
    planner: { state: village.planner.state, model: village.planner.model, waiting: waiting.length,
      oldestWaitMinutes: waiting.length ? village.world.minute - oldest : null, pending: usage.pending },
    actionTokens: { used: usage.tokens, hourlyCap: hourlyActionBudget },
    goalReviews: { due: usage.due, oldestWaitMinutes: usage.earliest == null ? null : Math.max(0,village.world.minute-usage.earliest),
      hourUsed: spent, hourlyCap: goalBudget, dayUsed: daySpent, dailyCap: goalDailyBudget },
    deployment: { revision: revision || null, lastBackup: lastBackup || null },
    ticks,
    storage,
    commodities: { ...commodityStatus(village.world), monitoring },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 3000, statement_timeout: 3000 });
  try {
    await db.connect();
    const response = await fetch('http://127.0.0.1:' + (process.env.PORT || 4173) + '/api/village', { signal: AbortSignal.timeout(3000) });
    if (!response.ok) throw new Error();
    const stamp = Number(process.env.DALECREST_LAST_BACKUP || 0);
    console.log(JSON.stringify(await readAdminHealth(db, await response.json(), {
      revision: process.env.DALECREST_RELEASE,
      lastBackup: stamp > 0 ? new Date(stamp * 1000).toISOString() : null,
    })));
  } catch {
    console.error('Could not read the running village health.');
    process.exitCode = 1;
  } finally {
    await db.end();
  }
}
