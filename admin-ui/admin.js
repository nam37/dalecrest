import { clearCharts, renderCharts } from './charts.js';
import { commodityTools } from './commodity-tools.js';
import { agriculturePanel } from './agriculture.js';
import { buildingPanel } from './buildings.js';
import { fairPanel } from './fair.js';
import { saltPanel } from './salt.js';
import { interactionPanel } from './interactions.js';
import { welfarePanel } from './welfare.js';
import { skillsPanel } from './skills.js';

const $ = id => document.getElementById(id);
const show = (id, enabled) => { $(id).hidden = !enabled; };
const say = (id, content) => { $(id).textContent = content ?? ''; };
const labels = { 'real-time': 'Real time', '1x': '1× fixed', '2x': '2× fixed', 'day-night': 'Day/night' };
const lengths = { 'real-time': 24, '1x': 12, '2x': 6, 'day-night': 5 };
const localTime = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric',
  hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
const outcomes = { applying: 'Applying', verified: 'Verified', failed: 'Failed', unverified: 'Needs a check', interrupted: 'Interrupted' };
const clockForm = $('clock-form'), clockMode = clockForm.elements.mode;
const number = value => Number.isFinite(value) ? value.toLocaleString() : '—';
const date = value => value ? new Date(value).toLocaleString() : '—';
const ms = value => Number.isFinite(value) ? value.toLocaleString(undefined, { maximumFractionDigits: 1 }) + ' ms' : '—';
const bytes = value => {
  if (!Number.isFinite(value)) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let size = Math.abs(value), unit = 0;
  while (size >= 1024 && unit < units.length - 1) { size /= 1024; unit++; }
  return (value < 0 ? '−' : '') + size.toLocaleString(undefined, { maximumFractionDigits: size < 10 ? 1 : 0 }) + ' ' + units[unit];
};
let current = null, user = null, restoring, active = null, sending = false, refreshing = false, generation = 0;
let historySignature = '';
let chartsChecked = 0, chartsLoading = false;
let latestSuppliesReport = null;
function foodCatalogChanged() {
  skills.foodsChanged();
  chartsChecked = 0;
  void refresh();
}
const commodityPanel = commodityTools(api, foodCatalogChanged);
const agriculture = agriculturePanel(api, () => { commodityPanel.catalogChanged(); foodCatalogChanged(); });
const interactions = interactionPanel(api);
const welfare = welfarePanel(api, () => auth(null));
const skills = skillsPanel(api, () => auth(null));
const buildings = buildingPanel(api, () => auth(null));
const fair = fairPanel(api, () => auth(null));
const salt = saltPanel(api, () => auth(null));
let reportsStarted = false;

function selectPage() {
  if (!user) return;
  const hash = location.hash.slice(1);
  const reports = hash === 'reports' || $('reports-view').contains($(hash));
  const selected = reports ? 'reports' : ['skills','buildings','fair','salt'].includes(hash) && user.role === 'operator' ? hash : 'welfare';
  for (const page of ['welfare', 'skills', 'buildings', 'fair', 'salt', 'reports']) {
    show(page + '-view', selected === page);
    const link = $(page + '-link');
    if (selected === page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (reports && !reportsStarted) {
    reportsStarted = true;
    interactions.auth(user);
  }
  if (selected === 'welfare') void welfare.refresh();
  if (selected === 'skills') void skills.open();
  if (selected === 'buildings') void buildings.open();
  if (selected === 'fair') void fair.open();
  if (selected === 'salt') void salt.open();
}

window.addEventListener('hashchange', () => {
  if (!user) return;
  selectPage();
  if (!$('reports-view').hidden) void refresh();
});

const dailyCosts = $('daily-costs'), earlierCosts = $('daily-cost-next');
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 4, maximumFractionDigits: 6 });
let costPage = 0, costCursor = null;
dailyCosts.addEventListener('toggle', () => {
  if (dailyCosts.open) void showDailyCosts();
});
earlierCosts.onclick = () => void showDailyCosts(costCursor);

async function showDailyCosts(before = null) {
  const page = ++costPage;
  earlierCosts.disabled = true;
  if (before == null) {
    $('daily-cost-rows').replaceChildren();
    earlierCosts.hidden = true;
  }
  say('daily-cost-status', 'Loading edition costs…');
  try {
    const data = await api('daily-costs' + (before == null ? '' : '?before=' + before));
    if (page !== costPage) return;
    for (const row of data.editions) {
      const tr = document.createElement('tr'), edition = tr.insertCell();
      if (row.published) {
        const link = document.createElement('a');
        link.href = '/daily.html?day=' + row.day;
        link.textContent = 'Day ' + row.day;
        edition.append(link);
      } else edition.textContent = 'Day ' + row.day + ' (pending)';
      const amount = (value, known, format) => value == null ? 'Unavailable'
        : format(value) + (known < row.attempts ? ' (partial)' : '');
      for (const value of [row.editor ?? 'Unknown', row.attempts, amount(row.input, row.measured, number),
        amount(row.output, row.measured, number), amount(row.total, row.recorded, number), amount(row.usd, row.priced, dollars.format)]) {
        tr.insertCell().textContent = value;
      }
      $('daily-cost-rows').append(tr);
    }
    costCursor = data.next;
    earlierCosts.hidden = costCursor == null;
    say('daily-cost-status', data.editions.length ? '' : 'No editions recorded.');
  } catch {
    if (page === costPage) say('daily-cost-status', 'Could not load edition costs. Reopen the report to try again.');
  } finally {
    if (page === costPage) earlierCosts.disabled = false;
  }
}

async function api(path, body) {
  const response = await fetch(new URL('./api/' + path, import.meta.url), body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error), { status: response.status });
  return result;
}

function auth(viewer) {
  const changed = user?.name !== viewer?.name || user?.role !== viewer?.role;
  if (changed) {
    if (reportsStarted) interactions.auth(null);
    reportsStarted = false;
    welfare.clear();
    skills.clear();
    buildings.clear();
    fair.clear();
    salt.clear();
  }
  if (changed || !viewer) commodityPanel.auth(viewer);
  if (changed || !viewer) agriculture.auth(viewer);
  user = viewer;
  show('sign-in', !user);
  show('dashboard', Boolean(user));
  show('account', Boolean(user));
  show('target', Boolean(user));
  show('operator-controls', user?.role === 'operator');
  show('skills-link', user?.role === 'operator');
  show('buildings-link', user?.role === 'operator');
  show('fair-link', user?.role === 'operator');
  show('salt-link', user?.role === 'operator');
  if (changed) selectPage();
  if (user) say('viewer', user.name + ' · ' + user.role);
  else {
    generation++;
    costPage++;
    dailyCosts.open = false;
    $('daily-cost-rows').replaceChildren();
    clockForm.reset();
    current = null;
    active = null;
    restoring = undefined;
    historySignature = '';
    $('changes').replaceChildren();
    chartsChecked = 0;
    clearCharts();
    showSpending(null);
    show('charts', false);
    say('charts-message', '');
    say('clock-message', '');
    renderCommodities(null);
    for (const kind of Object.keys(commodityReports)) renderCommodityReport(kind, null);
  }
}

function festivalWindow({ start, end }) {
  return start === null ? 'Under way · ends ' + localTime.format(end) : localTime.formatRange(start, end);
}

function clockSummary() {
  const desired = clockMode.value;
  const from = current?.clock.mode;
  const rate = desired === 'real-time' ? '60 seconds per village minute · '
    : desired === 'day-night' ? '15 seconds per village minute by day, 7.5 at night · ' : '';
  const explanation = desired ? rate + lengths[desired] + ' real hours per village day' : '';
  say('pace-summary', (restoring ? 'Restoring the earlier setting · ' : '') + explanation
    + (from ? ' · Current pace ' + labels[from] : ''));
  const festival = current?.clock.festival;
  const preview = !active && festival?.windows[from] && festival.windows[desired];
  show('festival-times', Boolean(preview));
  if (preview) {
    say('festival-name', festival.title);
    say('festival-current', 'Current pace · ' + festivalWindow(festival.windows[from]));
    say('festival-proposed', desired !== from ? 'If applied now · ' + festivalWindow(preview) : '');
  }
  $('apply').disabled = sending || Boolean(active) || !from || !desired || desired === from;
}

function renderHealth(status) {
  const { health } = status;
  // Start on the running pace. Refreshes must leave an operator's selection alone.
  if (!clockMode.value && health?.clock.mode) clockMode.value = health.clock.mode;
  current = health;
  active = status.active;
  say('checked', health ? 'Checked ' + date(health.checkedAt) : '');
  say('health-message', health ? '' : active ? 'Waiting for the village after restart.' : 'Village health is temporarily unavailable.');
  const clock = health?.clock;
  const hour = clock ? Math.floor((clock.minute % 1440) / 60) : 0;
  const minute = clock ? clock.minute % 60 : 0;
  const villageTime = String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0');
  say('pace', clock ? clock.period ? (clock.period === 'day' ? '2× · Day pace' : '4× · Night pace')
    : labels[clock.mode] || 'Custom pace' : '—');
  say('village-time', clock ? clock.date + ' · ' + villageTime : '—');
  say('next-period', clock?.overdueMs >= clock?.tickMs ? 'Tick overdue by ' + Math.floor(clock.overdueMs / 1000) + ' seconds'
    : clock?.period ? 'Next transition at ' + (clock.period === 'day' ? '22:00' : '06:00') : '');
  say('planner', health?.planner.state ?? '—');
  say('waiting', health ? number(health.planner.waiting) + ' residents waiting · ' + number(health.planner.pending) + ' open requests' : '—');
  say('oldest', Number.isFinite(health?.planner.oldestWaitMinutes) ? 'Oldest wait ' + number(health.planner.oldestWaitMinutes) + ' village minutes' : '');
  say('tokens', health ? number(health.actionTokens.used) + ' / ' + number(health.actionTokens.hourlyCap) : '—');
  const reviews = health?.goalReviews;
  say('review-due', reviews ? number(reviews.due) + ' due' : '—');
  say('review-oldest', !reviews ? '' : reviews.due ? 'Oldest wait ' + number(reviews.oldestWaitMinutes) + ' village minutes' : 'Queue clear');
  say('review-hour', reviews ? number(reviews.hourUsed) + ' / ' + number(reviews.hourlyCap) : '—');
  say('review-day', reviews ? number(reviews.dayUsed) + ' / ' + number(reviews.dailyCap) + ' tokens in 24 real hours' : '');
  say('release', health?.deployment.revision?.slice(0, 12) ?? '—');
  say('backup', health?.deployment.lastBackup ? 'Last backup ' + date(health.deployment.lastBackup) : 'Backup time unavailable');
  const ticks = health?.ticks?.lastTwoHours;
  const slowest = Object.entries(ticks?.phases ?? {}).filter(([name]) => name !== 'total')
    .sort(([, a], [, b]) => b.meanMs - a.meanMs)[0];
  say('tick-time', ticks?.ticks ? ms(ticks.meanMs) + ' mean' : '—');
  say('tick-worst', ticks?.ticks ? 'Worst ' + ms(ticks.maxMs) + ' over ' + number(ticks.ticks) + ' ticks in the last two hours' : 'No ticks timed yet');
  say('tick-phase', slowest ? 'Slowest part: ' + slowest[0] + ', ' + ms(slowest[1].meanMs) + ' mean' : '');
  const storage = health?.storage, largest = storage?.tables[0];
  say('database-size', storage ? bytes(storage.databaseBytes) : '—');
  say('database-growth', !storage ? 'Sizes not sampled yet' : storage.comparedOverDays === null ? 'Growth shows after an hour of samples'
    : bytes(storage.databaseGrowthPerDay) + ' a day · ' + bytes(storage.logWrittenPerDay) + ' of log a day');
  say('largest-table', largest ? 'Largest: ' + largest.name + ', ' + bytes(largest.bytes)
    + (Number.isFinite(largest.growthPerDay) ? ' (+' + bytes(largest.growthPerDay) + ' a day)' : '') : '');
  renderCommodities(health?.commodities);
  clockSummary();
}

function tableRow(values) {
  const row = document.createElement('tr');
  for (const value of values) row.insertCell().textContent = value;
  return row;
}

function commoditySite(site) {
  if (site === 'cobbler') return 'Cobbler’s bench';
  if (site === 'wood') return 'Coppice';
  if (site === 'wildPatch') return 'Wild food patch';
  if (site === 'east-bank-willows') return 'East-bank willows';
  if (site === 'basketmaker') return 'Basketmaker’s cottage';
  if (site === 'village') return 'Common reserve';
  if (site === 'fishing') return 'Fishing banks';
  return site ? site[0].toUpperCase() + site.slice(1) : '—';
}

function villageDuration(minutes) {
  if (!Number.isFinite(minutes)) return '—';
  const rounded = Math.round(minutes);
  const days = Math.floor(rounded / 1440), hours = Math.floor(rounded / 60) % 24, remainder = rounded % 60;
  return [days && days + 'd', hours && hours + 'h', remainder && remainder + 'm'].filter(Boolean).join(' ') || '0m';
}

function renderCommodityMonitoring(monitoring) {
  const { footwear, wildPatches, baskets } = monitoring ?? {};
  show('worn-shoes', Boolean(footwear));
  say('worn-shoes-summary', footwear ? 'Worn shoes · ' + number(footwear.length) + ' residents' : '');
  const shoeStatuses = { waiting: 'Waiting for repair', repairing: 'Repair in progress', ready: 'Ready to collect' };
  $('worn-shoes-list').replaceChildren(...(footwear ?? []).map(shoes => tableRow([
    shoes.name, shoeStatuses[shoes.status],
    (shoes.wait?.lowerBound ? 'At least ' : '') + villageDuration(shoes.wait?.minutes)
  ])));
  if (footwear?.length === 0) {
    const row = tableRow(['All residents have sound shoes.']);
    row.cells[0].colSpan = 3;
    $('worn-shoes-list').append(row);
  }
  show('wild-patches-table', Boolean(wildPatches?.length));
  $('wild-patches').replaceChildren(...(wildPatches ?? []).map(patch => tableRow([
    patch.site, patch.crop, patch.status, number(patch.ready)
  ])));
  show('basket-demand', Boolean(baskets));
  say('basket-demand', baskets ? 'Eligible households · ' + number(baskets.eligible)
    + ' · Open orders · ' + number(baskets.openOrders) : '');
}

function renderCommodities(catalog) {
  renderCommodityMonitoring(catalog?.monitoring);
  show('commodity-catalog', Boolean(catalog));
  say('commodity-message', catalog ? '' : 'Current commodity data is unavailable.');
  say('commodity-allowance', catalog ? number(catalog.adultBreadAllowance) + ' loaves per adult per village day' : '');
  const reserve = catalog?.reserve;
  const ale = catalog?.ale;
  say('commodity-ale', ale ? 'Alehouse · ' + ale.state + (ale.remaining ? ' · ' + number(ale.remaining) + ' ' + ale.unit + ' in the batch' : '')
    + (ale.state === 'brewing' && ale.readyAt ? ' · Ready ' + ale.readyAt : '') : '');
  say('commodity-reserve', Number.isFinite(reserve?.readyDays) && Number.isFinite(reserve?.unpreparedDays)
    ? 'At the last dawn · ' + reserve.readyDays.toFixed(2) + ' days of ready food · ' + reserve.unpreparedDays.toFixed(2) + ' days of food still to prepare' : '');
  const items = new Map(catalog?.stocks.map(item => [item.id, item]));
  const itemName = id => items.get(id)?.name.toLowerCase() ?? id;
  const quantities = (amounts, variable = false) => Object.entries(amounts)
    .map(([id, value]) => variable ? itemName(id) + ' (varies)' : number(value) + ' ' + itemName(id)).join(', ') || '—';
  $('commodity-stocks').replaceChildren(...[...items.values()].map(item => tableRow([
    item.name, item.id === 'grain' ? 'Barn and granaries' : commoditySite(item.storage),
    number(item.amount) + ' / ' + number(item.capacity) + ' ' + item.unit + (item.low ? ' · Low' : '') + (item.state ? ' · ' + item.state : ''),
    number(item.larders)
  ])));
  $('commodity-recipes').replaceChildren(...(catalog?.recipes ?? []).map(recipe => tableRow([
    recipe.label, commoditySite(recipe.site), quantities(recipe.takes, recipe.variableInputs),
    recipeOutput(recipe, itemName, quantities),
    number(recipe.minutes)
  ])));
}

function recipeOutput(recipe, itemName, quantities) {
  if (recipe.householdOutput) return recipe.householdOutput;
  if (recipe.possibleOutputs) return recipe.possibleOutputs.map(itemName).join(' / ');
  if (typeof recipe.localOutput === 'string') return recipe.localOutput;
  if (recipe.localOutput) return number(recipe.localOutput.ale) + ' cups of ale';
  return (recipe.maximumOutput || recipe.variableOutput ? 'Up to ' : '') + quantities(recipe.makes);
}

const commodityReports = {
  bread: { key: 'breadReport', label: 'Bread', columns: ['harvested', 'milled', 'flour', 'flourUsed', 'fuelUsed', 'bread', 'eaten'] },
  leather: { key: 'leatherReport', label: 'Leather', columns: ['hidesDressed', 'hidesTanned', 'waterUsed', 'leatherStocked', 'leatherUndelivered',
    'leatherUsed', 'selfRepairs', 'benchRepairs', 'shoesCollected'] },
  'wild-food': { key: 'wildFoodReport', label: 'Wild food', byItem: true, columns: ['stocked', 'undelivered', 'toLarders', 'hallEaten', 'larderEaten',
    'seasoned', 'hallSpoiled', 'larderSpoiled'] },
  basket: { key: 'basketReport', label: 'Basketmaking', columns: ['householdsAsked', 'rodsStocked', 'rodsUndelivered', 'rodsUsed', 'basketsFinished',
    'basketUses', 'extraHandfuls'] },
  supplies: { key: 'suppliesReport', label: 'Common supplies', columns: ['stocked', 'workUsed', 'toLarders', 'otherUsed', 'meals',
    'spoiled', 'larderSpoiled', 'undelivered'] },
  ale: { key: 'aleReport', label: 'Alehouse', columns: ['brewed', 'held', 'missed', 'served'] },
};

function renderCommodityReport(kind, report) {
  const { label, columns, byItem } = commodityReports[kind];
  const activity = label + ' activity';
  show(kind + '-report-table', Boolean(report?.length));
  say(kind + '-report-message', !report ? activity + ' is temporarily unavailable.' : report.length ? ''
    : activity + ' appears once the village records its first minute of coverage.');
  const stocks = current?.commodities?.stocks ?? [];
  const names = byItem ? new Map(stocks.map(item => [item.id, item.name])) : null;
  if (kind === 'supplies') {
    latestSuppliesReport = report;
    const select = $('supplies-report-item'), selected = select.value;
    const ids = report?.findLast(day => day.items?.length)?.items.map(item => item.id) ?? [];
    show('supplies-report-controls', ids.length > 0);
    select.replaceChildren(...ids.map(id => new Option(stocks.find(item => item.id === id)?.name ?? id, id)));
    if (ids.includes(selected)) select.value = selected;
  }
  $(kind + '-report').replaceChildren(...(report ?? []).flatMap(day => {
    const date = day.date + (day.gap ? ' · No coverage' : day.partial ? ' · Partial' : '');
    const selected = kind === 'supplies' ? $('supplies-report-item').value : null;
    const entries = kind === 'supplies' && !day.gap ? [day.items.find(item => item.id === selected) ?? {}]
      : byItem && !day.gap ? day.items : [day];
    return entries.map(entry => {
      const row = tableRow([date, ...(byItem ? [names.get(entry.id) ?? entry.id ?? '—'] : []),
        ...(selected ? [number(entry.opening)] : []), ...columns.map(key => number(entry[key]))]);
      if (kind === 'leather') {
        row.insertCell().textContent = Number.isFinite(entry.medianRepairWait)
          ? villageDuration(entry.medianRepairWait) + ' · ' + number(entry.timedRepairs) + ' timed' : '—';
      }
      if (selected) {
        const delta = entry.reconciledFromOpening && Number.isFinite(entry.opening) && Number.isFinite(entry.closing)
          ? entry.closing - (entry.opening + entry.stocked - entry.workUsed - entry.toLarders - entry.otherUsed - entry.spoiled) : null;
        row.insertCell().textContent = number(entry.closing);
        row.insertCell().textContent = number(delta);
        const cell = row.insertCell();
        if (entry.id && Number.isInteger(day.villageDay)) {
          const name = stocks.find(item => item.id === selected)?.name ?? selected;
          cell.append(commodityPanel.recordButton(selected, day.villageDay, 'View records', name + ' · ' + day.date));
        }
      }
      return row;
    });
  }));
}

$('supplies-report-item').addEventListener('change', () => renderCommodityReport('supplies', latestSuppliesReport));

function renderHistory(changes) {
  const signature = JSON.stringify([changes, user?.role, current?.clock.mode, Boolean(active)]);
  if (signature === historySignature) return;
  historySignature = signature;
  show('history-table', changes.length > 0);
  show('empty-history', changes.length === 0);
  $('changes').replaceChildren(...changes.map(change => {
    const row = document.createElement('tr');
    const effective = change.effective && change.effective !== change.requested ? ' · running ' + labels[change.effective] : '';
    const finished = change.finishedAt ? ' · ' + date(change.finishedAt) : '';
    const values = [date(change.requestedAt), change.requestedBy, labels[change.before] + ' → ' + labels[change.requested],
      (outcomes[change.status] ?? change.status) + effective + finished, change.reason];
    for (const value of values) row.insertCell().textContent = value;
    row.cells[3].className = change.status;
    const cell = row.insertCell();
    if (user.role === 'operator' && change.status === 'verified' && current?.clock.mode && current.clock.mode !== change.before && !active) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Restore ' + labels[change.before];
      button.addEventListener('click', () => {
        restoring = change.id;
        clockMode.value = change.before;
        clockForm.elements.reason.value = '';
        clockForm.elements.reason.focus();
        clockSummary();
      });
      cell.append(button);
    }
    return row;
  }));
}

const monthlyDollars = new Intl.NumberFormat('en-US',{ style:'currency', currency:'USD' });
const compactTokens = new Intl.NumberFormat('en-US',{ notation:'compact', maximumFractionDigits:2 });

function showSpending(data) {
  const cards = $('spending-providers');
  cards.replaceChildren();
  show('spending-providers', !!data);
  show('spending-note', !!data);
  say('spending-period', data ? data.month + ' · Eastern time' : '');
  say('spending-status', data ? '' : 'Spending estimates are unavailable.');
  if (!data) return;
  const states = { under:'Under $' + data.target, watch:'At or above $' + data.target,
    warning:'At or above $' + data.warning, partial:'Partial estimate' };
  for (const [key,name,upgrade,work] of [['openai','OpenAI','Terra','resident turns'],['anthropic','Anthropic','Sonnet','goal reviews']]) {
    const { projected, monthToDate, week, status, partial, eligible, upgraded } = data[key];
    const card = document.createElement('article');
    card.className = 'card';
    card.dataset.status = status;
    const add = (tag,text,parent=card) => {
      const el = document.createElement(tag);
      el.textContent = text;
      parent.append(el);
      return el;
    };
    const heading = add('div','');
    heading.className = 'heading';
    add('h3',name,heading);
    add('span',states[status],heading);
    add('strong',(partial ? 'At least ' : '') + monthlyDollars.format(projected.usd) + ' projected');
    add('p',compactTokens.format(projected.tokens) + ' tokens expected by month end');
    add('p',monthlyDollars.format(monthToDate.usd) + ' so far · ' + compactTokens.format(monthToDate.tokens) + ' tokens');
    add('p',monthlyDollars.format(week.usd) + ' over the past week · ' + (eligible
      ? upgrade + ' handled ' + number(upgraded) + ' of ' + number(eligible) + ' ' + work
      : 'No ' + work + ' recorded')).className = 'mix';
    if (partial) add('p','Prices are missing for some tokens. Their cost is excluded.');
    if (monthToDate.blendedTokens || week.blendedTokens) add('p','Includes blended rates for calls without a recorded price.');
    cards.append(card);
  }
  say('spending-note','Each API has a $' + data.target + ' monthly target and a $' + data.warning +
    ' warning. Estimates include the Daily and outstanding reservations, before credits. The forecast adds the last ' +
    data.paceDays + ' days’ average for the time left this month.');
}

async function refreshCharts() {
  if (chartsLoading || Date.now() - chartsChecked < 60000) return;
  const started = generation;
  chartsLoading = true;
  chartsChecked = Date.now();
  if ($('charts').hidden) say('charts-message', 'Loading village trends…');
  try {
    const data = await api('metrics');
    if (started !== generation) return;
    showSpending(data.spending);
    show('charts', true);
    renderCharts(data);
    for (const [kind, { key }] of Object.entries(commodityReports)) renderCommodityReport(kind, data[key]);
    commodityPanel.shortages(data.supplyShortages, current?.commodities?.stocks);
    say('charts-message', '');
  } catch {
    if (started === generation) {
      say('charts-message', 'Village trends could not be refreshed.');
      say('spending-status', 'Spending estimates could not be refreshed. Earlier figures may be out of date.');
      say('traffic-status', 'Page counts could not be refreshed. Earlier figures may be out of date.');
      for (const [kind, { label }] of Object.entries(commodityReports)) {
        say(kind + '-report-message', label + ' activity could not be refreshed.');
      }
    }
  } finally {
    chartsLoading = false;
  }
}

async function refresh() {
  if (refreshing) return;
  refreshing = true;
  const started = generation;
  try {
    const status = await api('status');
    if (started !== generation) return;
    auth(status.viewer);
    say('target', status.villageName + (status.preview ? ' · Preview village' : ' · Live village'));
    if (!$('skills-view').hidden || !$('buildings-view').hidden || !$('fair-view').hidden || !$('salt-view').hidden) return;
    if ($('reports-view').hidden) {
      void welfare.refresh();
      return;
    }
    renderHealth(status);
    void refreshCharts();
    const { changes } = await api('changes');
    if (started === generation) renderHistory(changes);
  } catch (error) {
    if (started !== generation) return;
    if (error.status === 401) auth(null);
    else if (user && !$('skills-view').hidden) say('skills-message', 'The connection to the village was interrupted.');
    else if (user && !$('buildings-view').hidden) say('building-status', 'The connection to the village was interrupted.');
    else if (user && !$('fair-view').hidden) say('fair-status', 'The connection to the village was interrupted.');
    else if (user && !$('salt-view').hidden) say('salt-status', 'The connection to the village was interrupted.');
    else if (user && $('reports-view').hidden) say('welfare-message', 'The connection to the village was interrupted. Figures may be out of date.');
    else if (user) say('health-message', 'The dashboard could not refresh.');
    else say('login-message', 'The admin panel could not be reached.');
  } finally {
    refreshing = false;
  }
}

$('login').addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.submitter;
  button.disabled = true;
  say('login-message', '');
  const input = Object.fromEntries(new FormData(event.currentTarget));
  try {
    await api('session', input);
    $('login').reset();
    await refresh();
  } catch (error) { say('login-message', error.message); }
  finally { button.disabled = false; }
});

$('logout').addEventListener('click', async () => {
  try { await api('logout', {}); auth(null); }
  catch (error) { say('health-message', error.message); }
});

clockMode.addEventListener('change', () => { restoring = undefined; clockSummary(); });
clockForm.addEventListener('submit', async event => {
  event.preventDefault();
  sending = true;
  clockSummary();
  try {
    const { change } = await api('clock', {
      mode: clockMode.value, expected: current?.clock.mode, reason: clockForm.elements.reason.value,
      ...(restoring && { revert: restoring }),
    });
    active = change;
    restoring = undefined;
    clockForm.elements.reason.value = '';
    say('clock-message', 'Requested ' + labels[change.requested] + '. Follow the outcome in the change history.');
  } catch (error) { say('clock-message', error.message); }
  finally { sending = false; clockSummary(); await refresh(); }
});

await refresh();
setInterval(() => { if (user) refresh(); }, 5000);
