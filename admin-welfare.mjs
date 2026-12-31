// Read inside the catalog's single, read-only snapshot. Only return aggregates
// and names relevant to a warning or a housing request to the host panel.
import { foodOutlook } from './engine/arrival-food.mjs';
import { dateOf, formatDate, villageTime } from './engine/calendar.mjs';
import { slots } from './engine/civic.mjs';
import { VILLAGE_DAY_MINUTES as DAY, commodities, breadJobs, craftJobs, farmJobs, householdSupplyJobs, provisionJobs, wildFoodJobs } from './engine/commodities.mjs';
import { customFoods } from './engine/custom-commodities.mjs';
import { isFamilyCottage } from './engine/families.mjs';
import { forecastHeating, hearths, reservePlan, WINTER_DAYS, WOODPILE_HOLDS, woodTrip } from './engine/firewood.mjs';
import { dayTemp, fuelPerHearth } from './engine/seasons.mjs';
import { restDay } from './engine/workday.mjs';
import { householdHead, vacantCottages, waitingLodgers } from './engine/households.mjs';
import { daysWaiting, SPARE_COTTAGE, uncoveredHouseholds } from './engine/housing.mjs';
import { hasHousingPlan, HOUSING_PATIENCE } from './engine/lives.mjs';
import { HUNGER, HUNGRY_AT_DAWN, winterGrainTarget } from './engine/nutrition.mjs';
import { newcomerConditions, shortestTrade } from './engine/people.mjs';
import { place, placesOf } from './engine/roads.mjs';
import { lowMorale } from './engine/wellbeing.mjs';

const dayOf = minute => Math.floor(minute / DAY);
const mean = values => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
const average = (actors, key) => mean(actors.map(a => a[key]).filter(Number.isFinite));
const firstDay = minute => Math.max(0, dayOf(minute) - 29);

function housingReport(state) {
  const { world, actors, map } = state, { minute, projects = [], proposals = [], moot } = world;
  const cottages = placesOf(map, 'cottage'), vacant = vacantCottages(state).length;
  const exposed = new Set(waitingLodgers(state).filter(a => !a.spouse && !hasHousingPlan(a, world)));
  const uncovered = new Set(uncoveredHouseholds(state));
  const works = projects.filter(p => p.kind === 'cottage').map(p => {
    const wood = Math.max(0, p.wood - p.used);
    const builders = actors.filter(a => a.action?.job === 'build' && a.action.target === p.id).length;
    return { owner: p.for, name: actors.find(a => a.id === p.for)?.name ??
      (isFamilyCottage(p.key) ? 'Arriving family' : 'Next household'),
      labour: Math.max(0, p.need - p.done), wood, builders, blocked: wood > 0 && world.supplies.wood < 1,
      days: dayOf(minute - p.since) };
  });
  const queue = actors.filter(a => householdHead(a, state) === a).map(a => {
    const spouse = actors.find(b => b.id === a.spouse && householdHead(b, state) === a);
    const matches = p => p.key === 'cottage:' + a.id || (spouse && p.key === 'cottage:' + spouse.id);
    const proposal = proposals.find(matches), work = works.find(p => p.owner === a.id || (spouse && p.owner === spouse.id));
    const days = daysWaiting(a, minute), delay = world.cooldown?.['cottage:' + a.id];
    const plan = work ? 'Under construction' : !uncovered.has(a) ? 'Vacancy or spare build available'
      : delay > minute ? 'Reconsider on ' + formatDate(delay, 'short')
      : world.ballotRound?.agenda.some(matches) ? 'Ballots due by noon'
      : moot?.agenda?.some(matches) ? 'On the moot agenda'
      : !proposal ? 'Waiting for a proposal'
      : projects.length >= slots(actors) ? 'All crews committed'
      : moot ? 'Moot scheduled ' + formatDate(moot.at, 'short') : 'Awaiting a moot';
    return { name: [a.name, spouse?.name].filter(Boolean).join(' & '), home: place(map, a.home)?.name ?? a.home,
      days, plan, supporters: proposal?.supporters.length ?? null,
      risk: !exposed.has(a) ? null : minute - (a.arrived ?? 0) > HOUSING_PATIENCE * DAY ? 'eligible'
        : days >= HOUSING_PATIENCE - 10 ? 'near' : null };
  }).sort((a, b) => b.days - a.days);
  return { completed: cottages.length, vacant, occupied: cottages.filter(p => actors.some(a => a.home === p.id)).length,
    unfinished: placesOf(map, 'cottage', false).length - cottages.length, queue, works,
    spareProposed: proposals.some(p => p.key === SPARE_COTTAGE), timber: world.supplies.wood };
}

// Estimate active time from recorded starts, clipping at midnight and taking
// decision waits out of the preceding activity. Never fill a long gap in the log.
const groups = { food: 'necessities', social: 'social', conversation: 'social', leisure: 'social',
  pastime: 'pastimes', skill: 'creative', skillWork: 'creative', compose: 'creative', song_lead: 'creative', festival: 'festival' };
const necessities = new Set(['hunt', 'dressGame', 'waterBarley', 'draw', 'cut', 'trade',
  ...Object.keys({ ...breadJobs, ...farmJobs, ...provisionJobs, ...householdSupplyJobs, ...wildFoodJobs })]);
function activityGroup(kind, job) {
  if (kind === 'leisure' && job === 'feast') return 'festival';
  if (kind !== 'work') return groups[kind] ?? 'other';
  if (necessities.has(job)) return 'necessities';
  return Object.hasOwn(craftJobs, job) || job === 'weaveBasket' ? 'creative' : 'other';
}
function dailyLife(days, starts, actors, minute) {
  const samples = new Map();
  for (const { actor, start, end, kind, job, score } of starts) {
    if (score && Number.isFinite(score.stamina) && Number.isFinite(score.morale) && days.has(dayOf(start))) {
      const key = dayOf(start);
      if (!samples.has(key)) samples.set(key, new Map());
      samples.get(key).set(actor, { ...score, start });
    }
    if (!kind || kind === 'rest' || kind === 'waiting') continue;
    const stop = Math.min(end ?? minute, start + 180, minute);
    for (let t = start; t < stop;) {
      const d = dayOf(t), row = days.get(d), until = Math.min(stop, (d + 1) * DAY);
      if (row) {
        const time = row.time ??= { necessities: 0, social: 0, pastimes: 0, creative: 0, festival: 0, other: 0 };
        time[activityGroup(kind, job)] += until - t;
      }
      t = until;
    }
  }
  for (const [day, readings] of samples) {
    const list = [...readings.values()];
    Object.assign(days.get(day), { stamina: average(list, 'stamina'), morale: average(list, 'morale'), samples: list.length });
  }
  return actors.filter(a => lowMorale(a) && [1, 2, 3].every(offset => {
    const score = samples.get(dayOf(minute) - offset)?.get(a.id);
    return score && score.start >= (a.arrived ?? 0) && lowMorale(score);
  })).map(a => a.name);
}

// Two adjacent weeks of finished village days. Count only a fresh choice
// with a recorded menu. Older logs cannot establish freedom or motivation.
function weekOfChoices(days, starts, events, first) {
  const from = first * DAY, through = from + 7 * DAY;
  const dates = [...days].filter(([d]) => d >= first && d < first + 7).map(([, row]) => row);
  const sampled = new Set(), people = new Set(), participants = new Set();
  const visits = new Map(), sites = new Map(), plans = new Map();
  function recordDay(records, id, key, day) {
    if (!records.has(id)) records.set(id, new Map());
    const tracks = records.get(id);
    if (!tracks.has(key)) tracks.set(key, new Set());
    tracks.get(key).add(day);
  }
  const returning = records => [...records.values()].filter(tracks => [...tracks.values()].some(dates => dates.size > 1)).length;
  let fresh = 0, known = 0, available = 0, offered = 0, time = 0, company = 0, supply = 0, wait = 0;
  let walking = 0;
  for (const { actor, start, end, basis, kind, job, ownTime, waited } of starts) {
    if (basis !== 'fresh' || start < from || start >= through) continue;
    fresh++;
    if (!ownTime) continue;
    known++;
    sampled.add(actor + ':' + dayOf(start));
    people.add(actor);
    const duration = Math.max(0, Math.min(through, end ?? through, start + 180) - start);
    if (ownTime.possible) available++;
    if (ownTime.offered) offered += Math.min(duration, 60);
    if (ownTime.provision) supply++;
    if (ownTime.purpose === 'company' || ownTime.purpose === 'story') company += duration;
    if (ownTime.purpose === 'interest' || ownTime.purpose === 'follow') {
      time += duration;
      if (ownTime.purpose === 'follow' || (kind === 'pastime' && job === 'explore')) walking += duration;
      participants.add(actor);
    }
    wait += waited ?? 0;
  }
  let walks = 0, follow = 0, interrupted = 0, broken = 0;
  for (const { at, ids, outcome: o } of events) {
    if (!o || at < from || at >= through) continue;
    if (o.verb === 'broken') broken++;
    if (o.interruptedWalk) interrupted++;
    if (!o.exploration || o.actionTraceId == null) continue;
    walks++;
    recordDay(visits, ids[0], 'any', dayOf(at));
    if (o.exploration.target) recordDay(sites, ids[0], o.exploration.target, dayOf(at));
    if (o.exploration.pursuit) {
      follow++;
      recordDay(plans, ids[0], o.exploration.pursuit, dayOf(at));
    }
  }
  const perDay = n => sampled.size ? n / sampled.size : null;
  const total = key => dates.some(d => d[key] != null) ? dates.reduce((sum, d) => sum + (d[key] ?? 0), 0) : null;
  return { first: dates[0]?.date, last: dates.at(-1)?.date, days: dates.length, dawns: dates.filter(d => d.hungry != null).length,
    fresh, known, people: people.size, participants: participants.size, available, opportunity: perDay(offered),
    interests: perDay(time), otherInterests: perDay(time - walking), company: perDay(company), supply: perDay(supply), wait: perDay(wait),
    walks, follow, interrupted, returned: returning(visits), samePlace: returning(sites), repeatPlan: returning(plans),
    broken, hungry: total('hungry'), missed: total('missed'), longHunger: total('longHunger'),
    monitoredDays: dates.filter(d => d.longHunger != null).length,
    morale: average(dates, 'morale'), stamina: average(dates, 'stamina') };
}

function historyReport(state, events, starts) {
  const { world, actors } = state, { minute } = world, first = firstDay(minute), today = dayOf(minute);
  const days = new Map();
  for (let day = first; day <= today; day++) {
    const start = day * DAY, end = Math.min(start + DAY - 1, minute);
    const complete = world.suppliesReportCoverage?.some(range => range.from <= start && range.through >= end);
    const watch = world.hungerWatch?.days?.[day];
    days.set(day, { date: formatDate(start, 'short'), partial: day === today, complete: !!complete,
      ...(watch?.minutes === DAY && { longHunger: watch.episodes }),
      ...(complete && { made: 0, eaten: 0, spoiled: 0 }) });
  }
  const ready = new Set([...Object.keys(HUNGER), ...customFoods(world).map(f => f.id)]);
  const portions = items => Object.entries(items ?? {}).reduce((sum, [k, n]) => sum + (ready.has(k) && n > 0 ? n : 0), 0);
  const departed = world.departed ?? [], arrivals = new Map(), settled = new Map();
  let newcomers = 0;
  for (const { at, kind, ids, outcome: o } of events) {
    const row = days.get(dayOf(at));
    if (!row) continue;
    if (kind === 'arrival') {
      newcomers += ids.length;
      for (const id of ids) arrivals.set(id, at);
    }
    const moved = o?.housing?.movedIn ?? (o?.life === 'moved' || (o?.arrival === 'family' && !o.lodging) ? ids : []);
    for (const id of moved) {
      const arrived = arrivals.get(id) ?? [...actors, ...departed].find(a => a.id === id && a.arrived <= at
        && (a.minute == null || a.minute >= at))?.arrived;
      if (arrived != null && arrived <= at) {
        const key = id + ':' + arrived;
        if (!settled.has(key)) settled.set(key, (at - arrived) / DAY);
      }
    }
    if (!o) continue;
    if (o.foodReserve) {
      const { readyDays, hallDays, storehouseDays, larderDays } = o.foodReserve;
      Object.assign(row, { ready: readyDays, shared: hallDays + storehouseDays, larders: larderDays,
        hungry: o.hungryAdults, missed: o.missedBreakfasts });
    }
    if (o.meal) row.eaten = (row.eaten ?? 0) + o.meal.portions;
    if (kind === 'work' && ['produced', 'completed'].includes(o.status) && o.stockDelta)
      row.made = (row.made ?? 0) + portions(o.stockDelta);
    if (o.spoiled || o.larderSpoiled)
      row.spoiled = (row.spoiled ?? 0) + portions(o.spoiled) + portions(o.larderSpoiled);
  }
  const exits = {};
  for (const { how, minute: at } of departed) {
    if (at >= first * DAY && at <= minute) exits[how] = (exits[how] ?? 0) + 1;
  }
  const discouraged = dailyLife(days, starts, actors, minute);
  return { days: [...days.values()], weeks: [14, 7].map(offset => weekOfChoices(days, starts, events, today - offset)),
    arrivals: newcomers, exits, moved: settled.size,
    wait: mean([...settled.values()]), discouraged };
}

// The reserve asks how many whole severe days the existing stock could
// cover, assuming someone carries fuel to a cottage before its pile runs out.
// No private fuel can be sent back to the common oven or another household.
function firewoodReport({ world, actors, map }, events) {
  const plan = reservePlan(world, actors), homes = hearths(world, actors);
  const shared = world.supplies.wood, cottages = homes.filter(h => h.cottage);
  const piles = cottages.map(h => h.cottage.woodpile ?? 0);
  const demand = days => days * plan.severe - piles.reduce((sum, n) => sum + Math.min(days, n), 0);
  let days = 0;
  while (days < WOODPILE_HOLDS && demand(days + 1) <= shared) days++;
  if (days === WOODPILE_HOLDS) days += Math.floor((shared - demand(days)) / plan.severe);
  const today = dayOf(world.minute), first = Math.max(0, today - 14);
  const recent = { days: today - first, dawns: 0, cold: 0, cut: 0, gathered: 0, blocked: 0,
    carried: 0, helped: 0, failed: 0 };
  for (const { at, kind, outcome: o } of events) {
    if (!o || at < first * DAY || at >= today * DAY) continue;
    if (o.foodReserve) recent.dawns++;
    if (o.hearths != null && o.lit != null) recent.cold += o.hearths - o.lit;
    if (kind !== 'work') continue;
    if (o.job === 'cut') {
      if (o.status === 'blocked') recent.blocked++;
      if (o.status === 'completed') {
        recent.cut++;
        recent.gathered += o.stockDelta?.wood ?? 0;
      }
    } else if (woodTrip(o.job)) {
      if (o.status === 'blocked') recent.failed++;
      if (o.status === 'completed') recent[o.job === 'deliverWood' ? 'helped' : 'carried']++;
    }
  }
  const next = { private: 0, shared: 0, cooking: WINTER_DAYS * plan.kitchen, workdays: 0 };
  const burn = forecastHeating(world, actors);
  const dawn = today * DAY + 360 + (world.minute % DAY >= 360 ? DAY : 0);
  for (let i = 0; i < WINTER_DAYS; i++) {
    const minute = dawn + i * DAY;
    const heat = burn(fuelPerHearth(dayTemp(minute, map.seed)));
    next.private += heat.private;
    next.shared += heat.shared;
    if (!restDay(minute)) next.workdays++;
  }
  const low = cottages.filter(h => h.cottage.woodpile < 2).map(h => ({
    name: h.residents[0].name, pile: h.cottage.woodpile,
  }));
  return { shared, covered: plan.covered, target: plan.target, private: plan.privateWood, homes: cottages.length,
    ready: piles.filter(pile => pile >= WINTER_DAYS).length, low, calls: plan.calls.length,
    days, goal: WINTER_DAYS, gap: Math.max(0, demand(WINTER_DAYS) - shared), severe: plan.severe,
    kitchen: plan.kitchen, next, recent };
}

export function villageWelfare(state, events = [], starts = []) {
  const { actors, world } = state, { minute } = world;
  const history = historyReport(state, events, starts), housing = housingReport(state);
  const food = foodOutlook(state);
  food.barn = { grain: world.supplies.grain, capacity: world.capacity.grain,
    winterTarget: winterGrainTarget(world, actors), flour: world.supplies.flour };
  if (world.foodRecovery) {
    const { credited, remaining, grainDelivery } = world.foodRecovery;
    food.recovery = Object.entries(credited).map(([id, n]) => ({
      name: commodities[id]?.name ?? world.customCommodities?.[id]?.name ?? id,
      credited: n, waiting: Math.max(0, (remaining[id] ?? 0) - (id === 'grain' ? grainDelivery?.added ?? 0 : 0)),
    }));
    if (grainDelivery) food.grainDelivery = { ...grainDelivery, waiting: Math.min(remaining.grain ?? 0, grainDelivery.added) };
  }
  for (const row of Object.values(food.scenarios)) {
    row.lowDate = formatDate(minute + row.lowDay * DAY, 'short');
    row.shortDate = row.shortOnDay == null ? null : formatDate(minute + row.shortOnDay * DAY, 'short');
    row.fuelDate = row.fuelLimited == null ? null : formatDate(minute + row.fuelLimited * DAY, 'short');
  }
  const conditions = newcomerConditions(state);
  const arrival = { ...conditions, eligible: conditions.open && food.entry.safe,
    trade: food.entry.trade ?? shortestTrade(state, () => 0) };
  const watch = actors.map(a => ({ name: a.name, hungry: a.needs.hunger >= HUNGRY_AT_DAWN,
    dawns: a.hardship?.hungry ?? 0, ill: a.illness?.cause === 'hungry', sick: !!a.illness,
    cold: world.coldHearths?.includes(a.home), discouraged: history.discouraged.includes(a.name) }))
    .filter(a => a.hungry || a.dawns >= 2 || a.ill || a.cold || a.discouraged);
  return { minute, date: villageTime(minute), day: dateOf(minute).villageDay, adults: actors.length,
    children: Object.values(world.cottages ?? {}).reduce((n, c) => n + (c.children?.length ?? 0), 0),
    cold: world.coldHearths?.length ?? 0, stamina: average(actors, 'stamina'), morale: average(actors, 'morale'),
    housing, food, firewood: firewoodReport(state, events), arrival, history, watch };
}

export async function readWelfare(db) {
  const { rows: [state] } = await db.query(`SELECT w.state AS world, m.state AS map,
    (SELECT coalesce(jsonb_agg(state ORDER BY ordinal),'[]') FROM dalecrest.actors) AS actors
    FROM dalecrest.world w JOIN dalecrest.map m USING (id) WHERE w.id=1`);
  if (!state) throw new Error('Village unavailable');
  const minute = state.world.minute, from = firstDay(minute) * DAY;
  const { rows: events } = await db.query(`SELECT minute::int AS at, kind, actor_ids AS ids, outcome
    FROM dalecrest.events WHERE minute BETWEEN $1 AND $2 AND
    (kind='arrival' OR (kind='work' AND (outcome ? 'stockDelta' OR outcome->>'job' IN ('cut','fetchWood','deliverWood'))) OR
      outcome ?| ARRAY['hearths','foodReserve','meal','spoiled','larderSpoiled','housing','exploration','interruptedWalk']
      OR outcome->>'verb'='broken' OR outcome->>'life'='moved')
    ORDER BY minute,id`, [from, minute]);
  // Select only the last fresh decision's two readings per resident per day.
  // No request text, provider output or resident memory crosses this boundary.
  const { rows: starts } = await db.query(`WITH starts AS (
    SELECT actor_id AS actor, minute::int AS start, action->>'kind' AS kind, action->>'job' AS job, trace_id, basis,
      action->'ownTime' AS "ownTime", waited_minutes AS waited,
      lead((minute-coalesce(waited_minutes,0))::int) OVER (PARTITION BY actor_id ORDER BY minute,id) AS finish,
      row_number() OVER (PARTITION BY actor_id, minute / $3::int, basis ORDER BY minute DESC,id DESC) AS rn
    FROM dalecrest.activity_log WHERE minute BETWEEN $1 AND $2 AND basis IN ('fresh','standing')
    )
    SELECT actor, start, least(finish, t.ended_minute)::int AS end, kind, coalesce(job,split_part(t.choice,':',2)) AS job,
      basis, "ownTime", waited,
      CASE WHEN s.rn=1 THEN CASE WHEN t.endpoint='https://api.openai.com/v1/responses' THEN (t.request_body::jsonb->>'input')::jsonb#>'{observation,wellbeing}' ELSE t.request_body::jsonb#>'{input,0,content,0,data,wellbeing}' END END AS score
    FROM starts s LEFT JOIN dalecrest.decision_traces t ON t.id=s.trace_id AND s.basis='fresh'`,
  [from - 180, minute, DAY]);
  return villageWelfare(state, events, starts);
}
