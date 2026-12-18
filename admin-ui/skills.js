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
const hostPoses = { angle: 'fish', whittle: 'carve', stitch: 'weave', pipe: 'music', sing: 'music',
  bowls: 'bowls', herbs: 'herbs', stars: 'stars', play: 'play', dice: 'play' };

export function skillsPanel(api, onExpired) {
  const root = document.getElementById('skills-content');
  const message = document.getElementById('skills-message');
  const version = document.getElementById('skills-version');
  let data, skill, selected, dirty, busy, generation = 0;
  let graph, editor, status, review, observer;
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
    if (target.restore != null && !canLeave()) return;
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
    const restore = payload.restore != null;
    review.append(el('h2', '', restore ? 'Restore the entire catalog to version ' + payload.restore : 'Review ' + skill.name),
      note('Village minute ' + minute + ' · ' + residents + ' residents checked'),
      ...changes.map(c => el('p', '', c.name + ' · ' + c.kind)),
      ...warnings.map(w => el('p', 'sk-warn', w)),
      el('h3', '', trials.length ? passed + ' of ' + trials.length + ' milestone tests passed' : 'Catalog validated'),
      note('This rehearsal uses simulated evidence and a willing guest. It leaves the village unchanged.'));
    for (const t of trials) review.append(el('p', '', (t.passed ? 'Passed' : 'Failed') + ' · ' + t.skill + ' / ' + t.milestone +
      ' · ' + t.steps + (t.steps === 1 ? ' step' : ' steps') + (t.actions.length ? ' · Rehearsed ' + t.actions.join(', ') : '')));
    review.append(el('h3', '', 'Resident changes (' + impact.length + ')'),
      ...impact.map(i => el('p', '', el('strong', '', i.name + ' · ' + i.skill), ' · ' + i.before + ' → ' + i.after)));
    if (!changes.length) review.append(note('No changes to publish.'));
    if (changes.length && passed === trials.length && token) {
      const reason = el('input');
      reason.maxLength = 300;
      reason.required = true;
      const publish = el('button', 'primary', restore ? 'Publish restored catalog' : 'Publish skill');
      const form = el('form', '', el('label', '', 'Reason for publishing', reason), publish);
      form.onsubmit = event => {
        event.preventDefault();
        if (!reason.value.trim()) return reason.focus();
        request('Publishing…', async () => {
          const result = await api('skills/publish', { ...payload, token, reason: reason.value.trim() });
          return () => {
            use(result, skill?.id, 'Published catalog version ' + result.revision + '.');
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
        root.querySelector('input').select();
      }));
    }
    bar.append(button('Reload', load));
    review = el('section', 'card sk-review');
    root.replaceChildren(bar, review);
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
        stats.skilled + ' skilled · ' + stats.mastered + ' mastered' : '')), status);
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
        count + ' ' + (live.nodes.find(m => m.id === key)?.activity?.label ?? key)), n.activity?.label].filter(Boolean).join(' · ')))));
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
    const template = choice('Unlock', node.activity?.audience ?? '', [
      ['', 'Rank or milestone only'], ['friend', 'Invite a friend'], ['nearby', 'Gather a nearby audience'],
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

  return { clear, open: () => { if (!data) return load(); } };
}
