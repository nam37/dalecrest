const $ = id => document.getElementById(id);

function text(tag, value) {
  const node = document.createElement(tag);
  node.textContent = value;
  return node;
}

function button(label, run) {
  const node = text('button', label);
  node.type = 'button';
  node.addEventListener('click', run);
  return node;
}

const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const numeric = ['capacity', 'firstMonth', 'lastMonth', 'harvest', 'regrowDays', 'duration', 'shelfDays', 'hungerRelief'];

function cropSummary(food) {
  return food.name + ' · Managed in Agriculture · ' + (food.active ? 'Open to planting' : 'Closed to new plantings')
    + ' · Hall capacity ' + food.capacity + ' · Freshness period ' + food.shelfDays + ' days';
}

export function commodityTools(api, onPublish) {
  let viewer, config, pending, activityRequest = 0, draftRequest = 0;
  const editor = $('catalog-editor'), form = $('catalog-form'), publish = $('catalog-publish');
  const records = $('commodity-records');
  let trigger;

  function clearActivity() {
    activityRequest++;
    records.hidden = true;
    $('commodity-record-list').replaceChildren();
  }

  function recordButton(id, day, label, heading) {
    return button(label, async event => {
      trigger = event.currentTarget;
      const request = ++activityRequest;
      records.hidden = false;
      $('commodity-record-title').textContent = heading + ' records';
      $('commodity-record-title').focus();
      $('commodity-record-list').replaceChildren();
      $('commodity-record-message').textContent = 'Loading records…';
      try {
        const result = await api('commodities/activity?' + new URLSearchParams({ item: id, day }));
        if (request !== activityRequest) return;
        $('commodity-record-list').replaceChildren(...result.records.map(row => text('li', row.at + ' · ' + row.description)));
        $('commodity-record-message').textContent = !result.available ? 'This date or commodity is unavailable.'
          : result.truncated ? 'Showing the latest 60 records.' : result.records.length ? '' : 'No movement or shortage was recorded.';
      } catch (error) {
        if (request === activityRequest) $('commodity-record-message').textContent = error.message;
      }
    });
  }

  $('close-commodity-records').addEventListener('click', () => {
    clearActivity();
    trigger?.focus();
  });

  function shortages(rows, stocks = []) {
    $('commodity-shortages').hidden = !rows?.length;
    $('commodity-shortage-list').replaceChildren(...(rows ?? []).map(row => {
      const name = stocks.find(item => item.id === row.item)?.name ?? row.item;
      const li = text('li', name + ' · ' + row.shifts + (row.shifts === 1 ? ' blocked shift ' : ' blocked shifts '));
      li.append(recordButton(row.item, row.day, 'Latest records', name));
      return li;
    }));
  }

  function clearPreview() {
    pending = null;
    draftRequest++;
    $('catalog-preview').hidden = true;
    publish.reset();
  }

  async function loadCatalog() {
    const currentViewer = viewer;
    config = null;
    form.hidden = true;
    $('catalog-history').hidden = true;
    $('catalog-message').textContent = 'Loading the active catalog…';
    try {
      const result = await api('commodities/catalog');
      if (currentViewer !== viewer) return;
      config = result;
      for (const [field, values] of [['site', config.sites], ['worker', config.residents]]) {
        const select = form.elements.namedItem(field), selected = select.value;
        select.replaceChildren(new Option('Choose…', ''), ...values.map(row => new Option(row.name, row.id)));
        if (values.some(row => row.id === selected)) select.value = selected;
      }
      $('catalog-revision').textContent = 'Active revision ' + config.revision;
      $('catalog-active').replaceChildren(...config.foods.map(food =>
        text('li', food.agriculture ? cropSummary(food) : food.name + ' · ' + (food.active ? 'Active' : 'Retired from harvesting'))));
      $('catalog-history-list').replaceChildren(...config.history.map(row => {
        const item = text('li', 'Revision ' + row.revision + ' · ' + row.at + ' · ' + row.operator + ' · ' + row.reason + ' ');
        item.append(button('Preview restore', () => preview({ expected: config.revision, restore: row.revision })));
        return item;
      }));
      form.hidden = false;
      $('catalog-history').hidden = false;
      $('catalog-message').textContent = '';
    } catch (error) {
      if (viewer === currentViewer) $('catalog-message').textContent = error.message;
    }
  }

  async function preview(selection) {
    clearPreview();
    const request = draftRequest;
    $('catalog-message').textContent = 'Checking the proposed revision…';
    try {
      const result = await api('commodities/preview', selection);
      if (request !== draftRequest) return;
      pending = { ...selection, hash: result.hash };
      $('catalog-preview-list').replaceChildren(...result.changes.map(food => {
        if (food.agriculture) return text('li', cropSummary(food));
        if (!food.active) return text('li', food.name + ' will stop being offered for gathering and preserving. Stock and work already on the way stay in the village.');
        const site = config.sites.find(row => row.id === food.site)?.name ?? food.site;
        const worker = config.residents.find(row => row.id === food.worker)?.name ?? food.worker;
        const timing = months[food.firstMonth - 1] + ' through ' + months[food.lastMonth - 1];
        return text('li', food.name + ' · ' + worker + ' at ' + site + ' · ' + timing + ' · ' + food.harvest
          + ' portions per harvest in ' + food.duration + ' minutes, every ' + food.regrowDays + ' village days when in season'
          + ' · Hall capacity ' + food.capacity + ' · freshness period ' + food.shelfDays + ' days · relieves ' + food.hungerRelief + ' hunger'
          + (food.preserve ? ' · Preservation recipe included.' : '.'));
      }));
      $('catalog-preview').hidden = false;
      $('catalog-message').textContent = 'Reviewed against revision ' + result.revision + '.';
    } catch (error) {
      if (request === draftRequest) $('catalog-message').textContent = error.message;
    }
  }

  editor.addEventListener('toggle', () => { if (editor.open && viewer?.role === 'operator' && !config) void loadCatalog(); });
  form.addEventListener('input', clearPreview);
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!config) return;
    const draft = Object.fromEntries(new FormData(form));
    for (const field of numeric) draft[field] = Number(draft[field]);
    draft.preserve = form.elements.namedItem('preserve').checked;
    void preview({ expected: config.revision, draft });
  });
  $('catalog-cancel').addEventListener('click', clearPreview);
  publish.addEventListener('submit', async event => {
    event.preventDefault();
    if (!pending) return;
    const currentViewer = viewer, request = { ...pending, reason: new FormData(publish).get('reason') };
    clearPreview();
    try {
      const result = await api('commodities/publish', request);
      if (currentViewer !== viewer) return;
      form.reset();
      await loadCatalog();
      if (currentViewer !== viewer) return;
      $('catalog-message').textContent = 'Published revision ' + result.revision + ' · ' + result.at;
      onPublish();
    } catch (error) {
      if (currentViewer !== viewer) return;
      await loadCatalog();
      if (currentViewer === viewer) $('catalog-message').textContent = error.message;
    }
  });

  function auth(account) {
    viewer = account;
    config = null;
    clearPreview();
    clearActivity();
    shortages();
    editor.open = false;
    editor.hidden = account?.role !== 'operator';
    form.hidden = true;
    $('catalog-history').hidden = true;
  }

  function catalogChanged() {
    clearPreview();
    config = null;
    if (editor.open && viewer?.role === 'operator') void loadCatalog();
  }

  return { auth, recordButton, shortages, catalogChanged };
}
