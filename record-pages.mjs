import { placeName } from './sim.mjs';
import { pastimeProfile } from './engine/pastimes.mjs';
import { publicPursuit } from './engine/pursuits.mjs';
import { publicCommitments } from './engine/commitments.mjs';
import { skillProfile, skillsOn } from './engine/skills.mjs';
import { PUBLIC } from './engine/chronicle.mjs';
import { childView } from './engine/children.mjs';
import { larderFoodStock } from './engine/fresh-food.mjs';
import { songManuscript } from './engine/songwriting.mjs';
import { eventAccount } from './civic-accounts.mjs';
import { eventRequestKey, validCursor } from './request-archive.mjs';
import { readRobinEntries } from './robin-journal.mjs';
import { storyFields } from './story-fields.mjs';
import { lifeStories, remarkLookup, stockReport } from './public/stories.js';
import { dayLink, housing, householdLink, mootLink, residentLink, validRecordMinute } from './public/record-links.js';

export const eventMootKey = "outcome->>'mootId'";
const homeActivity = "(kind IN ('life','build','village') OR outcome ? 'chore')";
const publicActivity = `(salience >= ${PUBLIC} OR outcome ? 'lesson' OR outcome ? 'chore')`;
export const recordIndexes = `
  CREATE INDEX IF NOT EXISTS events_by_moot ON dalecrest.events ((${eventMootKey}), id)
    WHERE kind='civic' AND ${eventMootKey} IS NOT NULL;
  CREATE INDEX IF NOT EXISTS events_at_home ON dalecrest.events ((place->>'id'), id DESC)
    WHERE ${homeActivity};`;
const dayMinutes = 1440;
const activityLimit = 20;
const result = (record, path) => ({ status: 200, body: { ...record, path } });
const missing = noun => ({ status: 404, body: { error: 'This ' + noun + ' could not be found.' } });

async function directory(db, mootId = '', residentId = '') {
  const { rows: [row] } = await db.query(`
    SELECT (w.state->>'minute')::float8 AS minute, w.state->'departed' AS departed,
      coalesce((SELECT max(id)::text FROM dalecrest.events), '0') AS cursor,
      w.state->'coldHearths' AS cold, w.state->'cottages' AS cottages, w.state->'moot' AS moot,
      CASE WHEN w.state#>>'{ballotRound,id}'=$1 THEN w.state->'ballotRound' END AS "ballotRound",
      (SELECT state->'songwriting' FROM dalecrest.actors WHERE id=$2 AND id='robin') AS songwriting,
      (SELECT sitting FROM jsonb_array_elements(CASE WHEN jsonb_typeof(w.state->'mootHistory')='array'
        THEN w.state->'mootHistory' ELSE '[]'::jsonb END) sitting WHERE sitting->>'id'=$1) AS "closedMoot",
      m.state->'places' AS places,
      (SELECT jsonb_build_object('sex', a.state->'sex', 'appearance', a.state->'appearance',
        'stamina', a.state->'stamina', 'morale', a.state->'morale', 'wellbeingChange', a.state->'wellbeingChange',
        'festival', CASE WHEN w.state->>'happenings'='true' THEN a.state->'festival' END,
        'happenings', w.state->'happenings', 'interests', w.state->'interests', 'skillsEnabled', w.state->'skillsEnabled',
        'skillDefinitions', w.state->'skillDefinitions', 'skillProgress', a.state->'skillProgress', 'pastimes', a.state->'pastimes',
        'fairCrafts', a.state->'fairCrafts',
        'neighbour', coalesce(a.state#>>'{action,peerId}', a.state#>>'{action,friendId}'),
        'writing', a.state->'writing', 'schoolmates', a.state->'schoolmates',
        'lastLessonAt', a.state->'lastLessonAt', 'signedRoll', a.state->'signedRoll',
        'goals', coalesce(a.state->'goalBook', p.value),
        'personalAgency', w.state->'personalAgency', 'explorationEnabled', w.state->'explorationEnabled',
        'agency', coalesce(a.state->'agency', g.value),
        'interestHistory', CASE WHEN w.state->>'happenings'='true' THEN coalesce(a.state->'interestHistory', i.value) END,
        'keepsakes', CASE WHEN w.state->>'happenings'='true' THEN a.state->'keepsakes' END)
        FROM dalecrest.actors a LEFT JOIN dalecrest.resident_parts p ON p.actor_id=a.id AND p.part='goalBook'
        LEFT JOIN dalecrest.resident_parts i ON i.actor_id=a.id AND i.part='interestHistory'
        LEFT JOIN dalecrest.resident_parts g ON g.actor_id=a.id AND g.part='agency'
        WHERE a.id=$2) AS profile,
      coalesce((SELECT jsonb_agg(jsonb_build_object('id', id, 'name', state->'name', 'role', state->'role',
        'home', state->'home', 'arrived', state->'arrived', 'born', state->'born', 'backstory', state->'backstory',
        'action', jsonb_build_object('label', state->'action'->'label', 'phase', state->'action'->'phase',
          'target', state->'action'->'target')) ORDER BY ordinal) FROM dalecrest.actors), '[]'::jsonb) AS actors,
      coalesce((SELECT jsonb_agg(jsonb_build_object('minute', minute, 'text', description,
        'actorIds', actor_ids, 'outcome', outcome, 'account', ${eventAccount}) ORDER BY id)
        FROM dalecrest.events WHERE kind='civic' AND ${eventMootKey}=$1 AND $1<>''), '[]'::jsonb) AS "mootEvents"
    FROM dalecrest.world w JOIN dalecrest.map m ON m.id=w.id WHERE w.id=1`, [mootId, residentId]);
  return indexResidents(row);
}

const former = person => ({
  id: person.id, name: person.name, role: person.role, home: person.home, arrived: person.arrived,
  left: person.minute, how: person.how, age: person.age,
});

// Each day or edition may mention the same resident dozens of times.
function indexResidents(row) {
  return { ...row, living: new Map(row.actors.map(p => [p.id, { ...p, arrived: p.arrived ?? 0 }])),
    past: Map.groupBy((row.departed ?? []).map(former), p => p.id) };
}

function residentOf(village, id, { lifetime, at, latest = false } = {}) {
  const current = village.living.get(id), old = village.past.get(id) ?? [];
  if (at != null) {
    return old.find(p => p.left >= at && (p.arrived == null || p.arrived <= at)) ??
      (current?.arrived <= at ? current : null);
  }
  if (latest) return current ?? old.at(-1);
  if (lifetime?.startsWith('left-')) return old.find(p => p.left === Number(lifetime.slice(5)));
  const arrived = Number(lifetime ?? 0);
  return current?.arrived === arrived ? current : old.find(p => p.arrived === arrived);
}

const house = (village, id) => {
  const site = village.places.find(p => p.id === id && housing(p.kind));
  return site && { id, name: placeName(site, village.actors), kind: site.kind, path: householdLink(id) };
};

function residentRecord(village, ref, params) {
  const at = params.get('at');
  if (at !== null && !validRecordMinute(at)) return { status: 400, body: { error: 'Invalid village time.' } };
  const person = residentOf(village, ref.id, { lifetime: ref.lifetime, at: at === null ? null : Number(at),
    latest: !ref.lifetime && params.get('latest') === '1' });
  if (!person) return missing('resident');
  if (person.left == null && village.profile) {
    const { sex, appearance, goals, keepsakes, neighbour } = village.profile;
    person.sex = sex;
    person.appearance = appearance;
    for (const field of ['stamina', 'morale', 'wellbeingChange', 'festival', 'writing', 'schoolmates', 'lastLessonAt', 'signedRoll']) {
      if (village.profile[field] != null) person[field] = village.profile[field];
    }
    const interests = pastimeProfile(village.profile.interestHistory, village.minute);
    if (interests.length) person.interests = interests;
    const pursuit = publicPursuit(village.profile, village.profile);
    if (pursuit) person.pursuit = pursuit;
    const commitments = publicCommitments(village.profile, village.profile);
    if (commitments) person.commitments = commitments;
    if (skillsOn(village.profile)) {
      const skills = skillProfile(village.profile, village.minute, village.profile);
      if (skills.length) person.skills = skills;
    }
    if (neighbour && person.action?.label) {
      const other = participant(village, neighbour, village.minute);
      if (other.path && person.action.label.includes(other.name)) person.action.neighbour = other;
    }
    const active = (goals ?? []).filter(g => g.status === 'active' && g.text);
    const goal = active.find(g => g.about) ?? active[0];
    if (goal) person.goal = { text: goal.text, about: goal.about && participant(village, goal.about, goal.since ?? village.minute) };
    const item = keepsakes?.findLast(k => k.from) ?? keepsakes?.at(-1);
    if (item) person.keepsake = { name: item.name, note: item.note, from: item.from && participant(village, item.from, item.since) };
  }
  return result({ person, minute: village.minute, household: house(village, person.home) }, residentLink(person));
}

async function robinJournal(db, village, person, before) {
  if (person.id !== 'robin' || person.arrived !== 0) return null;
  const song = person.left == null ? village.songwriting : village.departed?.find(resident =>
    resident.id === person.id && resident.minute === person.left)?.songwriting;
  if (!song) return null;
  const through = person.left ?? village.minute;
  const day = Math.floor(through / dayMinutes);
  const firstDay = Math.max(Math.floor(song.since / dayMinutes), day - 6);
  const { rows: [journal] } = await db.query(`WITH entries AS (
      SELECT id, minute, description, outcome#>>'{song,status}' AS status FROM dalecrest.events
      WHERE kind='song' AND actor_ids @> ARRAY['robin'] AND outcome#>>'{song,lifetime}'='0' AND minute >= $1
    ) SELECT
      coalesce((SELECT jsonb_agg(jsonb_build_object('minute', minute, 'text', description) ORDER BY id DESC)
        FROM (SELECT * FROM entries ORDER BY id DESC LIMIT 14) recent), '[]'::jsonb) AS entries,
      (SELECT count(DISTINCT minute / ${dayMinutes})::int FROM entries
        WHERE minute >= $2 AND status IN ('session', 'no_material', 'stale_session')) AS "composingDays",
      coalesce((SELECT jsonb_agg(jsonb_build_object('minute', applied_minute, 'text', statement) ORDER BY applied_minute DESC)
        FROM (SELECT applied_minute, statement FROM dalecrest.goal_reviews
          WHERE actor_id='robin' AND applied_minute BETWEEN $1 AND $3 AND statement IS NOT NULL
            AND result->'applied' @> '[{"goal":"songwriting"}]'::jsonb
          ORDER BY applied_minute DESC LIMIT 4) intentions), '[]'::jsonb) AS intentions`,
    [song.since, firstDay * dayMinutes, through]);
  const { rows: archived } = await db.query(`SELECT outcome#>'{song,manuscript}' AS manuscript
    FROM dalecrest.events WHERE kind='song' AND actor_ids @> ARRAY['robin'] AND minute BETWEEN $1 AND $2
      AND outcome#>>'{song,lifetime}'='0' AND (outcome#>>'{song,manuscript,status}'='finished' OR
        (outcome#>>'{song,manuscript,status}'='set_aside' AND outcome#>>'{song,replacedByLead}'='true'))
    ORDER BY (outcome#>>'{song,manuscript,closedAt}')::bigint DESC, id DESC`, [song.since, through]);
  const manuscripts = archived.map(row => row.manuscript);
  const catalog = manuscripts.filter(draft => draft.status === 'finished');
  const setAside = manuscripts.filter(draft => draft.status === 'set_aside');
  const original = song.status === 'finished' && !song.archived && songManuscript(song);
  if (original) catalog.unshift(original);
  const cited = [...new Set([song, ...catalog, ...setAside].flatMap(draft => draft.verses.flatMap(verse => verse.sources.map(source => source.key))))];
  const evidence = new Map();
  if (cited.length) {
    const { rows } = await db.query(`SELECT o.actor_id || ':' || o.seq AS key, e.id::text AS id,
        CASE WHEN e.kind='fieldnote' THEN e.description END AS note, e.salience >= ${PUBLIC} AS public
      FROM dalecrest.observations o JOIN dalecrest.events e ON e.id=o.event_id
      WHERE o.actor_id='robin' AND o.seq=ANY($1::int[]) AND (e.salience >= ${PUBLIC} OR e.kind='fieldnote')`,
    [cited.map(key => Number(key.split(':')[1]))]);
    for (const item of rows) evidence.set(item.key, item);
  }
  const sourced = verses => verses.map(verse => ({ ...verse, sources: verse.sources.map(source => {
    const item = evidence.get(source.key);
    return { ...source, ...(item?.public && { href: dayLink(source.minute) + '#event-' + item.id }),
      ...(item?.note && { note: item.note }) };
  }) }));
  const daily = await readRobinEntries(db, person.left ?? day * dayMinutes - 1, before);
  return { title: song.title ?? null, status: song.status, verses: sourced(song.verses), windowDays: day - firstDay + 1,
    catalog: catalog.map(draft => ({ ...draft, verses: sourced(draft.verses) })),
    ...(setAside.length && { setAside: setAside.map(draft => ({ ...draft, verses: sourced(draft.verses) })) }), ...journal, ...daily };
}

function householdRecord(village, id) {
  const household = house(village, id);
  if (!household) return missing('household');
  const site = village.places.find(p => p.id === id);
  const residents = village.actors.filter(p => p.home === id).map(p => ({ name: p.name, role: p.role, born: p.born, path: residentLink(p) }));
  const cottage = village.cottages?.[id];
  const children = (cottage?.children ?? []).map(child => {
    const { name, born, action } = childView(child, id, village.minute);
    const at = action && village.places.find(place => place.id === action.target);
    return { name, born, ...(child.id && { id: child.id }),
      ...(action && { activity: action.label, travelling: action.phase === 'travelling', location: at && placeName(at, village.actors) }) };
  });
  const stores = cottage && { wood: cottage.woodpile, bread: cottage.larder, allowance: cottage.ration, food: larderFoodStock(cottage),
    ...(cottage.blanket && { blanket: cottage.blanket }), ...(cottage.jar && { jar: cottage.jar }),
    ...(cottage.basket && { basket: cottage.basket.uses > 0 ? 'sound' : 'split' }) };
  return result({ household, stage: site.stage, minute: village.minute, residents, children, stores,
    cold: (village.cold ?? []).includes(id) }, household.path);
}

function mootRecord(village, id) {
  const at = Number(id.slice(5));
  const round = village.ballotRound?.id === id ? village.ballotRound : null;
  const live = round ?? (village.moot?.at === at ? village.moot : null);
  const saved = village.closedMoot, records = village.mootEvents;
  if (!live && !saved && !records.length) return missing('moot');
  const resolutions = records.filter(r => r.outcome?.civic === 'resolution');
  const settled = resolutions[0]?.outcome;
  // Older closing notices and new adjournments can start with the same
  // headcount. An adjournment keeps the original sitting open until noon.
  const close = records.find(r => r.outcome?.civic === 'closing' ||
    (!r.outcome?.civic && /^(Only \d+ came to the hall|The moot met at the hall)/.test(r.text)));
  const closedAt = saved?.closedAt ?? resolutions[0]?.minute ?? close?.minute;
  const quorum = saved?.quorum ?? live?.quorum ?? settled?.quorum ?? close?.outcome.quorum;
  const attendees = saved?.attendees ?? live?.attendees ?? settled?.attendees ?? close?.actorIds ?? [];
  const items = (saved?.items ?? (live ? live.agenda ?? [] : resolutions.map(r => r.outcome))).map(item => {
    const key = item.key ?? item.proposalKey;
    const report = resolutions.find(r => r.outcome.proposalKey === key);
    const votes = saved?.ballots ?? live?.ballots ?? report?.outcome.ballots ?? [];
    return { key, title: item.title, status: item.status, reason: item.reason, support: item.support, oppose: item.oppose,
      abstain: item.abstain, missing: item.missing, account: report?.account,
      ...(item.presumed && { presumed: true, waitingDays: item.waitingDays }),
      votes: votes.filter(v => v.proposalKey === key).map(v => ({ id: v.actorId, choice: v.choice,
        ...(v.via === 'messenger' && { via: v.via }) })) };
  });
  const respondents = new Set(items.flatMap(item => item.votes.filter(v => v.via === 'messenger' &&
    !attendees.includes(v.id)).map(v => v.id)));
  const postponed = items.length ? items.every(item => item.status === 'postponed') : quorum != null && attendees.length < quorum;
  const status = saved?.status ?? (round ? 'collecting' : live ? (live.agenda ? 'sitting' : 'scheduled') :
    closedAt == null ? 'recorded' : postponed ? 'postponed' : 'resolved');
  return result({ at, closedAt, quorum, status, items,
    ...(round && { due: round.end }),
    ...(respondents.size && { respondents: [...respondents].map(actorId => participant(village, actorId, closedAt ?? village.minute)) }),
    attendees: attendees.map(actorId => participant(village, actorId, closedAt ?? village.minute)),
    notes: records.filter(r => !['ballot', 'resolution'].includes(r.outcome?.civic)).map(r => ({
      text: r.text, minute: r.minute, followUp: Boolean(r.outcome?.alehouse || (closedAt != null && r.minute > closedAt)),
    })) }, mootLink(id));
}

function participant(village, id, at) {
  const person = residentOf(village, id, { at });
  return { id, name: person?.name ?? id, path: person ? residentLink(person) : null };
}

const residentNames = `(SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', state->'name', 'arrived', state->'arrived')), '[]'::jsonb)
  FROM dalecrest.actors) AS actors`;

// Resolve each name at the time of its citation, including in old editions.
export async function leadResidents(db, edition) {
  const ids = [...new Set(edition.lead.flatMap(p => p.sources))].filter(validCursor);
  if (!ids.length) return [];
  const { rows: [row] } = await db.query(`
    SELECT state->'departed' AS departed, ${residentNames},
      (SELECT jsonb_agg(jsonb_build_object('minute', minute, 'ids', actor_ids) ORDER BY id)
        FROM dalecrest.events WHERE id=ANY($1::bigint[])) AS sources
    FROM dalecrest.world WHERE id=1`, [ids]);
  const copy = [edition.headline, ...edition.lead.map(p => p.text)].join(' ');
  const people = new Map();
  const village = indexResidents(row);
  for (const event of row.sources ?? []) {
    for (const id of event.ids) {
      const person = participant(village, id, event.minute);
      if (person.path && copy.includes(person.name)) people.set(person.path, person);
    }
  }
  return [...people.values()].sort((a, b) => copy.indexOf(a.name) - copy.indexOf(b.name)).slice(0, 3);
}

async function villageDay(db, day) {
  const from = (day - 1) * dayMinutes;
  const { rows: [row] } = await db.query(`
    SELECT floor((w.state->>'minute')::bigint / ${dayMinutes})::int + 1 AS current,
      w.state->'departed' AS departed, ${residentNames},
      EXISTS(SELECT FROM dalecrest.daily_editions WHERE day=$1 AND edition IS NOT NULL) AS edition,
      coalesce((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.minute, e.id::bigint) FROM (
        SELECT id::text, minute, kind AS type, description AS text, actor_ids AS "actorIds", ${eventRequestKey} AS "requestId",
          ${eventMootKey} AS "mootId", ${eventAccount} AS account, ${storyFields} FROM dalecrest.events
        WHERE minute >= $2 AND minute < $3 AND ${publicActivity}
      ) e), '[]'::jsonb) AS events
    FROM dalecrest.world w WHERE w.id=1 AND (w.state->>'minute')::bigint >= $2`, [day, from, from + dayMinutes]);
  if (!row) return missing('village day');
  const village = indexResidents(row);
  const subjectOf = remarkLookup(row.events);
  const events = row.events.map(({ actorIds, story, ...event }) => {
    const subject = subjectOf({ actorIds, story });
    return { ...event, people: actorIds.map(id => participant(village, id, event.minute)).filter(person => person.path),
      ...(subject && { subject: { id: subject.id, minute: subject.minute } }) };
  });
  return result({ day, current: row.current, edition: row.edition, events }, dayLink(from));
}

// A first visit should have a story too. This read never advances the follow cursor.
async function recentLife(db, village, { person, household, cursor }) {
  const scope = person
    ? 'actor_ids @> ARRAY[$2::text] AND minute >= $3 AND ($4::bigint IS NULL OR minute <= $4)'
    : `place->>'id'=$2 AND ${homeActivity}`;
  const bounds = person ? [person.id, person.arrived ?? 0, person.left ?? null] : [household.id];
  const { rows } = await db.query(`
    SELECT id::text, minute::float8, kind AS type, description AS text, actor_ids AS "actorIds", ${storyFields}
    FROM dalecrest.events WHERE id <= $1 AND ${scope}
      AND ${publicActivity}
    ORDER BY dalecrest.events.id DESC LIMIT 32`, [cursor, ...bounds]);
  const news = rows.filter(e => !e.story.report && e.type !== 'goal' && (e.type !== 'intention' || e.story.about != null));
  const selected = (news.length ? news : rows.filter(e => !stockReport(e))).slice(0, person ? 12 : 2);
  if (!person) {
    const built = village.places.find(p => p.id === household.id)?.built;
    if (built != null) {
      const { rows: [origin] } = await db.query(`
        SELECT id::text, minute::float8, kind AS type, description AS text, actor_ids AS "actorIds"
        FROM dalecrest.events WHERE id <= $1 AND place->>'id'=$2 AND minute=$3 AND kind='build'
          AND salience >= ${PUBLIC} ORDER BY dalecrest.events.id DESC LIMIT 1`, [cursor, household.id, built]);
      if (origin && !selected.some(e => e.id === origin.id)) selected.push(origin);
    }
  }
  const events = selected.map(event => ({
    ...event, people: event.actorIds.filter(id => id !== person?.id && event.actorIds.length <= 4)
      .map(id => participant(village, id, event.minute)).filter(p => p.path),
  }));
  return person ? lifeStories(events) : events.map(({ text, id, minute, people }) => ({ text, sources: [{ id, minute }], people }));
}

async function activitySince(db, record, { after, before }) {
  const { person, household, cursor } = record;
  const scope = person
    ? 'actor_ids @> ARRAY[$4::text] AND minute >= $5 AND ($6::bigint IS NULL OR minute <= $6)'
    : `place->>'id'=$4 AND ${homeActivity}`;
  const bounds = person ? [person.id, person.arrived ?? 0, person.left ?? null] : [household.id];
  // Use the same high-water mark as the record. A tick committed between the reads belongs to the next visit.
  const { rows } = await db.query(`
    SELECT id::text, minute, description AS text, outcome->>'life' AS life
    FROM dalecrest.events
    WHERE ${publicActivity}
      AND id > $1 AND id <= $2 AND ($3::bigint IS NULL OR id < $3) AND ${scope}
    ORDER BY dalecrest.events.id DESC LIMIT ${activityLimit + 1}`, [after, cursor, before, ...bounds]);
  const items = rows.slice(0, activityLimit);
  return { items, next: rows.length > activityLimit ? items.at(-1).id : null };
}

export async function recordPage(db, ref, params) {
  if (ref.kind === 'days') return villageDay(db, Number(ref.id));
  const updatesOnly = params.get('view') === 'updates';
  const village = await directory(db, ref.kind === 'moots' ? ref.id : '', ref.kind === 'residents' && !updatesOnly ? ref.id : '');
  if (ref.kind === 'moots') return mootRecord(village, ref.id);
  const after = params.get('after'), before = params.get('before');
  if ((after !== null && after !== '0' && !validCursor(after)) ||
      (before !== null && (after === null || !validCursor(before)))) {
    return { status: 400, body: { error: 'Invalid update address.' } };
  }
  const record = ref.kind === 'residents' ? residentRecord(village, ref, params) : householdRecord(village, ref.id);
  if (record.status !== 200) return record;
  if (record.body.person) {
    const before = params.get('journalBefore');
    if (before !== null && !validRecordMinute(before)) return { status: 400, body: { error: 'Invalid Journal date.' } };
    const journal = !updatesOnly && await robinJournal(db, village, record.body.person, before === null ? null : Number(before));
    if (journal) record.body.journal = journal;
  }
  record.body.cursor = village.cursor;
  if (!updatesOnly && village.cursor && !before && !params.has('journalBefore')) record.body.recent = await recentLife(db, village, record.body);
  if (after !== null) record.body.activity = await activitySince(db, record.body, { after, before });
  return record;
}
