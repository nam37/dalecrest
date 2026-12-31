import test from 'node:test';
import assert from 'node:assert/strict';
import { createVillage, locationsOf, stepVillage } from './sim.mjs';
import { configureMindRebuild } from './engine/agency-mode.mjs';
import { buildSheet, currentWants, sheetContext, sheetIssues, sheetStamp } from './engine/character-sheet.mjs';
import { inspectSheet, seedNewAdults } from './character-sheets.mjs';
import { hotState } from './resident-store.mjs';
import { publicVillage, residentData } from './village-feed.mjs';
import { actionBody } from './decisions.mjs';
import { reviewRequest } from './goal-reviews.mjs';
import { outlookDay } from './engine/personal-recall.mjs';

const start = createVillage(26111, { happenings: true, interests: true, personalAgency: true });
const now = 14400 + 620;
function village() {
  const s = structuredClone(start), w = s.world, a = s.actors[0];
  w.minute = now;
  stepVillage(s, { minutes: 0, externalActions: true, allowImmigration: false });
  configureMindRebuild(w, 'quiet:' + a.id);
  a.needs = { hunger: 10, cold: 0, loneliness: 20, fatigue: 5 };
  a.goalBook = [{ id: 'g8', version: 3, kind: 'evidence', text: 'Thank Martin for his kindness.',
    since: now - 500, focus: 'social', status: 'active', about: 'martin', source: 'review' }];
  a.keepsakes = [{ from: 'martin', name: 'knitted mittens', since: now - 1440 }];
  a.interestHistory = { introductions: {}, decisions: [{ shown: ['angle','stitch'], eligible: ['angle','stitch'], minute: now - 1 }],
    sessions: [1,2,3].map(d => ({ minute: now - d * 1440, key: 'stitch' })) };
  a.evidence = [{ id: 'ev91', about: 'martin', minute: now - 40, warmth: 2, text: 'private evidence' }];
  a.pastimes = { work: { stitch: { item: 3, done: 4 } } };
  return { s, w, a };
}

test('seeding preserves the old village and an existing sheet, even when the next adult arrives', () => {
  const { s, w, a } = village();
  const before = structuredClone(s);
  seedNewAdults(s);
  const old = structuredClone(s);
  assert.ok(s.actors.every(p => p.sheet?.owner === p.id));
  seedNewAdults(s);
  assert.deepEqual(s, old);
  const stripped = structuredClone(s);
  for (const p of stripped.actors) delete p.sheet;
  assert.deepEqual(stripped, before);
  assert.equal(a.sheet.reviewed, undefined);
  assert.equal(hotState(a).sheet, undefined);
  w.minute += 100;
  w.reviewedSheetVersion = 1;
  configureMindRebuild(w, 'quiet');
  const future = { id: 'later', traits: [], home: a.home };
  w.cottages[a.home].children = [{ id: 'child-1', parents: [a.id], born: 1 }];
  s.actors.push(future);
  seedNewAdults(s);
  assert.equal(future.sheet.owner, 'later');
  assert.equal(future.sheet.asOf, w.minute);
  assert.equal(future.sheet.reviewed, true);
  assert.equal(future.sheet.facts.length, 1);
  assert.deepEqual(future.sheet.wants, []);
  assert.equal(future.sheet.impressions.voice, null);
  assert.equal(w.cottages[a.home].children[0].sheet, undefined);
  assert.deepEqual(s.actors[0].sheet, old.actors[0].sheet);
});

test('a dated gift, an aim and a half-made pair are separate. Duplicate completions cannot create extra practice', () => {
  const { a, w } = village();
  const memory = { id: 7, owner: a.id, minute: now - 100, actorIds: [a.id], source:'told', happening:'gift' };
  const archive = { memories: [memory, { ...memory, id: 8, owner: 'hugh' }, { ...memory, id: 9, minute: now + 1 }],
    statements: [1,2,3].map(id => ({ owner: a.id, id, minute: now - id, words: 9 })),
    sittings: [{ owner: a.id, key: 'stitch', minute: now - 1440, trace: '15' },
      { owner: 'other', key: 'angle', minute: now - 1 }, { owner: a.id, key: 'angle', minute: now + 100 }] };
  a.sheet = buildSheet(a, w, archive);
  const { facts, impressions: i } = a.sheet;
  assert.equal(inspectSheet(a, w).sessions, 3);
  assert.deepEqual(facts.filter(f => f.kind === 'memory').map(f => f.source), ['told']);
  assert.equal(facts.find(f => f.kind === 'gift').who, 'martin');
  assert.deepEqual(i.preferences.map(p => p.pastime), ['stitch']);
  assert.equal(i.habits[0].when, 'morning');
  assert.equal(i.opinions[0].feeling, 'warm');
  assert.equal(i.opinions[0].confidence, 'tentative');
  assert.equal(i.voice.confidence, 'moderate');
  assert.deepEqual(currentWants(a), a.goalBook);
  assert.equal(JSON.stringify(a.sheet).includes('recipient'), false);
  assert.equal(JSON.stringify(a.sheet).includes('private evidence'), false);
  assert.deepEqual(a.pastimes.work.stitch, { item: 3, done: 4 });
  assert.deepEqual(sheetIssues(a, now), []);
  a.goalBook[0].version++;
  assert.deepEqual(currentWants(a), []);
});

test('only reviewed, valid sheets can contribute to a funded outlook or goal review for that resident', () => {
  const { s, w, a } = village(), b = s.actors[1];
  seedNewAdults(s);
  const names = locationsOf(s.map, s.actors);
  const menu = new Map([['stitch', { kind:'pastime', label:'Sew', target:a.home, pastime:'stitch' }]]);
  const action = p => JSON.parse(actionBody(p, w, menu, names, 'clear')).input[0].content[0].data;
  const review = p => JSON.parse(JSON.parse(reviewRequest(p, s, names).body).messages[0].content);
  const original = action(a);
  assert.equal(original.personalCues, undefined);
  assert.equal(review(a).personalCues, undefined);
  a.sheet.reviewed = b.sheet.reviewed = true;
  a.sheet.reviewRevision = 1;
  assert.ok(sheetStamp(a, w));
  assert.equal(sheetContext(b, w), undefined);
  assert.equal(review(b).personalCues, undefined);
  assert.equal(action(a).personalCues.interest, 'stitch');
  assert.equal(review(a).personalCues.ownAim, a.goalBook[0].text);
  assert.ok(Buffer.byteLength(JSON.stringify(action(a).personalCues)) < 550);
  (a.agency ??= {}).outlookDay = outlookDay(w.minute);
  assert.equal(action(a).personalCues, undefined, 'only one outlook per day');
  assert.equal(publicVillage(s).actors[0].sheet, undefined);
  assert.equal(residentData(a).sheet, undefined);
  configureMindRebuild(w,'0');
  assert.equal(review(a).personalCues, undefined);
  assert.equal(a.sheet.reviewed, true);
  configureMindRebuild(w,'quiet');
  a.sheet.impressions.preferences[0].basis.push('someone-else:999');
  assert.equal(sheetContext(a, w), undefined);
  assert.ok(sheetIssues(a, now).includes('unsupported impression'));
});

test('a reused resident ID cannot import another lifetime or an unowned entry', () => {
  const { a, w } = village();
  a.arrived = now - 10;
  a.interestHistory.sessions = [];
  a.sheet = buildSheet(a, w, { sittings: [
    { owner: a.id, key: 'stitch', minute: now - 100 },
    { key: 'angle', minute: now - 4 },
    { owner: a.id, key: 'whittle', minute: now - 3 }
  ] });
  assert.deepEqual(a.sheet.facts.filter(f => f.kind === 'sitting').map(f=>f.pastime), ['whittle']);
  a.sheet.impressions.voice.cues = ['An unsupported claim'];
  assert.ok(sheetIssues(a, now).includes('unsupported voice cue'));
});

test('a failed aim and a shaky opinion stay distinct from facts. An unchosen menu creates no preference', () => {
  const { a, w } = village();
  a.interestHistory.sessions = [];
  a.goalHistory = [{ id:'g0', version:1, focus:'rest', settled: now-1, status:'missed' }];
  a.evidence[0].warmth = -5;
  a.sheet = buildSheet(a, w);
  assert.deepEqual(a.sheet.impressions.preferences, []);
  assert.equal(a.sheet.impressions.concerns.length, 2);
  assert.equal(a.sheet.impressions.opinions[0].feeling, 'wary');
  assert.equal(a.sheet.facts.some(f => f.feeling), false);
  const saved = structuredClone(a.sheet);
  configureMindRebuild(w, '0');
  seedNewAdults({ actors:[a], world:w });
  assert.deepEqual(a.sheet, saved);
});
