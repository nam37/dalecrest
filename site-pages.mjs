import { formatDate, formatTime, villageTime } from './engine/calendar.mjs';
import { dailyIllustrationImage } from './engine/daily-illustrations.mjs';
import { dailyArchive } from './daily.mjs';
import { leadResidents, recordPage } from './record-pages.mjs';
import { requestArchive } from './request-archive.mjs';
import { requestHeadline, promiseTitle } from './public/follows.js';
import { dayLink, promiseLink, residentLink } from './public/record-links.js';
import { eventLink, storyText } from './public/stories.js';

// Only a configured public origin can supply absolute URLs, never an incoming Host header.
export const origin = 'https://dalecrest.trinsicstudios.com';
const publicHost = new URL(origin).hostname;

// A staging copy of the production stack must not send traffic to the village's stream
// or serve a Google ownership token on an unrelated domain.
export function googleSettings(host, env = process.env) {
  return host?.toLowerCase().replace(/:443$/, '') === publicHost
    ? { GA_MEASUREMENT_ID: env.GA_MEASUREMENT_ID, GOOGLE_SITE_VERIFICATION: env.GOOGLE_SITE_VERIFICATION }
    : {};
}
const home = 'Dalecrest | A Medieval Village Simulation Powered by AI';
const intro = 'Watch villagers make friends, build cottages and prepare for winter. Follow a resident or read the Dalecrest Daily to see what happened while you were away.';
const pages = {
  '/': [home, intro],
  '/privacy.html': ['Privacy policy | Dalecrest', 'Learn how Dalecrest counts page loads, uses Google Analytics and remembers your choices. Change your analytics preferences here.'],
  '/atlas.html': ['Village Sandbox | Dalecrest', 'Found a medieval village from a seed and run it forward in your browser. Explore how different settlements grow.'],
  '/growth.html': ['Village Growth | Dalecrest', 'Explore how Dalecrest has grown since its founding. See new cottages, fields and roads appear on the village map.'],
  '/development.html': ['Development Updates | Dalecrest', 'Dated release notes for the Dalecrest village simulation and observatory.'],
  '/following.html': ['Following | Dalecrest', 'Catch up on the residents, households and promises you follow in this browser.'],
};
const lists = {
  '/residents': ['Village residents', 'Meet the people who live in Dalecrest and look back at those who have left.'],
  '/chronicle': ['Village chronicle', 'Read the events of each village day, from Lammas 1312 onwards.'],
  '/daily/archive': ['Dalecrest Daily archive', 'Browse past editions of the village newspaper, written by Robin Marsh.'],
};
export const isDirectory = path => Object.hasOwn(lists, path);
const esc = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const json = value => JSON.stringify(value).replaceAll('<', '\\u003c');
const link = (text, path) => '<a href="' + esc(path) + '">' + esc(text) + '</a>';
const personLink = p => p.path ? link(p.name, p.path) : esc(p.name);
const people = rows => rows.map(personLink).join(' · ');
const dayDate = day => formatDate((day - 1) * 1440, 'long');
const issuePath = day => '/daily.html?day=' + day;
const paragraphs = rows => rows.map(row => '<p>' + esc(row.text) + '</p>').join('');
const paragraph = text => text ? '<p>' + esc(text) + '</p>' : '';
function summary(text) {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > 165 ? clean.slice(0, 162).replace(/\s+\S*$/, '') + '…' : clean;
}

function head({ path, title, description, noindex, schema }, env) {
  const tags = ['<title>' + esc(title) + '</title>', '<meta name="description" content="' + esc(summary(description)) + '">'];
  if (noindex) tags.push('<meta name="robots" content="noindex">');
  else tags.push('<link rel="canonical" href="' + esc(origin + path) + '">');
  const verification = env.GOOGLE_SITE_VERIFICATION;
  if (path === '/' && /^[a-zA-Z0-9_-]{8,256}$/.test(verification || '')) {
    tags.push('<meta name="google-site-verification" content="' + verification + '">');
  }
  if (schema && !noindex) tags.push('<script type="application/ld+json">' + json({ '@context': 'https://schema.org', ...schema }) + '</script>');
  return tags.join('\n  ');
}

function analytics(env, path) {
  const id = env.GA_MEASUREMENT_ID;
  const policy = '<a href="/privacy.html">Privacy policy</a>';
  if (!/^G-[A-Z0-9]{6,20}$/.test(id || '')) return '<div id="visitor-privacy">' + policy + '</div>';
  const mode = ['gpc', 'us'].includes(env.privacyMode) ? env.privacyMode : 'ask';
  return `<aside id="visitor-privacy" aria-label="Privacy" data-privacy="${mode}" data-stream="${id}" data-path="${esc(path)}">
    ${policy}
    <button type="button" id="privacy-settings" aria-controls="privacy-choice" hidden>Privacy choices</button>
    <div id="privacy-choice" role="region" aria-label="Google Analytics preferences" hidden>
      <img src="/crest.svg" width="32" height="36" alt="">
      <p><span id="privacy-copy"></span> ${path === '/privacy.html' ? '' : policy}</p>
      <div class="privacy-actions">
        <button type="button" id="privacy-allow">Allow analytics</button>
        <button type="button" id="privacy-decline">No thanks</button>
        <button type="button" id="privacy-close">Close</button>
      </div>
    </div></aside><script type="module" src="/analytics.js"></script>`;
}

// Substitute only template markers. Village text must never be interpreted as a template.
function render(template, page, env) {
  const slots = { ...page.slots };
  const seed = page.seed ? '<script type="application/json" id="initial-page">' + json(page.seed) + '</script>' : '';
  const markup = template.replace(/<meta name="description"[^>]*>/, '')
    .replace(/<title>[^<]*<\/title>|<!-- page:([a-z-]+) -->|<\/body>/g, (match, key) => {
      if (key) return slots[key] ?? '';
      if (match === '</body>') return seed + analytics(env, page.path) + '</body>';
      return head(page, env);
    });
  return { status: 200, body: markup };
}

function errorPage(status, message) {
  const title = status === 404 ? 'Record not found' : 'Invalid address';
  return { status, body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${title} | Dalecrest</title><meta name="robots" content="noindex"><link rel="stylesheet" href="/style.css"></head>
    <body><main class="request-archive"><h1>${title}</h1><p>${esc(message)}</p>
    <p><a href="/">Return to Dalecrest</a> · <a href="/chronicle">Browse the chronicle</a></p></main></body></html>` };
}

const dailyTitle = 'Dalecrest Daily | News from the Village';
const dailyText = 'Read the latest news from Dalecrest, a living medieval simulation. Robin Marsh reports on village life, promises and the decisions of the moot.';
async function newspaper(db, params) {
  const path = '/daily.html';
  if (params.has('q')) return { path, title: 'Search the Dalecrest Daily', description: dailyText, noindex: true };
  const day = params.get('day');
  const { status, body } = await dailyArchive(db, day);
  if (status !== 200) return errorPage(status, body.error);
  const { issue } = body;
  const base = { path, title: dailyTitle, description: dailyText, seed: body };
  if (!issue) return { ...base, noindex: true, slots: { press: 'The first edition has yet to go to press.' } };
  const { edition, older, newer, publishedAt } = issue;
  const address = issuePath(issue.day);
  const date = formatDate(issue.day * 1440, 'long');
  const dayPath = '/days/' + issue.day;
  const art = dailyIllustrationImage(issue.day, edition.illustration);
  issue.people = await leadResidents(db, edition);
  const introLinks = [older && link('← Previous edition', issuePath(older)), link('All editions', '/daily/archive'),
    newer && link('Next edition →', issuePath(newer))].filter(Boolean).join(' · ');
  const slots = { press: '', newspaper: `<article id="printed-issue"><p class="edition-links">${introLinks}</p>
    <div class="paper-columns"><section class="paper-lead"><p>${link(date, address)} · ${link('Village record', dayPath)}</p>
    <h2>${esc(edition.headline)}</h2>
    ${art ? '<figure class="paper-illustration"><img src="' + esc(art.src) + '" width="1200" height="600" alt="' + esc(art.alt) + '"></figure>' : ''}
    ${paragraphs(edition.lead)}<p>${people(issue.people)}</p></section>
    <aside class="paper-side"><h2>Village briefs</h2>${paragraphs(edition.briefs)}
    <h2>Since yesterday</h2>${paragraphs(edition.sinceYesterday)}</aside></div></article>` };
  if (day === null) {
    const earlier = issue.publishedDays.slice(1, 5);
    if (earlier.length) slots.recent = '<section class="recent-issues"><h2>Earlier editions</h2><p>' +
      earlier.map(day => link(formatDate(day * 1440), issuePath(day))).join(' · ') + '</p></section>';
    return { ...base, slots };
  }
  const description = summary(edition.lead[0]?.text || edition.headline);
  return { ...base, path: address, title: edition.headline + ' | Dalecrest Daily', description, slots,
    schema: { '@type': 'Article', headline: edition.headline, description, mainEntityOfPage: origin + address,
      author: { '@type': 'Person', name: 'Robin Marsh', url: origin + '/residents/robin' },
      ...(art && { image: origin + art.src }), ...(publishedAt && { datePublished: new Date(publishedAt).toISOString() }) } };
}

function recordContent(data) {
  const { person, household, recent, journal, day, at } = data;
  const stories = (recent ?? []).map(item => paragraph(item.text) +
    '<p class="record-people">' + item.sources.map(s => link(villageTime(s.minute), eventLink(s))).join(' · ') +
    ' ' + people(item.people) + '</p>').join('');
  if (person) {
    const name = person.name;
    const role = person.role || 'Resident';
    const life = person.left == null ? 'Lives in Dalecrest' : 'Former resident of Dalecrest';
    const detail = person.backstory || recent?.[0]?.text || person.goal?.text || life;
    let content = '<h2>Life in Dalecrest</h2>' + paragraph(person.backstory) +
      (household ? '<p>Home · ' + link(household.name, household.path) + '</p>' : '') +
      (person.arrived ? paragraph('Joined the village on ' + formatDate(person.arrived)) : '') +
      (person.left != null ? paragraph((person.how === 'died' ? 'Died on ' : 'Left on ') + formatDate(person.left)) : '') +
      paragraph(person.goal?.text) + stories;
    if (person.interests?.length) content += '<h2>Interests &amp; habits</h2>' +
      person.interests.map(i => paragraph(i.name + ' · ' + i.detail)).join('');
    if (person.commitments?.history.length) content += '<h2>Commitments</h2>' +
      person.commitments.history.map(i => paragraph(villageTime(i.minute) + ' · ' + i.text)).join('');
    if (journal) content += '<h2 id="journal">Robin’s Journal</h2>' +
      journal.days.map(entry => '<h3>' + link(formatDate(entry.minute), dayLink(entry.minute)) + '</h3>' + paragraphs(entry.lines)).join('');
    return { name, kind: 'Resident', summary: role, title: name + ' | ' + role + ' of Dalecrest',
      description: name + ' · ' + role + '. ' + detail, content };
  }
  if (household) {
    const name = household.name;
    const members = data.residents.map(p => p.name).concat(data.children.map(p => p.name));
    const summary = members.length ? 'Home to ' + members.join(', ') : 'Village household';
    return { name, kind: 'Household', summary, description: name + ' in Dalecrest. ' + summary + '.',
      content: '<h2>Who lives here</h2><p>' + people(data.residents) + '</p>' +
        data.children.map(p => paragraph(p.name)).join('') + stories };
  }
  if (day) {
    const name = dayDate(day);
    const heading = 'Day ' + day + ' in Dalecrest';
    const neighbours = [day > 1 && link('← Previous day', '/days/' + (day - 1)),
      data.edition && link('Read the Dalecrest Daily', issuePath(day)),
      day < data.current && link('Next day →', '/days/' + (day + 1))].filter(Boolean);
    const events = data.events.map(e => `<article id="event-${esc(e.id)}" class="request-entry">
      <time class="journal-time">${formatTime(e.minute)}</time>${paragraph(storyText(e))}${paragraph(e.account)}
      <p class="record-people">${[people(e.people), e.mootId && link('Read the moot', '/moots/' + e.mootId),
        e.requestId && link('Read the promise', promiseLink(e.requestId))].filter(Boolean).join(' · ')}</p></article>`).join('');
    return { name, kind: 'Village day', summary: heading, title: name + ' | Dalecrest Chronicle',
      description: heading + '. ' + (data.events[0]?.text || 'A quiet day in the village chronicle.'),
      content: '<p class="edition-links">' + neighbours.join(' · ') + '</p><h2>Chronicle highlights</h2>' +
        (events || paragraph('No highlights were recorded for this day.')) };
  }
  const name = 'Village moot of ' + formatDate(at);
  const summary = data.status === 'collecting' ? 'Collecting ballots until noon on ' + formatDate(data.due) : data.status;
  return { name, kind: 'Moot', summary, description: name + ' in Dalecrest. ' +
    (data.items.map(item => item.title).join(' · ') || data.status),
    content: '<p>' + link('Village day', dayLink(at)) + '</p><h2>Agenda</h2>' +
      data.items.map(item => '<h3>' + esc(item.title) + '</h3>' + paragraph(item.status) +
        paragraph(item.reason) + paragraph(item.account)).join('') + paragraphs(data.notes) +
      '<h2>At the hall</h2><p>' + (people(data.attendees) || 'Nobody recorded') + '</p>' +
      (data.respondents?.length ? '<h2>By messenger</h2><p>' + people(data.respondents) + '</p>' : '') };
}

async function record(db, ref, params) {
  // Follow cursors live in the visitor's browser. Share only the public baseline in HTML.
  const query = new URLSearchParams();
  for (const key of ['at', 'latest']) if (params.has(key)) query.set(key, params.get(key));
  const { status, body } = await recordPage(db, ref, query);
  if (status !== 200) return errorPage(status, body.error);
  const info = recordContent(body);
  return { path: body.path, title: info.title || info.name + ' | Dalecrest', description: info.description, seed: body,
    slots: { name: esc(info.name), kind: info.kind, summary: esc(info.summary), record: info.content,
      publication: body.path === '/residents/robin' ? '<p>' + link('Read Robin’s reports in the Dalecrest Daily', '/daily/archive') + '</p>' : '' } };
}

async function requests(db, url, ref) {
  const id = ref?.id || url.searchParams.get('request');
  if (id && !/^[a-z0-9_-]{1,200}$/i.test(id)) return errorPage(400, 'Invalid request address.');
  const api = new URL('/api/requests' + (id ? '/' + id : ''), origin);
  for (const key of ['before', 'resident']) if (url.searchParams.has(key) && !(key === 'resident' && id)) {
    api.searchParams.set(key, url.searchParams.get(key));
  }
  const { status, body } = await requestArchive(db, api);
  if (status !== 200) return errorPage(status, body.error);
  const { request, items, next } = body;
  const title = request ? requestHeadline(request) : 'Help requests';
  const description = request ? promiseTitle(request) + ' · ' + request.lastEvent.description :
    'Follow requests for help, replies and promises between the residents of Dalecrest.';
  const path = request ? promiseLink(request.id) : '/requests.html';
  const rows = items.map(row => '<article class="request-entry">' + (request
    ? link(villageTime(row.minute), dayLink(row.minute)) + paragraph(row.description)
    : '<h3>' + link(requestHeadline(row), promiseLink(row.id)) + '</h3>' + paragraph(promiseTitle(row))) + '</article>');
  if (next) {
    api.searchParams.set('before', next);
    rows.push(link('Older records', path + api.search));
  }
  return { path, title: title + ' | Dalecrest', description, seed: body, noindex: api.searchParams.has('resident') || url.searchParams.has('before'),
    slots: { name: esc(title), summary: esc(description), requests: rows.join('') } };
}

async function residents(db) {
  const { rows: [row] } = await db.query(`SELECT state->'departed' AS departed,
    (SELECT jsonb_agg(jsonb_build_object('id', id, 'name', state->'name', 'arrived', state->'arrived',
      'role', state->'role') ORDER BY state->>'name') FROM dalecrest.actors) AS living
    FROM dalecrest.world WHERE id=1`);
  return { living: row.living ?? [], former: (row.departed ?? []).map(p => ({ ...p, left: p.minute })) };
}

const pageSize = 30;
const listPath = (path, page) => path + (page === 1 ? '' : '?page=' + page);
async function directory(db, url) {
  const path = url.pathname;
  const [name, description] = lists[path];
  const value = url.searchParams.get('page') ?? '1';
  if (!/^[1-9]\d{0,6}$/.test(value)) return errorPage(400, 'Invalid page number.');
  const page = Number(value);
  let entries, more;
  if (path === '/residents') {
    const { living, former } = await residents(db);
    const group = (title, rows) => !rows.length ? '' : '<h2>' + title + '</h2><ul>' + rows.map(p =>
      '<li>' + link(p.name, residentLink(p)) + (p.role ? ' · ' + esc(p.role) : '') + '</li>').join('') + '</ul>';
    entries = group('In the village', living) + group('Former residents', former);
    if (page !== 1) return errorPage(404, 'There are no more residents.');
  } else {
    const paper = path === '/daily/archive';
    const { rows } = await db.query(paper
      ? `SELECT day, edition->>'headline' AS headline FROM dalecrest.daily_editions
        WHERE edition IS NOT NULL ORDER BY day DESC LIMIT $1 OFFSET $2`
      : `SELECT days.day, edition->>'headline' AS headline FROM dalecrest.world w
        CROSS JOIN LATERAL generate_series((w.state->>'minute')::int / 1440 + 1 - $2::int, 1, -1) AS days(day)
        LEFT JOIN dalecrest.daily_editions d ON d.day=days.day WHERE w.id=1 ORDER BY days.day DESC LIMIT $1`,
    [pageSize + 1, (page - 1) * pageSize]);
    if (!rows.length && page > 1) return errorPage(404, 'There are no more records.');
    more = rows.length > pageSize;
    entries = '<ol>' + rows.slice(0, pageSize).map(({ day, headline }) => '<li>' +
      (paper ? '<time>' + esc(formatDate(day * 1440)) + '</time>' + link(headline, issuePath(day))
        : link(dayDate(day), '/days/' + day) + (headline ? '<span>In the next Daily · ' + link(headline, issuePath(day)) + '</span>' : '')) +
      '</li>').join('') + '</ol>';
    if (!rows.length) entries = paragraph('The first edition has yet to be published.');
  }
  const suffix = page > 1 ? ' · Page ' + page : '';
  const pager = [page > 1 && link('← Newer', listPath(path, page - 1)), more && link('Older →', listPath(path, page + 1))].filter(Boolean);
  return { path: listPath(path, page), title: name + suffix + ' | Dalecrest', description: description + suffix,
    slots: { name: esc(name + suffix), summary: esc(description), entries, pager: pager.join(' ') } };
}

export const robots = 'User-agent: *\nAllow: /\nSitemap: ' + origin + '/sitemap.xml\n';
export async function sitemap(db) {
  const { living, former } = await residents(db);
  const { rows } = await db.query(`SELECT day FROM dalecrest.daily_editions WHERE edition IS NOT NULL ORDER BY day DESC`);
  const paths = new Set(['/', '/privacy.html', '/development.html', '/growth.html', '/atlas.html', '/requests.html', ...Object.keys(lists)]);
  for (const person of [...living, ...former]) paths.add(residentLink(person));
  if (rows.length) paths.add('/daily.html');
  for (const { day } of rows) {
    paths.add(issuePath(day));
    paths.add('/days/' + day);
  }
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    [...paths].map(path => '  <url><loc>' + esc(origin + path) + '</loc></url>').join('\n') + '\n</urlset>\n';
}

export async function sitePage(db, url, ref, template, env = {}) {
  const path = url.pathname;
  let page;
  if (isDirectory(path)) page = await directory(db, url);
  else if (path === '/daily.html') page = await newspaper(db, url.searchParams);
  else if (path === '/requests.html' || ref?.kind === 'promises') page = await requests(db, url, ref);
  else if (ref) page = await record(db, ref, url.searchParams);
  else {
    if (!Object.hasOwn(pages, path)) return errorPage(404, 'This page could not be found.');
    const [title, description] = pages[path];
    page = { path, title, description, noindex: path === '/following.html',
      schema: path === '/' ? { '@type': 'WebSite', name: 'Dalecrest', url: origin + '/', description } : null };
  }
  return page.status ? page : render(template, page, env);
}
