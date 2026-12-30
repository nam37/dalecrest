const byId = id => document.getElementById('welfare-' + id);
const text = (id, value) => { byId(id).textContent = value; };
function el(tag, content, className) {
  const node = document.createElement(tag);
  if (content != null) node.textContent = content;
  if (className) node.className = className;
  return node;
}
const decimal = n => n == null ? '—' : n.toFixed(1);
const days = n => n == null ? '—' : n > 0 && n < .1 ? '<0.1 days'
  : n < 1 && n >= .95 ? '<1 day' : n < 2 && n >= 1.95 ? '<2 days' : decimal(n) + (decimal(n) === '1.0' ? ' day' : ' days');
const target = (n, limit) => (n < limit && Number(decimal(n)) >= limit ? '<' + limit : decimal(n)) + ' / ' + limit + ' days';
const count = (n, singular, plural = singular + 's') => n + ' ' + (n === 1 ? singular : plural);
const score = n => n == null ? '—' : Math.round(n);
function table(label, headings, rows) {
  const node = el('table');
  node.setAttribute('aria-label', label);
  const header = node.createTHead().insertRow();
  for (const heading of headings) header.append(el('th', heading));
  const body = node.createTBody();
  for (const values of rows) {
    const tr = body.insertRow();
    for (const value of values) tr.insertCell().append(value ?? '—');
  }
  return node;
}

function overview(data) {
  const { adults, children, housing, watch, food, cold, history } = data;
  const r = food.current, hungry = watch.filter(a => a.hungry).length, ill = watch.filter(a => a.ill).length;
  const stats = [
    ['Population', adults + children, count(adults, 'adult') + ' · ' + count(children, 'child', 'children'),
      'Stamina ' + score(data.stamina) + ' · Morale ' + score(data.morale)],
    ['Ready to eat', days(r.readyDays), decimal(r.readyDays == null ? null : r.hallDays + r.storehouseDays) + ' shared · ' + decimal(r.larderDays) + ' in larders',
      days(r.unpreparedDays) + ' still to prepare'],
    ['Hungry now', hungry, ill + ' ill from hunger', count(cold, 'cold hearth')],
    ['Cottages', housing.completed, housing.occupied + ' occupied · ' + housing.vacant + ' vacant', housing.unfinished + ' unfinished'],
    ['Waiting for a home', housing.queue.length, housing.queue.length === 1 ? 'Household lodging' : 'Households lodging', housing.queue.length
      ? 'Longest wait ' + count(housing.queue[0].days, 'day') : 'No one waiting'],
  ];
  byId('stats').replaceChildren(...stats.map(([title, value, detail, extra]) => {
    const card = el('article', null, 'card');
    card.append(el('h3', title), el('strong', value), el('p', detail), el('p', extra));
    return card;
  }));

  const notices = byId('notices'), warnings = [], critical = [];
  if (r.readyDays != null && r.readyDays < 2) {
    if (r.readyDays < 1) critical.push('Less than a day of food is ready.');
    else warnings.push('Less than two days of food are ready.');
  }
  const dawn = history.days.slice(-2).findLast(d => d.missed != null);
  if (dawn?.missed) critical.push(count(dawn.missed, 'child', 'children') + ' missed breakfast on ' + dawn.date + '.');
  if (!housing.vacant && !housing.works.length)
    warnings.push('No cottage is vacant or under construction.' + (housing.spareProposed ? ' A spare is proposed.' : ''));
  if (housing.works.some(p => p.blocked)) warnings.push('Cottage work is waiting for timber.');
  for (const a of housing.queue) {
    if (a.risk === 'eligible') critical.push(a.name + ' may leave at dawn after ' + a.days + ' days lodging.');
    else if (a.risk === 'near') warnings.push(a.name + ' is nearing 60 days without a qualifying plan.');
    else if (a.days > 30) warnings.push(a.name + ' has waited ' + a.days + ' days for a home.');
  }
  for (const a of watch) {
    const flags = [];
    if (a.dawns >= 2) flags.push(a.dawns + ' hungry dawns in a row' + (a.dawns >= 4 && !a.sick ? ', at risk of leaving' : ''));
    if (a.hungry) flags.push('hunger at least 85 now');
    if (a.ill) flags.push('ill from hunger');
    if (a.cold) flags.push('cold hearth');
    if (a.discouraged) flags.push('low morale for three days');
    (a.dawns >= 4 || a.ill ? critical : warnings).push(a.name + ' · ' + flags.join(' · '));
  }
  notices.className = critical.length ? 'urgent' : warnings.length ? 'watch' : '';
  const list = el('ul');
  for (const message of critical) list.append(el('li', message, 'critical'));
  for (const message of warnings) list.append(el('li', message));
  notices.replaceChildren(el('h3', critical.length ? 'Needs attention' : warnings.length ? 'Keep an eye on' : 'No active warnings'));
  if (list.childElementCount) notices.append(list);
}

const scenarios = { expected: 'Cautious supply', recentWood: 'Recent firewood', poorFishing: 'Half catch', noSalmon: 'No salmon',
  harshWinter: '5°C colder', traveller: 'One more traveller' };
function forecast({ food }) {
  const { expected, recentWood } = food.scenarios;
  text('horizon', expected ? expected.days + ' village days' : '');
  const summary = !expected ? 'No current food demand to project.'
    : expected.shortOnDay === 0 ? 'Ready food is already below one day.'
    : !expected.shortDate ? 'The cautious estimate keeps at least a day in reserve.'
    : 'With cautious supplies, ready food could fall below one day on ' + expected.shortDate + '.'
      + (recentWood && !recentWood.shortDate ? ' At the recent firewood rate, it stays above that threshold.' : '');
  text('forecast', summary);
  const values = Object.entries(food.scenarios).map(([key, trial]) => [scenarios[key],
    el('span', days(trial.minimum), trial.minimum < 1 ? 'critical' : ''), trial.lowDay ? trial.lowDate : 'Today',
    trial.shortOnDay === 0 ? 'Today' : trial.shortDate ?? 'None']);
  const trials = byId('trials');
  trials.replaceChildren(table('Food reserve scenarios', ['Scenario', 'Low', 'Low date', 'Below 1 day'], values));
  if (food.firewood) {
    const { cautious, observed } = food.firewood;
    trials.append(el('p', 'The cautious forecast counts half the wood gathered per workday. Recent firewood changes only this rate, from '
      + decimal(cautious) + ' to ' + decimal(observed) + ' bundles per workday.', 'welfare-note'));
  }
  if (food.barn) {
    const { grain, capacity, winterTarget, flour } = food.barn;
    const stock = el('div', null, 'winter-stock');
    const barley = el('span'), oven = el('span');
    barley.append('Barley in barn · ', el('strong', grain + ' of ' + capacity));
    oven.append('Flour at oven · ', el('strong', flour));
    stock.append(barley, oven);
    trials.append(el('h3', 'Winter grain'), stock,
      el('p', 'The barn needs room for ' + winterTarget + ' measures of barley to supply half the winter diet as bread.', 'welfare-note'));
  }
  if (food.recovery?.length) {
    const details = el('details');
    details.open = food.recovery.some(row => row.waiting) || Boolean(food.grainDelivery?.waiting);
    details.append(el('summary', 'Recovered food'),
      el('p', 'Food moves to the shelves as space opens. Ready meals count immediately. Raw ingredients still need cooking or baking.'),
      table('Recovered food', ['Food', 'Restored', 'Stocked', 'Waiting'],
        food.recovery.map(row => [row.name, row.credited, row.credited - row.waiting, row.waiting])));
    if (food.grainDelivery?.added) {
      const { added, waiting, target } = food.grainDelivery;
      details.append(el('p', 'One-time delivery · ' + added + ' extra measures of barley to bring the barn to ' + target
        + ' after the refund. ' + (waiting ? waiting + ' awaiting space.' : 'Delivery complete.')));
    }
    trials.append(details);
  }
  const fuel = expected?.fuelDate ? ' In the cautious estimate, wood first limits heating or cooking on ' + expected.fuelDate + '.' : '';
  text('inputs', (food.historyDays < food.minimumHistory
    ? 'Only ' + count(food.historyDays, 'full day') + ' recorded. Future deliveries count after ' + food.minimumHistory + ' complete days.'
    : 'Based on ' + food.historyDays + ' complete days of deliveries.') + fuel);
}

const trades = { harvest: 'Field hand', mill: 'Miller', bake: 'Baker', cut: 'Woodcutter', weave: 'Weaver',
  mend: 'Carpenter', draw: 'Water carrier', fish: 'Fisher' };
function firewood({ firewood: w, cold, food }) {
  const root = byId('firewood');
  root.replaceChildren();
  if (!w) return;
  const { next, recent } = w;
  const stats = el('div', null, 'wood-stats');
  for (const [label, value, detail] of [
    ['Severe weather cover', count(w.days, 'day'), w.gap ? count(w.gap, 'more bundle') + ' for ' + w.goal + ' days' : 'Winter goal met'],
    ['Common pile', count(w.shared, 'bundle'), 'Today’s target ' + w.target + ' · Covered space ' + w.covered],
    ['At home', count(w.private, 'bundle'), w.ready + ' of ' + w.homes + ' cottages have a week’s fuel'],
    ['Cold at dawn', count(cold, 'hearth'), count(w.low.length, 'cottage') + ' below two bundles · ' + count(w.calls, 'call') + ' for help'],
  ]) {
    const stat = el('div');
    stat.append(el('h3', label), el('strong', value), el('p', detail));
    stats.append(stat);
  }
  root.append(stats);
  if (w.low.length) root.append(el('p', 'Low piles at ' +
    w.low.map(h => h.name + '’s (' + h.pile + ')').join(', ') + '.', 'wood-low'));
  const needed = next.shared + next.cooking, shortage = Math.max(0, needed - w.shared);
  root.append(el('p', 'Over the next ' + w.goal + ' mornings, heating should use ' + next.private + ' bundles at home and '
    + next.shared + ' from the common pile. Allowing ' + next.cooking + ' more for cooking, '
    + (shortage ? 'the village needs about ' + count(shortage, 'new bundle') + ' over ' + count(next.workdays, 'workday') + '.'
      : 'the common pile can cover both.'), 'wood-week'));
  const details = el('details');
  details.append(el('summary', 'Cutting, deliveries and reserve estimates'));
  if (recent.dawns) {
    const history = el('div', null, 'table-scroll');
    history.append(table('Firewood work', ['Work', 'Completed', 'Blocked'], [
      ['Cutting', count(recent.cut, 'shift') + ' · ' + count(recent.gathered, 'bundle'), recent.blocked],
      ['Carrying', recent.carried + ' home · ' + recent.helped + ' to neighbours', recent.failed],
    ]));
    details.append(el('p', 'Previous ' + count(recent.days, 'full day') + ' · ' + count(recent.cold, 'cold hearth') + ' across '
      + count(recent.dawns, 'recorded dawn') + (recent.dawns < recent.days ? ' · Partial records' : '')), history);
  } else details.append(el('p', 'No complete dawn records yet.'));
  if (food.firewood) {
    const { observed, cautious } = food.firewood;
    details.append(el('p', 'Over ' + count(next.workdays, 'workday') + ' the recent cutting rate would bring in about '
      + Math.floor(observed * next.workdays) + ' bundles, or ' + Math.floor(cautious * next.workdays) + ' at half that rate. Workers can stop earlier once stocked.'));
  }
  details.append(el('p', 'Severe weather cover assumes no further cutting, one bundle per occupied hearth each day and '
    + w.kitchen + ' for cooking. Each pile serves only its own home. Residents still need to carry common wood to low hearths. '
    + 'The weekly estimate uses the forecast weather and excludes building and craft work. Extra bundles can be stacked outside.'));
  root.append(details);
}

function arrivals({ arrival: a, adults, food, watch }) {
  const f = food.entry, healthy = !food.recentShortage && !watch.some(person => person.hungry);
  const ordinarySafe = food.scenarios.traveller?.shortDate === null;
  const checks = [
    ['Population', adults < a.limit, adults + ' / ' + a.limit + ' adults'],
    ['Hall beds', a.occupied < a.hallBeds, a.occupied + ' / ' + a.hallBeds + ' in use'],
    ['Travel season', a.inSeason, 'March–October'],
    ['Since last arrival', !a.remaining, a.remaining ? (a.remaining < 1440 ? Math.ceil(a.remaining / 60) + 'h' : days(a.remaining / 1440)) + ' left' : 'Enough time'],
    ['Field capacity', a.capacity >= adults + 1, Math.floor(a.capacity) + ' places for ' + (adults + 1)],
    ['Hunger check', healthy, healthy ? 'Clear' : food.recentShortage ? 'Recent shortage' : 'Hungry now'],
    ['Ready with pack', f.withPack >= f.readyTarget, target(f.withPack, f.readyTarget)],
    ['Shared food', f.commonDays >= f.sharedTarget, target(f.commonDays, f.sharedTarget)],
    ['Food outlook', f.safe || ordinarySafe, f.trade ? 'With ' + trades[f.trade].toLowerCase() : ordinarySafe ? 'Enough' : 'Below one day'],
  ];
  const gate = byId('gate');
  gate.className = 'tag' + (a.eligible ? '' : ' paused');
  gate.textContent = a.eligible ? 'Eligible' : 'On hold';
  byId('checks').replaceChildren(...checks.map(([name, passed, detail]) => {
    const row = el('div', null, 'gate-row');
    row.append(el('span', name), el('span', detail), el('strong', passed ? 'Pass' : 'Hold', passed ? '' : 'held'));
    return row;
  }));
  text('trade', (f.trade ? 'Needed to cover the shortfall' : 'Likely trade') + ' · ' + trades[a.trade] + (f.trade ? '' : ' (ties possible)'));
}

function housing({ housing: h, history, arrival }) {
  text('hall', 'Hall beds ' + arrival.occupied + ' / ' + arrival.hallBeds + ' occupied');
  const node = byId('housing');
  node.replaceChildren(el('h3', 'Households waiting'));
  if (!h.queue.length) node.append(el('p', 'Everyone has a permanent home.'));
  for (const q of h.queue) {
    const row = el('div', null, 'lodging');
    row.append(el('strong', q.name), el('span', count(q.days, 'day'), q.risk ? 'critical' : ''),
      el('p', q.home + ' · ' + q.plan + (q.supporters == null ? '' : ' · ' + count(q.supporters, 'supporter'))));
    node.append(row);
  }
  node.append(el('h3', 'Cottage work · ' + h.timber + ' timber in store'));
  if (!h.works.length) node.append(el('p', h.spareProposed ? 'A spare cottage is proposed.' : 'No cottages under construction.'));
  for (const p of h.works) {
    const row = el('div', null, 'lodging');
    row.append(el('strong', p.name), el('span', p.blocked ? 'Waiting for timber' : count(p.builders, 'builder') + ' assigned',
      p.blocked ? 'critical' : ''), el('p', p.labour + ' labour units and ' + p.wood + ' timber left · Day ' + (p.days + 1)));
    node.append(row);
  }
  const causes = { hungry: 'hunger', unhoused: 'housing', nursed: 'illness', died: 'death' };
  const exits = Object.entries(history.exits).map(([how, n]) => n + ' ' + (causes[how] ?? how));
  node.append(el('h3', 'Last ' + count(history.days.length, 'village day')),
    el('p', count(history.arrivals, 'adult arrival') + ' · ' + (exits.length ? 'Departures by cause — ' + exits.join(', ') : 'No departures')),
    el('p', history.moved ? count(history.moved, 'adult housed', 'adults housed') + ' · Average wait ' + days(history.wait)
      : 'No recorded move-ins to estimate a wait.'));
}

function weeklyComparison(weeks) {
  const node = byId('weeks');
  node.replaceChildren();
  if (!weeks?.some(w => w.known)) {
    node.append(el('p', 'The first comparison will appear after a village day with recorded opportunities ends.'));
    return;
  }
  const field = (label, value) => [label, ...weeks.map(w => w.known ? value(w) : '—')];
  const scroll = el('div', null, 'table-scroll');
  const span = w => w.days ? w.first + ' – ' + w.last : 'No records';
  scroll.append(table('Time of their own', ['Village days', ...weeks.map(span)], [
    field('Choices measured', w => w.known + ' / ' + w.fresh),
    field('Interest available', w => w.available),
    field('Time with an offer', w => score(w.opportunity) + ' min'),
    field('Time on interests', w => score(w.interests) + ' min'),
    field('Excluding exploration', w => score(w.otherInterests) + ' min'),
    field('Leisure & visits', w => score(w.company) + ' min'),
    field('Took up an interest', w => w.participants + ' / ' + w.people),
    field('Checks & requests', w => decimal(w.supply)),
    field('Waiting to decide', w => decimal(w.wait) + ' min'),
    field('Walks completed', w => w.walks),
    field('Following a plan', w => w.follow),
    field('Turned back', w => w.interrupted),
    field('Explored on 2+ days', w => w.returned),
    field('Revisited a place', w => w.samePlace),
    field('Kept up one plan', w => w.repeatPlan),
    field('Stamina / morale', w => score(w.stamina) + ' / ' + score(w.morale)),
    field('Broken promises', w => w.broken),
    field('Dawns recorded', w => w.dawns + ' / 7'),
    field('Hungry adult mornings', w => w.hungry),
    field('Hunger lasting 2+ hours', w => w.monitoredDays ? w.longHunger + ' (' + w.monitoredDays + '/7 days)' : '—'),
    field('Missed breakfasts', w => w.missed)
  ]));
  node.append(scroll, el('p', 'The last two weeks exclude today. Minutes and checks are per resident per day with a measured choice. Time with an offer counts up to an hour after a suitable interest was offered. Time spent includes travel, up to three hours per choice. The two estimates can overlap.'),
    el('p', 'Revisits and plans count residents who completed a walk to the same place or followed one plan on different days. Checks and requests include inspections, reviews and reports.'),
    el('p', 'A hungry spell counts once when an adult spends two hours in a row at hunger 85 or above. Only fully observed days count. A dash means there are no readings.'));
}

const views = {
  reserves: { title: 'Reserves', labels: { ready: 'Ready', shared: 'Shared', larders: 'Larders' },
    note: 'Days of food at dawn. Ready food includes shared stores and private larders. Unprepared ingredients still need labour and fuel.' },
  meals: { title: 'Meals', labels: { made: 'Produced', eaten: 'Eaten', spoiled: 'Spoiled' },
    note: 'Ready portions delivered, eaten or lost, including household spoilage. Portions vary in size. Earlier dates without full stock coverage show recorded counts only.' },
  hunger: { title: 'Hunger', labels: { hungry: 'Hungry adults', missed: 'Missed breakfasts' },
    note: 'Adults at hunger 85 or above at dawn and child breakfasts missed. Five hungry dawns in a row can cause an adult without an illness to leave.' },
  spirits: { title: 'Wellbeing', labels: { stamina: 'Stamina', morale: 'Morale' },
    note: 'Average of each adult’s last recorded fresh decision each day. Low morale means 50 or less now and in each of the previous three daily samples.' },
  time: { title: 'Time use', labels: { necessities: 'Food, water & fuel', social: 'Company', pastimes: 'Interests', creative: 'Songs & crafts', festival: 'Festivals', other: 'Other' },
    note: 'Estimated share of recorded active time. Company includes leisure. Rest and known decision waits are excluded. Each activity counts for up to three hours.' },
};
const colours = ['#216758', '#b87924', '#607fa3', '#915674', '#bb5035', '#a3afa3'];
function drawHistory(chart, history, view) {
  const { labels, note } = views[view], keys = Object.keys(labels), time = view === 'time';
  const rows = history.days.map(day => {
    const total = day.time && Object.values(day.time).reduce((a, b) => a + b, 0);
    const data = keys.map(k => time ? total ? day.time[k] * 100 / total : null : day[k] ?? null);
    return { date: day.date, data, partial: day.partial, limited: view === 'meals' && !day.complete, samples: day.samples };
  });
  const hasData = rows.some(row => row.data.some(v => v != null));
  text('period', count(rows.length, 'village day') + ' · Today partial');
  text('note', (hasData ? '' : 'No readings yet. ') + note);
  const extra = view === 'spirits' ? ['Adults'] : [];
  const tableRows = rows.slice().reverse().map(row => [
    row.date + (row.partial ? ' (today)' : row.limited ? ' (partial)' : ''),
    ...row.data.map(v => v == null ? '—' : ['meals', 'hunger'].includes(view) ? v : decimal(v) + (time ? '%' : '')),
    ...(extra.length ? [row.samples] : []),
  ]);
  byId('data').replaceChildren(table(views[view].title, ['Date', ...Object.values(labels), ...extra], tableRows),
    el('p', 'A dash indicates a missing reading.'));
  if (!chart) return;
  const bars = time || view === 'meals' || view === 'hunger';
  chart.setOption({
    animation: false, color: colours, textStyle: { fontFamily: 'system-ui', color: '#455b54' },
    grid: { left: 4, right: 22, top: 16, bottom: 42, containLabel: true },
    legend: { type: 'scroll', bottom: 0, itemWidth: 12, itemHeight: 8, icon: 'roundRect' },
    tooltip: { trigger: 'axis', confine: true, renderMode: 'richText', valueFormatter: n => n == null ? '—' : decimal(n) + (time ? '%' : '') },
    xAxis: { type: 'category', data: rows.map(r => r.date), boundaryGap: bars, axisLabel: { hideOverlap: true }, axisTick: { show: false } },
    yAxis: { type: 'value', min: 0, max: time || view === 'spirits' ? 100 : undefined,
      axisLabel: { formatter: time ? '{value}%' : '{value}' }, splitLine: { lineStyle: { color: '#dfe5dc' } } },
    series: keys.map((k, i) => ({
      name: labels[k], data: rows.map(r => r.data[i] == null ? null : Number(r.data[i].toFixed(3))),
      type: bars ? 'bar' : 'line', stack: time ? 'time' : undefined, barMaxWidth: 24, symbol: 'circle', symbolSize: 5,
      lineStyle: { width: i ? 2 : 3 }, areaStyle: view === 'reserves' && !i ? { opacity: .08 } : undefined,
    })),
  }, true);
}

export function welfarePanel(api, signOut) {
  let view = 'reserves', chart, data, generation = 0, pending = false, checked = 0;
  const plot = byId('chart');
  const observer = new ResizeObserver(() => { if (plot.clientWidth) chart?.resize(); });
  function renderView() {
    for (const button of byId('views').children) button.setAttribute('aria-pressed', String(button.value === view));
    if (!data) return;
    if (!chart && window.echarts && plot.clientWidth) {
      chart = window.echarts.init(plot);
      observer.observe(plot);
    }
    drawHistory(chart, data.history, view);
    if (!chart) byId('details').open = true;
  }
  for (const [key, { title }] of Object.entries(views)) {
    const button = el('button', title);
    button.type = 'button';
    button.value = key;
    button.onclick = () => { view = key; renderView(); };
    byId('views').append(button);
  }
  return {
    async refresh() {
      if (pending || Date.now() - checked < 60000) {
        if (data && !chart && plot.clientWidth) renderView();
        return;
      }
      const started = generation;
      pending = true;
      if (!data) text('message', 'Reading the village records…');
      try {
        const result = await api('welfare');
        if (started !== generation) return;
        data = result;
        text('date', 'Day ' + data.day + ' · ' + data.date);
        text('updated', 'Checked ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        overview(data);
        weeklyComparison(data.history.weeks);
        forecast(data);
        firewood(data);
        housing(data);
        arrivals(data);
        byId('content').hidden = false;
        renderView();
        text('message', '');
        checked = Date.now();
      } catch (error) {
        if (started !== generation) return;
        if (error.status === 401) return signOut();
        text('message', 'Welfare could not be refreshed. ' + (data ? 'These figures may be out of date. ' : '') + 'Retrying shortly. Reports remain available.');
        checked = Date.now() - 45000;
      } finally {
        if (started === generation) pending = false;
      }
    },
    clear() {
      generation++;
      observer.disconnect();
      chart?.dispose();
      chart = data = null;
      pending = false;
      checked = 0;
      view = 'reserves';
      byId('content').hidden = true;
      byId('content').querySelectorAll('details').forEach(item => { item.open = false; });
      for (const id of ['date', 'updated', 'message', 'stats', 'notices', 'chart', 'data', 'weeks', 'period', 'note',
        'horizon', 'forecast', 'trials', 'inputs', 'firewood', 'hall', 'housing', 'gate', 'checks', 'trade']) byId(id).replaceChildren();
    },
  };
}
