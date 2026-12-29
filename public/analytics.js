// Included only on public pages when a web stream is configured. No Google script or
// queued visitor events before opt-in. The consent choice is scoped to this site.
const panel = document.getElementById('visitor-privacy');
const { stream, path } = panel.dataset;
const choice = document.getElementById('privacy-choice');
const settings = document.getElementById('privacy-settings');
const preference = 'dalecrest.analytics.v1';
const disable = 'ga-disable-' + stream;
const routes = { village: '/', residents: '/residents', chronicle: '/chronicle' };
let active = false, loaded = false, started = null, lastPage = null;
let view = { route: 'village', mode: 'map', watching: false, frozen: false };
const page = () => path === '/' ? routes[view.route] : path;
const locationFor = path => location.origin + path;
const commands = function () { window.dataLayer.push(arguments); };

function track(name, details = {}) {
  if (active) commands('event', name, { send_to: stream, page_location: locationFor(page()), ...details });
}

function pageView() {
  if (!active || page() === lastPage) return;
  const section = { residents: 'Village residents', chronicle: 'Village chronicle' };
  const page_title = path === '/' && section[view.route] ? section[view.route] + ' | Dalecrest' : document.title;
  // GA counts the initial document when the tag is configured. Only send a
  // manual page view for later navigation within this same document.
  if (!loaded) loadTag(page_title);
  else track('page_view', { page_title, ...(lastPage && { page_referrer: locationFor(lastPage) }) });
  lastPage = page();
  const profile = path.match(/^\/residents\/([a-z0-9_-]+)/i);
  if (profile) track('view_resident', { resident_id: profile[1] });
  const issue = document.getElementById('edition-date')?.getAttribute('href')?.match(/day=(\d+)/);
  if (issue) track('open_edition', { edition_day: Number(issue[1]) });
}

// Measure time in the visible live view. Ignore paused or background tabs.
function resume() {
  if (active && page() === '/' && !view.frozen && !document.hidden && started == null) started = performance.now();
}
function flush() {
  if (started == null) return;
  const seconds = Math.round((performance.now() - started) / 1000);
  started = null;
  if (seconds > 0) track('village_time', { seconds, view_mode: view.mode, auto_watch: view.watching ? 'on' : 'off' });
}
window.addEventListener('village-view', ({ detail }) => {
  if (!Object.hasOwn(routes, detail.route)) return;
  if (Object.keys(view).every(key => view[key] === detail[key])) return;
  flush();
  const oldMode = view.mode;
  view = detail;
  pageView();
  if (oldMode !== view.mode) track('change_view', { view_mode: view.mode });
  resume();
});
for (const [event, name] of [['resident-selected', 'select_resident'], ['resident-followed', 'follow_resident']]) {
  window.addEventListener(event, ({ detail }) => {
    if (/^[a-z0-9_-]{1,100}$/i.test(detail)) track(name, { resident_id: detail });
  });
}
document.addEventListener('visibilitychange', () => document.hidden ? flush() : resume());
window.addEventListener('pagehide', flush);
window.addEventListener('pageshow', resume);

function loadTag(page_title) {
  loaded = true;
  window.dataLayer ??= [];
  commands('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied',
    ad_user_data: 'denied', ad_personalization: 'denied' });
  commands('js', new Date());
  // Never send search terms, arbitrary URL fragments or visitor-provided query strings.
  const referrer = document.referrer ? new URL(document.referrer).origin : '';
  commands('config', stream, { send_page_view: true, allow_google_signals: false, allow_ad_personalization_signals: false,
    page_title, page_location: locationFor(page()), page_referrer: referrer, cookie_domain: location.hostname, cookie_prefix: 'dalecrest' });
  const tag = document.createElement('script');
  tag.async = true;
  tag.src = 'https://www.googletagmanager.com/gtag/js?id=' + stream;
  document.head.append(tag);
}

function enable() {
  if (active) return;
  active = true;
  window[disable] = false;
  if (loaded) commands('consent', 'update', { analytics_storage: 'granted' });
  pageView();
  resume();
}

function apply(value) {
  choice.hidden = value === 'allow' || value === 'decline';
  settings.hidden = !choice.hidden;
  if (value === 'allow') {
    window.dispatchEvent(new Event('analytics-ready'));
    enable();
  } else if (active) {
    active = false;
    window[disable] = true;
    started = lastPage = null;
    commands('consent', 'update', { analytics_storage: 'denied' });
    for (const cookie of document.cookie.split(';')) {
      const key = cookie.trim().split('=')[0];
      if (key.startsWith('dalecrest_ga')) {
        document.cookie = key + '=; Max-Age=0; Path=/; Domain=' + location.hostname;
      }
    }
  }
}
function choose(value) {
  try { localStorage.setItem(preference, value); } catch { /* Use the current document only. */ }
  apply(value);
  settings.focus({ preventScroll: true });
}
settings.onclick = () => {
  settings.hidden = true;
  choice.hidden = false;
  document.getElementById('privacy-allow').focus();
};
document.getElementById('privacy-allow').onclick = () => choose('allow');
document.getElementById('privacy-decline').onclick = () => choose('decline');
window.addEventListener('storage', event => {
  if (event.key === preference || event.key == null) apply(event.newValue);
});
let saved;
try { saved = localStorage.getItem(preference); } catch { /* Ask on this visit. */ }
apply(saved);
