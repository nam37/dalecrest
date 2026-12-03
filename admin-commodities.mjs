import { formatDate } from './engine/calendar.mjs';
import { commodities, commodityJobs, COMMODITY_REPORT_DAYS, VILLAGE_DAY_MINUTES } from './engine/commodities.mjs';
import { cobblerJob, shoeJob, shoePickupJob } from './engine/footwear.mjs';
import { adultAllowance } from './engine/storehouse.mjs';

export function commodityStatus(world) {
  const stocks = Object.entries(commodities).map(([id, item]) => ({
    id, name: item.name, unit: item.unit, storage: item.storage,
    amount: world.supplies?.[id] ?? null, capacity: world.capacity?.[id] ?? null
  }));
  const recipes = Object.entries(commodityJobs).map(([id, job]) => ({
    id, label: job.label, site: job.at ?? job.site, minutes: job.duration, takes: job.takes ?? {}, makes: job.makes
  }));
  return { stocks, recipes, adultBreadAllowance: adultAllowance(world), reserve: world.foodReserve ?? null };
}

const reportDates = `WITH bounds AS (
    SELECT (state->>'minute')::bigint AS minute, coalesce(state->($3::text),'[]'::jsonb) AS intervals
    FROM dalecrest.world WHERE id=1
  ), coverage AS (
    SELECT "from", through FROM bounds
    CROSS JOIN LATERAL jsonb_to_recordset(intervals) AS c("from" bigint, through bigint)
  ), dates AS (
    SELECT g.day, b.minute / $1::int AS today,
      coalesce(sum(least(c.through, b.minute, (g.day + 1) * $1::int - 1) - greatest(c."from", g.day * $1::int) + 1)
        FILTER (WHERE c."from" IS NOT NULL),0) AS covered
    FROM bounds b CROSS JOIN LATERAL generate_series(
      greatest((SELECT min("from") FROM coverage) / $1::int, b.minute / $1::int - ($2::int - 1)), b.minute / $1::int
    ) AS g(day) LEFT JOIN coverage c
      ON c."from" < (g.day + 1) * $1::int AND c."from" <= b.minute AND c.through >= g.day * $1::int
    WHERE EXISTS (SELECT 1 FROM coverage)
    GROUP BY g.day, b.minute
  )`;
const coveredDayColumns = `d.day::int AS day, d.covered=0 AS gap,
    d.covered>0 AND (d.day=d.today OR d.covered<$1::int) AS partial`;
const inCoverage = `e.minute >= (b.minute / $1::int - ($2::int - 1)) * $1::int AND e.minute <= b.minute
      AND EXISTS (SELECT 1 FROM coverage c WHERE e.minute BETWEEN c."from" AND c.through)`;

async function readReport(db, coverageField, query, ...params) {
  const { rows } = await db.query(`${reportDates}, ${query}`, [VILLAGE_DAY_MINUTES, COMMODITY_REPORT_DAYS, coverageField, ...params]);
  return rows.map(({ day, gap, partial, ...totals }) => ({
    date: formatDate(day * VILLAGE_DAY_MINUTES, 'full'), ...(gap ? { gap } : { partial, ...totals })
  }));
}

export function readBreadReport(db) {
  return readReport(db, 'breadReportCoverage', `totals AS (
    SELECT e.minute / $1::int AS day,
      sum((e.outcome #>> '{stockDelta,grain}')::numeric) FILTER (WHERE e.kind='work' AND e.outcome->>'job'='harvest') AS harvested,
      sum(-(e.outcome #>> '{stockDelta,grain}')::numeric) FILTER (WHERE e.kind='work' AND e.outcome->>'job'='mill') AS milled,
      sum((e.outcome #>> '{stockDelta,flour}')::numeric) FILTER (WHERE e.kind='work' AND e.outcome->>'job'='mill') AS flour,
      sum(-(e.outcome #>> '{stockDelta,flour}')::numeric) FILTER (WHERE e.kind='work' AND e.outcome->>'job'='bake') AS "flourUsed",
      sum(-(e.outcome #>> '{stockDelta,wood}')::numeric) FILTER (WHERE e.kind='work' AND e.outcome->>'job'='bake') AS "fuelUsed",
      sum((e.outcome #>> '{stockDelta,bread}')::numeric) FILTER (WHERE e.kind='work' AND e.outcome->>'job'='bake') AS bread,
      sum((e.outcome #>> '{meal,portions}')::numeric) FILTER (WHERE e.kind='meal') AS eaten
    FROM dalecrest.events e CROSS JOIN bounds b
    WHERE ${inCoverage}
      AND ((e.kind='work' AND e.outcome->>'status'='completed' AND e.outcome->>'job' IN ('harvest','mill','bake'))
        OR (e.kind='work' AND e.outcome->>'status'='produced' AND e.outcome->>'job'='bake')
        OR (e.kind='meal' AND e.outcome #>> '{meal,food}'='bread'))
    GROUP BY 1
  )
  SELECT ${coveredDayColumns},
    coalesce(t.harvested,0)::float8 AS harvested, coalesce(t.milled,0)::float8 AS milled,
    coalesce(t.flour,0)::float8 AS flour, coalesce(t."flourUsed",0)::float8 AS "flourUsed", coalesce(t."fuelUsed",0)::float8 AS "fuelUsed",
    coalesce(t.bread,0)::float8 AS bread, coalesce(t.eaten,0)::float8 AS eaten
  FROM dates d LEFT JOIN totals t ON t.day=d.day ORDER BY d.day`);
}

export function readLeatherReport(db) {
  return readReport(db, 'leatherReportCoverage', `movements AS (
    SELECT e.minute / $1::int AS day, e.outcome->>'job' AS job, e.outcome->>'status' AS status,
      (e.outcome #>> '{stockDelta,hide}')::numeric AS hides,
      (e.outcome #>> '{stockDelta,water}')::numeric AS water,
      (e.outcome #>> '{stockDelta,leather}')::numeric AS leather,
      (e.outcome #>> '{delivery,undelivered,leather}')::numeric AS undelivered
    FROM dalecrest.events e CROSS JOIN bounds b
    WHERE ${inCoverage} AND e.kind='work' AND e.outcome->>'job' IN ('dressGame','tanHide',$4,$5,$6)
  ), totals AS (
    SELECT day,
      sum(hides) FILTER (WHERE job='dressGame' AND status='completed') AS "hidesDressed",
      sum(-hides) FILTER (WHERE job='tanHide' AND status IN ('produced','completed')) AS "hidesTanned",
      sum(-water) FILTER (WHERE job='tanHide' AND status IN ('produced','completed')) AS "waterUsed",
      sum(leather) FILTER (WHERE job='tanHide' AND status='completed') AS "leatherStocked",
      sum(undelivered) FILTER (WHERE job='tanHide' AND status IN ('blocked','completed')) AS "leatherUndelivered",
      sum(-leather) FILTER (WHERE job IN ($4,$5) AND status='completed') AS "leatherUsed",
      count(*) FILTER (WHERE job=$4 AND status='completed') AS "selfRepairs",
      count(*) FILTER (WHERE job=$5 AND status='completed') AS "benchRepairs",
      count(*) FILTER (WHERE job=$6 AND status='completed') AS "shoesCollected"
    FROM movements GROUP BY day
  )
  SELECT ${coveredDayColumns},
    coalesce(t."hidesDressed",0)::float8 AS "hidesDressed", coalesce(t."hidesTanned",0)::float8 AS "hidesTanned",
    coalesce(t."waterUsed",0)::float8 AS "waterUsed", coalesce(t."leatherStocked",0)::float8 AS "leatherStocked",
    coalesce(t."leatherUndelivered",0)::float8 AS "leatherUndelivered", coalesce(t."leatherUsed",0)::float8 AS "leatherUsed",
    coalesce(t."selfRepairs",0)::int AS "selfRepairs", coalesce(t."benchRepairs",0)::int AS "benchRepairs",
    coalesce(t."shoesCollected",0)::int AS "shoesCollected"
  FROM dates d LEFT JOIN totals t ON t.day=d.day ORDER BY d.day`, shoeJob, cobblerJob, shoePickupJob);
}
