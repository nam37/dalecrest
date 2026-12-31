import test from 'node:test';
import assert from 'node:assert/strict';
import { mindBaseline } from './mind-baseline.mjs';

const DAY = 1440, first = 178, start = first * DAY;
const full = { possible: true, offered: true, purpose: 'interest' };
const stock = { possible: false, offered: false, provision: true };
function choice(day, extra = {}) {
  const at = start + day * DAY + 120;
  return { type: 'choice', who: 'maker', at, stamp: 1_000_000 + 18000 * day,
    own: full, kind: 'pastime', pastime: 'stitch', wait: 0, working: at + 5, finished: at + 49, stop: at + 49, ...extra };
}
function fixture(n = 14) {
  const until = start + n * DAY;
  const rows = [{ type: 'window', from: start, until, minute: until, agency: 'full', pilot: null,
    pace: { period: 'night', seconds: 7.5, minutes: 1 }, recorded: '2026-12-31T00:00:00Z', residents: ['maker','other'] }];
  for (let i=0; i<n; ++i) {
    rows.push({ type: 'day', day: first + i, dawns: 1, ready: 22-i, hungry: 0, missed: 0,
      cold: 0, oven: 1, unchanged: 0, hunger: { minutes: DAY, episodes: 0 } });
    rows.push(choice(i));
    rows.push({ type: 'tokens', who: 'maker', worker: 'actions', model: 'fixture', day: first + i,
      calls: 1, timed: 1, latency: .25, slowest: .25, tokens: 1800, peak: 3000, personalPeak: 1800 });
  }
  return rows;
}

test('two complete weeks split cleanly, with timed outcomes, individual costs and residents with no turns', () => {
  const rows = fixture();
  const r = mindBaseline(rows);
  assert.deepEqual(r.issues, []);
  assert.equal(r.total.first, '26 January 1313');
  assert.equal(r.total.last, '8 February 1313');
  assert.equal(r.projectedEndUTC, null);
  assert.equal(r.remainingDays, 0);
  assert.deepEqual(r.weeks.map(w => w.days), [7,7]);
  assert.equal(r.total.welfare.minReadyDaysAtDawn, 9);
  assert.equal(r.total.welfare.morale, null);
  assert.deepEqual(r.noChoices, ['other']);
  assert.equal(r.people.other.fresh, 0);
  assert.equal(r.people.maker.completed, 14);
  assert.equal(r.total.choices.activeMinutes, 14 * 45);
  assert.equal(r.total.cost.actions.peakRollingHour, 3000);
  assert.equal(r.people.maker.cost.actions.peakRollingHour, 1800);
  assert.equal(r.people.maker.cost.actions.averageSeconds, .25);
  assert.equal(r.people.maker.cost.reviews.averageSeconds, null);
});

test('the two-day control stays closed after launch and pilot turns are counted by resident', () => {
  const rows = fixture(2);
  Object.assign(rows[0], { span: 2, pilot: 'quiet:maker', minute: start + 5 * DAY });
  const control = mindBaseline(rows);
  assert.equal(control.remainingDays, 0);
  assert.equal(control.projectedEndUTC, null);
  assert.equal(control.targetEnd, '27 January 1313');
  assert.deepEqual(control.issues, []);
  rows[2].pilot = 'quiet';
  assert.deepEqual(mindBaseline(rows).pilotTurns, { maker: 1 });
  assert.deepEqual(mindBaseline(rows).issues, ['Pilot enabled']);
});

test('a partial window projects the remaining day/night intervals. Clock gaps and incomplete welfare stay visible', () => {
  const rows = fixture(2);
  const report = mindBaseline(rows);
  assert.equal(report.remainingDays, 12);
  assert.equal(report.projectedEndUTC, '2027-01-02T12:00:00.000Z');
  assert.deepEqual(report.issues, ['Fewer than 14 completed days']);
  rows[1].hunger = null;
  rows[1].missed = null;
  rows[4].hunger.minutes--;
  rows[4].ready = null;
  rows[2].stamp -= 65;
  rows[5].pilot = 'quiet';
  delete rows[5].own;
  rows[6].timed = 0;
  const changed = mindBaseline(rows);
  assert.equal(changed.projectedEndUTC, null);
  assert.equal(changed.total.welfare.prolongedHunger, null);
  assert.equal(changed.total.welfare.missedBreakfasts, null);
  assert.equal(changed.total.welfare.minReadyDaysAtDawn, null);
  assert.match(changed.issues.join(' '), /Pilot enabled.*clock.*welfare.*opportunity.*token/);
  rows.push(rows[1]);
  assert.throws(() => mindBaseline(rows), /duplicate day/);
  assert.throws(() => mindBaseline(fixture(0)), /complete village day/);
});

test('travel, interruptions, unconfirmed activity and voluntary choices outside free time are separate', () => {
  const rows = fixture(6);
  const choices = rows.filter(r => r.type === 'choice');
  choices[0].own = { ...full, possible: false, offered: false };
  choices[1].interrupted = true;
  choices[2].finished = choices[2].stop + 1;
  choices[3].working = choices[3].at;
  choices[4].own = { possible: true, offered: false };
  Object.assign(choices[5], { own: stock, kind: 'conversation', verb: 'share', topic: 'work', trip: true });
  const report = mindBaseline(rows), totals = report.total.choices;
  assert.equal(totals.possible, 4);
  assert.equal(totals.offered, 3);
  assert.equal(totals.chosenWhenOffered, 3);
  assert.equal(totals.chosen, 4);
  assert.equal(totals.interrupted, 1);
  assert.equal(totals.unconfirmed, 1);
  assert.equal(totals.completed, 2);
  assert.equal(totals.activeMinutes, 45 + 49);
  assert.equal(totals.reportTripsByTopic.work, 1);
  assert.equal(totals.reportTripMinutes, 49);
  assert.equal(totals.reportMinutes, 49);
  assert.match(report.issues.join(' '), /outcomes/);
});

test('only an expired welfare day from the same decision history is recoverable', () => {
  const current = fixture(), archive = fixture(2);
  delete current[1].hunger;
  archive[1].hunger.episodes = 2;
  archive[4].hunger.episodes = 100;
  assert.ok(mindBaseline(current).issues.includes('Incomplete welfare history'));
  const report = mindBaseline(current, archive);
  assert.deepEqual(report.hungerFromEarlierExport, [first]);
  assert.equal(report.total.welfare.prolongedHunger, 2);
  assert.equal(report.total.choices.fresh, 14);
  assert.equal(current[1].hunger, undefined);
  archive[2].stamp++;
  assert.throws(() => mindBaseline(current, archive), /different decision history/);
});

test('follow an appeal from the preceding day through review and withdrawal, without merging different requesters', () => {
  const rows = fixture(2);
  const note = (at, verb, request, extra = {}) => rows.push({ type:'exchange', id:rows.length, at:start+at,
    verb, request, actor:'maker', item:'flour', helper:'miller', amount:0, ...extra });
  note(-1450,'ask','a');
  note(-100,'decline','a');
  note(5,'ask','b',{ helper:'another' });
  note(6,'retain','b',{ evidence:'first' });
  note(7,'defer','b',{ evidence:'first' });
  note(8,'release','b',{ evidence:'second' });
  note(9,'ask','c',{ actor:'other' });
  note(10,'ask','d',{ delivered:false });
  note(11,'ask','e',{ helper:'another', amount:1 });
  note(12,'accept','e');
  note(14,'kept','e');
  note(15,'share','e',{ delivered:true, topic:'work', fact:'receipt', proof:true });
  note(16,'share',null,{ delivered:true, topic:'store', fact:'stock', age:1450 });
  note(17,'share',null,{ delivered:true, topic:'store', fact:'stock', age:1451 });
  note(18,'share',null,{ delivered:false });
  note(2*DAY,'ask','outside');
  const { requests: r, reports } = mindBaseline(rows.reverse()).total;
  assert.equal(r.asked, 3);
  assert.equal(r.repeatedReview, 1);
  assert.equal(r.repeatedWithinDay, 1);
  assert.equal(r.afterDecline, 1);
  assert.equal(r.afterRelease, 1);
  assert.equal(r.failedAttempts, 1);
  assert.equal(r.switchedHelper, 1);
  assert.equal(r.sameReading, 1);
  assert.equal(r.kept, 1);
  assert.equal(reports.duty, 1);
  assert.equal(reports.ordinary, 2);
  assert.equal(reports.missed, 1);
  assert.equal(reports.olderThanDay, 2);
  assert.equal(reports.retellings, 1);
});
