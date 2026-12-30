import { dateOf, formatDate } from './engine/calendar.mjs';
import { villageTime } from './engine/exchanges.mjs';
import { aleCommodity, commodities, commodityJobs, COMMODITY_REPORT_DAYS, juniperSeasoning, remainingCommonCommodities,
  VILLAGE_DAY_MINUTES, wildFoodCommodities } from './engine/commodities.mjs';
import { cobblerJob, repairingShoes, shoeJob, shoePickupJob, shoeRepairWait, wornShoes } from './engine/footwear.mjs';
import { adultAllowance } from './engine/storehouse.mjs';
import { basketJob, basketmakerOf, cutWillow, householdNeedsBasket, openBasketOrders } from './engine/basketry.mjs';
import { knownWildPatch, wildAvailable, wildCropInSeason, wildForageJob } from './engine/wild-forage.mjs';
import { batchTotal, cottageBatches, larderFoods } from './engine/fresh-food.mjs';
import { foodDrawJobs } from './engine/households.mjs';
import { catalogInSeason, catalogRecipes, customFoods } from './engine/custom-commodities.mjs';
import { residentJson } from './resident-store.mjs';

const larderItems = ['bread', ...larderFoods];
const reportedSupplies = Object.keys(remainingCommonCommodities);

export function commodityStatus(world) {
  const cottages = Object.values(world.cottages ?? {});
  const additions = customFoods(world);
  const stocks = [...Object.entries(commodities), ...additions.map(food => [food.id, food])].map(([id, item]) => {
    const amount = world.supplies?.[id] ?? null, capacity = world.capacity?.[id] ?? null;
    const larders = larderItems.includes(id) || item.agriculture ? cottages.reduce((total, cottage) => total
      + (id === 'bread' ? cottage.larder ?? 0 : batchTotal(cottageBatches(cottage, id))), 0) : null;
    return { id, name: item.name, unit: item.unit, storage: item.storage, amount, capacity,
      ...(larders != null && { larders }),
      ...(item.active != null && { state: !item.active ? 'retired' : catalogInSeason(item, world.minute) ? 'in season' : 'out of season' }),
      ...(item.lowFraction != null && amount != null && capacity != null && { low: amount < capacity * item.lowFraction }) };
  });
  const recipes = [...Object.entries(commodityJobs), ...catalogRecipes(world).map(recipe => [recipe.id, recipe])].map(([id, job]) => ({
    id, label: job.label, site: job.at ?? job.site, minutes: job.duration, takes: job.reportInputs ?? job.takes ?? {},
    makes: job.maximumOutput ?? job.actualOutput ?? job.makes,
    ...(job.variableInputs && { variableInputs: true }), ...(job.possibleOutputs && { possibleOutputs: job.possibleOutputs }),
    ...(job.maximumOutput && { maximumOutput: true }), ...(job.variableOutput && { variableOutput: true }),
    ...(job.localOutput && { localOutput: job.localOutput }),
    ...(job.householdOutput && { householdOutput: job.householdOutput }),
  }));
  const trial = world.alehouseTrial;
  const ale = {
    site: trial?.site ?? null,
    remaining: trial?.batch ? Math.max(0, aleCommodity.batchCups - (trial.current?.cups ?? 0)) : 0,
    unit: aleCommodity.unit,
    state: trial?.current ? 'serving' : trial?.batch ? trial.batch.readyAt <= world.minute ? 'ready' : 'brewing'
      : trial?.nextAt != null ? 'awaiting brew' : trial ? 'trial complete' : 'no trial',
    readyAt: trial?.batch ? villageTime(trial.batch.readyAt) : null,
  };
  return { stocks, recipes, ale, adultBreadAllowance: adultAllowance(world), reserve: world.foodReserve ?? null };
}

export function commodityMonitoring(state) {
  const { world, map, actors } = state, { month } = dateOf(world.minute);
  const repairs = new Set(actors.filter(repairingShoes).map(actor => actor.action.job === shoeJob ? actor.id
    : world.helpRequests?.[actor.action.commitmentId]?.askerId));
  const footwear = actors.filter(wornShoes).map(actor => ({
    name: actor.name,
    status: actor.shoeRepairReady ? 'ready' : repairs.has(actor.id) ? 'repairing' : 'waiting',
    wait: actor.shoeRepairReady ? null : shoeRepairWait(actor, world.minute) ?? null,
  }));
  const wildPatches = map.places.filter(site =>
    site.kind === 'wildPatch' && site.stage === 2 && Object.hasOwn(wildFoodCommodities, site.crop)).map(site => {
    const crop = wildFoodCommodities[site.crop], ready = wildAvailable(world, site);
    const status = !wildCropInSeason(crop, month) ? 'out of season'
      : !actors.some(actor => knownWildPatch(actor, site.id)) ? 'undiscovered'
        : ready ? 'available' : 'growing back';
    return { site: site.name, crop: crop.name, status, ready };
  });
  const maker = basketmakerOf(state);
  const eligible = new Set(actors.filter(actor => actor !== maker && householdNeedsBasket(actor, state)).map(actor => actor.home));
  return { footwear, wildPatches, baskets: { eligible: eligible.size, openOrders: openBasketOrders(world).length } };
}

export async function readCommodityMonitoring(db) {
  // Use a single database snapshot. Patch discoveries and reports are kept out of the public feed.
  const { rows: [state] } = await db.query(`SELECT w.state AS world, jsonb_build_object('places',m.state->'places') AS map,
    (SELECT coalesce(jsonb_agg(${residentJson('a', '$1')} ORDER BY a.ordinal), '[]'::jsonb) FROM dalecrest.actors a) AS actors
    FROM dalecrest.world w JOIN dalecrest.map m USING (id) WHERE w.id=1`, [['observations', 'reports']]);
  return state ? commodityMonitoring(state) : null;
}

const reportDates = `WITH bounds AS (
    SELECT state, (state->>'minute')::bigint AS minute, coalesce(state->($3::text),'[]'::jsonb) AS intervals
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
      (e.outcome #>> '{delivery,undelivered,leather}')::numeric AS undelivered,
      CASE WHEN e.outcome #>> '{repairWait,lowerBound}'='false'
        THEN (e.outcome #>> '{repairWait,minutes}')::numeric END AS "waitMinutes"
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
      count(*) FILTER (WHERE job=$6 AND status='completed') AS "shoesCollected",
      count("waitMinutes") FILTER (WHERE job IN ($4,$5) AND status='completed') AS "timedRepairs",
      percentile_cont(0.5) WITHIN GROUP (ORDER BY "waitMinutes") FILTER (
        WHERE job IN ($4,$5) AND status='completed') AS "medianRepairWait"
    FROM movements GROUP BY day
  )
  SELECT ${coveredDayColumns},
    coalesce(t."hidesDressed",0)::float8 AS "hidesDressed", coalesce(t."hidesTanned",0)::float8 AS "hidesTanned",
    coalesce(t."waterUsed",0)::float8 AS "waterUsed", coalesce(t."leatherStocked",0)::float8 AS "leatherStocked",
    coalesce(t."leatherUndelivered",0)::float8 AS "leatherUndelivered", coalesce(t."leatherUsed",0)::float8 AS "leatherUsed",
    coalesce(t."selfRepairs",0)::int AS "selfRepairs", coalesce(t."benchRepairs",0)::int AS "benchRepairs",
    coalesce(t."shoesCollected",0)::int AS "shoesCollected",
    coalesce(t."timedRepairs",0)::int AS "timedRepairs", t."medianRepairWait"
  FROM dates d LEFT JOIN totals t ON t.day=d.day ORDER BY d.day`, shoeJob, cobblerJob, shoePickupJob);
}

export function readWildFoodReport(db) {
  return readReport(db, 'wildFoodReportCoverage', `crops AS (
    SELECT id, ordinal FROM unnest($4::text[]) WITH ORDINALITY AS crop(id, ordinal)
  ), totals AS (
    SELECT e.minute / $1::int AS day, crop.id,
      sum((e.outcome->'stockDelta'->>crop.id)::numeric) FILTER (
        WHERE e.outcome->>'job'='gatherWild' AND e.outcome->>'status'='completed') AS stocked,
      sum(((e.outcome #> '{delivery,undelivered}')->>crop.id)::numeric) FILTER (
        WHERE e.outcome->>'job'='gatherWild' AND e.outcome->>'status' IN ('completed','blocked')) AS undelivered,
      sum(-(e.outcome->'stockDelta'->>crop.id)::numeric) FILTER (
        WHERE e.outcome->>'job' IN ('fetchBilberries','fetchHazelnuts') AND e.outcome->>'status'='completed') AS "toLarders",
      sum(-(e.outcome->'stockDelta'->>crop.id)::numeric) FILTER (
        WHERE crop.id='juniper' AND e.outcome->>'job'=ANY($5::text[]) AND e.outcome->>'status' IN ('produced','completed')) AS seasoned,
      sum((e.outcome #>> '{meal,portions}')::numeric) FILTER (
        WHERE e.outcome #>> '{meal,food}'=crop.id AND e.outcome #>> '{meal,wildStorage}'='hall') AS "hallEaten",
      sum((e.outcome #>> '{meal,portions}')::numeric) FILTER (
        WHERE e.outcome #>> '{meal,food}'=crop.id AND (e.outcome #>> '{meal,wildStorage}'='larder' OR e.outcome #>> '{meal,child}' IS NOT NULL)) AS "larderEaten",
      sum((e.outcome->'spoiled'->>crop.id)::numeric) AS "hallSpoiled",
      sum((e.outcome->'larderSpoiled'->>crop.id)::numeric) AS "larderSpoiled"
    FROM dalecrest.events e CROSS JOIN bounds b CROSS JOIN crops crop
    WHERE ${inCoverage} AND (e.outcome->'stockDelta' ? crop.id OR (e.outcome #> '{delivery,undelivered}') ? crop.id
      OR e.outcome #>> '{meal,food}'=crop.id OR e.outcome->'spoiled' ? crop.id OR e.outcome->'larderSpoiled' ? crop.id)
    GROUP BY 1, crop.id
  )
  SELECT ${coveredDayColumns}, jsonb_agg(jsonb_build_object('id', crop.id,
      'stocked', coalesce(t.stocked,0), 'undelivered', coalesce(t.undelivered,0), 'toLarders', coalesce(t."toLarders",0),
      'seasoned', coalesce(t.seasoned,0), 'hallEaten', coalesce(t."hallEaten",0), 'larderEaten', coalesce(t."larderEaten",0),
      'hallSpoiled', coalesce(t."hallSpoiled",0), 'larderSpoiled', coalesce(t."larderSpoiled",0)) ORDER BY crop.ordinal) AS items
  FROM dates d CROSS JOIN crops crop LEFT JOIN totals t ON t.day=d.day AND t.id=crop.id
  GROUP BY d.day, d.covered, d.today ORDER BY d.day`, Object.keys(wildFoodCommodities), juniperSeasoning.jobs);
}

export function readBasketReport(db) {
  return readReport(db, 'basketReportCoverage', `totals AS (
    SELECT e.minute / $1::int AS day,
      sum((e.outcome #>> '{stockDelta,willow}')::numeric) FILTER (
        WHERE e.outcome->>'job'=$4 AND e.outcome->>'status'='completed') AS "rodsStocked",
      sum((e.outcome #>> '{delivery,undelivered,willow}')::numeric) FILTER (
        WHERE e.outcome->>'job'=$4 AND e.outcome->>'status' IN ('completed','blocked')) AS "rodsUndelivered",
      sum(-(e.outcome #>> '{stockDelta,willow}')::numeric) FILTER (
        WHERE e.outcome->>'job'=$5 AND e.outcome->>'status'='completed') AS "rodsUsed",
      count(*) FILTER (WHERE e.outcome->>'job'=$5 AND e.outcome->>'status'='completed') AS "basketsFinished",
      count(*) FILTER (WHERE e.outcome->>'job'=$6 AND e.outcome ? 'basketUse') AS "basketUses",
      sum((e.outcome #>> '{basketUse,extraHandfuls}')::numeric) FILTER (WHERE e.outcome->>'job'=$6) AS "extraHandfuls",
      count(DISTINCT e.outcome #>> '{terms,site}') FILTER (WHERE e.kind='social' AND e.outcome->>'verb'='ask') AS "householdsAsked"
    FROM dalecrest.events e CROSS JOIN bounds b
    WHERE ${inCoverage} AND ((e.kind='work' AND e.outcome->>'job' IN ($4,$5,$6))
      OR (e.kind='social' AND e.outcome->>'verb'='ask' AND e.outcome #>> '{terms,job}'=$5))
    GROUP BY 1
  )
  SELECT ${coveredDayColumns}, coalesce(t."rodsStocked",0)::float8 AS "rodsStocked",
    coalesce(t."rodsUndelivered",0)::float8 AS "rodsUndelivered", coalesce(t."rodsUsed",0)::float8 AS "rodsUsed",
    coalesce(t."basketsFinished",0)::int AS "basketsFinished", coalesce(t."basketUses",0)::int AS "basketUses",
    coalesce(t."extraHandfuls",0)::float8 AS "extraHandfuls",
    coalesce(t."householdsAsked",0)::int AS "householdsAsked"
  FROM dates d LEFT JOIN totals t ON t.day=d.day ORDER BY d.day`, cutWillow, basketJob, wildForageJob);
}

export function readSuppliesReport(db) {
  return readReport(db, 'suppliesReportCoverage', `items AS (
    SELECT id, ordinal, 0 AS introduced FROM unnest($4::text[]) WITH ORDINALITY AS item(id, ordinal)
    UNION ALL
    SELECT id, 100 + row_number() OVER (ORDER BY id), (item->>'introducedAt')::int
    FROM bounds b CROSS JOIN LATERAL jsonb_each(coalesce(b.state->'customCommodities','{}')) AS food(id, item)
  ), balances AS (
    SELECT entry.* FROM bounds b CROSS JOIN LATERAL jsonb_to_recordset(coalesce(b.state->'commodityBalances','[]'))
      AS entry(day int, "from" int, opening jsonb, closing jsonb, recovered jsonb)
  ), movements AS (
    SELECT e.minute / $1::int AS day, item.id, e.kind, e.outcome->>'job' AS job, e.outcome->>'status' AS status,
      (e.outcome->'stockDelta'->>item.id)::numeric AS delta,
      ((e.outcome #> '{delivery,undelivered}')->>item.id)::numeric AS undelivered,
      (e.outcome->'commonUsed'->>item.id)::numeric AS "directUse",
      (e.outcome->'rent'->>item.id)::numeric AS rent,
      (e.outcome->'spoiled'->>item.id)::numeric AS spoiled,
      (e.outcome->'larderSpoiled'->>item.id)::numeric AS "larderSpoiled",
      CASE WHEN e.kind='meal' AND e.outcome #>> '{meal,food}'=item.id THEN (e.outcome #>> '{meal,portions}')::numeric END AS meals
    FROM dalecrest.events e CROSS JOIN bounds b CROSS JOIN items item
    WHERE ${inCoverage}
      AND (e.outcome->'stockDelta' ? item.id OR (e.outcome #> '{delivery,undelivered}') ? item.id
        OR e.outcome->'commonUsed' ? item.id OR e.outcome->'rent' ? item.id OR e.outcome->'spoiled' ? item.id
        OR e.outcome->'larderSpoiled' ? item.id OR e.outcome #>> '{meal,food}'=item.id)
  ), totals AS (
    SELECT day, id,
      sum(delta) FILTER (WHERE kind='work' AND status IN ('produced','completed') AND delta>0) AS stocked,
      sum(-delta) FILTER (WHERE kind='work' AND status IN ('produced','completed') AND delta<0 AND job<>ALL($5::text[])) AS "workUsed",
      sum(-delta) FILTER (WHERE kind='work' AND status='completed' AND delta<0 AND job=ANY($5::text[])) AS "toLarders",
      sum(coalesce("directUse",0) + coalesce(rent,0)) AS "otherUsed",
      sum(spoiled) AS spoiled, sum("larderSpoiled") AS "larderSpoiled", sum(meals) AS meals,
      sum(undelivered) FILTER (WHERE kind='work' AND status IN ('completed','blocked')) AS undelivered
    FROM movements GROUP BY day, id
  )
  SELECT ${coveredDayColumns}, d.day::int AS "villageDay", jsonb_agg(jsonb_build_object('id', item.id,
      'stocked', coalesce(t.stocked,0) + coalesce((balance.recovered->>item.id)::numeric,0), 'workUsed', coalesce(t."workUsed",0), 'toLarders', coalesce(t."toLarders",0),
      'otherUsed', coalesce(t."otherUsed",0), 'spoiled', coalesce(t.spoiled,0), 'larderSpoiled', coalesce(t."larderSpoiled",0),
      'meals', coalesce(t.meals,0), 'undelivered', coalesce(t.undelivered,0),
      'opening', CASE WHEN balance."from"=d.day*$1::int THEN (balance.opening->>item.id)::numeric END,
      'closing', (CASE WHEN d.day=d.today AND balance.day IS NOT NULL THEN b.state->'supplies' ELSE balance.closing END->>item.id)::numeric,
      'reconciledFromOpening', coalesce(balance."from"=d.day*$1::int AND balance.opening ? item.id AND
        d.covered=least(b.minute+1-d.day*$1::int,$1::int), false)) ORDER BY item.ordinal) AS items
  FROM dates d CROSS JOIN bounds b JOIN items item ON item.introduced < (d.day+1)*$1::int
  LEFT JOIN totals t ON t.day=d.day AND t.id=item.id LEFT JOIN balances balance ON balance.day=d.day
  GROUP BY d.day, d.covered, d.today ORDER BY d.day`, reportedSupplies, [...Object.keys(foodDrawJobs), 'fetchCrop']);
}

export async function readCommodityActivity(db, input) {
  const { item, day } = input ?? {};
  if (typeof item !== 'string' || !/^[a-z][a-zA-Z0-9-]{0,40}$/.test(item)
      || !Number.isInteger(day) || day < 0 || day > 10000000) return { records: [], available: false };
  const { rows } = await db.query(`WITH w AS (
    SELECT (state->>'minute')::int / $3::int AS today, state->'supplies' AS supplies,
      coalesce(state->'suppliesReportCoverage','[]') AS coverage FROM dalecrest.world WHERE id=1
  ) SELECT e.id::text, e.minute::int, e.description, e.kind
  FROM dalecrest.events e CROSS JOIN w
  WHERE w.supplies ? $1 AND $2 BETWEEN w.today-$4+1 AND w.today AND e.minute >= $2*$3 AND e.minute < ($2+1)*$3
    AND EXISTS (SELECT 1 FROM jsonb_to_recordset(w.coverage) AS c("from" int, through int)
      WHERE e.minute BETWEEN c."from" AND c.through)
    AND (e.outcome->'stockDelta' ? $1 OR (e.outcome #> '{delivery,undelivered}') ? $1
      OR e.outcome->'commonUsed' ? $1 OR e.outcome->'rent' ? $1 OR e.outcome->'spoiled' ? $1
      OR e.outcome->'larderSpoiled' ? $1 OR e.outcome #>> '{meal,food}'=$1
      OR e.outcome->>'reason'='there was too little ' || $1 || ' in store')
  ORDER BY e.minute DESC, e.id DESC LIMIT 61`, [item, day, VILLAGE_DAY_MINUTES, COMMODITY_REPORT_DAYS]);
  return { available: true, truncated: rows.length > 60,
    records: rows.slice(0, 60).map(({ minute, ...row }) => ({ ...row, at: villageTime(minute) })) };
}

export async function readSupplyShortages(db) {
  const { rows } = await db.query(`WITH w AS (
      SELECT (state->>'minute')::integer AS minute FROM dalecrest.world WHERE id=1
    ), blocked AS (
      SELECT e.minute, substring(e.outcome->>'reason' FROM '^there was too little ([a-zA-Z0-9-]+) in store$') AS item
      FROM dalecrest.events e CROSS JOIN w
      WHERE e.minute BETWEEN w.minute-$1::int+1 AND w.minute AND e.kind='work' AND e.outcome->>'status'='blocked'
    )
    SELECT item, count(*)::int AS shifts, max(minute)::int / $1::int AS day
    FROM blocked WHERE item IS NOT NULL GROUP BY item ORDER BY shifts DESC, item LIMIT 6`, [VILLAGE_DAY_MINUTES]);
  return rows;
}

export function readAleReport(db) {
  return readReport(db, 'suppliesReportCoverage', `totals AS (
    SELECT e.minute / $1::int AS day,
      count(*) FILTER (WHERE e.kind='work' AND e.outcome->>'job'='brewAle' AND e.outcome->>'status'='completed') AS brewed,
      count(*) FILTER (WHERE e.kind='civic' AND e.outcome->>'alehouse'='held') AS held,
      count(*) FILTER (WHERE e.kind='civic' AND e.outcome->>'alehouse'='missed') AS missed,
      sum((e.outcome->>'cups')::int) FILTER (WHERE e.kind='civic' AND e.outcome->>'alehouse'='held') AS served
    FROM dalecrest.events e CROSS JOIN bounds b
    WHERE ${inCoverage} AND (e.outcome->>'job'='brewAle' OR e.outcome->>'alehouse' IN ('held','missed'))
    GROUP BY 1
  )
  SELECT ${coveredDayColumns}, coalesce(t.brewed,0)::int AS brewed, coalesce(t.held,0)::int AS held,
    coalesce(t.missed,0)::int AS missed, coalesce(t.served,0)::int AS served
  FROM dates d LEFT JOIN totals t ON t.day=d.day ORDER BY d.day`);
}
