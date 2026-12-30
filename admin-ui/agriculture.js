const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const monthOptions = months.map((name, i) => ({ id: i + 1, name }));
const planningFields = [
  ['targetDays', 'Reserve target (days)', 0, 365], ['maxFields', 'Total field limit', 0, 32],
  ['annualLimit', 'New fields per year', 0, 12], ['shifts', 'Clearing shifts', 1, 365],
  ['crew', 'Field crew limit', 1, 20], ['wood', 'Wood per field', 0, 100],
  ['yieldPercent', 'Poor crop yield (%)', 0, 100], ['fishPercent', 'Poor fishing (%)', 0, 100],
];
const plotFields = [
  ['plots', 'Extra beds per site', 0, 12], ['crew', 'Workers per site', 1, 12],
  ['clearMinutes', 'Minutes to clear a bed', 10, 180], ['clearWood', 'Wood per bed', 0, 10],
];
const cropFields = [
  ['maturity', 'Days to maturity', 1, 365], ['ripeDays', 'Days ripe', 1, 365],
  ['rotationDays', 'Days before replanting', 0, 730], ['seedGrain', 'Grain per sowing', 0, 10],
  ['minutes', 'Minutes per job', 10, 180], ['base', 'Base portions', 1, 128],
  ['tended', 'Tended portions', 1, 128], ['sensitivity', 'Weather sensitivity (%)', 0, 100],
];
const foodFields = [
  ['capacity', 'Hall capacity', 1, 256], ['shelfDays', 'Freshness period (days)', 1, 365],
  ['hungerRelief', 'Hunger relief', 15, 55], ['reserve', 'Hold back (portions)', 0, 256],
  ['urgentHunger', 'Release for hunger at', 1, 85], ['releaseHours', 'Hours before freshness period ends', 0, 168],
];
const trialFields = [
  ['deaths', 'Deaths'], ['departures', 'Departures'], ['missedBreakfasts', 'Missed child breakfasts'],
  ['hungryAdults', 'Hungry adult mornings'], ['lowReserves', 'Dawns below one day of food'], ['harvested', 'Harvested'],
  ['eaten', 'Crop portions eaten directly'], ['waste', 'Spoiled crop portions'], ['workerHours', 'Farm hours'], ['otherWorkHours', 'Other work hours'],
];

function element(tag, text = '', className = '') {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = className;
  return el;
}

function button(text, action) {
  const el = element('button', text);
  el.type = 'button';
  el.onclick = action;
  return el;
}

function group(title, note) {
  const box = element('fieldset');
  box.append(element('legend', title));
  if (note) box.append(element('p', note, 'chart-note'));
  return box;
}

function field(row, key, title, attrs = {}, options) {
  const check = attrs.type === 'checkbox';
  const label = element('label', check ? '' : title, check ? 'farm-choice' : '');
  const control = element(options ? 'select' : 'input');
  if (options) {
    if (!options.some(o => o.id === row[key])) control.append(new Option('Unavailable · ' + row[key], row[key]));
    for (const option of options) control.append(new Option(option.name, option.id));
  }
  Object.assign(control, { name: key, required: !check && !options, ...attrs });
  if (check) control.checked = row[key];
  else control.value = row[key];
  control.oninput = () => {
    row[key] = check ? control.checked : typeof row[key] === 'number' ? Number(control.value) : control.value;
  };
  label.append(control);
  if (check) label.append(title);
  return label;
}

function numbers(row, fields) {
  const grid = element('div', '', 'catalog-fields');
  for (const [key, title, min, max] of fields) grid.append(field(row, key, title, { type: 'number', min, max }));
  return grid;
}

function calendar(row, key, title) {
  const box = group(title);
  box.className = 'farm-months';
  for (const { name, id } of monthOptions) {
    const label = element('label', '', 'farm-choice');
    const input = element('input');
    input.type = 'checkbox';
    input.checked = row[key].includes(id);
    input.oninput = () => {
      row[key] = input.checked ? [...row[key], id].sort((a, b) => a - b) : row[key].filter(m => m !== id);
      if (key !== 'months') box.querySelector('input').setCustomValidity(row[key].length ? '' : 'Choose at least one month.');
    };
    label.append(input, name);
    box.append(label);
  }
  return box;
}

function cropEditor(row, data, remove) {
  const box = element('details', '', 'farm-crop');
  const title = element('summary');
  const update = () => {
    const site = data.sites.find(s => s.id === row.site)?.name ?? row.site;
    title.textContent = (row.name || 'New crop') + ' · ' + site + ' · ' + row.maturity + ' days to maturity';
    box.querySelector('[name=tended]').min = Math.max(1, row.base);
    box.querySelector('[name=reserve]').max = row.capacity;
    box.querySelector('[name=capacity]').min = row.preserve ? 2 : 1;
  };
  box.oninput = update;
  const identity = element('div', '', 'catalog-fields');
  const optional = values => [{ id: '', name: 'None' }, ...values];
  identity.append(
    field(row, 'name', 'Food name', { pattern: '\\p{L}[\\p{L} \\-]{1,47}', title: 'Use 2–48 letters, spaces or hyphens. Begin with a letter.' }),
    field(row, 'slug', 'Crop ID', { pattern: '[a-z][a-z0-9\\-]{1,30}', title: 'Start with a lowercase letter. Use 2–31 lowercase letters, digits or hyphens.' }),
    field(row, 'site', 'Growing site', {}, data.sites),
    field(row, 'workers', 'Eligible residents', {}, [{ id: 'harvest', name: 'Harvest workers' }, { id: 'all', name: 'All eligible workers' }]),
    field(row, 'skill', 'Skill to sow', {}, optional(data.skills)),
    field(row, 'tool', 'Tool to sow', {}, optional(data.tools)),
  );
  const food = group('Hall storage', 'Urgent meals and older batches can release held portions early. Stored food keeps indefinitely.');
  const stock = numbers(row, foodFields);
  stock.append(field(row, 'releaseMonth', 'Release in', {}, monthOptions));
  food.append(stock, field(row, 'cottages', 'Allow cottage collection', { type: 'checkbox' }),
    field(row, 'preserve', 'Offer a preservation recipe', { type: 'checkbox' }));
  box.append(title, identity, element('p', 'The crop ID identifies the food in the catalog. Changing it creates a separate food.', 'chart-note'), calendar(row, 'sow', 'Sowing months'), calendar(row, 'harvest', 'Harvest months'),
    numbers(row, cropFields), food, button('Remove from draft', remove));
  update();
  return box;
}

function comparison(caption, columns, rows) {
  const wrap = element('div', '', 'table-scroll');
  const table = element('table');
  table.createCaption().textContent = caption;
  const header = table.createTHead().insertRow();
  for (const column of columns) header.append(element('th', column));
  const body = table.createTBody();
  for (const [name, ...values] of rows) {
    const row = body.insertRow();
    row.append(element('th', name));
    for (const value of values) row.insertCell().textContent = value?.toLocaleString(undefined, { maximumFractionDigits: 2 }) ?? '—';
  }
  wrap.append(table);
  return wrap;
}

function outlook(report) {
  const block = element('div');
  if (!report) return element('p', 'No forecast available.', 'chart-note');
  const row = (name, run) => [name, run.current.minimum, run.expanded.minimum, run.extraDays];
  block.append(
    comparison('Lowest food reserve over ' + report.days + ' days', ['Conditions', 'Current land (days)', 'One more field (days)', 'Extra days'],
      [row('Normal', report.normal), row('Poor', report.poor)]),
    element('p', report.summary),
    element('p', (report.canPropose ? 'Forecast supports a proposal' : 'No proposal indicated') + ' · ' + report.fields + ' fields · ' + report.approvedThisYear
      + ' approved this year · ' + (report.completionDays > report.days ? 'completion beyond forecast' : report.completionDays + ' days to complete a field') + '. Negative reserves show unmet demand.', 'chart-note'),
  );
  return block;
}

function changes(before, after) {
  const list = element('ul');
  function describe(old, next, fields, prefix = '') {
    for (const [key, title] of fields) {
      const format = v => Array.isArray(v) ? v.map(m => months[m - 1]).join(', ') || 'None'
        : typeof v === 'boolean' ? v ? 'On' : 'Off' : v || (v === 0 ? '0' : 'None');
      const value = row => format(key === 'cottages' && row ? Boolean(row[key]) : row?.[key]);
      if (value(old) !== value(next)) list.append(element('li',
        prefix + title + ' · ' + (old ? value(old) + ' → ' : '') + value(next)));
    }
  }
  describe(before, after, [['enabled', 'Agriculture'], ['sharedGarden', 'Shared garden work'], ...plotFields]);
  describe(before.planning, after.planning, [['months', 'Planning months'], ...planningFields]);
  for (const crop of before.crops) {
    if (!after.crops.some(c => c.slug === crop.slug)) list.append(element('li', 'Retire ' + crop.name + ' (' + crop.slug + ')'));
  }
  for (const crop of after.crops) {
    const previous = before.crops.find(c => c.slug === crop.slug);
    describe(previous, crop, [['name', 'Food'], ['site', 'Site'], ['workers', 'Workers'], ['skill', 'Skill'], ['tool', 'Tool'],
      ['sow', 'Sowing'], ['harvest', 'Harvest'], ...cropFields, ...foodFields, ['releaseMonth', 'Release month'],
      ['cottages', 'Cottage collection'], ['preserve', 'Preservation']],
    crop.slug + ' · ');
  }
  if (!list.children.length) list.append(element('li', 'No settings changed.'));
  return list;
}

export function agriculturePanel(api, onPublish) {
  const panel = document.getElementById('agriculture');
  const editor = document.getElementById('farm-editor');
  const status = document.getElementById('farm-status');
  const review = document.getElementById('farm-preview');
  let data, generation = 0;

  function reset(message = '') {
    generation++;
    review.hidden = true;
    review.replaceChildren();
    status.className = '';
    status.textContent = message;
    return generation;
  }

  function fail(error) {
    reset(error.message);
    status.className = 'failed';
    status.focus();
  }

  async function load(message = '') {
    const request = reset('Loading agriculture settings…');
    data = null;
    editor.replaceChildren();
    try {
      const response = await api('agriculture');
      if (request !== generation) return;
      data = response;
      render();
      status.textContent = message;
    } catch (error) {
      if (request === generation) {
        data = null;
        fail(error);
        editor.replaceChildren(button('Retry', () => load()));
      }
    }
  }

  function render() {
    const draft = structuredClone(data.config);
    const form = element('form');
    const policy = group('Field proposals', 'Leave all months clear to skip forecast checks. Poor yields apply only to the forecast.');
    policy.append(numbers(draft.planning, planningFields), calendar(draft.planning, 'months', 'Planning months'));
    const plots = group('Garden work and new beds', 'Several beds can grow the same crop. Existing plantings can finish after new opportunities close.');
    plots.append(numbers(draft, plotFields), field(draft, 'sharedGarden', 'Open existing garden and orchard work to harvest workers', { type: 'checkbox' }));
    const crops = element('div', '', 'farm-crops');
    const actions = element('div', '', 'farm-actions');
    const count = element('span');
    const add = button('Add crop', () => {
      reset();
      const crop = { ...structuredClone(data.defaultCrop), slug: '', name: '', site: data.sites[0].id };
      draft.crops.push(crop);
      const box = appendCrop(crop);
      box.open = true;
      box.querySelector('input').focus();
    });
    function updateCount() {
      add.disabled = draft.crops.length >= 12 || !data.sites.length;
      count.textContent = data.sites.length ? draft.crops.length + ' of 12 crops' : 'No eligible sites';
    }
    function appendCrop(crop) {
      const box = cropEditor(crop, data, () => {
        reset();
        draft.crops.splice(draft.crops.indexOf(crop), 1);
        box.remove();
        updateCount();
        add.focus();
      });
      crops.append(box);
      updateCount();
      return box;
    }
    draft.crops.forEach(appendCrop);
    updateCount();
    actions.append(add, count);
    const submit = element('button', 'Preview and test', 'primary');
    const controls = element('div', '', 'farm-actions');
    controls.append(submit, button('Discard draft and reload', () => load()));
    form.append(field(draft, 'enabled', 'Offer new agricultural opportunities', { type: 'checkbox' }), policy, plots, actions, crops, controls);
    form.oninput = () => reset();
    form.addEventListener('invalid', event => {
      const box = event.target.closest('.farm-crop');
      if (box) box.open = true;
    }, true);
    form.onsubmit = event => {
      event.preventDefault();
      preview({ draft });
    };
    const history = element('details', '', 'farm-history');
    history.append(element('summary', 'Revision history · ' + data.history.length));
    for (const row of data.history) {
      const line = element('div', '', 'farm-actions');
      line.append(element('span', 'Revision ' + row.revision + ' · ' + row.at + ' · ' + row.operator + ' · ' + row.reason),
        button('Preview restore to before revision ' + row.revision, () => preview({ restore: row.revision })));
      history.append(line);
    }
    const progress = element('details');
    progress.append(element('summary','Village activity · ' + (data.beds?.length ?? 0) + ' beds cleared'));
    if (data.activity) progress.append(element('p',data.activity));
    if (data.beds?.length) progress.append(comparison('Growing plots', ['Bed','Crop','Stage','Harvested'],
      data.beds.map(b => [b.name,b.crop,b.stage,b.picked])));
    if (data.reserves?.length) progress.append(comparison('Hall stock', ['Crop','Portions','Held','Release'],
      data.reserves.map(r => [r.name,r.amount,r.held,r.release])));
    editor.replaceChildren(element('h3', 'Active revision ' + data.revision + ' · Catalog ' + data.catalogRevision),
      progress, outlook(data.outlook), form, history);
  }

  async function preview(selection) {
    const request = reset('Testing both versions on private copies of the village…');
    const body = { expected: data.revision, catalogRevision: data.catalogRevision, ...selection };
    try {
      const result = await api('agriculture/preview', body);
      if (request !== generation) return;
      const { trial, config, hash } = result;
      const title = element('h3', selection.restore ? 'Restore settings from before revision ' + selection.restore : 'Review draft');
      title.id = 'farm-review';
      title.tabIndex = -1;
      const form = element('form');
      const reason = { reason: '' };
      const actions = element('div', '', 'farm-actions');
      actions.append(element('button', selection.restore ? 'Publish restore' : 'Publish draft', 'primary'),
        button('Cancel preview', () => reset()));
      form.append(field(reason, 'reason', 'Reason for this revision', { maxLength: 300, pattern: '.*\\S.*' }), actions);
      form.onsubmit = event => {
        event.preventDefault();
        publish({ ...body, hash, reason: reason.reason.trim() });
      };
      const rows = trialFields.map(([key, label]) => [label, trial.current[key], trial.draft[key]]);
      for (const [key, label] of [['clearPlot', 'Beds cleared'], ['sowPlot', 'Sowings'], ['tendPlot', 'Tending jobs'], ['reapPlot', 'Reapings']]) {
        rows.push([label, trial.current.shifts[key], trial.draft.shifts[key]]);
      }
      review.replaceChildren(title, changes(data.config, config), outlook(result.outlook),
        comparison(trial.days + '-day private trial', ['Measure', 'Current', 'Proposed'], rows),
        element('p', 'Both runs start from the same save with mortality enabled. A short trial may miss later harvests. Publish within 30 minutes or test again.', 'chart-note'), form);
      status.textContent = '';
      review.hidden = false;
      title.focus();
    } catch (error) {
      if (request === generation) fail(error);
    }
  }

  async function publish(body) {
    const request = reset('Publishing agriculture settings…');
    editor.inert = true;
    try {
      const result = await api('agriculture/publish', body);
      if (request !== generation) return;
      editor.inert = false;
      onPublish();
      await load('Published agriculture revision ' + result.revision + ' · ' + result.at);
    } catch (error) {
      if (request === generation) {
        editor.inert = false;
        fail(error);
      }
    }
  }

  panel.addEventListener('toggle', () => {
    if (panel.open && !panel.hidden && !data) load();
  });
  return {
    auth(viewer) {
      reset();
      data = null;
      editor.inert = false;
      editor.replaceChildren();
      panel.open = false;
      panel.hidden = viewer?.role !== 'operator';
    },
  };
}
