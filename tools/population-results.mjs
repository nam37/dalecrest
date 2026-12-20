// Summarise complete three-year logs from population-study.mjs. No resident IDs in the output.
// node tools/population-results.mjs .local > docs/population-results.csv
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { dateOf, formatDate } from '../engine/calendar.mjs';

const folder = process.argv[2] ?? '.local';
const files = readdirSync(folder).filter(name => /^pop-(normal|stress|reverse)-\d+-\d+\.jsonl$/.test(name));
assert.ok(files.length, 'No population logs found');
const records = [];
let studyPlan;
function upgrades(plan, rows) {
  const events = rows.flatMap(day => day.upgrades);
  const complete = events.filter(e => e.status === 'completed');
  const count = status => events.filter(e => e.status === status).length;
  return {
    proposed:count('proposed'), agreed:count('agreed'), rejected:count('rejected'), postponed:count('postponed'),
    completed:complete.length, proposers:new Set(events.filter(e=>e.status==='proposed').map(e=>e.by)).size,
    builders:new Set(complete.flatMap(e=>e.builders)).size,
    timberOnFinishedWork:complete.reduce((n,e)=>n+e.wood,0),
    ...Object.fromEntries(plan.levels.map(l=>['completed_'+l.id,complete.filter(e=>e.id===l.id).length])),
    loavesDelivered:rows.reduce((n,r)=>n+r.breadMade,0),
    noUsableOven:rows.filter(d=>d.ovens.every(c=>c<20)).length,
    noUsableMill:rows.filter(d=>d.mills.every(c=>c<20)).length,
  };
}
for (const file of files) {
  const [{ initial }, ...days] = readFileSync(join(folder, file), 'utf8').trim().split(/\r?\n/).map(JSON.parse);
  const { n, scenario, seed, children } = initial;
  if (!records.length) studyPlan = initial.plan;
  assert.deepEqual(initial.plan,studyPlan,'Keep separate settings in separate folders');
  assert.equal(file, `pop-${scenario}-${seed}-${n}.jsonl`);
  assert.equal(initial.start, '1 July 1313');
  const end = days.at(-1);
  assert.equal(initial.days, 1096);
  assert.equal(end.final, true, file);
  assert.ok(days.length === 1096 || (end.adults === 0 && days.length < 1096), file);
  const regimes = { normal: ['normal','normal','normal'], stress: ['crop','fish','both'], reverse: ['fish','crop','both'] };
  let previous = { adults: n, kids: children, births: 0, grown: 0 };
  for (const [i, day] of days.entries()) {
    const minute = (334 + i + 1) * 1440; // 334 days from 1 August 1312 to 1 July 1313
    const date = dateOf(minute - 1440);
    const season = date.year - 1313 - Number(date.month < 4);
    assert.equal(day.date, formatDate(minute));
    assert.equal(day.day, i + 1);
    assert.equal(day.regime, regimes[scenario][season] ?? 'normal');
    assert.equal(day.immigrants, 0);
    assert.equal(day.adults, n + day.grown - day.deaths - day.departures);
    day.childrenGone = previous.kids + day.births - previous.births - (day.grown - previous.grown) - day.kids;
    assert.ok(day.childrenGone >= 0 && (!day.childrenGone || day.deaths + day.departures > (previous.deaths ?? 0) + (previous.departures ?? 0)));
    assert.ok(Number.isFinite(day.ready) && day.ready >= 0 ||
      day.ready === null && day === end && !day.adults && !day.kids);
    day.atDawn = previous.adults; // Hunger is checked before life events.
    previous = day;
  }
  assert.equal(end.losses.length, end.deaths + end.departures);
  if (studyPlan) {
    const installed = new Map(), agreements = new Map(), raised = new Set();
    for (const e of days.flatMap(d=>d.upgrades)) {
      const level = studyPlan.levels.find(l=>l.id===e.id);
      assert.ok(level);
      if (e.status==='proposed') raised.add(e.key);
      if (e.status==='agreed') {
        assert.ok(raised.has(e.key));
        assert.ok(e.support>e.oppose);
        agreements.set(e.key,e.by);
      }
      if (e.status!=='completed') continue;
      const site = level.kind==='workshop' && !level.after ? 'new' : e.site;
      const key = 'upgrade:'+e.id+':'+site;
      assert.ok(agreements.has(key) && agreements.get(key)===e.by);
      agreements.delete(key);
      assert.equal(installed.get(e.site)??'',level.after);
      assert.equal(e.wood,level.wood);
      assert.equal(e.shifts,level.shifts);
      assert.ok(e.builders.length);
      installed.set(e.site,e.id);
    }
  }
  const sum = (rows, key) => rows.reduce((v,r) => v + r[key], 0);
  function record(rows, period, regime) {
    const first = rows[0], last = rows.at(-1), prior = days[first.day - 2];
    const delta = key => last[key] - (prior?.[key] ?? 0);
    const observed = rows.filter(d=>d.ready!==null);
    const lowest = observed.reduce((a,b) => a.ready <= b.ready ? a : b);
    let longest = 0, streak = 0;
    for (const row of observed) {
      streak = row.ready < 1 ? streak + 1 : 0;
      longest = Math.max(longest, streak);
    }
    records.push({ startAdults:n, scenario, seed, period, regime, days:rows.length, endDate:last.date,
      endAdults:last.adults, endChildren:last.kids, originalAdultsRemaining:last.retained,
      births:delta('births'), cameOfAge:delta('grown'), deaths:delta('deaths'), adultDepartures:delta('departures'),
      childrenGone:sum(rows,'childrenGone'),
      illnesses:delta('illness'), missedBreakfasts:sum(rows,'missed'), hungryAdultMornings:sum(rows,'hungry'),
      adultMornings:sum(rows,'atDawn'), coldHearthMornings:sum(rows,'cold'),
      meanReadyDays:(sum(observed,'ready') / observed.length).toFixed(3), minReadyDays:lowest.ready.toFixed(3),
      minDate:lowest.date, belowOneDay:observed.filter(d=>d.ready<1).length, longestBelowOneDay:longest,
      emptyDawns:rows.filter(d=>d.ready===0).length,
      emptyWithFlour:rows.filter(d=>d.ready===0 && d.flour>=2).length,
      emptyWithoutGrainOrFlourBatch:rows.filter(d=>d.ready===0 && d.flour<2 && d.grainStock<2).length,
      endFields:last.fields, turnips:delta('turnips'), grain:delta('grain'), fish:delta('fish'),
      fishingTrips:delta('trips'), game:delta('game'), hunts:delta('hunts'),
      ...(studyPlan && upgrades(studyPlan,rows)) });
  }
  record(days, 'full', scenario === 'normal' ? 'normal' : 'mixed');
  for (let w = 0; w < 3; w++) {
    const rows = days.filter(d => d.month === 12 && d.year === 1313+w || d.month <= 2 && d.year === 1314+w);
    if (!rows.length) break;
    if (rows.at(-1) !== end) assert.equal(rows.length, w === 2 ? 91 : 90);
    record(rows, 'winter'+(w+1), regimes[scenario][w]);
  }
}
records.sort((a,b)=>a.startAdults-b.startAdults || a.scenario.localeCompare(b.scenario) || a.seed-b.seed);
console.log(Object.keys(records[0]).join(','));
for (const row of records) console.log(Object.values(row).join(','));
