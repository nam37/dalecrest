const el = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
const byId = id => document.getElementById(id);
const query = params => 'interactions?' + new URLSearchParams(params);
const recordLink = (view, id) => {
  const a = el('a', (view === 'event' ? 'Event ' : 'Decision ') + id);
  a.href = './api/' + query({ view, id });
  a.target = '_blank';
  a.rel = 'noopener';
  return a;
};
function eventLink(record) {
  const link = recordLink('event', record.id);
  if (record.chronicle) {
    link.href = record.chronicle;
    link.textContent = 'Chronicle entry ' + record.id;
  }
  return link;
}
function button(label, click) {
  const b = el('button', label);
  b.type = 'button';
  b.addEventListener('click', click);
  return b;
}
function pager(data, offset, load) {
  const nav = el('div', null, 'interaction-paging');
  if (!offset && data.next == null) return nav;
  const back = button('Previous', () => load(Math.max(0, offset - 8)));
  const next = button('Next', () => load(data.next));
  back.disabled = !offset;
  next.disabled = data.next == null;
  nav.append(back, el('span', (offset + 1) + '–' + (offset + data.rows.length) + ' of ' + data.total), next);
  return nav;
}

function disclosure(title, note, load) {
  const item = el('details', null, 'interaction-entry'), summary = el('summary', title);
  if (note) summary.append(el('small', note));
  const body = el('div', null, 'interaction-body');
  item.append(summary, body);
  let loaded = false;
  item.addEventListener('toggle', () => {
    if (!item.open || loaded) return;
    loaded = true;
    void load(body);
  });
  return item;
}

export function interactionPanel(api) {
  const residentTab = byId('resident-follow-through'), activityTab = byId('activity-choices');
  const person = byId('interaction-person'), date = byId('interaction-date'), content = byId('interaction-content');
  const message = byId('interaction-message'), period = byId('interaction-period');
  let signedIn = false, generation = 0, resident = '', day = '', offset = 0;
  let view = location.hash === '#activity-choices' ? 'activities' : 'resident';
  const request = params => api(query(params));

  async function nested(body, params, render) {
    const version = generation;
    body.replaceChildren(el('p', 'Loading…'));
    try {
      const data = await request(params);
      if (generation === version && body.isConnected) render(data);
    } catch {
      if (generation === version && body.isConnected) body.replaceChildren(el('p', 'The record could not be loaded.'),
        button('Try again', () => nested(body, params, render)));
    }
  }

  function decisionDetail(trace, note) {
    return disclosure(trace.at + ' · ' + trace.label, note, body => nested(body, { view: 'decision', id: trace.id }, data => {
      const d = data.decision;
      const alternatives = el('details'), menu = el('ul');
      for (const o of d.options) {
        const li = el('li', o.label);
        if (o.selected) li.prepend(el('strong', 'Chosen · '));
        menu.append(li);
      }
      alternatives.append(el('summary', 'Menu offered (' + d.options.length + ')'), menu);
      const records = el('div');
      for (const result of d.results) {
        const p = el('p', result.at + ' · ' + result.text + ' ');
        p.append(eventLink(result));
        records.append(p);
      }
      body.replaceChildren(recordLink('decision', d.id), alternatives);
      if (d.matters.length) {
        const context = el('details'), list = el('ul');
        for (const text of d.matters) list.append(el('li', text));
        context.append(el('summary', 'Open matters shown'), list);
        body.append(context);
      }
      body.append(el('p', d.status), records);
    }));
  }

  function experience(row) {
    const badge = row.followed ? row.followed + ' later choice' + (row.followed === 1 ? '' : 's') + ' on this matter'
      : row.recalled ? 'Recalled in ' + row.recalled + ' later decision' + (row.recalled === 1 ? '' : 's')
      : row.later ? 'This matter appeared in a later decision' : 'No later choice linked';
    return disclosure(row.text, row.at + ' · ' + row.source + ' · ' + badge, body => {
      function loadPage(start) {
        return nested(body, { view: 'experience', resident, id: row.id, offset: start }, data => {
          body.replaceChildren(eventLink(row));
          if (!data.total) body.append(el('p', 'No later decision has a matching memory, open matter or option.'));
          for (const t of data.rows) {
            const basis = t.recalled ? 'Memory shown' : t.mentioned ? 'Open matter shown' : 'Same matter on the menu';
            const selected = t.chosen ? 'chose this matter' : t.same ? 'chose another option' : 'chose a different activity';
            body.append(decisionDetail(t, basis + ' · ' + selected));
          }
          body.append(pager(data, start, loadPage));
        });
      }
      return loadPage(0);
    });
  }

  function activities(data) {
    const wrap = el('div', null, 'table-scroll'), table = el('table'), head = table.createTHead().insertRow(), rows = table.createTBody();
    table.setAttribute('aria-label', 'Pilot activity choices');
    for (const text of ['Activity', 'Menus offered', 'Times chosen', 'Started', 'Residents who started', 'With recorded outcome']) {
      const th = el('th', text); th.scope = 'col'; head.append(th);
    }
    for (const row of data.rows) {
      const tr = rows.insertRow(), label = el('th');
      label.scope = 'row';
      label.append(el('small', row.type), el('br'), document.createTextNode(row.name));
      tr.append(label);
      for (const value of [row.offered, row.choices, row.started, row.people, row.outcomes]) tr.append(el('td', String(value)));
      if (!row.choices) continue;
      const extra = rows.insertRow(), cell = extra.insertCell();
      cell.colSpan = 6;
      cell.append(disclosure('Show choices and outcomes', null, body => {
        function loadPage(start) {
          return nested(body, { view:'activity', key:row.key, ...(day && { day }), offset:start }, list => {
            body.replaceChildren(...list.rows.map(t => decisionDetail(t, t.name + ' · ' + t.status)));
            body.append(pager(list, start, loadPage));
          });
        }
        return loadPage(0);
      }));
    }
    wrap.append(table);
    return wrap;
  }

  async function load() {
    const version = ++generation;
    residentTab.setAttribute('aria-pressed', String(view === 'resident'));
    activityTab.setAttribute('aria-pressed', String(view === 'activities'));
    byId('interaction-person-label').hidden = view !== 'resident';
    content.replaceChildren();
    message.textContent = 'Loading village interactions…';
    try {
      const data = await request({ view, ...(view === 'resident' && resident && { resident }), ...(day && { day }), offset });
      if (version !== generation) return;
      if (!data.pilot) {
        message.textContent = 'No happenings pilot has been recorded.';
        period.textContent = '';
        person.disabled = date.disabled = true;
        return;
      }
      date.disabled = false;
      date.replaceChildren(new Option('Whole pilot', ''), ...data.pilot.dates.map(d => new Option(d.label + (d.partial ? ' · Partial' : ''), d.day)));
      date.value = day;
      period.textContent = (data.pilot.active ? 'Pilot in progress' : 'Pilot records') + ' · Through ' + data.pilot.at;
      if (view === 'resident') {
        resident = data.resident;
        person.disabled = false;
        person.replaceChildren(...data.residents.map(r => new Option(r.name, r.id)));
        person.value = resident;
        message.textContent = data.total ? 'Experiences on the selected dates, with later decisions through the pilot cutoff.' : 'No recorded experiences for this resident on the selected dates.';
        content.append(...data.rows.map(experience));
      } else {
        message.textContent = data.offered + ' of ' + data.menus + ' answered menus offered a pilot activity. ' +
          data.chosen + ' chosen · ' + data.started + ' started. Outcomes include recorded misses.';
        if (data.total) content.append(activities(data));
        else content.append(el('p', 'No pilot activities were offered on the selected dates.'));
      }
      content.append(pager(data, offset, n => { offset = n; void load(); }));
    } catch {
      if (version === generation) {
        message.textContent = 'Village interactions could not be loaded. Use Refresh to try again.';
        period.textContent = '';
      }
    }
  }

  function changeView(next) {
    view = next; offset = 0;
    if (signedIn) void load();
  }
  residentTab.onclick = () => { history.replaceState(null, '', '#resident-follow-through'); changeView('resident'); };
  activityTab.onclick = () => { history.replaceState(null, '', '#activity-choices'); changeView('activities'); };
  window.addEventListener('hashchange', () => {
    if (['#resident-follow-through', '#activity-choices'].includes(location.hash))
      changeView(location.hash === '#activity-choices' ? 'activities' : 'resident');
  });
  person.onchange = () => { resident = person.value; offset = 0; void load(); };
  date.onchange = () => { day = date.value; offset = 0; void load(); };
  byId('interaction-refresh').onclick = () => { if (signedIn) void load(); };
  return { auth(viewer) {
    generation++; signedIn = Boolean(viewer); resident = day = ''; offset = 0;
    content.replaceChildren(); person.replaceChildren(); period.textContent = message.textContent = '';
    date.replaceChildren(new Option('Whole pilot',''));
    if (signedIn) void load();
  } };
}
