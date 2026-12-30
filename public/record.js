import { formatDate, formatTime as time } from '../engine/calendar.mjs';
import { initialPage } from './initial-page.js';
import { ageOf } from '../engine/lives.mjs';
import { larderFoodWords } from '../engine/fresh-food.mjs';
import { kinds, pursuitRows } from './card.js';
import { householdCrafts } from './crafts.js';
import { portrait } from './portrait.js';
import { wellbeingMeters, changeText } from './wellbeing.js';
import { skillRow } from './skills.js';
import { festivalEntries } from './festival.js';
import { eventLink, storyText } from './stories.js';
import { copyLink, dayLink, mootLink, promiseLink, recordPath } from './record-links.js';
import { fetchRecord, followedTitle, followSnapshot, readFollows, recordFollows, recordKinds, updatesFor, writeFollows } from './follows.js';

const $ = id => document.getElementById('record-' + id);
const content = $('content'), actions = $('actions');
const label = { resolved: 'Concluded', sitting: 'In session', scheduled: 'Scheduled', recorded: 'Recorded', postponed: 'Postponed',
  collecting: 'Collecting ballots',
  rejected: 'Rejected', agreed: 'Agreed', enacted: 'Enacted' };
const voteLabel = { support: 'For', oppose: 'Against', abstain: 'Abstained' };
const el = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
const link = (text, href) => Object.assign(el('a', text), { href });
const dated = minute => link(formatDate(minute) + ' at ' + time(minute), dayLink(minute));

function title(kind, name, summary) {
  $('kind').textContent = kind;
  $('title').textContent = name;
  $('summary').textContent = summary;
}

function section(heading, ...children) {
  const area = el('section', null, 'record-part');
  area.append(el('h2', heading), ...children);
  content.append(area);
  return area;
}

function songVerses(verses) {
  const song = el('div', null, 'journal-verse-sheet');
  const lyrics = el('blockquote', null, 'journal-lyrics');
  const notes = el('ol', null, 'journal-verse-notes');
  const sourceLabel = { fieldnote: 'Field note', observation: 'Observation', social: 'Conversation' };
  for (const verse of verses) {
    const stanza = el('p', null, 'song-verse');
    verse.lines.forEach((line, index) => {
      if (index) stanza.append(el('br'));
      stanza.append(line);
    });
    lyrics.append(stanza);

    const note = el('li');
    const sources = el('ul');
    for (const source of verse.sources) {
      const item = el('li');
      const label = sourceLabel[source.kind] + ', ' + formatDate(source.minute);
      item.append(source.href ? link(label, source.href) : label);
      if (source.note) item.append(' · ', source.note);
      sources.append(item);
    }
    note.append(dated(verse.minute), sources);
    notes.append(note);
  }
  const disclosure = el('details', null, 'journal-disclosure');
  disclosure.append(el('summary', 'Verse dates and sources'), notes);
  song.append(lyrics, disclosure);
  return song;
}

function journalDay(day, open = false) {
  const entry = el('details', null, 'journal-entry');
  entry.open = open;
  const heading = el('summary', formatDate(day.minute));
  const opening = day.lines[0];
  const quoted = opening.kind === 'words' || opening.kind === 'eveningPlan';
  const preview = quoted ? '“' + opening.text + '”' : opening.text.split(/(?<=[.!?]) /)[0];
  heading.append(el('span', preview, 'journal-opening'));
  entry.append(heading);
  const body = el('div', null, 'journal-entry-body');
  const list = el('ul', null, 'journal-entry-sources');
  for (const line of day.lines) {
    if (line.kind === 'words' || line.kind === 'eveningPlan') {
      const quote = el('figure', null, 'journal-quote');
      const caption = line.kind === 'eveningPlan' ? 'Robin’s plan for ' + formatDate(line.plannedFor) : 'Robin’s own words';
      quote.append(el('figcaption', caption), el('blockquote', line.text));
      body.append(quote);
    } else body.append(el('p', line.text));
    for (const source of [line.source, ...(line.additionalSources ?? [])]) {
      const item = el('li');
      const label = source.minute < day.minute ? source.label + ', ' + formatDate(source.minute, 'day') : source.label;
      item.append(source.href ? link(label, source.href) : label, ' · ', source.text);
      list.append(item);
    }
  }
  const evidence = el('details', null, 'journal-disclosure');
  evidence.append(el('summary', 'Entry sources'), list);
  body.append(evidence);
  entry.append(body);
  return entry;
}

function journalEntries(journal, path) {
  const area = el('section', null, 'journal-daily');
  area.append(el('h3', 'Daily Journal Entries'), el('p', 'From Robin’s notebook and the village record.', 'journal-meta'));
  const days = el('div', null, 'journal-days');
  const empty = el('p', 'No entries were recorded for these days.', 'empty');
  if (!journal.days.length) days.append(empty);
  days.append(...journal.days.map((day, index) => journalDay(day, index === 0)));
  area.append(days);
  if (!journal.olderBefore) return area;

  const older = el('button', 'Load older entries');
  older.type = 'button';
  const feedback = el('p', '', 'journal-meta');
  feedback.setAttribute('role', 'status');
  let before = journal.olderBefore;
  older.onclick = async () => {
    older.disabled = true;
    feedback.textContent = '';
    try {
      const { journal: earlier } = await fetchRecord(path, new URLSearchParams({ journalBefore: before }));
      if (earlier.days.length) {
        empty.remove();
        days.append(...earlier.days.map(day => journalDay(day)));
      } else feedback.textContent = 'No entries were recorded for that week.';
      before = earlier.olderBefore;
      older.hidden = !before;
    } catch { feedback.textContent = 'Could not load older entries. Try again.'; }
    finally { older.disabled = false; }
  };
  area.append(older, feedback);
  return area;
}

function journalSongs(journal) {
  const area = el('section', null, 'journal-songs');
  area.append(el('h3', 'Songs'));
  if (journal.status !== 'finished') {
    const current = el('article', null, 'journal-song');
    const head = el('header', null, 'journal-song-head');
    const count = journal.verses.length;
    const status = journal.status === 'set_aside' ? 'Set aside' : 'In progress';
    head.append(el('h4', journal.title || 'Current song'), el('p', count
      ? status + ' · ' + count + (count === 1 ? ' verse' : ' verses') : 'Waiting for a first verse', 'journal-meta'));
    current.append(head);
    if (count) current.append(songVerses(journal.verses));
    if (journal.composingDays) current.append(el('p', 'Wrote on the green on ' + journal.composingDays + ' of the last ' + journal.windowDays + ' village days.', 'journal-meta'));
    area.append(current);
  }
  const catalog = el('details', null, 'journal-disclosure journal-catalog');
  catalog.append(el('summary', 'Completed Songs' + (journal.catalog.length ? ' · ' + journal.catalog.length : '')));
  if (!journal.catalog.length) catalog.append(el('p', 'Robin hasn’t finished a song yet.', 'journal-meta'));
  const showManuscript = manuscript => {
    const song = el('details', null, 'journal-catalog-song');
    const summary = el('summary', manuscript.title);
    summary.append(el('span', formatDate(manuscript.closedAt), 'journal-meta'));
    song.append(summary, songVerses(manuscript.verses));
    return song;
  };
  catalog.append(...journal.catalog.map(showManuscript));
  area.append(catalog);
  if (journal.setAside?.length) {
    const drafts = el('details', null, 'journal-disclosure journal-catalog');
    drafts.append(el('summary', 'Drafts Set Aside'), ...journal.setAside.map(showManuscript));
    area.append(drafts);
  }
  return area;
}

function songJournal(journal, path) {
  const area = section('Robin’s Journal');
  area.id = 'journal';
  area.tabIndex = -1;
  const heading = area.firstElementChild;
  heading.id = 'journal-title';
  heading.className = 'journal-name';
  area.setAttribute('aria-labelledby', heading.id);
  area.append(journalEntries(journal, path), journalSongs(journal));
}

function linkedDetail(text, person) {
  const line = el('p');
  const index = person?.path ? text.indexOf(person.name) : -1;
  if (index < 0) line.textContent = text;
  else line.append(text.slice(0, index), link(person.name, person.path), text.slice(index + person.name.length));
  return line;
}

function historySection(heading, events) {
  if (!events?.length) return;
  const area = section(heading);
  for (const event of events) {
    const row = el('div', null, 'life-event');
    const byline = el('p', null, 'record-people');
    event.sources.forEach((source, i) => {
      if (i) byline.append(' · ');
      const date = i && dayLink(event.sources[i-1].minute) === dayLink(source.minute) ? '' : formatDate(source.minute, 'day') + ' · ';
      byline.append(link(date + time(source.minute), eventLink(source)));
    });
    for (const other of event.people) byline.append(' · ', link(other.name, other.path));
    row.append(el('p', event.text), byline);
    area.append(row);
  }
}

function resident({ person, household, minute, journal, path, recent }) {
  const living = person.left == null;
  title('Resident', person.name, person.role || (living ? 'Lives in Dalecrest' : 'Former resident'));
  if (living) {
    const heading = $('title').parentElement;
    heading.classList.add('resident-heading');
    heading.prepend(portrait(person));
    actions.append(link('View in the village', '/#village/' + encodeURIComponent(person.id)),
      link('Heat map', '/#village/' + encodeURIComponent(person.id) + '/heat'));
  }
  const life = [];
  if (living) {
    const change = changeText(person, minute);
    life.push(wellbeingMeters(person));
    if (change) life.push(el('p', change + ' · ' + formatDate(person.wellbeingChange.minute, 'day') + ' at ' + time(person.wellbeingChange.minute), 'reason'));
  }
  const age = living ? Number.isFinite(person.born) && ageOf(person, minute) : person.age;
  if (Number.isFinite(age)) life.push(el('p', 'Age ' + Math.max(0, age)));
  if (person.arrived > 0) {
    const arrival = el('p', 'Joined the village ');
    arrival.append(dated(person.arrived));
    life.push(arrival);
  }
  if (!living) {
    const departure = el('p', person.how === 'died' ? 'Died ' : 'Left Dalecrest ');
    departure.append(dated(person.left));
    life.push(departure);
  }
  if (household) {
    const home = el('p', (living ? 'Home' : 'Last home') + ' · ');
    home.append(link(household.name, household.path));
    life.push(home);
  }
  if (living && person.action?.label) {
    const activity = linkedDetail(person.action.label, person.action.neighbour);
    activity.className = 'card-doing';
    life.push(activity);
  }
  if (life.length) section('Life in Dalecrest', ...life);
  const festival = festivalEntries(person);
  if (festival.length) section('Salmon Festival, ' + person.festival.year, ...festival.map(({ minute, label, effect }) => {
    const row = el('p');
    row.append(dated(minute), ' · ' + label + (effect ? ' · ' + effect : ''));
    return row;
  }));
  if (person.writing || person.lastLessonAt != null) {
    const rows = [];
    if (person.writing) rows.push(el('p', (person.writing.complete ? 'Learned to write their name' : 'Letters practised') + ' · ' + person.writing.letters));
    if (person.lastLessonAt != null) rows.push(el('p', 'Last lesson · ' + formatDate(person.lastLessonAt)));
    for (const mate of person.schoolmates ?? []) rows.push(el('p', 'Practised with ' + mate.name +
      (mate.sessions > 1 ? ' on ' + mate.sessions + ' days.' : '.')));
    if (person.signedRoll) rows.push(el('p', 'First signed the moot roll on ' + formatDate(person.signedRoll.minute) + '.'));
    section('School days at the hall', ...rows);
  }
  if (person.pursuit) section('Exploration', ...pursuitRows(person.pursuit, dated));
  if (person.commitments) section('Commitments', ...pursuitRows(person.commitments, dated));
  if (person.interests?.length) section('Interests & habits', ...person.interests.map(({ name, detail }) => {
    const row = el('p');
    row.append(el('strong', name), el('br'), detail);
    return row;
  }));
  if (person.skills?.length) section('Skills', ...person.skills.map(skillRow));
  historySection(living ? 'Lately' : 'From the village records', recent);
  if (person.goal) section('On their mind', linkedDetail(person.goal.text, person.goal.about));
  if (person.keepsake) {
    const { name, note, from } = person.keepsake;
    section('Keepsake', linkedDetail(name[0].toUpperCase() + name.slice(1) + (note ? ' · ' + note : ''), from));
  }
  if (person.backstory) section('Background', el('p', person.backstory));
  if (journal) songJournal(journal, path);
}

function household({ household, residents, children, stores, stage, cold, minute, recent }) {
  title('Household', household.name, stage < 2 ? 'Under construction' : household.kind === 'cottage' ? 'Cottage' : 'Lodgings');
  const list = el('ul');
  for (const person of residents) {
    const item = el('li');
    item.append(link(person.name, person.path), person.role ? ' · ' + person.role : '');
    list.append(item);
  }
  for (const child of children) {
    const item = el('li');
    item.append(child.id ? link(child.name, '/#village/' + encodeURIComponent(child.id)) : child.name);
    if (Number.isFinite(child.born)) item.append(' · Age ' + Math.max(0, ageOf(child, minute)));
    if (child.activity) item.append(el('p', child.travelling && child.location ? 'Walking to ' + child.location + ' · ' + child.activity
      : child.activity + (child.location ? ' · ' + child.location : ''), 'reason'));
    list.append(item);
  }
  section('Who lives here', list.children.length ? list : el('p', 'Nobody lives here at present.', 'empty'));
  historySection('Under this roof', recent);
  const provisions = [];
  if (Number.isFinite(stores?.wood)) provisions.push(el('p', Math.floor(stores.wood) + ' bundles of firewood'));
  if (Number.isFinite(stores?.bread)) provisions.push(el('p', stores.bread + (stores.bread === 1 ? ' loaf in the larder' : ' loaves in the larder')));
  for (const [item, quantity] of Object.entries(stores?.food || {})) provisions.push(el('p', larderFoodWords(item, quantity) + ' in the larder'));
  if (stores?.basket) provisions.push(el('p', stores.basket === 'sound' ? 'Foraging basket in use' : 'Split foraging basket needs mending'));
  for (const { title, piece, detail } of householdCrafts(stores)) {
    const row = el('p');
    row.append(Object.assign(el('a', title), { href: promiseLink(piece.orderId) }),
      ' by ' + piece.name + ' · ' + formatDate(piece.at, 'short'), el('br'), detail);
    provisions.push(row);
  }
  if (Number.isFinite(stores?.allowance)) provisions.push(el('p', Math.floor(stores.allowance) + ' loaves due at the storehouse'));
  if (cold) provisions.push(el('p', 'The hearth went without firewood this morning.'));
  if (provisions.length) section('Household stores', ...provisions);
}

function moot({ at, closedAt, status, items, attendees, respondents = [], due, quorum, notes }) {
  const name = 'Moot of ' + formatDate(at);
  title('Village moot', name, (label[status] ?? label.recorded) + ' · Village hall · ' + time(at));
  actions.append(link('Village day', dayLink(at)));
  const concluded = closedAt != null || ['resolved','postponed'].includes(status);
  const notice = note => {
    const line = el('p', null, 'moot-note');
    line.append(dated(note.minute), ' · ', note.text);
    return line;
  };
  if (!concluded) content.append(...notes.map(notice));
  if (due != null) content.append(el('p', 'The hall votes stand. The morning round closes at noon on ' + formatDate(due) + '.'));
  const agenda = section(concluded ? 'What the moot decided' : 'Business of the moot');
  if (!items.length) agenda.append(el('p', status === 'scheduled' ? 'The agenda will be set when the moot opens.' : 'No motions are recorded for this moot.', 'empty'));
  for (const item of items) {
    const motion = el('div', null, 'request-entry');
    const result = { enacted: 'The moot approved ', agreed: 'The moot agreed to ', rejected: 'The moot rejected ', postponed: 'The moot postponed ' }[item.status];
    motion.append(el('h3', result ? result + item.title + '.' : item.title));
    if (item.status && !result) motion.append(el('p', label[item.status] ?? item.status));
    if (item.reason) motion.append(el('p', item.reason));
    if (item.presumed) motion.append(el('p', 'With a quorum and all ballots returned, a lodger’s cottage goes ahead unless a majority objects.'));
    if (item.support != null) motion.append(el('p', item.support + ' for, ' + item.oppose + ' against, ' + item.abstain +
      ' abstained' + (item.missing ? ', ' + item.missing + ' unreturned' : '') + '.'));
    if (item.account) {
      const account = el('details', null, 'moot-roll');
      account.append(el('summary', 'Model-written account'), el('p', item.account, 'civic-account'));
      motion.append(account);
    }
    const votes = new Map(item.votes.map(v => [v.id, v]));
    const voters = [...attendees, ...respondents.filter(person => votes.has(person.id))];
    const returned = item.votes.filter(v => v.via === 'messenger').length;
    if (returned) motion.append(el('p', returned + ' by messenger · ' + voters.length + ' in all · Quorum ' + quorum));
    if (voters.length) {
      const roll = el('details', null, 'moot-roll');
      roll.append(el('summary', 'Roll call'));
      for (const person of voters) {
        const row = el('p'), vote = votes.get(person.id);
        row.append(person.path ? link(person.name, person.path) : person.name, ' · ', voteLabel[vote?.choice] ?? 'Unreturned',
          vote?.via === 'messenger' ? ' · By messenger' : '');
        roll.append(row);
      }
      motion.append(roll);
    }
    agenda.append(motion);
  }
  if (concluded) {
    const later = notes.filter(n => n.followUp), earlier = notes.filter(n => !n.followUp);
    if (later.length) section('What followed', ...later.map(notice));
    const past = el('details', null, 'moot-roll');
    past.append(el('summary', 'Notices and meeting record'), ...earlier.map(notice));
    if (closedAt != null) past.append('Closed ', dated(closedAt));
    if (earlier.length || closedAt != null) content.append(past);
  }
  if (attendees.length || Number.isFinite(quorum)) {
    const names = el('ul');
    for (const person of attendees) {
      const li = el('li');
      li.append(person.path ? link(person.name, person.path) : person.name);
      names.append(li);
    }
    section('Attendance', el('p', attendees.length + ' at the hall' + (quorum != null ? ' · Quorum ' + quorum : '')), names);
  }
}

function day({ day, current, edition, events }) {
  const at = (day - 1) * 1440;
  title('Village day', formatDate(at, 'long'), 'Day ' + day + ' since Dalecrest was founded');
  if (edition) actions.append(link('Read Dalecrest Daily', '/daily.html?day=' + day));
  if (day > 1) $('pages').append(link('← Previous day', dayLink(at - 1440)));
  if (day < current) $('pages').append(link('Next day →', dayLink(at + 1440)));
  const chronicle = section('Chronicle highlights');
  for (const event of events) {
    const row = el('div', null, 'request-entry');
    row.id = 'event-' + event.id;
    row.append(el('time', time(Number(event.minute)), 'journal-time'),
      el('span', kinds[event.type] || event.type, 'kind kind-' + event.type), el('p', storyText(event)));
    if (event.subject) row.append(link('What prompted this · ' + time(event.subject.minute), eventLink(event.subject)));
    if (event.requestId) row.append(link('Read the promise', promiseLink(event.requestId)));
    if (event.mootId) row.append(link('Read the moot', mootLink(event.mootId)));
    if (event.people.length) {
      const people = el('p', null, 'record-people');
      event.people.forEach((person, i) => people.append(i ? ' · ' : '', link(person.name, person.path)));
      row.append(people);
    }
    if (event.account) row.append(el('p', 'Model-written account · ' + event.account, 'civic-account'));
    chronicle.append(row);
  }
  if (!events.length) chronicle.append(el('p', 'No chronicle highlights were recorded for this day.', 'empty'));
}

const render = { residents: resident, households: household, moots: moot, days: day };
function highlightLocation() {
  content.querySelector('[aria-current="location"]')?.removeAttribute('aria-current');
  const journalLink = document.querySelector('.site-publications a[href$="#journal"]');
  journalLink?.removeAttribute('aria-current');
  if (location.hash === '#journal') {
    const journal = document.getElementById('journal');
    if (journal) {
      journalLink?.setAttribute('aria-current', 'location');
      journal.focus({ preventScroll: true });
      journal.scrollIntoView({ block: 'start' });
    }
    return;
  }
  if (!/^#event-\d+$/.test(location.hash)) return;
  const target = document.getElementById(location.hash.slice(1));
  if (target) {
    target.setAttribute('aria-current', 'location');
    target.scrollIntoView({ block: 'nearest' });
  }
}

function showUpdates(kind, data, entry) {
  const area = $('updates'), heading = el('h2', 'Since your last visit');
  heading.id = 'record-updates-title';
  const { state, changes, events } = updatesFor(kind, data, entry);
  const items = el('ul');
  items.append(...changes.map(change => el('li', change)));
  function appendEvents(batch) {
    for (const event of batch) {
      const row = el('li');
      row.append(link(formatDate(Number(event.minute), 'short') + ' · ' + time(Number(event.minute)),
        eventLink(event)), ' · ', event.text);
      items.append(row);
    }
  }
  appendEvents(events);
  area.replaceChildren(heading, items.children.length ? items : el('p', 'No changes since your last visit.', 'empty'));
  area.hidden = false;
  if (data.activity?.next) {
    const more = el('button', 'Show earlier updates'), status = el('p', null, 'follow-notice');
    more.type = 'button';
    status.setAttribute('role', 'status');
    let before = data.activity.next;
    more.onclick = async () => {
      more.disabled = true;
      status.textContent = '';
      try {
        const { activity } = await fetchRecord(data.path, new URLSearchParams({ view: 'updates', after: entry.cursor, before }));
        appendEvents(activity.items);
        before = activity.next;
        if (!before) status.textContent = 'All updates from this visit are shown.';
      } catch {
        status.textContent = 'Earlier updates could not be loaded. Try again.';
      } finally {
        more.hidden = !before;
        more.disabled = false;
      }
    };
    area.append(more, status);
  }
  return state;
}

function setupFollow(kind, data, entry) {
  const button = $('follow'), status = $('follow-status'), noun = recordKinds[kind];
  const state = entry ? showUpdates(kind, data, entry) : followSnapshot(kind, data);
  const baseline = { title: followedTitle(kind, data), state, cursor: data.cursor };
  const paint = () => { button.textContent = (readFollows(recordFollows).has(data.path) ? 'Unfollow ' : 'Follow ') + noun; };
  const follows = readFollows(recordFollows);
  if (entry && JSON.stringify(follows.get(data.path)) === JSON.stringify(entry)) {
    follows.set(data.path, baseline);
    if (!writeFollows(recordFollows, follows)) status.textContent = 'This browser could not remember the visit.';
  }
  paint();
  button.hidden = false;
  button.onclick = () => {
    const current = readFollows(recordFollows);
    const wasFollowing = current.delete(data.path);
    if (!wasFollowing) current.set(data.path, baseline);
    if (!writeFollows(recordFollows, current)) {
      status.textContent = 'This browser could not save your choice.';
      return;
    }
    paint();
    if (kind === 'residents' && !wasFollowing) window.dispatchEvent(new CustomEvent('resident-followed', { detail: data.person.id }));
    if (wasFollowing) $('updates').hidden = true;
    status.textContent = wasFollowing ? 'Removed from Following.' : 'Saved to Following in this browser.';
  };
  window.addEventListener('storage', event => {
    if (event.key !== recordFollows && event.key !== null) return;
    paint();
    if (!readFollows(recordFollows).has(data.path)) $('updates').hidden = true;
  });
}

async function load() {
  const path = location.pathname.replace(/\/$/, '');
  const address = recordPath(path), follows = readFollows(recordFollows);
  const initial = initialPage();
  let data = initial ?? await fetchRecord(path, new URLSearchParams(location.search));
  let entry = follows.get(data.path);
  if (entry?.cursor != null && !data.activity) {
    try {
      data = await fetchRecord(data.path, new URLSearchParams({ after: entry.cursor }));
    } catch (error) {
      if (!initial) throw error;
      // Preserve the last-seen cursor and the readable page if only the update check fails.
      entry = null;
      $('follow-status').textContent = 'Updates could not be checked. Your last visit is still saved.';
    }
  }
  content.replaceChildren();
  render[address.kind](data);
  content.hidden = false;
  history.replaceState(null, '', data.path + location.hash);
  copyLink($('copy'), $('copied'), data.path);
  if (Object.hasOwn(recordKinds, address.kind)) setupFollow(address.kind, data, entry);
  highlightLocation();
}
window.addEventListener('hashchange', highlightLocation);
load().catch(error => {
  $('title').textContent = 'Record unavailable';
  $('summary').textContent = error instanceof SyntaxError ? 'Could not read the village record.' : error.message;
});
