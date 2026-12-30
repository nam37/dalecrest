// node tools/agency-replay.mjs private-directory
// node tools/agency-replay.mjs --choices one-trial.jsonl [throughDay]
// node tools/agency-replay.mjs private-directory --fit 5500 new-aggregate.json
// Read-only replay of recorded, applied action offers. No village snapshot
// is reconstructed. An excluded forced review still needs an ordinary choice.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { villageTime } from '../engine/calendar.mjs';
import { reviewUpdate } from '../engine/request-review.mjs';
import { fitPolicy } from './fit-standin-policy.mjs';
import { offeredCategory, standinWeights } from './interest.mjs';

// Usage spans a longer period than the retained request bodies. An applied
// choice records an attempt. Only a completed conversation proves delivery.
function conversations(rows, visitors) {
  const seen = new Set();
  const counts = { applied: 0, visits: 0, aboutWalks: 0, practicalReports: 0, repeatAttempts: 0 };
  for (const { a, k, s } of rows) {
    if (s !== 'applied') continue;
    counts.applied++;
    if (k?.startsWith('social:')) {
      if (/:(?:askWalk|answerWalk|passWalk|tellWalk):/.test(k)) counts.aboutWalks++;
      else {
        counts.visits++;
        visitors?.add(a);
      }
    }
    const fact = k?.match(/^share:[^:]+:((?:work|oven|store)-[^:]+):/)?.[1];
    if (!fact) continue;
    counts.practicalReports++;
    const pair = a + ':' + fact;
    if (seen.has(pair)) counts.repeatAttempts++;
    seen.add(pair);
  }
  return counts;
}

if (process.argv[2] === '--choices') {
  const throughDay = Number(process.argv[4] ?? Number.MAX_SAFE_INTEGER);
  assert.ok(Number.isSafeInteger(throughDay) && throughDay > 0, 'Expected a positive day number');
  const log = readFileSync(process.argv[3], 'utf8').trim().split(/\r?\n/).map(line => JSON.parse(line));
  assert.equal(new Set(log.map(r => [r.variant, r.mode, r.salt].join('/'))).size, 1, 'Supply a single run');
  if (process.argv[4]) assert.ok(log.some(r => r.stage === 'time' && r.day === throughDay),
    'Choose a saved checkpoint, such as day 30 or the final day');
  const interval = log.filter(r => r.day <= throughDay);
  const rows = interval.filter(row => row.stage === 'choice');
  assert.ok(rows.length, 'The trial must use --choices and a new JSONL path');
  const visitors = new Set(), speakers = new Set();
  const results = conversations(rows.map(r => ({ a: r.id, k: r.choice, s: 'applied' })), visitors);
  const waits = { hourWait: 0, residentWait: 0, burstWait: 0, hungryWait: 0, promiseWait: 0 };
  for (const r of interval) {
    if (r.story?.shared) speakers.add(r.id);
    if (r.stage !== 'rateLimit') continue;
    assert.ok(['hour', 'resident', 'burst'].includes(r.exhausted));
    waits[r.exhausted + 'Wait']++;
    if (r.hunger >= 85) waits.hungryWait++;
    if (r.due?.length) waits.promiseWait++;
  }
  console.log(JSON.stringify({ ...results, visitors: visitors.size, storytellers: speakers.size, ...waits }));
  process.exit(0);
}

const read = file => JSON.parse(gunzipSync(readFileSync(join(process.argv[2], file + '.json.gz'))));
const usage = new Map(read('usage').map(row => [row.i, row]));
const requests = read('requests').filter(r => usage.get(r.i)?.s === 'applied')
  .sort((x, y) => usage.get(x.i).t - usage.get(y.i).t || x.i - y.i);
const history = conversations(usage.values());
// Preserve the existing 7F stand-in. A second profile changes category
// and job weights only, keeping the same chooser, clock and random seeds.
// Evaluate both on the same later menus before running either simulation.
function compareRates(split, target) {
  assert.ok(Number.isInteger(split) && split > 0 && split < requests.length);
  const rows = requests.map(({ i, obs, options }) => {
    const { t, k } = usage.get(i);
    const menu = options.map(o => o.value);
    assert.ok(menu.includes(k));
    return [null, t, k, menu, obs.needs];
  });
  const rates = fitPolicy(rows.slice(0, split), offeredCategory);
  const validation = rows.slice(split);
  assert.ok(rates.fittedFrom.lastMinute < validation[0][1], 'Split between two different village minutes');
  const counts = {};
  function group(id) {
    const kind = id.split(':')[0];
    if (['inspect', 'share', 'ask', 'retain', 'withdraw', 'release', 'defer'].includes(kind)) return 'supplies';
    if (['pastime', 'compose', 'skill', 'skillWork'].includes(kind)) return 'interests';
    if (['work', 'rest', 'food', 'social'].includes(kind)) return kind;
    return 'other';
  }
  function add(id, key, n) {
    const row = counts[group(id)] ??= { observed: 0, original: 0, recent: 0 };
    row[key] += n;
  }
  for (const [, minute, choice, ids, needs] of validation) {
    add(choice, 'observed', 1);
    for (const [key, profile] of [['original', undefined], ['recent', rates]]) {
      // Only category weights are needed here. A job cannot change its
      // category. The saved menus don't contain the hidden matter state.
      const weights = standinWeights({ needs }, { world: { minute } }, new Set(ids), profile);
      const total = weights.reduce((sum, [, , n]) => sum + n, 0);
      for (const [, offers, n] of weights) add(offers[0], key, n / total);
    }
  }
  for (const key of ['observed', 'original', 'recent']) {
    assert.ok(Math.abs(Object.values(counts).reduce((sum, row) => sum + row[key], 0) - validation.length) < 1e-6);
    for (const row of Object.values(counts)) row[key] = +(row[key] * 100 / validation.length).toFixed(2);
  }
  // Never write ids, names, raw answers or prompts.
  writeFileSync(target, JSON.stringify(rates) + '\n', { flag: 'wx' });
  return { trained: rates.fittedFrom, heldOut: validation.length, percentages: counts };
}
const report = { history, applied: requests.length, forced: 0, flour: 0, unknown: 0, matched: 0,
  changed: 0, deadlines: 0, quiet: 0, quietFlour: 0, quietWithEmptyBin: 0 };
const last = new Map();
for (const { i, obs, options } of requests) {
  const option = options.find(o => o.value.startsWith('defer:'));
  if (!option) continue;
  report.forced++;
  const { a: id, t: minute } = usage.get(i);
  const [, key, status, factId] = option.value.split(':');
  const [, item, since] = key.match(/-(\w+)-(\d+)$/) ?? [];
  if (item === 'flour') report.flour++;
  const due = Number(since) + 1440;
  const records = obs.helpRequests?.filter(r => r.reasonToReconsider?.item === item && r.status === status &&
    r.requester === obs.name && r.due === villageTime(due));
  if (records?.length !== 1) { report.unknown++; continue; }
  const { originalCount, observedReserve: count, quantityAdded: added } = records[0].reasonToReconsider;
  if (originalCount == null || (count == null && !added)) { report.unknown++; continue; }
  const prior = last.get(key);
  const material = added > 0 || count !== (prior ? prior.count : originalCount);
  const r = { status, askerId: id, due, basedOn: { count: originalCount }, update: { count, added, factId, material } };
  assert.ok(reviewUpdate({ id }, r, minute, false));
  report.matched++;
  if (reviewUpdate({ id }, r, minute, true)) {
    if (material || count !== originalCount) report.changed++;
    else report.deadlines++;
  } else {
    report.quiet++;
    if (item === 'flour') report.quietFlour++;
    if (item === 'flour' && count === 0) report.quietWithEmptyBin++;
  }
  last.set(key, r.update);
}
assert.equal(report.matched + report.unknown, report.forced);
assert.equal(report.changed + report.deadlines + report.quiet, report.matched);
if (process.argv[3] === '--fit') report.comparison = compareRates(Number(process.argv[4]), process.argv[5]);
console.log(JSON.stringify(report, null, 2));
