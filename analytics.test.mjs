import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = await readFile(new URL('./public/analytics.js', import.meta.url), 'utf8');

function visit(path = '/', saved) {
  const stream = 'G-TEST123456', elements = new Map(), scripts = [];
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), {
    title: 'Dalecrest', cookie: '', hidden: false, referrer: 'https://referrer.example/story?private=1',
    getElementById(id) { return elements.get(id); },
    createElement() { return {}; },
    head: { append(tag) { scripts.push(tag.src); } },
  });
  elements.set('visitor-privacy', { dataset: { stream, path } });
  for (const id of ['allow', 'decline', 'choice', 'settings']) elements.set('privacy-' + id, { focus() {} });
  if (path.startsWith('/daily.html')) elements.set('edition-date', { getAttribute: () => '/daily.html?day=44' });
  let now = 0;
  runInNewContext(source, { URL, Event, document, window, performance: { now: () => now },
    location: new URL('https://dalecrest.trinsicstudios.com' + path + '#village/agnes'),
    localStorage: { getItem: () => saved, setItem() {} } });
  return {
    window, scripts, document, tick: ms => { now += ms; },
    click: id => elements.get('privacy-' + id).onclick(),
    fire: (name, detail) => window.dispatchEvent(new CustomEvent(name, { detail })),
    events: () => Array.from(window.dataLayer ?? []).filter(e => e[0] === 'event'),
  };
}

test('declining statistics never loads Google and withdrawing consent stops events', () => {
  const v = visit();
  v.click('decline');
  v.fire('resident-selected', 'robin');
  assert.equal(v.window.dataLayer, undefined);
  assert.equal(v.scripts.length, 0);
  v.click('settings');
  v.click('allow');
  assert.equal(v.scripts.length, 1);
  assert.deepEqual(v.events().map(e => e[1]), ['page_view']);
  assert.equal(v.window.dataLayer.find(e => e[0] === 'config')[2].send_page_view, false);
  assert.doesNotMatch(JSON.stringify(v.window.dataLayer), /private=1|#village|robin/);
  v.click('settings');
  v.click('decline');
  v.fire('resident-followed', 'agnes');
  assert.equal(v.events().length, 1);
  assert.equal(v.window['ga-disable-G-TEST123456'], true);
});

test('live views count one page per section and measure only visible unpaused time', () => {
  const v = visit('/', 'allow');
  const view = (mode, route = 'village', frozen = false) =>
    v.fire('village-view', { route, mode, watching: false, frozen });
  v.tick(3000);
  view('walk');
  v.tick(2000);
  view('walk', 'village', true);
  v.tick(12000);
  view('walk');
  v.document.hidden = true;
  v.document.dispatchEvent(new Event('visibilitychange'));
  v.tick(9000);
  view('walk', 'residents');
  view('walk', 'residents');
  assert.deepEqual(v.events().filter(e => e[1] === 'village_time').map(e => [e[2].view_mode, e[2].seconds]), [['map', 3], ['walk', 2]]);
  assert.deepEqual(v.events().map(e => e[1]), ['page_view', 'village_time', 'change_view', 'village_time', 'page_view']);
});

test('profiles, resident follows and editions use public identifiers', () => {
  const v = visit('/residents/robin', 'allow');
  v.fire('resident-followed', 'robin');
  assert.deepEqual(v.events().slice(1).map(e => [e[1], e[2].resident_id]), [['view_resident', 'robin'], ['follow_resident', 'robin']]);
  const paper = visit('/daily.html?day=44', 'allow');
  assert.equal(paper.events().find(e => e[1] === 'open_edition')[2].edition_day, 44);
});
