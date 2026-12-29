import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = await readFile(new URL('./public/analytics.js', import.meta.url), 'utf8');

function visit(path = '/', saved, address = path) {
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
    location: new URL('https://dalecrest.trinsicstudios.com' + address + '#village/agnes'),
    localStorage: { getItem: () => saved, setItem() {} } });
  return {
    window, scripts, document, tick: ms => { now += ms; },
    click: id => elements.get('privacy-' + id).onclick(),
    fire: (name, detail) => window.dispatchEvent(new CustomEvent(name, { detail })),
    events: () => Array.from(window.dataLayer ?? []).filter(e => e[0] === 'event'),
    views: () => Array.from(window.dataLayer ?? []).filter(e =>
      (e[0] === 'config' && e[2].send_page_view) || (e[0] === 'event' && e[1] === 'page_view')
    ).map(e => e[2].page_location),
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
  assert.deepEqual(v.views(), ['https://dalecrest.trinsicstudios.com/']);
  assert.deepEqual(v.events(), []);
  assert.doesNotMatch(JSON.stringify(v.window.dataLayer), /private=1|#village|robin/);
  v.click('settings');
  v.click('decline');
  v.fire('resident-followed', 'agnes');
  assert.equal(v.events().length, 0);
  assert.equal(v.window['ga-disable-G-TEST123456'], true);
  v.click('settings');
  v.click('allow');
  assert.equal(v.scripts.length, 1);
  assert.equal(v.views().length, 2);
});

test('the tag alone counts the initial document, using the public URL even on a search', () => {
  for (const path of ['/', '/daily.html', '/daily.html?day=44', '/residents/robin']) {
    const v = visit(path, 'allow', path === '/daily.html' ? '/daily.html?q=private-search' : path);
    const config = v.window.dataLayer.find(e => e[0] === 'config')[2];
    assert.equal(config.send_page_view, true);
    assert.equal(config.page_referrer, 'https://referrer.example');
    assert.deepEqual(v.views(), ['https://dalecrest.trinsicstudios.com' + path]);
    assert.doesNotMatch(JSON.stringify(v.window.dataLayer), /private=1|private-search|#village/);
  }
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
  assert.deepEqual(v.events().map(e => e[1]), ['village_time', 'change_view', 'village_time', 'page_view']);
  assert.deepEqual(v.views(), ['https://dalecrest.trinsicstudios.com/', 'https://dalecrest.trinsicstudios.com/residents']);
});

test('profiles, resident follows and editions use public identifiers', () => {
  const v = visit('/residents/robin', 'allow');
  v.fire('resident-followed', 'robin');
  assert.deepEqual(v.events().map(e => [e[1], e[2].resident_id]), [['view_resident', 'robin'], ['follow_resident', 'robin']]);
  const paper = visit('/daily.html?day=44', 'allow');
  assert.equal(paper.events().find(e => e[1] === 'open_edition')[2].edition_day, 44);
});
