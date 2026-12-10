import test from 'node:test';
import assert from 'node:assert/strict';
import { residentCaption } from './public/card.js';
import { completionLine, requestHeadline } from './public/follows.js';
import { buildingChanges, highlights, lifeStories, reportSummary, storyText, subjectOf } from './public/stories.js';
import { leadResidents, recordPage } from './record-pages.mjs';

const report = (minute, flour = 112) => ({
  id: String(minute), minute, type: 'social', actorIds: ['stephen','mabel'],
  text: 'Stephen Thorne told Mabel Ash what Stephen Thorne witnessed on 20 October 1312 at 10:51. Common oven held ' + flour + ' flour.',
  story: { report: { topic: 'oven', site: 'oven', text: 'Common oven held ' + flour + ' flour.' } },
});
test('unchanged counts fold without losing sources, changed readings, requests or distinct recipients', () => {
  const newest = report(658), prior = report(653);
  const groups = highlights([newest, prior, report(650, 111), report(645), { ...report(644), requestId: 'help' },
    { ...report(643), actorIds: ['stephen','robin'] }, report(570)]);
  assert.equal(groups.length, 6);
  assert.deepEqual(groups[0].repeats, [prior]);
  assert.equal(reportSummary(newest), 'Stephen Thorne told Mabel Ash that the common oven held 112 flour.');
  assert.equal(highlights([report(1441), report(1438)]).length, 2);
  assert.match(newest.text, /witnessed on/);
});

test('a remark stays with its public subject and ambiguous or unrelated events stay separate', () => {
  const light = { minute: 597, id: '1', actorIds: ['henry'], story: { happening: 'light', thread: 5 } };
  const words = { minute: 678, id: '3', actorIds: ['henry'], story: { about: 597, subject: 'light', subjectThread: 5 } };
  const groups = highlights([words, report(653), light]);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].event, light);
  assert.deepEqual(groups[0].replies, [words]);
  assert.equal(subjectOf(words, [light, { ...light, id: '2' }]), undefined);
  assert.equal(subjectOf(words, [{ ...light, actorIds: ['agnes'] }]), undefined);
  assert.equal(subjectOf(words, [{ ...light, story: { ...light.story, thread: 9 } }]), undefined);
  const earlier = { ...words, id: '2', minute: 620 };
  assert.deepEqual(highlights([words, earlier, light])[0].replies, [earlier, words]);
  assert.equal(highlights([{ ...words, minute: 1440 }, light]).length, 2);
  assert.equal(storyText({ type: 'goal', text: '“Bake” 1 shifts were finished.' }), '“Bake” One shift was finished.');
  assert.equal(storyText({ type: 'intention', text: 'Elena, in their own words: “I will try.”' }), 'Elena: “I will try.”');
});

test('a visit can recall an earlier injury but cannot announce the gift before it is brought', () => {
  const actor = { name: 'Alice Brook', action: { kind: 'matter', matterId: 10, peerId: 'bartholomew',
    label: 'Looking in on Bartholomew Shepherd', reason: 'Chose this after eating a cooked meal.' } };
  const hurt = { id: '11', minute: 12, actorIds: ['bartholomew'], text: 'Bartholomew hurt a thumb.', story: { thread: 10, happening: 'hurt' }, people: [] };
  const visit = { ...hurt, id: '12', minute: 17, text: 'Elena looked in on Bartholomew, who hurt a thumb, and brought broth.',
    story: { thread: 10, happening: 'laidUp' } };
  const caption = residentCaption(actor, {}, [visit, hurt]);
  assert.equal(caption.line, 'Alice Brook is looking in on Bartholomew Shepherd.');
  assert.match(caption.why, /Bartholomew hurt a thumb/);
  assert.equal(residentCaption(actor, {}, [visit]).why, '');
  const [scene] = lifeStories([visit, hurt]);
  assert.equal(scene.text, 'Bartholomew hurt a thumb. Elena brought broth.');
  assert.deepEqual(scene.sources.map(s => s.id), ['11', '12']);
});

test('a saved map only links a move at the right site and completion minute', () => {
  const place = { id: 'cottage-9', kind: 'cottage', stage: 2, built: 888 };
  const move = { site: 'cottage-9', minute: 888, text: 'Bartholomew moved in.', id: '3247' };
  const records = [{ ...move, site: 'cottage-8' }, { ...move, minute: 887 }];
  assert.equal(buildingChanges([place], null, [...records, move])[0], move);
  assert.deepEqual(buildingChanges([place], null, records), [{ text: 'A new cottage was completed.' }]);
  assert.match(buildingChanges([{ ...place, stage: 1 }])[0].text, /frame/);
});

test('help summaries distinguish silence, refusal and the actual completion time', () => {
  const request = { helper: 'Maud', asker: 'Stephen', status: 'kept', completed: 461, due: '811', lastEvent: { minute: 771 } };
  assert.equal(requestHeadline(request), 'Maud kept a promise to Stephen');
  assert.match(completionLine(request), /07:41, 5 hours and 50 minutes early/);
  assert.equal(completionLine({ ...request, completed: null }), '');
  assert.match(requestHeadline({ ...request, status: 'unanswered' }), /heard nothing/);
  assert.match(requestHeadline({ ...request, status: 'declined' }), /declined/);
});

test('a profile links public details without exposing goal evidence or reading another lifetime', async () => {
  const village = { minute: 400, places: [], actors: [{ id: 'alice', name: 'Alice Brook', arrived: 200, action: { label: 'Visiting Edith Vale' } }, { id: 'edith', name: 'Edith Vale' }],
    departed: [{ id: 'alice', name: 'Alice Reed', arrived: 10, minute: 100 }], cursor: '50',
    profile: { neighbour: 'edith', goals: [{ text: 'Make peace with Edith Vale.', about: 'edith', since: 220, status: 'active', basis: 'private' }],
      keepsakes: [{ name: 'a ladle', from: 'edith', since: 221 }] } };
  const read = lifetime => recordPage({ query: async (sql, args) => {
    if (sql.includes('AS profile')) return { rows: [village] };
    assert.deepEqual(args, ['50','alice', Number(lifetime), lifetime === '10' ? 100 : null]);
    return { rows: [] };
  } }, { kind: 'residents', id: 'alice', lifetime }, new URLSearchParams());
  const live = (await read('200')).body;
  assert.equal(live.person.goal.about.path, '/residents/edith');
  assert.equal(live.person.action.neighbour.path, '/residents/edith');
  assert.equal(live.person.keepsake.from.name, 'Edith Vale');
  assert.ok(!JSON.stringify(live).includes('private'));
  assert.equal(live.activity, undefined);
  assert.equal((await read('10')).body.person.goal, undefined);
  const db = { query: async () => ({ rows: [{ ...village, sources: [{ ids: ['alice','edith'], minute: 50 }] }] }) };
  const people = await leadResidents(db, { headline: 'Alice Reed returns', lead: [{ text: 'Alice Reed visited.', sources: ['12'] }] });
  assert.deepEqual(people.map(p => p.path), ['/residents/alice/10']);
});
