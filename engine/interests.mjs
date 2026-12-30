// A resident's own recent experience. Menus are often rebuilt before a decision sticks.
// Only the caller committing a fresh choice may count one. A sitting is a separate fact.
const DAY = 1440, WEEK = 7 * DAY;
const day = minute => Math.floor(minute / DAY);
const recent = (rows, minute) => (rows ?? []).filter(row => row.minute > minute - WEEK && row.minute <= minute);
const history = actor => actor.interestHistory ??= { decisions: [], sessions: [], introductions: {} };

export function recordChoice(actor, offer, picked, traceId) {
  if (!offer?.shown.length) return;
  const h = history(actor);
  const row = { ...offer, ...(offer.shown.includes(picked) && { picked }), ...(traceId != null && { traceId }) };
  h.decisions = recent(h.decisions, offer.minute).concat(row);
}

// A gift or a shared experience can suggest an activity for a week. A sitting renews
// that opportunity. Work already under way remains eligible even after a long absence.
export function introduce(actor, key, minute, cause) {
  history(actor).introductions[key] = { minute, cause };
}

export function recordSitting(actor, minute, key, mood, finished, doing) {
  const h = history(actor), choice = h.decisions.at(-1);
  const compared = choice?.picked === key && choice.shown.length === 2 && choice.traceId === actor.action.decisionTraceId;
  const source = h.introductions[key];
  const sessions = recent(h.sessions, minute);
  // Keep the link only for a decision made after this encounter. Hearing a tale
  // while already telling one cannot explain the choice to start telling it.
  const introduced = source && source.minute > minute - WEEK && choice?.picked === key && choice.minute >= source.minute
    && !sessions.some(s => s.key === key && s.minute >= source.minute);
  sessions.push({ key, minute, ...(doing && { doing }), ...(compared && { compared }), ...(mood && { mood }), ...(finished && { finished }),
    ...(key === 'explore' && { destination: actor.action.destination, site: actor.action.target }),
    ...(introduced && { introduction: source }) });
  h.sessions = sessions;
}

// Only choices between two pastimes tell us which one was preferred. A meal or a
// single-option menu still counts towards opportunity. Give each side one prior win.
function experience(decisions, key) {
  let chances = 0, shown = 0, comparisons = 0, wins = 0;
  for (const d of decisions) {
    if (!d.eligible.includes(key)) continue;
    chances++;
    if (!d.shown.includes(key)) continue;
    shown++;
    if (d.picked && d.shown.length === 2) {
      comparisons++;
      if (d.picked === key) wins++;
    }
  }
  return { preference: (wins + 1) / (comparisons + 2),
    neglected: chances >= 3 && 4 * shown < chances ? 1 - shown / chances : 0 };
}

export function canExplore(actor, world) {
  const { hunger, fatigue, cold = 0 } = actor.needs;
  return world.interests && hunger < 50 && fatigue < 65 && cold < 45 &&
    !Object.values(actor.helpBook ?? {}).some(r => r.helperId === actor.id && r.status === 'accepted' && r.due >= world.minute);
}

export function extraInterests(actor, minute) {
  const h = actor.interestHistory;
  return [...new Set([
    ...Object.keys(actor.pastimes?.work ?? {}).sort(),
    ...Object.keys(h?.introductions ?? {}).filter(key => h.introductions[key].minute > minute - WEEK)
      .sort((a, b) => h.introductions[b].minute - h.introductions[a].minute || a.localeCompare(b)),
    ...recent(h?.sessions, minute).map(s => s.key),
  ])];
}

export function interestMenu(actor, world, eligible) {
  const { minute } = world;
  const offer = { minute, eligible, shown: eligible.slice(0, 2) };
  if (eligible.length <= 2 || !canExplore(actor, world)) return offer;
  const decisions = recent(actor.interestHistory?.decisions, minute);
  if (decisions.some(d => d.swapped && day(d.minute) === day(minute))) return offer;
  const ongoing = key => actor.pastimes?.work[key];
  const free = offer.shown.filter(key => !ongoing(key));
  if (!free.length) return offer;
  const stats = new Map(eligible.map(key => [key, experience(decisions, key)]));
  const priority = key => ongoing(key) ? 2 : stats.get(key).neglected;
  const hidden = eligible.slice(2).sort((a, b) => priority(b) - priority(a))[0];
  if (!priority(hidden)) return offer;
  const replace = free.sort((a, b) => stats.get(b).preference - stats.get(a).preference).at(-1);
  return { minute, eligible, shown: [offer.shown.find(key => key !== replace), hidden], swapped: true };
}

// Keep the local chooser's usual score ceiling. A second interest should actually
// have a chance against the first under its four-point random variation.
export function localInterest(actor, minute, key) {
  const h = actor.interestHistory;
  const { preference } = experience(recent(h?.decisions, minute), key);
  const last = recent(h?.sessions, minute).findLast(s => s.key === key);
  const feeling = !last?.mood ? 0 : last.mood === 'ashamed' ? -1 : 1;
  return 3 * (preference - 0.5) + feeling + (actor.pastimes?.work[key] ? 1 : 0);
}

export function interestNotes(actor, minute, key) {
  const h = actor.interestHistory, notes = [];
  const previous = recent(h?.sessions, minute).filter(s => s.key === key);
  const source = h?.introductions[key];
  if (source && source.minute > minute - WEEK) notes.push(source.cause);
  const days = new Set(previous.map(s => day(s.minute))).size;
  if (days >= 2) notes.push('I made time for this on ' + days + ' different days in the past week.');
  const choices = previous.filter(s => s.compared).length;
  if (choices >= 2) notes.push('I chose this over another pastime ' + frequency(choices) + ' in the past week.');
  if (previous.at(-1)?.mood) notes.push('Last time I felt ' + previous.at(-1).mood + '.');
  return notes;
}

const frequency = count => count === 1 ? 'once' : count === 2 ? 'twice' : count + ' times';
const capitalise = text => text[0].toUpperCase() + text.slice(1);

// Public text is based on completed sittings only. Leave menu history, traces and
// private reasons out of both the village feed and the permanent resident page.
export function interestProfile(h, minute, pastimes) {
  const sessions = recent(h?.sessions, minute).reverse();
  return [...Map.groupBy(sessions, s => s.key)].slice(0, 4).map(([key, rows]) => {
    const name = pastimes[key]?.doing ?? rows[0].doing ?? 'a former pastime';
    const days = new Set(rows.map(s => day(s.minute))).size;
    const last = rows[0], gap = rows.length > 1 ? Math.floor((last.minute - rows[1].minute) / DAY) : 0;
    const parts = [];
    if (key === 'explore' && last.destination) parts.push('Last explored the ' + last.destination.toLowerCase() + '.');
    if (last.finished) parts.push('Finished ' + last.finished + '.');
    else if (gap >= 2) parts.push('Returned after ' + gap + ' days.');
    else if (last.mood) parts.push('Felt ' + last.mood + ' afterwards.');
    const count = days > 1 && days === rows.length ? 'On ' + days + ' different days' : capitalise(frequency(rows.length));
    parts.push(count + ' in the past week' + (days > 1 && days < rows.length ? ' across ' + days + ' days' : '') + '.');
    const compared = rows.filter(s => s.compared).length;
    if (compared) parts.push('Chose it over another pastime ' + frequency(compared) + '.');
    return { name: capitalise(name), detail: parts.join(' ') };
  });
}
