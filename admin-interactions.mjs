// Read-only reports for the bounded live chooser pilot. The caller opens a repeatable-read snapshot.
import { villageTime } from './engine/exchanges.mjs';
import { formatDate } from './engine/calendar.mjs';
import { PASTIMES } from './engine/pastimes.mjs';
import { PUBLIC } from './engine/chronicle.mjs';
import { dayLink } from './public/record-links.js';

const DAY = 1440;
const pageSize = 8;
const pilotOption = value => /^(pastime|matter):/.test(value);
const activityKey = value => value.startsWith('pastime:') ? value.split(':').slice(0, 2).join(':') : value;
const threadOf = value => value?.startsWith('matter:') ? value.split(':')[1] : null;

function bad(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

function page(rows, offset) {
  return { total: rows.length, rows: rows.slice(offset, offset + pageSize),
    next: offset + pageSize < rows.length ? offset + pageSize : null };
}

const eventRecord = e => ({ id: e.id, at: villageTime(e.minute), text: e.text, kind: e.kind, thread: e.thread,
  ...(e.salience >= PUBLIC && { chronicle: dayLink(e.minute) + '#event-' + e.id }) });
const choiceRecord = t => ({ id: t.id, at: villageTime(t.applied ?? t.observed), actor: t.actor,
  name: t.name ?? t.actor, label: t.options.find(o => o.value === t.choice)?.description ?? t.choice });

function recalledMemory(trace, event) {
  const memory = trace.memories.find(m => m.minute === event.minute && m.kind === event.kind &&
    String(m.thread ?? '') === String(event.thread ?? ''));
  return memory && trace.recent.includes(villageTime(event.minute) + ': ' + event.text) ? memory : null;
}

function laterChoices(event, traces) {
  const links = [];
  for (const t of traces) {
    if (t.observed < event.minute) continue;
    const memory = recalledMemory(t, event);
    const same = event.thread != null && t.options.some(o => threadOf(o.value) === event.thread);
    const mentioned = event.thread != null && t.matterIds.some((id, i) => String(id) === event.thread && t.matters[i]);
    if (!memory && !((same || mentioned) && t.observed > event.minute)) continue;
    const chosen = same && threadOf(t.choice) === event.thread;
    links.push({ ...choiceRecord(t), recalled: Boolean(memory), same, mentioned, chosen });
  }
  return links.sort((a,b) => Number(b.chosen) - Number(a.chosen) || Number(b.recalled) - Number(a.recalled) || Number(b.id) - Number(a.id));
}

async function readEvents(db, start, end) {
  const result = await db.query(`SELECT id::text, minute::int, actor_ids AS people, description AS text, salience,
    outcome->>'happening' AS kind, outcome->>'thread' AS thread, outcome->>'toldBy' AS teller,
    outcome->>'learnedBy' AS learner, coalesce(outcome->'memoryRecipients','[]') AS recipients
    FROM dalecrest.events e WHERE minute >= $1 AND minute < $2 AND outcome ? 'happening' ORDER BY e.minute DESC, e.id DESC`, [start, end]);
  return result.rows;
}

async function readTraces(db, start, end, { resident, trace, summary = false } = {}) {
  const params = [start, end];
  let filter = '';
  if (resident) {
    params.push(resident);
    filter = " AND actor_id=$3 AND status='applied' AND applied_minute < $2";
  } else if (trace) {
    params.push(trace);
    filter = ' AND id=$3';
  }
  const { rows } = await db.query(`WITH requests AS MATERIALIZED (
    SELECT id, actor_id, observed_minute, applied_minute, ended_minute, status, choice, menu_audit, request_body::jsonb AS body
    FROM dalecrest.decision_traces WHERE choice IS NOT NULL AND menu_audit ? 'happeningMemories'
    AND observed_minute >= $1 AND observed_minute < $2 ${filter}),
    scoped AS (
      SELECT *, CASE WHEN body#>>'{text,format,name}'='resident_turn'
        THEN (body->>'input')::jsonb->'choices' ELSE body#>'{questions,0,choices}' END AS options_shown,
        CASE WHEN body#>>'{text,format,name}'='resident_turn'
        THEN (body->>'input')::jsonb->'observation' ELSE body#>'{input,0,content,0,data}' END AS observation
      FROM requests)
    SELECT scoped.id::text, actor_id AS actor, observed_minute::int AS observed, applied_minute::int AS applied,
      ended_minute::int AS ended, status, choice, coalesce(a.state->>'name', actor_id) AS name,
      ${summary ? `coalesce((SELECT jsonb_agg(o) FROM jsonb_array_elements(options_shown) o
        WHERE o->>'value' ~ '^(pastime|matter):'), '[]')` : `options_shown`} AS options
      ${summary ? '' : `, menu_audit->'happeningMemories' AS memories,
        coalesce(menu_audit->'happeningMatterIds', '[]') AS "matterIds",
        coalesce(observation->'recentMemories', '[]') AS recent,
        coalesce(observation->'openMatters', '[]') AS matters`}
    FROM scoped LEFT JOIN dalecrest.actors a ON a.id=scoped.actor_id
    ORDER BY observed_minute DESC, scoped.id DESC`, params);
  return rows;
}

// Legacy results must coincide with the recorded end of the activity, involve its actor first,
// and match the chosen matter or pastime. New completions carry the originating choice ID.
async function readResults(db, ids, end) {
  if (!ids.length) return new Map();
  const { rows } = await db.query(`WITH selected AS MATERIALIZED (
      SELECT id, actor_id, choice, applied_minute, ended_minute FROM dalecrest.decision_traces WHERE id=ANY($1::bigint[])
    ), links AS (
      SELECT t.id AS trace, e.id AS event FROM selected t JOIN dalecrest.events e ON e.outcome->>'actionTraceId'=t.id::text
      WHERE e.minute >= (SELECT min(applied_minute) FROM selected) AND e.minute >= t.applied_minute AND e.minute < $2
      UNION
      SELECT t.id, e.id FROM selected t JOIN dalecrest.decision_steps s ON s.trace_id=t.id
      JOIN dalecrest.events e ON e.id=s.event_id
      WHERE e.minute >= t.applied_minute AND e.minute < $2 AND (
        e.outcome->>'traceId'=t.id::text OR
        (e.outcome->>'actionTraceId' IS NULL AND e.minute=t.ended_minute AND e.actor_ids[1]=t.actor_id AND
         ((t.choice LIKE 'matter:%' AND e.outcome->>'thread'=split_part(t.choice,':',2)) OR
          (t.choice LIKE 'pastime:%' AND e.outcome->>'happening'='pastime'))))
    )
    SELECT l.trace::text, e.id::text, e.minute::int, e.description AS text, e.salience,
      e.outcome->>'happening' AS kind, e.outcome->>'thread' AS thread
    FROM links l JOIN dalecrest.events e ON e.id=l.event ORDER BY e.minute,e.id`, [ids, end]);
  const byTrace = new Map();
  for (const row of rows) {
    if (!byTrace.has(row.trace)) byTrace.set(row.trace, []);
    byTrace.get(row.trace).push(eventRecord(row));
  }
  return byTrace;
}

function statusOf(trace, results, end) {
  if (trace.applied == null || trace.applied >= end) return 'Did not start during the pilot';
  if (results.length) return 'Recorded outcome';
  return trace.ended != null && trace.ended < end ? 'Ended without a linked outcome' : 'Open at cutoff';
}

function summarizeActivities(traces, results, end) {
  const makeGroup = (key, type, name) => ({ key, type, name, offered: 0, choices: 0, started: 0, people: new Set(), outcomes: 0 });
  const groups = new Map(Object.entries(PASTIMES).map(([id, p]) =>
    ['pastime:' + id, makeGroup('pastime:' + id, 'Pastime', p.label)]));
  for (const trace of traces) {
    const seen = new Set();
    for (const o of trace.options) {
      const key = activityKey(o.value);
      if (seen.has(key)) continue;
      seen.add(key);
      if (!groups.has(key)) groups.set(key, makeGroup(key, key.startsWith('matter:') ? 'Open matter' : 'Pastime',
        o.description.replace(/ \(\d+ village minutes(?: after arrival)?\)\.$/, '')));
      const group = groups.get(key);
      group.offered++;
      if (activityKey(trace.choice) === key) {
        group.choices++;
        if (trace.applied != null && trace.applied < end) {
          group.started++;
          group.people.add(trace.actor);
        }
        if (results.has(trace.id)) group.outcomes++;
      }
    }
  }
  return [...groups.values()].map(r => ({ ...r, people: r.people.size }))
    .sort((a,b) => b.choices - a.choices || b.offered - a.offered || a.name.localeCompare(b.name));
}

export async function readInteractions(db, input = {}) {
  const { view = 'resident', resident, day, id, key } = input;
  if (!['resident','experience','decision','event','activities','activity'].includes(view)) bad('Unknown interaction view.');
  if (resident != null && !/^[a-z0-9_-]{1,200}$/i.test(resident)) bad('Invalid resident.');
  if (day != null && !/^[1-9]\d{0,7}$/.test(day)) bad('Invalid village date.');
  if (['decision','event','experience'].includes(view) && !/^[1-9]\d{0,17}$/.test(id ?? '')) bad('Invalid record.');
  if (view === 'activity' && (typeof key !== 'string' || key.length > 220 || !pilotOption(key))) bad('Invalid activity.');
  const offset = Number(input.offset ?? 0);
  if (!Number.isSafeInteger(offset) || offset < 0) bad('Invalid page.');
  const { rows: [world] } = await db.query(`SELECT (state->>'minute')::int AS minute, state->'happeningsPilot' AS pilot,
    coalesce((state->>'happenings')::boolean,false) AS active FROM dalecrest.world WHERE id=1`);
  if (!world?.pilot) return { pilot: null };
  const { start, end } = world.pilot, until = Math.min(end, world.minute + 1);
  const dates = [];
  for (let d = Math.floor(start / DAY); d <= Math.floor((until - 1) / DAY); d++)
    dates.push({ day: d + 1, label: formatDate(d * DAY, 'day'), partial: start > d * DAY || until < (d + 1) * DAY });
  if (day != null && !dates.some(d => d.day === Number(day))) bad('That date is outside the observed pilot.');
  const from = day == null ? start : Math.max(start, (Number(day) - 1) * DAY);
  const to = day == null ? until : Math.min(until, Number(day) * DAY);
  const common = { pilot: { active: world.active && world.minute < end, at: villageTime(until - 1), dates } };

  if (view === 'decision') {
    const [t] = await readTraces(db, start, until, { trace: id });
    if (!t) bad('Choice not found in this pilot.', 404);
    const results = (await readResults(db, [id], until)).get(id) ?? [];
    return { ...common, decision: { ...choiceRecord(t), options: t.options.map(o => ({ label: o.description, selected: o.value === t.choice })),
      matters: t.matters, results, status: statusOf(t, results, until) } };
  }
  if (view === 'event') {
    const { rows: [event] } = await db.query(`SELECT id::text, minute::int, description AS text, kind AS type, salience,
      actor_ids AS people, outcome->>'happening' AS kind, outcome->>'thread' AS thread FROM dalecrest.events
      WHERE id=$1 AND minute >= $2 AND minute < $3 AND
        (outcome ? 'happening' OR outcome ? 'actionTraceId' OR outcome ? 'traceId')`, [id, start, until]);
    if (!event) bad('Event not found in this pilot.', 404);
    return { ...eventRecord(event), type: event.type, people: event.people };
  }
  if (view === 'activities' || view === 'activity') {
    const traces = await readTraces(db, from, to, { summary: true });
    const chosen = traces.filter(t => pilotOption(t.choice));
    const results = await readResults(db, chosen.map(t => t.id), until);
    if (view === 'activities') {
      const groups = summarizeActivities(traces, results, until);
      return { ...common, menus: traces.length, offered: traces.filter(t => t.options.length).length,
        chosen: chosen.length, started: groups.reduce((n, g) => n + g.started, 0), ...page(groups, offset) };
    }
    const runs = chosen.filter(t => activityKey(t.choice) === key).map(t => ({ ...choiceRecord(t),
      status: statusOf(t, results.get(t.id) ?? [], until), results: results.get(t.id) ?? [] }));
    return { ...common, ...page(runs, offset) };
  }

  const events = await readEvents(db, start, until);
  const { rows: roster } = await db.query(`SELECT id, state->>'name' AS name FROM dalecrest.actors ORDER BY name`);
  const names = new Map(roster.map(r => [r.id,r.name]));
  for (const e of events) for (const who of [...e.people,...e.recipients]) if (!names.has(who)) names.set(who, who);
  const selected = resident ?? events.find(e => e.people.length)?.people[0] ?? roster[0]?.id;
  if (!selected || !names.has(selected)) bad('Resident not found.', 404);
  const traces = await readTraces(db, start, until, { resident: selected });
  const experiences = events.filter(e => e.people.includes(selected) || e.recipients.includes(selected) ||
    traces.some(t => recalledMemory(t, e)));
  const source = e => e.learner === selected && e.teller ? 'Heard from ' + (names.get(e.teller) ?? e.teller)
    : !e.people.includes(selected) ? 'Recorded in memory' : 'Recorded experience';
  if (view === 'experience') {
    const event = experiences.find(e => e.id === id);
    if (!event) bad('Experience not found for this resident.', 404);
    return { ...common, event: eventRecord(event), source: source(event), ...page(laterChoices(event, traces), offset) };
  }
  const selectedDay = experiences.filter(e => e.minute >= from && e.minute < to);
  const result = page(selectedDay, offset);
  return { ...common, resident: selected, residents: [...names].map(([id,name]) => ({id,name})), ...result,
    rows: result.rows.map(e => {
      const links = laterChoices(e,traces);
      return { ...eventRecord(e), source: source(e), later: links.length,
        recalled: links.filter(l => l.recalled).length, followed: links.filter(l => l.chosen).length };
    }) };
}
