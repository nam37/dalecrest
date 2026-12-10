import { dayLink } from './record-links.js';

export const eventLink = event => dayLink(event.minute) + '#event-' + event.id;

export function buildingChanges(changes, before, builds = []) {
  return changes.map(site => {
    const older = before?.places.find(p => p.id === site.id);
    const record = builds.find(e => e.site === site.id && (site.stage !== 2 || e.minute === site.built));
    if (record) return record;
    if (older && older.stage === site.stage) return { text: (site.name || 'The site') + ' changed on the map.' };
    const name = site.kind === 'cottage' ? 'a cottage' : site.name || 'a new site';
    if (site.stage === 0) return { text: 'Work began on ' + name + '.' };
    if (site.stage === 1) return { text: site.kind === 'field' ? 'The first furrows appeared on ' + name + '.' : 'The frame went up for ' + name + '.' };
    return { text: (site.kind === 'cottage' ? 'A new cottage' : name) + ' was completed.' };
  });
}

export function storyText(event) {
  if (event.type === 'intention') return event.text.replace(', in their own words: “', ': “');
  if (event.type === 'goal') return event.text.replace(/” 1 shifts were finished\.$/, '” One shift was finished.');
  return event.text;
}

export function stockReport(event) {
  const report = event.story?.report;
  return !event.requestId && report?.text && ['oven', 'store'].includes(report.topic) ? report : null;
}

// Keep ambiguous remarks independent even when they share a minute and a speaker.
export function subjectOf({ actorIds, story }, events) {
  if (story?.about == null || !story.subject) return;
  const matches = events.filter(e => Number(e.minute) === story.about && e.story?.happening === story.subject &&
    (story.subjectThread == null || e.story.thread === story.subjectThread) && e.actorIds.some(id => actorIds.includes(id)));
  if (matches.length === 1) return matches[0];
}

export function remarkLookup(events) {
  const byMinute = new Map();
  for (const event of events) {
    if (!event.story?.happening) continue;
    const minute = Number(event.minute);
    if (!byMinute.has(minute)) byMinute.set(minute, []);
    byMinute.get(minute).push(event);
  }
  return remark => {
    const candidates = byMinute.get(remark.story?.about);
    return candidates && subjectOf(remark, candidates);
  };
}

// Feed order is newest first. Only fold unchanged reports from the same
// conversation. A different reading, a new day or an hour's gap starts afresh.
export function highlights(events) {
  const groups = [], counts = new Map(), replies = new Map();
  const findSubject = remarkLookup(events);
  for (const event of events) {
    const subject = findSubject(event);
    if (subject && dayLink(subject.minute) === dayLink(event.minute)) {
      if (!replies.has(subject)) replies.set(subject, []);
      replies.get(subject).push(event);
      continue;
    }
    const report = stockReport(event);
    const key = report && JSON.stringify([dayLink(event.minute), event.actorIds, report.topic, report.site]);
    const last = counts.get(key);
    if (last && last.event.minute - event.minute < 60 && stockReport(last.event).text === report.text) {
      last.repeats.push(event);
      continue;
    }
    const group = { event, repeats: [] };
    if (report) counts.set(key, group);
    groups.push(group);
  }
  for (const group of groups) group.replies = replies.get(group.event)?.reverse() ?? [];
  // A late remark brings the incident back into the five-item village preview.
  const latest = group => group.replies.at(-1)?.minute ?? group.event.minute;
  return groups.sort((a, b) => latest(b) - latest(a));
}

// A cluster of bedside visits otherwise repeats the injury in every sentence.
// Keep the participants and source for each turn even when sharing a paragraph.
export function lifeStories(events) {
  const stories = [], threads = new Map();
  for (const event of events) {
    const { thread, subjectThread } = event.story ?? {};
    const key = thread ?? subjectThread;
    const prior = key == null ? null : threads.get(key);
    if (prior) prior.unshift(event);
    else {
      const scene = [event];
      if (key != null) threads.set(key, scene);
      stories.push(scene);
    }
  }
  return stories.slice(0, 2).map(scene => {
    const text = scene.map((e, index) => {
      if (index && e.story?.happening === 'laidUp' && ['hurt','laidUp'].includes(scene[0].story?.happening)) {
        return e.text.replace(/^(.+?) looked in on .+?, who .+?, and brought (.+)$/, '$1 brought $2');
      }
      return storyText(e);
    }).join(' ');
    return { text, sources: scene.map(({ id, minute }) => ({ id, minute })),
      people: [...new Map(scene.flatMap(e => e.people).map(p => [p.path, p])).values()] };
  });
}

// Keep the date, source and original wording one click away in the day record.
export function reportSummary(event) {
  const report = stockReport(event);
  const parties = report && /^(.+?) told (.+?) what .+? witnessed on /.exec(event.text);
  if (!parties) return storyText(event);
  const count = report.text.replace(/^Common oven held /, 'the common oven held ')
    .replace(/^The storehouse held /, 'the storehouse held ');
  return parties[1] + ' told ' + parties[2] + ' that ' + count;
}

export function incidentFor(action, events) {
  if (action?.kind !== 'matter' || action.matterId == null) return;
  return events.find(e => e.story?.thread === action.matterId && e.story.happening &&
    e.story.happening !== 'laidUp' && (!action.peerId || e.actorIds.includes(action.peerId)));
}
