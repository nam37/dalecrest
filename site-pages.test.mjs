import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { recordPath } from './public/record-links.js';
import { googleSettings, origin, robots, sitePage, sitemap } from './site-pages.mjs';

async function visit(path, file, rows = [], env = {}) {
  const template = await readFile(new URL('./public/' + file + '.html', import.meta.url), 'utf8');
  const url = new URL(path, 'https://preview.invalid');
  return sitePage({ async query() { return { rows }; } }, url, recordPath(url.pathname), template, env);
}
const data = (html, type) => JSON.parse(html.match(new RegExp('<script type="' + type.replace('+', '\\+') + '"[^>]*>([^<]+)</script>'))[1]);

test('only the hosted village can use the production Google settings', () => {
  const settings = { GA_MEASUREMENT_ID: 'G-12345ABCDE', GOOGLE_SITE_VERIFICATION: 'example_-code' };
  for (const host of [undefined, 'localhost:4173', 'preview.trinsicstudios.com', 'dalecrest.trinsicstudios.com.example.org']) {
    assert.deepEqual(googleSettings(host, settings), {});
  }
  assert.deepEqual(googleSettings('Dalecrest.TrinsicStudios.com:443', settings), settings);
  assert.deepEqual(googleSettings('dalecrest.trinsicstudios.com', settings), settings);
});

test('public metadata uses the deployment origin and enables Google integrations independently', async () => {
  const home = await visit('/?utm_source=external', 'index');
  assert.equal(home.status, 200);
  assert.ok(home.body.includes('href="' + origin + '/"'));
  assert.deepEqual(data(home.body, 'application/ld+json').name, 'Dalecrest');
  assert.match(home.body, /<title>Dalecrest .*Medieval Village Simulation/);
  assert.match(home.body, /href="\/residents"/);
  assert.match(home.body, /href="\/chronicle"/);
  assert.doesNotMatch(home.body, /analytics\.js|google-site-verification|preview\.invalid|utm_source/);
  const verify = await visit('/', 'index', [], { GOOGLE_SITE_VERIFICATION: 'public_token-123' });
  assert.match(verify.body, /name="google-site-verification" content="public_token-123"/);
  assert.doesNotMatch(verify.body, /analytics\.js/);
  const configured = await visit('/development.html', 'development', [], {
    GA_MEASUREMENT_ID: 'G-12345ABCDE', GOOGLE_SITE_VERIFICATION: 'public_token-123',
  });
  assert.equal(configured.body.match(/name="description"/g).length, 1);
  assert.match(configured.body, /data-stream="G-12345ABCDE"/);
  assert.doesNotMatch(configured.body, /google-site-verification|googletagmanager\.com/);
  const invalid = await visit('/', 'index', [], { GA_MEASUREMENT_ID: '"><bad>', GOOGLE_SITE_VERIFICATION: '"><bad>' });
  assert.doesNotMatch(invalid.body, /analytics\.js|google-site-verification|<bad>/);
});

test('each edition is readable before JavaScript, with its own address, safely serialized story and actual publication time', async () => {
  const headline = 'The mill & the bridge </script><script>bad()</script>';
  const edition = { headline, lead: [{ text: 'Two neighbours carried flour.', sources: [] }],
    briefs: [], sinceYesterday: [], sources: [], illustration: { subject: 'mill' } };
  const row = { publishedDays: [20, 19], day: 19, edition, publishedAt: new Date('2026-12-12T14:20:00Z'), state: {} };
  const { body } = await visit('/daily.html?day=19&source=external', 'daily', [row]);
  assert.ok(body.includes('href="' + origin + '/daily.html?day=19"'));
  assert.match(body, /<p>Two neighbours carried flour\.<\/p>/);
  assert.match(body, /href="\/daily.html\?day=20"/);
  assert.match(body, /<img src="\/daily-art\/mill/);
  assert.doesNotMatch(body, /<script>bad\(\)|source=external/);
  assert.equal(data(body, 'application/ld+json').datePublished, '2026-12-12T14:20:00.000Z');
  assert.equal(data(body, 'application/json').issue.edition.headline, headline);
  assert.equal((await visit('/daily.html?day=0', 'daily')).status, 400);
  assert.equal((await visit('/daily.html?day=11', 'daily', [{ publishedDays: [], state: {} }])).status, 404);
});

test('resident aliases and references lead to the correct lifetime, with useful text and real 404s', async () => {
  const row = { actors: [{ id: 'wat', name: 'Wat Green', role: 'Baker', arrived: 200, backstory: 'He grew up near the mill.' }],
    departed: [{ id: 'wat', name: 'Wat Hill', minute: 100, arrived: 0 }], minute: 300, places: [] };
  const { body } = await visit('/residents/wat?latest=1', 'record', [row]);
  assert.ok(body.includes('href="' + origin + '/residents/wat/200"'));
  assert.match(body, /<h1 id="record-title">Wat Green<\/h1>/);
  assert.match(body, /<p>He grew up near the mill\.<\/p>/);
  assert.match((await visit('/residents/wat?at=20', 'record', [row])).body, /<h1 id="record-title">Wat Hill/);
  assert.equal((await visit('/residents/unknown', 'record', [row])).status, 404);
  assert.equal((await visit('/record.html', 'record')).status, 404);
  assert.equal((await visit('/days/99', 'record')).status, 404);
  assert.equal((await visit('/promises/missing', 'requests')).status, 404);
});

test('a morning round has a readable record with distinct rolls before the browser starts', async () => {
  const row = { actors: [{ id: 'agnes', name: 'Agnes Reed' }, { id: 'mabel', name: 'Mabel Green' }],
    minute: 2080, places: [], mootEvents: [], ballotRound: { id: 'moot-1140', at: 1140, end: 2160,
      attendees: ['agnes'], quorum: 4, agenda: [{ key: 'well', title: 'a village well' }],
      ballots: [{ actorId: 'mabel', proposalKey: 'well', via: 'messenger', choice: 'oppose', trace: { traceId: 'hidden-vote-detail' } }] } };
  const { body } = await visit('/moots/moot-1140', 'record', [row]);
  assert.match(body, /Collecting ballots until noon/);
  assert.match(body, /<h2>At the hall<\/h2><p><a [^>]+>Agnes Reed<\/a><\/p>/);
  assert.match(body, /<h2>By messenger<\/h2><p><a [^>]+>Mabel Green<\/a><\/p>/);
  assert.ok(!body.includes('hidden-vote-detail'));
});

test('permanent directory, day and newspaper links are discoverable without running the app', async () => {
  const row = { living: [{ id: 'agnes', name: 'Agnes Reed' }], departed: [{ id: 'john', name: 'John Tree', minute: 100 }] };
  const directory = await visit('/residents', 'directory', [row]);
  assert.match(directory.body, /href="\/residents\/agnes"/);
  assert.match(directory.body, /href="\/residents\/john\/left-100"/);
  const issues = Array.from({ length: 31 }, (_, index) => ({ day: 31 - index, headline: 'Baking ' + index }));
  const archive = await visit('/daily/archive', 'directory', issues);
  assert.match(archive.body, /href="\/daily\/archive\?page=2"/);
  assert.match(archive.body, /href="\/daily.html\?day=31"/);
  assert.match((await visit('/chronicle', 'directory', issues)).body, /href="\/days\/31"/);
  assert.equal((await visit('/chronicle?page=2', 'directory')).status, 404);
  const batches = [[row], issues];
  const xml = await sitemap({ query: async () => ({ rows: batches.shift() }) });
  assert.ok(robots.includes('Sitemap: ' + origin + '/sitemap.xml'));
  for (const path of ['/', '/residents/agnes', '/residents/john/left-100', '/days/31', '/daily.html?day=31']) {
    assert.ok(xml.includes('<loc>' + origin + path + '</loc>'));
  }
  assert.doesNotMatch(xml, /following|admin|api\/|index\.html|#|record\.html/);
});

test('personal views, filters and search results stay out of the index', async () => {
  for (const [url, file] of [['/daily.html?q=loaf', 'daily'], ['/following.html', 'following'], ['/requests.html?resident=agnes', 'requests']]) {
    const { body } = await visit(url, file);
    assert.match(body, /name="robots" content="noindex"/);
    assert.doesNotMatch(body, /rel="canonical"/);
  }
});
