// Only the server's US classification can turn on analytics by default.
// A notice dismissal is never stored as an explicit grant of permission.
const panel = document.getElementById('visitor-privacy');
const { stream, path, privacy } = panel.dataset;
const choice = document.getElementById('privacy-choice');
const settings = document.getElementById('privacy-settings');
const manage = document.getElementById('privacy-manage');
const status = document.getElementById('privacy-status');
const copy = document.getElementById('privacy-copy');
const allow = document.getElementById('privacy-allow');
const decline = document.getElementById('privacy-decline');
const close = document.getElementById('privacy-close');
const preference = 'dalecrest.analytics.v1';
const notice = 'dalecrest.analytics.us-notice.v1';
const disable = 'ga-disable-' + stream;
const policy = path === '/privacy.html';
const gpc = () => privacy === 'gpc' || navigator.globalPrivacyControl === true;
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

function loadTag(page_title) {
  loaded = true;
  window.dataLayer ??= [];
  commands('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied',
    ad_user_data: 'denied', ad_personalization: 'denied' });
  commands('js', new Date());
  // Never send search terms, arbitrary URL fragments or visitor-provided query strings.
  const referrer = document.referrer ? new URL(document.referrer).origin : '';
  commands('config', stream, { send_page_view: true, allow_google_signals: false, allow_ad_personalization_signals: false,
    page_title, page_location: locationFor(page()), page_referrer: referrer,
    cookie_domain: location.hostname, cookie_prefix: 'dalecrest', cookie_expires: 31536000, cookie_update: false });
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

function stop() {
  window[disable] = true;
  started = lastPage = null;
  if (active) commands('consent', 'update', { analytics_storage: 'denied' });
  active = false;
  try {
    for (const cookie of document.cookie.split(';')) {
      const key = cookie.trim().split('=')[0];
      if (/^dalecrest_ga(?:_|$)/.test(key)) {
        document.cookie = key + '=; Max-Age=0; Path=/; Domain=' + location.hostname;
      }
    }
  } catch { /* The browser can block cookie access. */ }
}

let storageAvailable = true, timer, timed = false, opener, saved, seen;
function readPreferences() {
  try {
    saved = localStorage.getItem(preference);
    seen = localStorage.getItem(notice) === 'seen';
  } catch { storageAvailable = false; }
}
function remember(key, value) {
  try { localStorage.setItem(key, value); }
  catch { storageAvailable = false; }
}
const automatic = () => privacy === 'us' && storageAvailable && saved == null && !gpc();
const enabled = () => !gpc() && (saved === 'allow' || automatic());

function hide() {
  clearTimeout(timer);
  timed = false;
  choice.hidden = true;
  const target = opener;
  opener = null;
  target?.focus({ preventScroll: true });
}
function dismiss() {
  if (timed) {
    seen = true;
    remember(notice, 'seen');
  }
  hide();
}
function schedule() {
  clearTimeout(timer);
  if (timed && !document.hidden && !choice.matches(':hover, :focus-within')) timer = setTimeout(dismiss, 8000);
}
function show(button) {
  opener = button;
  timed = !button && automatic();
  const on = enabled();
  const blocked = gpc();
  copy.textContent = blocked ? 'Google Analytics is off because your browser sent Global Privacy Control.'
    : on ? 'Dalecrest uses Google Analytics cookies to see how visitors explore the village.'
    : 'May Dalecrest use Google Analytics cookies to see how visitors explore the village?';
  allow.hidden = blocked || on;
  decline.hidden = blocked || saved === 'decline';
  decline.textContent = on ? 'Opt out' : 'No thanks';
  close.hidden = !on && !blocked && !button;
  close.textContent = timed ? 'Got it' : 'Close';
  choice.hidden = false;
  if (button) (blocked ? close : on ? decline : allow).focus({ preventScroll: true });
  schedule();
}
function apply() {
  if (gpc() && saved !== 'decline') {
    saved = 'decline';
    remember(preference, saved);
  }
  const on = enabled();
  if (!on) stop();
  else if (!policy && !active) {
    window.dispatchEvent(new Event('analytics-ready'));
    enable();
  }
  if (status) {
    status.textContent = (gpc() ? 'Global Privacy Control has turned off Google Analytics.'
      : on ? 'Google Analytics is on for other Dalecrest pages.' : 'Google Analytics is off for this browser.')
      + ' This page never loads Google Analytics.';
  }
  hide();
  if (!policy && !gpc() && saved !== 'allow' && saved !== 'decline' && !(automatic() && seen)) show();
}
function choose(value) {
  saved = gpc() ? 'decline' : value;
  remember(preference, saved);
  apply();
}
for (const button of [settings, manage]) {
  if (!button) continue;
  button.hidden = false;
  button.onclick = () => show(button);
}
allow.onclick = () => choose('allow');
decline.onclick = () => choose('decline');
close.onclick = dismiss;
for (const event of ['pointerenter', 'focusin']) choice.addEventListener(event, () => clearTimeout(timer));
for (const event of ['pointerleave', 'focusout']) choice.addEventListener(event, () => {
  if (timed) queueMicrotask(schedule);
});
document.addEventListener('visibilitychange', schedule);
window.addEventListener('storage', event => {
  if (event.key === preference || event.key == null) {
    readPreferences();
    apply();
  } else if (event.key === notice && event.newValue === 'seen' && timed) hide();
});
window.addEventListener('pageshow', event => {
  if (event.persisted) {
    readPreferences();
    apply();
  }
  resume();
});
readPreferences();
apply();
