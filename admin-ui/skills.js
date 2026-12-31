function el(tag, css, ...children) {
  const element = document.createElement(tag);
  if (css) element.className = css;
  element.append(...children);
  return element;
}
const note = text => el('p', 'sk-note', text);
const row = (...items) => el('div', 'sk-row', ...items);
const fields = (...items) => el('div', 'sk-fields', ...items);
const group = (title, ...items) => el('fieldset', '', el('legend', '', title), ...items);
const fold = (title, ...items) => el('details', '', el('summary', '', title), ...items);
function button(text, run, css = '') {
  const b = el('button', css, text);
  b.type = 'button';
  b.onclick = run;
  return b;
}
function choice(label, value, items, change) {
  const select = el('select');
  for (const item of items) {
    const [key, text] = Array.isArray(item) ? item : [item, item];
    select.add(new Option(text, key));
  }
  select.value = value;
  select.onchange = () => change(select.value);
  return el('label', '', label, select);
}
function check(label, value, change) {
  const input = el('input');
  input.type = 'checkbox';
  input.checked = value;
  input.onchange = () => change(input.checked);
  return el('label', 'sk-check', input, label);
}
function milestone(name, parent) {
  return { id: 'm-' + crypto.getRandomValues(new Uint32Array(2)).join('-'), name,
    after: parent ? [parent.id] : [], needs: { practice: Math.min(500, (parent?.needs.practice || 0) + 1) } };
}
const references = (node, id) => node.after?.includes(id) || Object.hasOwn(node.needs, id);
const date = time => new Date(time).toLocaleString();
const benefitKinds = { recipe: 'Recipe', tool: 'Tool', building: 'Building proposal' };
const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const hostPoses = { angle: 'fish', whittle: 'carve', stitch: 'weave', pipe: 'music', sing: 'music',
  bowls: 'bowls', herbs: 'herbs', stars: 'stars', play: 'play', dice: 'play' };

export function skillsPanel(api, onExpired) {
  const root = document.getElementById('skills-content');
  const message = document.getElementById('skills-message');
  const version = document.getElementById('skills-version');
  let data, skill, selected, dirty, busy, generation = 0;
  let graph, editor, status, review, observer, libraryGroup;
  const draft = () => data.drafts.find(d => d.definition.id === skill?.id);
  const source = () => skill.practice ? { name: 'Custom practice' } : data.pastimes.find(p => p.id === skill.pastime);
  const canLeave = () => !dirty || confirm('Discard the unsaved changes to this tree?');
  window.addEventListener('beforeunload', event => {
    if (dirty) { event.preventDefault(); event.returnValue = true; }
  });

  function clear() {
    generation++;
    observer?.disconnect();
    data = skill = selected = graph = editor = status = review = dirty = busy = null;
    root.inert = false;
    root.replaceChildren();
    libraryGroup = null;
    message.textContent = version.textContent = '';
  }

  async function request(label, work) {
    if (busy) return;
    const started = generation;
    busy = root.inert = true;
    message.textContent = label;
    try {
      const apply = await work();
      if (started !== generation) return;
      message.textContent = '';
      apply();
    } catch (error) {
      if (started !== generation) return;
      if (error.status === 401 || error.status === 403) return onExpired();
      message.textContent = error.message || 'The request failed. Try again.';
      if (!data) root.replaceChildren(button('Try again', load));
      message.scrollIntoView({ block: 'nearest' });
    } finally {
      if (started === generation) busy = root.inert = false;
    }
  }

  function load() {
    if (!canLeave()) return;
    return request('Loading skills…', async () => {
      const result = await api('skills');
      return () => use(result, skill?.id);
    });
  }

  function use(result, id, info = '') {
    data = result;
    const find = key => data.drafts.find(d => d.definition.id === key)?.definition
      ?? data.definitions.find(s => s.id === key);
    skill = structuredClone(find(id) ?? find(data.definitions[0]?.id) ?? data.drafts[0]?.definition);
    selected = skill?.nodes.find(n => n.id === selected?.id) ?? skill?.nodes[0];
    dirty = false;
    render();
    message.textContent = info;
  }

  function save(test) {
    const invalidField = editor.querySelector('.sk-benefit input:invalid');
    if (invalidField) return invalidField.reportValidity();
    for (const node of skill.nodes) {
      if (!node.benefit?.reservation) continue;
      const problem = reservationProblem(node.benefit, reservationRoom(node.benefit));
      if (problem) {
        selectNode(node);
        message.textContent = node.name + ' · ' + problem;
        editor.querySelector('.sk-benefit input:invalid')?.reportValidity();
        return;
      }
    }
    if (!skill.nodes.every(n => Object.keys(n.needs).length)) {
      const invalid = skill.nodes.find(n => !Object.keys(n.needs).length);
      message.textContent = 'Choose at least one requirement for “' + invalid.name + '”.';
      selectNode(invalid);
      message.scrollIntoView({ block: 'nearest' });
      return;
    }
    const previous = draft();
    if (test && !dirty && !previous) return preview({ id: skill.id, version: 0 });
    if (test && !dirty && previous?.baseRevision === data.revision)
      return preview({ id: skill.id, version: previous.version });
    return request('Saving draft…', async () => {
      const result = await api('skills/save', { expected: data.revision, definition: skill, version: previous?.version ?? 0 });
      return () => {
        use(result, skill.id, 'Draft saved. The running village is unchanged.');
        if (test) queueMicrotask(() => preview({ id: skill.id, version: draft().version }));
      };
    });
  }

  function preview(target) {
    if ((target.restore != null || target.library) && !canLeave()) return;
    const payload = { expected: data.revision, ...target };
    review.replaceChildren();
    return request('Testing progression and checking resident impact…', async () => {
      const result = await api('skills/test', payload);
      return () => showResults(result, payload);
    });
  }

  function showResults(result, payload) {
    const { trials, impact, changes, warnings, residents, minute, token } = result;
    const passed = trials.filter(t => t.passed).length;
    const restore = payload.restore != null, batch = payload.library;
    const names = changes.map(c => c.name).join(', ');
    const count = changes.length + (changes.length === 1 ? ' skill' : ' skills');
    review.append(el('h2', '', restore ? 'Restore the entire catalog to version ' + payload.restore :
      batch ? 'Review ' + count : 'Review ' + skill.name),
      note('Village minute ' + minute + ' · ' + residents + ' residents checked'),
      ...(batch ? [el('p', '', names), note('One revision adds these trees and keeps recorded practice. No time passes and no goods are created.')] :
        changes.map(c => el('p', '', c.name + ' · ' + c.kind))),
      ...warnings.map(w => el('p', 'sk-warn', w)),
      el('h3', '', trials.length ? passed + ' of ' + trials.length + ' milestone tests passed' : 'Catalog validated'),
      note('This rehearsal uses simulated evidence and supplies any guests or equipment needed. It leaves the village unchanged.'));
    const results = trials.length > 6 ? fold('Milestone details') : review;
    if (results !== review) review.append(results);
    for (const t of trials) (t.passed ? results : review).append(el('p', t.passed ? '' : 'sk-warn',
      (t.passed ? 'Passed' : 'Failed') + ' · ' + t.skill + ' / ' + t.milestone +
      ' · ' + t.steps + (t.steps === 1 ? ' step' : ' steps') + (t.actions.length ? ' · Rehearsed ' + t.actions.join(', ') : '')));
    if (!restore && !batch && data.benefits) {
      const live = data.definitions.find(s => s.id === skill.id);
      const benefits = skill.nodes.filter(n => n.benefit);
      const removed = live?.nodes.filter(n => n.benefit && !benefits.some(m => m.id === n.id)) ?? [];
      if (benefits.length || removed.length) review.append(el('h3', '', 'Shared benefits'),
        note('Earning a milestone unlocks work. Publishing creates no goods or buildings.'),
        ...benefits.map(n => el('p', '', el('strong', '', n.name), ' · ' + describeBenefit(n.benefit))),
        ...removed.map(n => el('p', 'sk-warn', 'Removed from ' + n.name + ' · ' + n.benefit.name)));
    }
    const updates = impact.map(i => el('p', '', el('strong', '', i.name + ' · ' + i.skill), ' · ' + i.before + ' → ' + i.after));
    const title = 'Resident changes (' + impact.length + ')';
    if (impact.length > 6) review.append(fold(title, ...updates));
    else review.append(el('h3', '', title), ...updates);
    if (!changes.length) review.append(note('No changes to publish.'));
    if (changes.length && passed === trials.length && token) {
      const reason = el('input');
      reason.maxLength = 300;
      reason.required = true;
      const publish = el('button', 'primary', restore ? 'Publish restored catalog' : batch ? 'Publish ' + count : 'Publish skill');
      const form = el('form', '', el('label', '', 'Reason for publishing', reason), publish);
      form.onsubmit = event => {
        event.preventDefault();
        if (!reason.value.trim()) return reason.focus();
        request('Publishing…', async () => {
          const result = await api('skills/publish', { ...payload, token, reason: reason.value.trim() });
          return () => {
            use(result, batch?.[0] ?? skill?.id, 'Published catalog version ' + result.revision + '.');
            version.scrollIntoView({ block: 'nearest' });
          };
        });
      };
      review.append(form);
    }
    review.append(button('Close review', () => review.replaceChildren()));
    review.scrollIntoView({ block: 'start' });
  }

  function edit() {
    dirty = true;
    message.textContent = '';
    status.textContent = 'Unsaved changes';
    review.replaceChildren();
    drawTree();
  }

  function libraryPanel() {
    const options = [...data.library], free = options.filter(o => o.status === 'available');
    for (const tree of data.definitions) {
      if (options.some(o => o.existingId === tree.id)) continue;
      options.push({ definition: tree, group: tree.id === 'pipe' ? 'Song & story' : 'Other skills',
        status: 'published', existingId: tree.id });
    }
    const groups = [...new Set(options.map(o => o.group))];
    const room = 32 - data.definitions.length;
    const chosen = new Set();
    if (!groups.includes(libraryGroup)) libraryGroup = groups[0];
    const tabs = el('div', 'sk-groups');
    const cards = el('div', 'sk-cards');
    const tools = el('div', 'sk-library-tools');
    const library = fold('Skill library · ' + data.definitions.length + ' active' +
      (free.length ? ' · ' + free.length + ' to add' : ''), tabs, cards, tools);
    library.className = 'card sk-library';
    library.open = !dirty && !draft() && !skill?.id?.startsWith('custom-') && skill?.id === data.definitions[0]?.id;
    const reviewButton = button('Review selection', () => preview({ library: [...chosen] }), 'primary');
    const selectAll = button('Select all ' + free.length, () => {
      for (const option of free) chosen.add(option.definition.id);
      refresh();
    });
    const clearAll = button('Clear', () => { chosen.clear(); refresh(); });
    const count = note('');
    count.setAttribute('aria-live', 'polite');
    function update() {
      review.replaceChildren();
      count.textContent = chosen.size + ' selected across all groups · ' + room + ' open slots';
      reviewButton.disabled = !chosen.size || chosen.size > room;
      clearAll.disabled = !chosen.size;
      selectAll.disabled = free.length > room || chosen.size === free.length;
    }
    if (free.length) tools.append(count, row(selectAll, clearAll, reviewButton));
    else tools.hidden = true;

    function open(item) {
      if (!canLeave()) return;
      if (item.existingId) use(data, item.existingId);
      else {
        skill = structuredClone(item.definition);
        selected = skill.nodes[0];
        dirty = true;
        render();
        message.textContent = 'Library copy · Save a draft to keep your changes.';
      }
      root.querySelector('.sk-library').open = false;
      root.querySelector('.sk-meta').scrollIntoView({ block: 'start' });
    }

    function card(item) {
      const { definition: spec, description, existingId, status } = item;
      const current = data.definitions.find(s => s.id === existingId) ??
        data.drafts.find(d => d.definition.id === existingId)?.definition ?? spec;
      const stats = data.stats[current.id];
      const available = status === 'available';
      const checkBox = check(spec.name, chosen.has(spec.id), value => {
        if (value) chosen.add(spec.id);
        else chosen.delete(spec.id);
        update();
      });
      const name = available && room ? checkBox : el('strong', '', current.name);
      const context = current.practice ? current.practice.minutes + ' min · ' + (current.practice.place === 'home' ? 'At home' :
        data.places.find(p => p.id === current.practice.place)?.name ?? current.practice.place) :
        data.pastimes.find(p => p.id === current.pastime)?.name;
      const card = el('article', 'sk-preset', name, note(context));
      if (description && current.name === spec.name && current.pastime === spec.pastime) card.append(el('p', '', description));
      const unlocks = current.nodes.flatMap(n => [n.activity?.label, n.benefit?.name].filter(Boolean));
      if (unlocks.length) card.append(el('p', 'sk-unlock', unlocks.join(' · ')));
      if (stats) card.append(note(stats.practising + ' practised this week · ' +
        ((stats.hobbyist ?? 0) + stats.skilled + stats.mastered) + ' ranked'));
      if (stats?.residents?.length) card.append(fold('Resident progress (' + stats.residents.length + ')',
        ...stats.residents.map(person => el('div', 'sk-learner',
          el('strong', '', person.name), ' · ' + (person.level ?? 'Learning'),
          note(person.sessions + (person.sessions === 1 ? ' session' : ' sessions') +
            (person.finished ? ' · ' + person.finished + ' finished' : '')),
          ...(person.next ? [note('Next · ' + person.next)] : [])))));
      if (available && !room) card.append(note('Catalog full'));
      else if (status === 'reserved') card.append(note('Practice reserved by another tree'));
      else {
        const label = status === 'draft' ? 'Open draft' : available ? 'Customise' : 'View tree';
        const action = button(label, () => open(item));
        action.setAttribute('aria-label', label + ' · ' + current.name);
        card.append(action);
      }
      return card;
    }
    function refresh() {
      for (const [i, tab] of [...tabs.children].entries()) tab.setAttribute('aria-pressed', groups[i] === libraryGroup);
      cards.replaceChildren(...options.filter(o => o.group === libraryGroup).map(card));
      update();
    }
    for (const name of groups) tabs.append(button(name, () => { libraryGroup = name; refresh(); }));
    refresh();
    return library;
  }

  function render() {
    observer?.disconnect();
    version.textContent = 'Catalog v' + data.revision + (data.enabled ? ' · Enabled' : ' · Skills disabled');
    const trees = new Map(data.definitions.map(s => [s.id, s.name]));
    for (const { definition: s } of data.drafts) trees.set(s.id, s.name + ' · Draft');
    if (skill && !trees.has(skill.id)) trees.set(skill.id, skill.name + ' · New');
    const bar = row();
    if (skill) bar.append(choice('Skill tree', skill.id, trees, id => {
      if (canLeave()) use(data, id);
      else bar.querySelector('select').value = skill.id;
    }));
    const free = data.pastimes.filter(p => !data.definitions.some(s => s.pastime === p.id)
      && !data.drafts.some(d => d.definition.pastime === p.id));
    free.unshift({ id: 'custom', name: 'New custom practice' });
    if (data.definitions.length < 32) {
      let pastime = free[0];
      bar.append(choice('Available pastime', pastime.id, free.map(p => [p.id, p.name]), id => {
        pastime = free.find(p => p.id === id);
      }), button('Create tree', () => {
        if (!canLeave()) return;
        selected = milestone('First practice');
        selected.rank = 'Hobbyist';
        if (pastime.id === 'custom') {
          const id = 'custom-' + crypto.getRandomValues(new Uint32Array(2)).join('-');
          skill = { id, name: 'New skill', pastime: id, nodes: [selected],
            practice: { minutes: 30, hours: [9, 20], place: 'home', fair: false, pose: 'watch' } };
        } else skill = { id: pastime.reservedId ?? pastime.id, name: pastime.name, pastime: pastime.id, nodes: [selected] };
        dirty = true;
        render();
        message.textContent = 'New tree. Name the skill and set its first milestone.';
        root.querySelector('.sk-meta input').select();
      }));
    }
    bar.append(button('Reload', load));
    review = el('section', 'card sk-review');
    root.replaceChildren();
    if (data.library?.length) root.append(libraryPanel());
    root.append(review, bar);
    if (skill) renderSkill();
    const history = fold('Version history & rollback',
      note('Restoring an earlier version replaces the entire catalog. Trees added since that version will be hidden. Residents keep their evidence.'));
    for (const h of data.history) {
      const description = h.restored != null ? 'Restored v' + h.restored : h.skillId;
      const entry = row(h.revision === 0 ? el('p', '', 'v0 · Original catalog') :
        el('p', '', el('strong', '', 'v' + h.revision + ' · ' + description),
          ' · ' + h.operator + ' · ' + date(h.changedAt) + ' · ' + h.reason));
      if (h.revision < data.revision) entry.append(button('Preview v' + h.revision, () => preview({ restore: h.revision })));
      history.append(entry);
    }
    if (!data.history.length) history.append(note('No versions published yet.'));
    history.className = 'card sk-history';
    root.append(history);
  }

  function renderSkill() {
    const d = draft(), stats = data.stats[skill.id];
    status = note(dirty ? 'Unsaved changes' : d ? 'Draft ' + d.version + ' · ' + d.operator + ' · ' + date(d.updatedAt) :
      'Published · Edit to start a draft');
    const actions = row(button('Save draft', () => save(false)), button('Save & test', () => save(true), 'primary'));
    if (d) actions.append(button('Discard draft', () => {
      if (!confirm('Discard this saved draft and any unsaved edits?')) return;
      request('Discarding draft…', async () => {
        const result = await api('skills/discard', { id: skill.id, expected: data.revision, version: d.version });
        return () => use(result, skill.id, 'Draft discarded.');
      });
    }));
    const meta = el('div', 'card sk-meta', row(textField('Skill name', skill, 'name', 60), actions),
      note('Practice source · ' + source().name + (stats ? '   /   ' + stats.practising + ' practised this week · ' +
        (stats.hobbyist ?? 0) + ' hobbyists · ' + stats.skilled + ' skilled · ' + stats.mastered + ' mastered' : '')), status);
    if (skill.practice) {
      const p = skill.practice;
      meta.append(group('Practice routine',
        note('Residents may choose this during leisure time. Practice builds experience without consuming or producing goods.'),
        fields(choice('Where to practise', p.place, [['home', 'At home'], ...data.places.map(s => [s.id, s.name])], v => { p.place = v; edit(); }),
          choice('Pose', p.pose, data.poses, v => { p.pose = v; edit(); }),
          numeric('Minutes', p, 'minutes', 5, 120), numeric('Opening hour', p.hours, 0, 6, 20),
          numeric('Closing hour', p.hours, 1, 7, 21)),
        check('Dry weather only', p.fair, v => { p.fair = v; edit(); })));
    }
    if (d && d.baseRevision !== data.revision) meta.append(el('p', 'sk-warn',
      'This draft was based on v' + d.baseRevision + '. Check your changes against the current catalog before saving.'));
    const live = data.definitions.find(s => s.id === skill.id);
    if (d && live) meta.append(fold('Published tree · ' + live.name, ...live.nodes.map(n =>
      el('p', '', [n.name, n.rank, ...Object.entries(n.needs).map(([key, count]) =>
        count + ' ' + (live.nodes.find(m => m.id === key)?.activity?.label ?? key)), n.activity?.label,
        n.benefit && describeBenefit(n.benefit, live)].filter(Boolean).join(' · ')))));
    graph = el('div', 'sk-graph');
    editor = el('section', 'card sk-editor');
    const tree = el('section', 'card sk-tree', el('h2', '', 'Milestones'),
      note('Select a milestone to edit it. A resident must earn every listed parent.'), graph);
    root.append(meta, el('div', 'sk-layout', tree, editor));
    observer = new ResizeObserver(connect);
    observer.observe(graph);
    drawTree();
    renderEditor();
  }

  function selectNode(node) {
    selected = node;
    drawTree();
    renderEditor();
    if (editor.getBoundingClientRect().top > window.innerHeight / 2) editor.scrollIntoView({ block: 'start' });
  }

  function drawTree() {
    const levels = [], depth = new Map();
    for (const [index, node] of skill.nodes.entries()) {
      const parents = node.after ?? [];
      const level = Math.max(0, ...parents.map(id => depth.get(id) + 1));
      depth.set(node.id, level);
      const card = button('', () => selectNode(node), 'sk-node');
      card.dataset.nodeId = node.id;
      card.setAttribute('aria-pressed', node === selected);
      const number = id => skill.nodes.findIndex(n => n.id === id) + 1;
      const needs = Object.entries(node.needs).map(([key, n]) =>
        n + ' ' + (key === 'practice' ? (n === 1 ? 'session' : 'sessions') :
          key === 'finished' ? (n === 1 ? 'finished piece' : 'finished pieces') : 'with guests at #' + number(key)));
      card.append(el('small', '', '#' + (index + 1) + (parents.length ? ' · After ' + parents.map(number).join(' + ') : ' · Start')),
        el('strong', '', node.name || 'Untitled'), el('span', '', needs.join(' + ') || 'Choose requirements'));
      if (node.rank || node.activity) card.append(el('small', '', [node.rank, node.activity?.label].filter(Boolean).join(' · ')));
      if (node.benefit) card.append(el('small', '', benefitKinds[node.benefit.kind] + ' · ' + node.benefit.name));
      (levels[level] ??= el('div', 'sk-level')).append(card);
    }
    graph.replaceChildren(...levels);
    connect();
  }

  // Group siblings by depth and redraw their links when the available width changes.
  function connect() {
    if (!graph?.clientWidth) return;
    const ns = 'http://www.w3.org/2000/svg';
    const lines = document.createElementNS(ns, 'svg');
    lines.setAttribute('aria-hidden', 'true');
    const origin = graph.getBoundingClientRect();
    const points = new Map();
    for (const card of graph.querySelectorAll('button')) {
      const rect = card.getBoundingClientRect();
      points.set(card.dataset.nodeId, { x: rect.left + rect.width / 2 - origin.left,
        top: rect.top - origin.top, bottom: rect.bottom - origin.top });
    }
    for (const node of skill.nodes) for (const parent of node.after ?? []) {
      const a = points.get(parent), b = points.get(node.id);
      const mid = (a.bottom + b.top) / 2;
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', 'M' + a.x + ' ' + a.bottom + ' C' + a.x + ' ' + mid + ' ' + b.x + ' ' + mid + ' ' + b.x + ' ' + b.top);
      if (node === selected || parent === selected.id) path.classList.add('sk-active');
      lines.append(path);
    }
    graph.querySelector('svg')?.remove();
    graph.prepend(lines);
  }

  function textField(label, object, key, limit = 100, optional = false) {
    const input = el('input');
    input.maxLength = limit;
    input.required = !optional;
    input.value = object[key] ?? '';
    input.oninput = () => {
      if (optional && !input.value) delete object[key];
      else object[key] = input.value;
      edit();
    };
    return el('label', '', label, input);
  }

  function numeric(label, object, key, min, max) {
    const input = el('input');
    input.type = 'number';
    input.min = min;
    input.max = max;
    input.required = true;
    input.value = object[key] ?? '';
    input.oninput = () => { object[key] = input.value === '' ? null : input.valueAsNumber; edit(); };
    return el('label', '', label, input);
  }

  function updateEditor() {
    edit();
    renderEditor();
  }

  function renderEditor() {
    const { nodes } = skill, node = selected, i = nodes.indexOf(node);
    const prior = nodes.slice(0, i);
    const children = nodes.filter(n => references(n, node.id));
    const move = delta => {
      nodes.splice(i, 1);
      nodes.splice(i + delta, 0, node);
      updateEditor();
    };
    const up = button('Earlier', () => move(-1)), down = button('Later', () => move(1));
    up.disabled = !i || references(node, nodes[i - 1].id);
    down.disabled = i === nodes.length - 1 || references(nodes[i + 1], node.id);
    const remove = button('Remove', () => {
      if (!confirm('Remove “' + node.name + '” from this draft?')) return;
      nodes.splice(i, 1);
      selected = nodes[Math.max(0, i - 1)];
      updateEditor();
    });
    remove.disabled = nodes.length === 1 || Boolean(children.length);
    const add = button('Add branch here', () => {
      selected = milestone('New milestone', node);
      nodes.push(selected);
      updateEditor();
      editor.querySelector('input').select();
    });
    add.disabled = nodes.length === 24;
    editor.replaceChildren(row(el('h2', '', 'Milestone ' + (i + 1)), add),
      fields(textField('Milestone name', node, 'name', 60),
        choice('Rank awarded', node.rank ?? '', [['', 'No rank change'], 'Hobbyist', 'Skilled', 'Mastered'], value => {
          if (value) node.rank = value;
          else delete node.rank;
          edit();
        })));
    if (prior.length) editor.append(group('Required milestones',
      note('Choose any earlier milestones, or leave all unchecked for a new starting point.'),
      ...prior.map((p, index) => check('#' + (index + 1) + ' · ' + p.name, node.after?.includes(p.id), on => {
        node.after = on ? [...(node.after ?? []), p.id] : node.after.filter(id => id !== p.id);
        edit();
      }))));
    const requirements = group('Evidence needed', note('All selected totals must be reached over the resident’s lifetime.'));
    const metrics = [['practice', 'Practice sessions']];
    if (source().finished) metrics.push(['finished', 'Finished pieces']);
    for (const p of prior) if (p.activity) metrics.push([p.id, 'Hosted with guests · ' + p.activity.label]);
    for (const [key, label] of metrics) {
      const active = Object.hasOwn(node.needs, key);
      const line = row(check(label, active, on => {
        if (on) node.needs[key] = 1;
        else delete node.needs[key];
        updateEditor();
      }));
      if (active) line.append(numeric('Count', node.needs, key, 1, 500));
      else if (key !== 'practice' && key !== 'finished') line.append(note('One credit per attended event.'));
      requirements.append(line);
    }
    editor.append(requirements);
    const locked = nodes.filter(n => Object.hasOwn(n.needs, node.id));
    const template = choice('Social activity', node.activity?.audience ?? '', [
      ['', 'No social activity'], ['friend', 'Invite a friend'], ['nearby', 'Gather a nearby audience'],
    ], audience => {
      if (!audience) delete node.activity;
      else {
        const a = node.activity ?? { label: node.name + ' demonstration', doing: 'Demonstrating ' + skill.name + (audience === 'friend' ? ' for' : ''),
          join: 'Watching', evidence: ['demonstration', 'demonstrations'], pose: skill.practice?.pose ?? hostPoses[skill.pastime] ?? 'speak',
          guestPose: data.poses.includes('watch') ? 'watch' : data.poses[0], minutes: 30, round: 8, hours: [9, 18] };
        delete a.place;
        delete a.reach;
        delete a.warmth;
        node.activity = { ...a, audience, ...(audience === 'friend' ? { warmth: 35 }
          : { place: data.places.find(p => p.id === 'green')?.id ?? data.places[0]?.id, reach: 12 }) };
      }
      updateEditor();
    });
    template.querySelector('option').disabled = Boolean(locked.length);
    editor.append(template);
    if (locked.length) editor.append(note('Remove the attendance requirement in ' + locked.map(n => n.name).join(', ') +
      ' before removing this activity.'));
    if (node.activity) editor.append(activityFields(node.activity));
    if (data.benefits) editor.append(benefitFields(node));

    editor.append(check('Announce a practice achievement', Boolean(node.achievement), on => {
      if (on) node.achievement = { text: 'reached a milestone after {practice} sessions.', pride: node.name, hours: 10, notable: 3 };
      else delete node.achievement;
      updateEditor();
    }));
    const a = node.achievement;
    if (a) editor.append(group('Practice achievement', note('Shown after the resident’s name when practice earns this milestone. Use {practice} for the session count' +
      (skill.pastime === 'pipe' ? ' or {tune} for a tune title.' : '.')),
      textField('Story', a, 'text', 200), textField('Reason for pride', a, 'pride', 200),
      fields(numeric('Pride (hours)', a, 'hours', 1, 72), numeric('Importance (1–5)', a, 'notable', 1, 5)),
      textField('News (optional)', a, 'news', 200, true)));
    editor.append(row(up, down, remove), note('Order determines which earned rank is shown last.' +
      (children.length ? ' To remove this milestone, first unlink it from ' + children.map(n => n.name).join(', ') + '.' : '')));
  }

  // Recipes can refer to this draft and to published benefits in other trees.
  function benefitOptions(kind, current = skill) {
    const options = new Map();
    for (const tree of [current, ...data.definitions.filter(s => s.id !== current.id)]) {
      tree.nodes.forEach((n, i) => {
        if (n.benefit?.kind === kind) options.set(tree.id + '/' + n.id,
          n.benefit.name + ' · ' + tree.name + ' #' + (i + 1));
      });
    }
    return options;
  }

  function describeBenefit(b, tree = skill) {
    const title = benefitKinds[b.kind] + ' · ' + b.name;
    if (b.kind === 'building') return title + ' · Moot vote, then ' + b.wood + ' wood and ' + b.shifts + ' construction shifts';
    const name = (items, id) => items.find(item => item.id === id)?.name ?? id;
    const stock = b.kind === 'tool' ? data.benefits.materials : data.benefits.foods;
    const costs = Object.entries(b.inputs).map(([id, amount]) => amount + ' × ' + name(stock, id));
    if (b.tool) costs.push('1 use of ' + (benefitOptions('tool', tree).get(b.tool) ?? b.tool));
    const building = b.building && (benefitOptions('building', tree).get(b.building) ?? b.building);
    const site = building && !b.upgrade ? building : name(data.places, b.place) + (b.fair ? ' (fair weather only)' : '');
    const result = b.kind === 'tool' ? '1 tool (' + b.uses + ' uses)' : b.quantity + ' × ' + name(data.benefits.outputs, b.output);
    const parts = [title, b.minutes + ' min at ' + site, costs.join(' + ') + ' → ' + result];
    if (b.upgrade) parts.push('Optional workshop at ' + building + ' in any weather, up to ' + b.upgrade.batches +
      ' batches in ' + b.upgrade.minutes + ' min, full ingredients per batch' + (b.tool ? ', one tool use per batch' : ''));
    const p = b.policy;
    if (p) {
      const triggers = [];
      if (p.expiresHours != null) triggers.push('any ingredient is within ' + p.expiresHours + ' h of its freshness date or older');
      if (p.lowWood != null) triggers.push('wood is at or below ' + p.lowWood);
      if (p.surplus != null) triggers.push('each ingredient has at least ' + p.surplus + ' unclaimed before work' +
        (p.months?.length ? ' (' + p.months.map(m => monthNames[m - 1]).join(', ') + ' only)' : ''));
      parts.push('Leave at least ' + p.keep + ' of each ingredient unclaimed after work', 'Start only if ' + triggers.join(' or '));
    }
    if (b.reservation) parts.push(reservationSummary(b.reservation));
    return parts.join(' · ');
  }

  function reservationSummary({ portions, months, hold }) {
    return 'Reserve ' + portions + ' storehouse ' + (portions === 1 ? 'slot' : 'slots') +
      ' for this recipe in ' + months.map(m => monthNames[m - 1]).join(', ') +
      (hold ? ' · Hold up to ' + hold.portions + ' portions of ' + hold.crop +
        ' at the hall for ' + hold.minutes + ' min after delivery' : '');
  }

  const storageCapacity = () => data.benefits.outputs.find(o => o.id === 'preserved').capacity;

  function reservationRoom(b) {
    const room = Array(monthNames.length).fill(storageCapacity());
    for (const tree of [skill, ...data.definitions.filter(s => s.id !== skill.id)]) {
      for (const { benefit } of tree.nodes) {
        const r = benefit?.reservation;
        if (!r || benefit === b) continue;
        for (const month of r.months) room[month - 1] -= r.portions;
      }
    }
    return room;
  }

  function reservationProblem(b, room) {
    const { portions, months } = b.reservation;
    if (!months.length) return 'Choose at least one month or turn off the reservation.';
    if (!Number.isInteger(portions) || portions < Math.max(1, b.quantity))
      return 'Reserve whole slots for at least one batch.';
    const conflicts = months.filter(m => portions > room[m - 1]);
    if (conflicts.length) return 'Too few slots available in ' +
      conflicts.map(m => monthNames[m - 1] + ' (' + room[m - 1] + ' available)').join(', ') + '.';
    return '';
  }

  function reservationFields(b, quantity) {
    const r = b.reservation;
    const box = group('Seasonal storage', check('Reserve storehouse space', Boolean(r), on => {
      if (on) b.reservation = { portions: Math.max(1, b.quantity), months: [] };
      else delete b.reservation;
      updateEditor();
    }), note('Other jobs leave room for this recipe. Its stored portions count towards the reservation. This never removes food, blocks storehouse withdrawals or adds capacity.'));
    if (!r) return box;
    const room = reservationRoom(b);
    const capacity = storageCapacity();
    const slots = numeric('Reserved slots', r, 'portions', 1, capacity);
    const input = slots.querySelector('input');
    const preview = note('');
    preview.setAttribute('aria-live', 'polite');
    const months = el('div', 'sk-months sk-reservation');
    function refresh() {
      input.min = Math.max(1, b.quantity);
      input.max = Math.min(capacity, ...r.months.map(m => room[m - 1]));
      const problem = reservationProblem(b, room);
      months.querySelector('input').setCustomValidity(r.months.length ? '' : problem);
      input.setCustomValidity(r.months.length ? problem : '');
      preview.className = problem ? 'sk-warn' : 'sk-note';
      preview.textContent = problem || reservationSummary(r);
    }
    monthNames.forEach((month, i) => {
      const label = check(month, r.months.includes(i + 1), on => {
        r.months = on ? [...r.months, i + 1].sort((a, b) => a - b) : r.months.filter(m => m !== i + 1);
        edit();
        refresh();
      });
      label.append(el('small', '', room[i] + ' available'));
      months.append(label);
    });
    slots.oninput = quantity.oninput = refresh;
    box.append(slots, group('Reservation months',
      note('Reserve at least one batch. Each month shows how many of the ' + capacity + ' slots remain after other recipes in this draft and other published trees.'),
      months), preview);
    const crops = data.benefits.foods.filter(item => item.holdable && Object.hasOwn(b.inputs, item.id));
    if (crops.length) {
      box.append(check('Hold fresh crops at the hall', Boolean(r.hold), on => {
        if (on) r.hold = { crop: crops[0].id, portions: b.inputs[crops[0].id], minutes: 120 };
        else delete r.hold;
        updateEditor();
      }));
      if (r.hold) {
        const h = r.hold, crop = crops.find(item => item.id === h.crop);
        const settings = fields(numeric('Fresh portions', h, 'portions', b.inputs[h.crop], crop.capacity),
          numeric('Hold minutes', h, 'minutes', 1, 360));
        settings.classList.add('sk-hold');
        settings.oninput = refresh;
        box.append(choice('Crop', h.crop, crops.map(item => [item.id, item.name]), id => {
          h.crop = id;
          h.portions = b.inputs[id];
          updateEditor();
        }), settings, note('During reservation months, delay routine larder trips for this crop. People can still eat it at the hall or take it home for a child short of breakfast. Each delivery has its own timer.'));
      }
    }
    refresh();
    return box;
  }

  function preservationFields(b) {
    const p = b.policy;
    const box = group('When to preserve', check('Smart preservation', Boolean(p), on => {
      if (on) b.policy = { keep: 1, expiresHours: 12 };
      else delete b.policy;
      updateEditor();
    }));
    if (!p) {
      box.append(note('Enable to reserve ingredients and choose when residents should make this recipe.'));
      return box;
    }
    box.append(numeric('Keep per ingredient', p, 'keep', 0, 7),
      note('Always leave this many units of each ingredient unclaimed after work. Choose at least one condition below. Any one can start a shift.'));
    for (const [key, label, unit, min, max, initial] of [
      ['expiresHours', 'Use older ingredients', 'Hours before freshness date', 1, 72, 12],
      ['lowWood', 'Save firewood', 'Wood at or below', 0, 32, 4],
      ['surplus', 'Preserve surplus', 'Minimum per ingredient', 1, 22, 4],
    ]) {
      const active = Object.hasOwn(p, key);
      const line = fields(check(label, active, on => {
        if (on) p[key] = initial;
        else {
          delete p[key];
          if (key === 'surplus') delete p.months;
        }
        updateEditor();
      }));
      if (active) line.append(numeric(unit, p, key, min, max));
      box.append(line);
    }
    if (!['expiresHours', 'lowWood', 'surplus'].some(key => Object.hasOwn(p, key))) {
      const warning = 'Choose a condition or turn off smart preservation.';
      box.append(el('p', 'sk-warn', warning));
      box.querySelector('.sk-fields input[type=checkbox]').setCustomValidity(warning);
    }
    if (Object.hasOwn(p, 'expiresHours')) box.append(note('One ingredient near or past its freshness date is enough, in any month.'));
    if (Object.hasOwn(p, 'surplus')) box.append(group('Surplus months',
      note('Count unclaimed units of each ingredient before work. Leave all months unchecked for year-round surplus. Other conditions apply all year.'),
      el('div', 'sk-months', ...monthNames.map((month, i) => check(month, p.months?.includes(i + 1), on => {
        const months = new Set(p.months);
        if (on) months.add(i + 1);
        else months.delete(i + 1);
        if (months.size) p.months = [...months].sort((a, b) => a - b);
        else delete p.months;
        edit();
      })))));
    return box;
  }

  function benefitFields(node) {
    const { materials, foods, outputs } = data.benefits;
    const b = node.benefit;
    const box = group('Shared benefit', choice('Benefit type', b?.kind ?? '', [['', 'None'], ...Object.entries(benefitKinds)], kind => {
      const name = node.name;
      if (!kind) delete node.benefit;
      else if (kind === 'building') node.benefit = { kind, name, wood: 4, shifts: 6 };
      else {
        const stock = kind === 'tool' ? materials : foods;
        node.benefit = { kind, name, place: data.places[0].id, minutes: 30, inputs: { [stock[0].id]: 1 },
          ...(kind === 'tool' ? { uses: 5 } : { output: outputs[0].id, quantity: 1 }) };
      }
      updateEditor();
    }));
    box.className = 'sk-benefit';
    if (!b) return box;
    box.append(textField('Benefit name', b, 'name', 60));
    if (b.kind === 'building') {
      box.append(note('Residents can propose this project at the moot. A successful vote opens construction. Recipes can use the building only when work is complete.'),
        fields(numeric('Wood', b, 'wood', 1, 12), numeric('Construction shifts', b, 'shifts', 2, 40)));
      return box;
    }
    const options = items => items.map(item => [item.id, item.name]);
    const recipe = b.kind === 'recipe';
    function inputsChanged() {
      if (b.reservation?.hold && !Object.hasOwn(b.inputs, b.reservation.hold.crop)) delete b.reservation.hold;
      updateEditor();
    }
    const stock = recipe ? foods : materials;
    const ids = Object.keys(b.inputs);
    const available = item => !Object.hasOwn(b.inputs, item.id);
    const limit = id => Math.min(8, stock.find(item => item.id === id).capacity);
    const total = () => Object.values(b.inputs).reduce((sum, n) => sum + n, 0);
    const site = choice('Work site', b.place, options(data.places), id => { b.place = id; edit(); });
    site.querySelector('select').disabled = Boolean(b.building && !b.upgrade);
    const minutes = numeric('Work minutes', b, 'minutes', 5, 120);
    box.append(note('Earning this milestone gives no goods. Residents must spend the listed supplies and time to complete the work.'),
      fields(site, minutes));
    const costs = group(recipe ? 'Food per batch' : 'Materials per tool');
    for (const id of ids) {
      const item = choice(recipe ? 'Ingredient' : 'Material', id, options(stock.filter(s => s.id === id || available(s))), next => {
        b.inputs = Object.fromEntries(ids.map(key => key === id
          ? [next, Math.min(b.inputs[id] ?? 1, limit(next))] : [key, b.inputs[key]]));
        inputsChanged();
      });
      const line = row(item, numeric('Amount', b.inputs, id, 1, limit(id)));
      line.classList.add('sk-cost');
      if (ids.length > 1) line.append(button('Remove input', () => { delete b.inputs[id]; inputsChanged(); }));
      costs.append(line);
    }
    const next = stock.find(available);
    if (next && ids.length < 3) costs.append(button('Add input', () => { b.inputs[next.id] = 1; updateEditor(); }));
    box.append(costs);
    if (!recipe) {
      box.append(numeric('Uses per tool', b, 'uses', 1, 50));
      return box;
    }
    const maxYield = () => Math.min(total(), outputs.find(o => o.id === b.output).capacity);
    const quantity = numeric('Yield per batch', b, 'quantity', 1, maxYield());
    const refreshLimit = () => {
      quantity.querySelector('input').max = maxYield();
      const hold = b.reservation?.hold;
      if (hold) box.querySelector('.sk-hold input').min = b.inputs[hold.crop];
    };
    costs.oninput = refreshLimit;
    box.append(fields(choice('Output', b.output, options(outputs), id => {
      b.output = id;
      if (id !== 'preserved') delete b.reservation;
      updateEditor();
    }), quantity),
      note('Yield cannot exceed the input count or storage capacity.'));
    for (const kind of ['tool', 'building']) {
      const choices = benefitOptions(kind);
      if (b[kind] && !choices.has(b[kind])) {
        choices.set(b[kind], 'Missing · ' + b[kind]);
        box.append(el('p', 'sk-warn', 'Choose a different ' + kind + ' or clear the missing requirement.'));
      }
      box.append(choice(kind === 'building' && b.upgrade ? 'Optional building' : 'Required ' + kind, b[kind] ?? '', [['', 'None'], ...choices], key => {
        if (key) b[kind] = key;
        else {
          delete b[kind];
          if (kind === 'building') delete b.upgrade;
        }
        updateEditor();
      }));
    }
    if (b.building) box.append(check('Use building as an optional workshop', Boolean(b.upgrade), on => {
      if (on) b.upgrade = { minutes: Math.max(5, Math.ceil(b.minutes / 2)), batches: 2 };
      else delete b.upgrade;
      updateEditor();
    }));
    if (b.upgrade) {
      const duration = numeric('Workshop minutes', b.upgrade, 'minutes', 5, b.minutes);
      minutes.oninput = () => { duration.querySelector('input').max = b.minutes; };
      box.append(fields(duration, numeric('Maximum batches per shift', b.upgrade, 'batches', 1, 4)),
        note('A usable workshop runs in any weather. Each batch costs the listed ingredients and one use of any required tool. Without the workshop, residents make one batch at the ordinary site.'));
    } else box.append(note('Each batch spends one use of the selected tool. A required building replaces the work site and must be finished first.'));
    if (!b.building || b.upgrade) box.append(check('Fair weather only at the work site', Boolean(b.fair), on => {
      if (on) b.fair = true;
      else delete b.fair;
      edit();
    }));
    box.append(preservationFields(b));
    if (b.output === 'preserved') box.append(reservationFields(b, quantity));
    return box;
  }

  function activityFields(a) {
    const pick = (label, key, options) => choice(label, a[key], options, value => { a[key] = value; edit(); });
    a.evidence ??= ['demonstration', 'demonstrations'];
    return group('Social activity', a.audience === 'friend' ? numeric('Minimum warmth (0–100)', a, 'warmth', 0, 100)
      : fields(pick('Gathering place', 'place', data.places.map(p => [p.id, p.name])), numeric('Reach (map units)', a, 'reach', 1, 20)),
      textField('Menu label', a, 'label'), fields(textField('Host action', a, 'doing'), textField('Guest action', a, 'join')),
      fields(pick('Host pose', 'pose', data.poses), pick('Guest pose', 'guestPose', data.poses)),
      fields(numeric('Host minutes', a, 'minutes', 5, 120), numeric('Guest round (min)', a, 'round', 1, 60),
        numeric('Opening hour', a.hours, 0, 6, 20), numeric('Closing hour', a.hours, 1, 7, 21)),
      note('Use village hours from 6 to 21. Allow at least two more minutes for the host than for one guest round.'),
      check('Dry weather only', a.fair, on => { a.fair = on; edit(); }),
      fields(textField('Credit (singular)', a.evidence, 0), textField('Credit (plural)', a.evidence, 1)));
  }

  return {
    clear,
    open: () => { if (!data) return load(); },
    foodsChanged() {
      if (dirty || busy) message.textContent = 'The food catalog changed. Save your work and reload to see the latest recipe ingredients.';
      else clear();
    },
  };
}
