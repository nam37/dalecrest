import { PUBLIC } from './engine/chronicle.mjs';
import { dayLink } from './public/record-links.js';
import { encounter, fieldNotes, followUp, outing, sharedNews } from './journal-prose.mjs';

const DAY = 1440;
const pageDays = 7;
const lookback = 3;
const labels = { note: 'Field note', song: 'Writing record', choice: 'Activity choice', words: 'Goal review',
  eveningPlan: 'Evening plan', songLead: 'Notebook lead', encounter: 'Village record', news: 'Conversation', remark: 'Recorded remark' };
const songwriting = {
  session: 'I worked on my song on the green.',
  started: 'I started a new song on the green.',
  no_material: 'I sat down to write on the green and came away without a verse.',
  interrupted: 'I put down my writing to attend the moot.',
  verse: 'I added a verse to my song.',
  revised: 'I revised the last verse.',
  finished: 'I finished my song.',
  set_aside: 'I set my draft aside.',
};

function journalLine(row) {
  const { id, minute, kind, text, detail, public: linked } = row;
  const source = { label: labels[kind], text, minute,
    ...(linked && { href: dayLink(minute) + '#event-' + id }) };
  if (kind === 'remark' && linked) {
    const quote = /^Robin Marsh: “(.+)”$/.exec(text);
    return quote && { minute, kind: 'words', text: quote[1], source, about: Number(detail) };
  }
  if (kind === 'encounter' && linked) return encounter({ minute, kind, text, source, rank: (row.salience ?? PUBLIC) + 2 });
  if (kind === 'news' && linked) return { minute, kind, text, source };
  if (kind === 'words' || kind === 'note') return { minute, kind, text, source };
  if (kind === 'eveningPlan') return { minute, kind, text, plannedFor: Number(detail), source };
  if (kind === 'songLead') {
    const entry = text.replace(/^Robin Marsh /, 'I ').replace('his notebook', 'my notebook')
      .replace('what he had seen', 'what I had seen').replace('on his round', 'on my round')
      .replace('He added the account to my notebook.', 'I added the account to my notebook.')
      .replace(', Robin saw ', ', I saw ').replace('Robin finished a round', 'I finished a round').replace('He had seen', 'I had seen');
    return { minute, kind, text: entry, source };
  }
  if (kind === 'song' && songwriting[detail]) return { minute, kind, detail, text: songwriting[detail], source };
  if (kind === 'choice') {
    const plan = outing(row);
    if (plan) return { minute, kind, detail, text: plan, source };
    if (detail === 'meeting') return { minute, kind, detail, text: 'I set out for the moot.', source };
    if (detail === 'compose') return { minute, kind, detail, text: 'I chose to work on my song.', source };
  }
  return null;
}

// Leave room for an incident and its consequences. A list of visits is a
// fallback for a quiet day, never the price of getting to Robin's own words.
function selectDay(lines, previous) {
  const ofKind = kind => lines.filter(line => line.kind === kind);
  const words = ofKind('words');
  const incidents = ofKind('encounter');
  const notes = fieldNotes(ofKind('note'));
  const choices = ofKind('choice');
  const follow = choices.filter(line => line.detail === 'social').map(line => followUp(line, previous)).find(Boolean);
  const news = sharedNews(ofKind('news'));
  const scenes = [...incidents, ...notes, news, follow && { ...follow, rank: 6 }].filter(Boolean);
  for (const scene of incidents) {
    if (words.some(line => line.about === scene.minute)) scene.rank = 12;
  }
  scenes.sort((a, b) => b.rank - a.rank || a.minute - b.minute);
  const selected = scenes.slice(0, 1);
  // Smaller details can carry a quiet day. Don't pad out a story or interrupt
  // an account and a remark about it with an unrelated round.
  const second = scenes[1];
  if (second && (second.rank >= 5 || (!words.length && !incidents.length && second.rank >= 3 &&
      selected[0].kind !== 'news' && selected[0].rank < 6))) selected.push(second);
  if (words.length && selected[0]?.rank <= 1) selected.pop();
  const songs = ofKind('song');
  const writing = songs.filter(line => songs.length === 1 || line.detail !== 'session').slice(-2);
  const leads = ofKind('songLead');
  const plans = ofKind('eveningPlan');
  const meeting = choices.find(line => line.detail === 'meeting');
  if (meeting) selected.push(meeting);
  else if (!words.length && !writing.length && !leads.length && !plans.length &&
      (!selected.length || selected[0].rank <= 1)) {
    const choice = choices.find(line => line.detail !== 'report' || !selected.length);
    if (choice) selected.push(choice);
  }
  return [...selected, ...writing, ...words, ...plans, ...leads].sort((a, b) => a.minute - b.minute)
    .map(({ rank, follow, about, ...line }) => line);
}

export function journalEntries(records, firstDay = 0) {
  const days = new Map();
  for (const row of records.toSorted((a, b) => a.minute - b.minute)) {
    const line = journalLine(row);
    if (!line) continue;
    const day = Math.floor(line.minute / DAY);
    if (!days.has(day)) days.set(day, new Map());
    const lines = days.get(day);
    const key = line.kind + ':' + (line.plannedFor ?? '') + ':' + line.text;
    if (!lines.has(key)) lines.set(key, line);
  }
  const entries = [], previous = [];
  for (const [day, recorded] of days) {
    const lines = [...recorded.values()];
    if (day >= firstDay) {
      const selected = selectDay(lines, previous.filter(line => line.minute >= (day - lookback) * DAY));
      if (selected.length) entries.push({ minute: day * DAY, lines: selected });
    }
    previous.push(...lines.filter(line => line.follow));
  }
  return entries.reverse();
}

export async function readRobinEntries(db, through, before) {
  const lastDay = Math.min(Math.floor(through / DAY), before == null ? Infinity : before - 1);
  if (lastDay < 0) return { days: [], olderBefore: null };
  const firstDay = Math.max(0, lastDay - pageDays + 1);
  const end = Math.min(through + 1, (lastDay + 1) * DAY);
  const { rows } = await db.query(`SELECT id, minute::float8, kind, text, detail, public, salience FROM (
      SELECT id::text, minute, CASE kind WHEN 'fieldnote' THEN 'note' ELSE 'song' END AS kind,
        description AS text, outcome#>>'{song,status}' AS detail, salience >= ${PUBLIC} AS public, salience
      FROM dalecrest.events WHERE minute >= $1 AND minute < $2 AND actor_ids @> ARRAY['robin']
        AND (kind='fieldnote' OR (kind='song' AND outcome#>>'{song,lifetime}'='0'
          AND outcome#>>'{song,status}'=ANY($3::text[])))
      UNION ALL
      SELECT id::text, minute, CASE WHEN kind='intention' THEN 'remark'
        WHEN outcome->>'verb'='share' THEN 'news' ELSE 'encounter' END,
        description, outcome#>>'{remark,about}', true, salience
      FROM dalecrest.events WHERE minute >= $4 AND minute < $2 AND actor_ids @> ARRAY['robin']
        AND salience >= ${PUBLIC} AND (kind='social' OR (kind='intention' AND outcome ? 'remark'))
        AND (minute >= $1 OR outcome->>'happening' IN ('fire','lost'))
      UNION ALL
      SELECT id::text, minute, 'choice', action->>'label', action->>'kind', false, null
      FROM dalecrest.activity_log WHERE actor_id='robin' AND basis='fresh' AND minute >= $1 AND minute < $2
        AND action->>'kind' IN ('report','social','meeting','compose') AND action->>'label' IS NOT NULL
      UNION ALL
      SELECT statement_event_id::text, applied_minute, 'words', statement, null, true, null
      FROM dalecrest.goal_reviews WHERE actor_id='robin' AND status='applied'
        AND applied_minute >= $1 AND applied_minute < $2 AND statement IS NOT NULL AND statement_event_id IS NOT NULL
      UNION ALL
      SELECT id::text, minute, 'eveningPlan', outcome#>>'{eveningPlan,text}', outcome#>>'{eveningPlan,startsAt}', false, null
      FROM dalecrest.events WHERE minute >= $1 AND minute < $2 AND kind='plan' AND actor_ids @> ARRAY['robin']
        AND outcome ? 'eveningPlan'
      UNION ALL
      SELECT id::text, minute, 'songLead', description, outcome#>>'{lead,stage}', false, null
      FROM dalecrest.events WHERE minute >= $1 AND minute < $2 AND kind='song_lead' AND actor_ids @> ARRAY['robin']
    ) evidence ORDER BY minute, kind, id`, [firstDay * DAY, end, Object.keys(songwriting), Math.max(0, firstDay - lookback) * DAY]);
  return { days: journalEntries(rows, firstDay), olderBefore: firstDay || null };
}
