// Read a private export from mind-baseline.sql. No model calls or simulation ticks.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { formatDate } from '../engine/calendar.mjs';
import { clockPace } from '../engine/clock.mjs';

const DAY = 1440, WEEK = 7 * DAY;
const pilotClock = { VILLAGE_CLOCK_MODE: 'day-night' };
const elapsed = [0];
for (let i = 0; i < DAY; i++) elapsed.push(elapsed[i] + clockPace(i, pilotClock).seconds);
const expected = minute => Math.floor(minute / DAY) * elapsed[DAY] + elapsed[minute % DAY];
const count = (rows, match) => rows.filter(match).length;
const sum = (rows, key) => rows.every(r => Number.isFinite(r[key])) ? rows.reduce((n, row) => n + row[key], 0) : null;
const maximum = (rows, key) => rows.length && rows.every(r => Number.isFinite(r[key])) ? Math.max(...rows.map(r => r[key])) : null;
const average = (rows, key) => {
  const known = rows.filter(r => Number.isFinite(r[key]));
  return known.length ? +(sum(known, key) / known.length).toFixed(2) : null;
};
const tally = (rows, key) => {
  const totals = new Map();
  for (const row of rows) totals.set(key(row), (totals.get(key(row)) ?? 0) + 1);
  return Object.fromEntries([...totals].sort());
};

// Compare elapsed wall time with the day/night intervals between recorded
// starts. A gap signals a possible clock change or downtime, not its cause.
function clockCheck(rows) {
  const offsets = rows.filter(r => Number.isFinite(r.stamp)).map(r => r.stamp - expected(r.at));
  return offsets.length > 1 ? +(Math.max(...offsets) - Math.min(...offsets)).toFixed(1) : null;
}

function opportunities(rows) {
  const measured = rows.filter(r => typeof r.own?.possible === 'boolean' && typeof r.own.offered === 'boolean');
  const offered = measured.filter(r => r.own.offered);
  const personal = r => ['interest', 'follow'].includes(r.own?.purpose);
  const chosen = measured.filter(personal);
  const finished = chosen.filter(r => r.finished != null && r.finished >= r.at && r.finished <= r.stop && !r.interrupted);
  const timed = finished.filter(r => r.working != null && r.working >= r.at && r.working <= r.finished);
  const reports = rows.filter(r => r.verb === 'share');
  const trips = reports.filter(r => r.trip === true);
  const minutes = visits => visits.every(r => Number.isFinite(r.stop) && r.stop >= r.at) ?
    visits.reduce((total, r) => total + r.stop - r.at, 0) : null;
  // An arrival spends its first working minute on that tick. On-site work
  // starts on the next tick. No travel or interrupted time earns credit here.
  const active = timed.reduce((n, r) => n + r.finished - Math.max(r.at, r.working - 1), 0);
  return {
    fresh: rows.length, measured: measured.length, possible: count(measured, r => r.own.possible),
    offered: offered.length, chosenWhenOffered: count(offered, personal), chosen: chosen.length,
    completed: finished.length, interrupted: count(chosen, r => r.interrupted),
    unconfirmed: count(chosen, r => !r.interrupted) - finished.length,
    timed: timed.length, activeMinutes: active, waitMinutes: sum(rows, 'wait'), longestWait: maximum(rows, 'wait'),
    provision: count(measured, r => r.own.provision), reports: reports.length, reportMinutes: minutes(reports),
    reportTrips: trips.length, reportTripMinutes: minutes(trips), reportTripsByTopic: tally(trips, r => r.topic ?? 'other'),
    recallSwaps: count(rows, r => r.recall), daysWithChoices: new Set(measured.map(r => Math.floor(r.at / DAY))).size,
    whenOffered: tally(offered, r => personal(r) ? 'interest' : r.kind === 'conversation' ? r.verb : r.kind),
    activities: tally(finished, r => r.pastime ?? r.kind),
  };
}

// Keep the requester and the item fixed across helpers and successive
// request IDs. A second person asking a busy miller is a separate need.
function appeals(events, from, until) {
  const latest = new Map(), states = new Map(), reviews = new Map();
  const result = { asked: 0, failedAttempts: 0, retained: 0, deferred: 0, released: 0,
    repeatedReview: 0, repeatedWithinDay: 0, sameReading: 0, afterRelease: 0, afterDecline: 0,
    switchedHelper: 0, accepted: 0, declined: 0, kept: 0, unanswered: 0, broken: 0, items: {}, repeats: [] };
  for (const r of events) {
    if (r.at >= until || r.at < from - 2 * DAY) continue;
    const inside = r.at >= from;
    if (r.delivered === false) {
      if (inside && r.verb === 'ask') result.failedAttempts++;
      continue;
    }
    if (!r.request) continue;
    if (['retain','defer','release','withdraw'].includes(r.verb)) {
      if (inside) {
        if (r.verb === 'retain') result.retained++;
        else if (r.verb === 'defer') result.deferred++;
        else result.released++;
        if (r.evidence && r.evidence === reviews.get(r.request)) result.repeatedReview++;
      }
      reviews.set(r.request, r.evidence);
    }
    if (r.verb === 'ask') {
      const key = r.actor + ':' + r.item, last = latest.get(key);
      if (inside) {
        result.asked++;
        result.items[r.item] = (result.items[r.item] ?? 0) + 1;
        const prior = last && states.get(last.request);
        const settled = ['release','withdraw','decline'].includes(prior?.verb);
        if (last && last.request !== r.request && (r.at - last.at < DAY || (settled && r.at - prior.at < DAY))) {
          if (r.at - last.at < DAY) result.repeatedWithinDay++;
          if (last.amount != null && r.amount === last.amount) result.sameReading++;
          if (['release','withdraw'].includes(prior?.verb)) result.afterRelease++;
          if (prior?.verb === 'decline') result.afterDecline++;
          if (last.helper !== r.helper) result.switchedHelper++;
          result.repeats.push({ who: r.actor, item: r.item, from: last.at, to: r.at,
            helpers: [last.helper, r.helper], counts: [last.amount, r.amount], prior: prior?.verb, priorAt: prior?.at });
        }
      }
      latest.set(key, r);
    }
    if (inside) {
      if (r.verb === 'accept') result.accepted++;
      if (r.verb === 'decline') result.declined++;
      if (['kept','broken','unanswered'].includes(r.verb)) result[r.verb]++;
    }
    if (r.verb !== 'share') states.set(r.request, r);
  }
  return result;
}

function reports(rows) {
  const visits = rows.filter(r => r.verb === 'share');
  const heard = visits.filter(r => r.delivered === true);
  const ordinary = heard.filter(r => ['work','store','oven'].includes(r.topic) && !r.proof);
  return { attempted: visits.length, delivered: heard.length, missed: count(visits, r => r.delivered === false),
    topics: tally(heard, r => r.topic ?? 'other'), duty: count(heard, r => r.proof),
    ordinary: ordinary.length, olderThanDay: count(ordinary, r => r.age > DAY),
    retellings: ordinary.length - new Set(ordinary.map(r => r.fact)).size };
}

function spending(rows, personal = false) {
  return Object.fromEntries(['actions','reviews'].map(worker => {
    const costs = rows.filter(r => r.worker === worker);
    const timed = costs.filter(r => r.timed > 0), responses = sum(timed, 'timed');
    return [worker, { models: [...new Set(costs.map(r => r.model))].sort(), calls: sum(costs, 'calls'),
      tokens: sum(costs, 'tokens'), peakRollingHour: maximum(costs, personal ? 'personalPeak' : 'peak'),
      responses, averageSeconds: responses ? +(sum(timed, 'latency') / responses).toFixed(3) : null,
      slowestSeconds: maximum(timed, 'slowest') }];
  }));
}

// Only the two-hour hunger watch rolls out of the save. A prior private
// export can fill expired days if every recorded decision still matches.
// Never splice two sets of amounts, requests, witnesses or token charges.
function archivedHunger(days, choices, from, until, earlier) {
  if (!earlier.length) return [];
  const windows = earlier.filter(r => r.type === 'window'), [prior] = windows;
  if (windows.length !== 1 || prior.from !== from || prior.until > until || prior.until <= from)
    throw new Error('Earlier export covers a different window.');
  const signatures = rows => rows.filter(r => r.type === 'choice' && r.at < prior.until)
    .map(r => JSON.stringify([r.at, r.stamp, r.who, r.kind, r.verb, r.pilot])).sort();
  const before = signatures(earlier), after = signatures(choices);
  if (!before.length || before.length !== after.length || before.some((s, i) => s !== after[i]))
    throw new Error('Earlier export has a different decision history.');
  const copied = [];
  for (const day of days) {
    if (day.day * DAY >= prior.until || day.hunger != null) continue;
    const old = earlier.filter(r => r.type === 'day' && r.day === day.day);
    if (old.length !== 1 || old[0].hunger?.minutes !== DAY) continue;
    day.hunger = old[0].hunger;
    copied.push(day.day);
  }
  return copied;
}

export function mindBaseline(rows, earlier = []) {
  const select = type => rows.filter(r => r.type === type);
  const [window] = select('window');
  if (!window || select('window').length !== 1) throw new Error('Expected one baseline window.');
  const { from, until, minute, pace, span = 14 } = window;
  if (!Number.isSafeInteger(span) || span < 1 || span > 14 || until - from > span * DAY)
    throw new Error('Select a window of one to fourteen days.');
  if (!Number.isSafeInteger(from) || from < 0 || from % DAY || !Number.isSafeInteger(until) || !Number.isSafeInteger(minute) ||
      until <= from || until % DAY || until > minute || until - from > 2 * WEEK)
    throw new Error('Select a start day with at least one complete village day.');
  const days = select('day').map(d => ({ ...d })).sort((a,b) => a.day - b.day);
  if (days.length !== (until - from) / DAY || days.some((d,i) => d.day !== from / DAY + i))
    throw new Error('Missing or duplicate day in baseline.');
  const choices = select('choice'), exchanges = select('exchange').sort((a,b) => a.at - b.at || a.id - b.id);
  const tokens = select('tokens');
  if (choices.some(r => !Number.isSafeInteger(r.at) || r.at < from || r.at >= until || !r.who) ||
      tokens.some(r => !Number.isSafeInteger(r.day) || r.day * DAY < from || r.day * DAY >= until || !r.who) ||
      exchanges.some(r => r.delivered != null && typeof r.delivered !== 'boolean'))
    throw new Error('Unexpected baseline row. Use the matching read-only query.');
  const hungerFromEarlierExport = archivedHunger(days, choices, from, until, earlier);
  const period = (start, stop) => {
    const inPeriod = minute => minute >= start && minute < stop;
    const sample = choices.filter(r => inPeriod(r.at));
    const dates = days.filter(d => inPeriod(d.day * DAY));
    const observed = dates.filter(d => d.dawns === 1 && [d.ready, d.hungry, d.missed, d.cold].every(Number.isFinite));
    const watch = dates.filter(d => d.hunger?.minutes === DAY && Number.isSafeInteger(d.hunger.episodes));
    return {
      first: formatDate(start), last: formatDate(stop - 1), days: dates.length,
      residentsWithChoices: new Set(sample.map(r => r.who)).size,
      paceSpreadSeconds: clockCheck(sample), choices: opportunities(sample),
      requests: appeals(exchanges, start, stop), reports: reports(exchanges.filter(e => inPeriod(e.at))),
      cost: spending(tokens.filter(r => inPeriod(r.day * DAY))),
      welfare: { dawns: observed.length,
        minReadyDaysAtDawn: observed.length ? +Math.min(...observed.map(d => d.ready)).toFixed(2) : null,
        hungryAdultMornings: observed.length ? sum(observed, 'hungry') : null,
        missedBreakfasts: observed.length ? sum(observed, 'missed') : null,
        coldHomes: observed.length ? sum(observed, 'cold') : null,
        hungerDaysMonitored: watch.length,
        prolongedHunger: watch.length ? watch.reduce((n, d) => n + d.hunger.episodes, 0) : null,
        morale: average(sample,'morale'), stamina: average(sample,'stamina'),
        ovenInspections: sum(dates, 'oven'), unchangedCounts: sum(dates, 'unchanged') }
    };
  };
  const total = period(from, until);
  const expectedPace = clockPace(minute, pilotClock);
  const issues = [];
  if (total.days < span) issues.push('Fewer than ' + span + ' completed days');
  // The setting now may differ from the one at the time of these decisions.
  const pilotTurns = choices.filter(r => r.pilot);
  if (pilotTurns.length || (total.days < span && window.pilot)) issues.push('Pilot enabled');
  if (window.agency !== 'full') issues.push('Check Personal Agency setting');
  const steady = pace?.period === expectedPace.period && pace?.seconds === expectedPace.seconds && pace?.minutes === 1 &&
    choices.every(c => Number.isFinite(c.stamp)) && total.paceSpreadSeconds != null && total.paceSpreadSeconds <= 60;
  if (!steady) issues.push('Check clock pace or downtime');
  if (total.welfare.dawns !== total.days || total.welfare.hungerDaysMonitored !== total.days)
    issues.push('Incomplete welfare history');
  if (total.choices.measured !== total.choices.fresh || total.choices.daysWithChoices !== total.days)
    issues.push('Incomplete opportunity history');
  if (total.choices.timed !== total.choices.completed || total.choices.unconfirmed ||
      choices.some(r => r.verb === 'share' && typeof r.trip !== 'boolean')) issues.push('Check action timing or missing outcomes');
  if (total.cost.actions.calls < total.choices.fresh || total.choices.waitMinutes == null ||
      Object.values(total.cost).some(r => r.tokens == null || r.responses !== r.calls))
    issues.push('Check token charges and response coverage');
  const recorded = Date.parse(window.recorded), target = from + span * DAY;
  const residents = new Set([...window.residents, ...choices.map(c => c.who)]);
  const people = Object.fromEntries([...residents].sort().map(id => [id,
    { ...opportunities(choices.filter(c => c.who === id)), cost: spending(tokens.filter(t => t.who === id), true) }]));
  return { recorded: window.recorded, from, until, targetEnd: formatDate(target - 1),
    pilotTurns: tally(pilotTurns, r => r.who),
    projectedEndUTC: steady && target > minute && Number.isFinite(recorded)
      ? new Date(recorded + (expected(target) - expected(minute)) * 1000).toISOString() : null,
    remainingDays: span - total.days, hungerFromEarlierExport, issues, total,
    weeks: [from, from + WEEK].filter(start => start < until).map(start => period(start, Math.min(start + WEEK, until))),
    noChoices: [...residents].filter(id => !people[id].fresh),
    noOpportunities: [...residents].filter(id => !people[id].offered), people };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = file => readFileSync(file, 'utf8').trim().split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
  console.log(JSON.stringify(mindBaseline(read(process.argv[2] ?? 0), process.argv[3] ? read(process.argv[3]) : []), null, 2));
}
