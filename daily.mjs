import { formatDate } from './engine/calendar.mjs';
import { chooseDailyIllustration, dailyIllustrationImage, dailyIllustrations } from './engine/daily-illustrations.mjs';
import { eventRequestKey } from './request-archive.mjs';
import { requestDailyCopy, terraModel } from './daily-editor.mjs';

const dayLength = 1440;
const dawn = 360;
const latestDue = minute => Math.max(0, Math.floor((minute - dawn) / dayLength));
export const dailyModel = process.env.DALECREST_DAILY_MODEL?.trim() || 'claude-sonnet-5-5';

export const dailySchema = `
  CREATE TABLE IF NOT EXISTS dalecrest.daily_editions (
    day integer PRIMARY KEY CHECK (day > 0), edition jsonb, model text, published_at timestamptz,
    attempts integer NOT NULL DEFAULT 0, retry_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS dalecrest.daily_model_usage (
    day integer NOT NULL, attempt integer NOT NULL, requested_at timestamptz NOT NULL,
    token_charge integer NOT NULL CONSTRAINT daily_usage_nonnegative CHECK (token_charge >= 0), PRIMARY KEY (day, attempt, requested_at)
  );
  DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='dalecrest.daily_model_usage'::regclass AND conname='daily_model_usage_token_charge_check') THEN
      ALTER TABLE dalecrest.daily_model_usage DROP CONSTRAINT daily_model_usage_token_charge_check,
        ADD CONSTRAINT daily_usage_nonnegative CHECK (token_charge >= 0);
    END IF;
  END $$;
  ALTER TABLE dalecrest.daily_editions ADD COLUMN IF NOT EXISTS editor_provider text;
  ALTER TABLE dalecrest.daily_model_usage
    ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'anthropic',
    ADD COLUMN IF NOT EXISTS model text,
    ADD COLUMN IF NOT EXISTS input_tokens integer,
    ADD COLUMN IF NOT EXISTS output_tokens integer,
    ADD COLUMN IF NOT EXISTS cache_read_tokens integer,
    ADD COLUMN IF NOT EXISTS cache_write_tokens integer,
    ADD COLUMN IF NOT EXISTS estimated_usd numeric(18,9);
  CREATE INDEX IF NOT EXISTS events_by_village_minute ON dalecrest.events (minute, id);
`;

// Day 1 covers the founding date. It goes to press at 06:00 on day 2.
// When an existing village adopts the paper, start with the latest due edition.
export async function queueEditions(db, before, after) {
  const last = latestDue(after);
  const first = before == null ? last : latestDue(before) + 1;
  if (last < 1 || first > last) return;
  await db.query(`INSERT INTO dalecrest.daily_editions(day)
    SELECT generate_series($1::integer, $2::integer) ON CONFLICT DO NOTHING`, [first, last]);
}

async function readSources(db, day) {
  const start = (day - 1) * dayLength;
  const { rows } = await db.query(`SELECT id::text, minute::float8, kind, description AS text,
      ${eventRequestKey} AS "requestId", place->>'id' AS "placeId", outcome->>'site' AS "workSite",
      outcome->>'happening' AS happening, outcome ? 'remark' AS "spokenRemark",
      ((kind='work' AND description LIKE '% counted the shelves at the storehouse:%')
        OR (kind='observation' AND outcome ? 'flour' AND outcome ? 'wood')
        OR (kind='social' AND outcome->>'verb'='share' AND outcome->>'delivered'='true'
          AND outcome->'fact'->>'topic' IN ('store','oven'))) AS "stockCount"
    FROM dalecrest.events
    WHERE minute >= $1 AND minute < $2 AND kind NOT IN ('plan', 'song')
      AND coalesce(outcome->>'verb','') NOT IN ('retain','defer')
    ORDER BY minute, dalecrest.events.id`, [start, start + dayLength]);
  const prior = (await db.query('SELECT edition FROM dalecrest.daily_editions WHERE day=$1', [day - 1])).rows[0]?.edition;
  return { day, records: rows, prior: prior ?? null };
}

// The archive's own housekeeping is worded like village news. The paper does not report it or follow it up.
const housekeeping = record => record.kind === 'village' && record.text.startsWith('The parish was surveyed');
const supportingStockCount = record => record.stockCount && !record.requestId;
function coverable(prior) {
  const dropped = new Set((prior?.sources || []).filter(housekeeping).map(r => r.id));
  if (!dropped.size) return prior;
  const keep = rows => rows.filter(row => !row.sources.some(id => dropped.has(id)));
  return { ...prior, headline: prior.lead.length === keep(prior.lead).length ? prior.headline : undefined,
    lead: keep(prior.lead), briefs: keep(prior.briefs), sinceYesterday: keep(prior.sinceYesterday),
    sources: prior.sources.filter(r => !dropped.has(r.id)) };
}

// The village keeps no clocks. The editor is told when a thing happened as a neighbour would say it.
const hours = [[4, 'in the small hours'], [6, 'before dawn'], [9, 'early in the morning'], [12, 'in the middle of the morning'],
  [14, 'around midday'], [17, 'in the afternoon'], [21, 'in the evening'], [24, 'late at night']];
const partOfDay = minute => hours.find(([until]) => Math.floor(minute / 60) % 24 < until)[1];

const passage = {
  type: 'object', additionalProperties: false, required: ['text', 'sources'],
  properties: { text: { type: 'string' }, sources: { type: 'array', items: { type: 'string' } } }
};
const paragraphs = { type: 'array', items: passage };
const copySchema = {
  type: 'object', additionalProperties: false, required: ['headline', 'lead', 'briefs', 'sinceYesterday'],
  properties: { headline: { type: 'string' }, lead: paragraphs, briefs: paragraphs, sinceYesterday: paragraphs }
};

const editorInstructions = `You are Robin Marsh, who writes the Dalecrest Daily, the morning newspaper of a
medieval village, and who cannot believe his luck at being paid to notice things. Write for a neighbour who
missed the whole of the day and wants to enjoy hearing about it.

News judgment. What would a neighbour tell someone who missed yesterday? Look across the whole day for a
choice, a discovery, a disagreement, a kindness, a joke worth repeating, a promise kept or broken, or an
earlier affair taking a turn. Choose the most telling story for the headline and lead. Give it room to unfold.
A small encounter can carry the paper. A consequential decision at the moot or a shortage that changes
someone's day can carry it too. Repeated records of the same chore give it no extra claim on the front page.

The supportingStockCounts are figures Robin has on good report. Use them only to support a story elsewhere
in the evidence. On a day consisting solely of counts, a single plain sentence is enough.
Routine deliveries and shelf counts usually need no mention. Cover supplies when the evidence shows who
was affected and what happened to them. Use a number only if it helps the reader understand that story.
Leave out inventories, batch-by-batch lists and updates whose only news is a different total.

Voice. Robin is warm, curious and occasionally dry. Pick the detail that lets the reader picture the people
in the story. He may say "I", offer an opinion in his own name and enjoy a neighbour's turn of phrase.
Ground his own actions as carefully as anyone else's. Describe a visit, conversation or time spent
lingering only when the evidence records it.
On a quiet day, a short account of one well-observed moment is enough.

Truth. Every fact Robin states must come from the supplied records. Do not invent speech, motives, causes,
outcomes, weather, or anything else a record does not say. That covers small things too: how well a job was
done, how long it took, what came before it, and what it led to. His pleasure goes into how he tells a thing
and what he thinks of it, never into added detail. "I hear" and "I am told" introduce only what a record says. A sighting of work in progress does not prove it
was finished. robinsNotebook holds what Robin saw for himself, and he may say he saw it. villageRecords are
things he has on good report: he must not say or imply that he watched them, and his remarks on them are
remarks on what he has heard. A spokenRemark records the speaker's own words. If quoting, reproduce the words
exactly and attribute them. A resident's claim is evidence of what they said. A separate record must support
stating the claim as fact. Two records are connected only if one of them says so. Say when a thing
happened only as its record's "when" gives it. Never mention records, sources or IDs in the prose, and never remark on what
is not known or apologise for a gap.

Shape. Give the lead a short newspaper headline. Choose a few other stories for briefs when they merit one.
Use at least one notebook entry when there is one. A single sentence in a brief can do that. In sinceYesterday,
follow an identifiable story from previousEdition when something new happened. Cite the earlier record and
the development. Leave the section empty when the only update would be another tally or a day of silence.

Give each paragraph the string event IDs that support its facts. Lead and briefs must cite records from this
coverage day. If the day has no records, return a headline saying so and leave lead and briefs empty.`;

function editorInput({ day, records, prior }) {
  const dated = ({ id, kind, text, requestId, minute, happening, spokenRemark }) =>
    ({ id, kind, text, requestId, when: formatDate(minute, 'day') + ', ' + partOfDay(minute),
      ...(happening && { happening }), ...(spokenRemark && { spokenRemark: true }) });
  const { illustration, ...previousEdition } = prior ?? {};
  return { coverageDate: formatDate((day - 1) * dayLength, 'long'),
    robinsNotebook: records.filter(r => r.kind === 'fieldnote').map(dated),
    villageRecords: records.filter(r => r.kind !== 'fieldnote' && !supportingStockCount(r)).map(dated),
    supportingStockCounts: records.filter(supportingStockCount).map(dated),
    previousEdition: prior && { ...previousEdition, sources: prior.sources.map(dated) } };
}

function assembleEdition(copy, { records, prior }) {
  const invalid = () => { throw new Error('Daily editor returned incomplete or unsourced copy'); };
  if (!copy || typeof copy.headline !== 'string' || !copy.headline.trim()) invalid();
  const current = new Map(records.map(r => [r.id, r]));
  const earlier = new Map((prior?.sources || []).map(r => [r.id, r]));
  const available = new Map(earlier);
  for (const [id, record] of current) available.set(id, record);
  const cited = new Set();
  const edition = { headline: copy.headline.trim() };
  for (const section of ['lead', 'briefs', 'sinceYesterday']) {
    const rows = copy[section];
    if (!Array.isArray(rows) || (section === 'lead' && records.length && !rows.length)
        || (section === 'sinceYesterday' && !prior && rows.length)) invalid();
    edition[section] = rows.map(row => {
      if (typeof row?.text !== 'string' || !row.text.trim() || !Array.isArray(row.sources) || !row.sources.length) invalid();
      const ids = [...new Set(row.sources)];
      const requiredSource = section === 'sinceYesterday' ? earlier : current;
      if (ids.some(id => !available.has(id)) || !ids.some(id => requiredSource.has(id))) invalid();
      for (const id of ids) cited.add(id);
      return { text: row.text.trim(), sources: ids };
    });
  }
  if (records.some(r => r.kind === 'fieldnote') && !records.some(r => r.kind === 'fieldnote' && cited.has(r.id))) invalid();
  const citedRecords = [...cited].map(id => available.get(id));
  edition.illustration = chooseDailyIllustration(edition.lead, records);
  edition.sources = citedRecords.map(({ placeId, workSite, stockCount, ...record }) => record);
  return edition;
}

// Writes one edition from a day's records and the edition before it.
export async function composeEdition(sources, { key, provider = 'anthropic', model = dailyModel, request = fetch, recordUsage }) {
  const input = { ...sources, records: sources.records.filter(r => !housekeeping(r)), prior: coverable(sources.prior) };
  const copy = await requestDailyCopy({ provider, model, key, request, recordUsage, instructions: editorInstructions,
    input: JSON.stringify(editorInput(input)), schema: copySchema });
  return assembleEdition(copy, input);
}

async function selectEditionArtwork(db, day, illustration) {
  const images = dailyIllustrations[illustration.subject];
  const { rows: [earlier] } = await db.query(`SELECT day, edition->'illustration' AS illustration
    FROM dalecrest.daily_editions WHERE day < $1 AND edition->'illustration'->>'subject' = $2
    ORDER BY day DESC LIMIT 1`, [day, illustration.subject]);
  const previous = earlier ? images.indexOf(dailyIllustrationImage(earlier.day, earlier.illustration)) : -1;
  const image = previous < 0 ? dailyIllustrationImage(day, illustration) : images[(previous + 1) % images.length];
  return { ...illustration, asset: image.src };
}

// A lease survives process restarts. Only the oldest unpublished edition can be
// claimed, so an editor always has the preceding issue when it follows a story.
export async function publishNextDaily(db, { key = process.env.CLAUDE_KEY?.trim(), openaiKey = process.env.OPENAI_API_KEY?.trim(),
  model = dailyModel, request = fetch } = {}) {
  if (!key && !openaiKey) return;
  const odd = openaiKey ? 'openai' : 'anthropic', even = key ? 'anthropic' : 'openai';
  const { rows: [claim] } = await db.query(`UPDATE dalecrest.daily_editions
    SET attempts=attempts+1, retry_at=now()+interval '5 minutes',
      editor_provider=coalesce(editor_provider, CASE WHEN day % 2 = 1 THEN $1::text ELSE $2::text END)
    WHERE day=(SELECT min(day) FROM dalecrest.daily_editions WHERE edition IS NULL)
      AND edition IS NULL AND retry_at <= now() AND (editor_provider IS NULL OR editor_provider IN ($1,$2))
    RETURNING day, attempts, editor_provider AS provider, clock_timestamp() AS requested_at`, [odd, even]);
  if (!claim) return;
  const { day, attempts, provider } = claim;
  const editorModel = provider === 'openai' ? terraModel : model;
  try {
    const edition = await composeEdition(await readSources(db, day), { provider, key: provider === 'openai' ? openaiKey : key, model: editorModel, request,
      recordUsage: usage => db.query(`INSERT INTO dalecrest.daily_model_usage(day,attempt,requested_at,token_charge,
        provider,model,input_tokens,output_tokens,cache_read_tokens,cache_write_tokens,estimated_usd)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT DO NOTHING`,
      [day, attempts, claim.requested_at, usage.input + usage.output, provider, editorModel,
        usage.input, usage.output, usage.read, usage.write, usage.usd]),
    });
    if (edition.illustration) edition.illustration = await selectEditionArtwork(db, day, edition.illustration);
    await db.query(`UPDATE dalecrest.daily_editions SET edition=$3, model=$4, published_at=now()
      WHERE day=$1 AND attempts=$2 AND edition IS NULL`, [day, attempts, edition, editorModel]);
  } catch (error) {
    await db.query(`UPDATE dalecrest.daily_editions SET retry_at=now()+make_interval(secs=>$3)
      WHERE day=$1 AND attempts=$2 AND edition IS NULL`, [day, attempts, Math.min(3600, 60 * 2 ** Math.min(6, attempts - 1))]);
    throw error;
  }
}

export async function dailyArchive(db, dayParam, seenDay = null) {
  if (dayParam !== null && (!/^[1-9]\d{0,8}$/.test(dayParam))) return { status: 400, body: { error: 'Invalid edition date.' } };
  const keys = { openai: Boolean(process.env.OPENAI_API_KEY?.trim()), anthropic: Boolean(process.env.CLAUDE_KEY?.trim()) };
  const { rows: [{ state, publishedDays, day, edition, model, publishedAt }] } = await db.query(`
    WITH archive AS MATERIALIZED (SELECT ARRAY(SELECT day FROM dalecrest.daily_editions WHERE edition IS NOT NULL ORDER BY day DESC) AS days)
    SELECT (SELECT jsonb_build_object('minute', (state->>'minute')::float8, 'pending', p.day, 'waitingFor', p.editor_provider)
      FROM dalecrest.world LEFT JOIN (SELECT day, editor_provider FROM dalecrest.daily_editions WHERE edition IS NULL ORDER BY day LIMIT 1) p ON true
      WHERE id=1) AS state,
      days AS "publishedDays", d.day, d.model, d.published_at AS "publishedAt", CASE WHEN d.day::text IS DISTINCT FROM $2 THEN d.edition END AS edition
    FROM archive LEFT JOIN dalecrest.daily_editions d
      ON d.day=coalesce($1::int, days[1]) AND d.edition IS NOT NULL`, [dayParam, seenDay]);
  const i = publishedDays.indexOf(day);
  const issue = day == null ? null : { day, edition, model, publishedAt, publishedDays, older: publishedDays[i + 1] ?? null, newer: publishedDays[i - 1] ?? null };
  if (dayParam !== null && !issue) return { status: 404, body: { error: 'This edition has not been published.' } };
  if (issue?.edition && !Object.hasOwn(issue.edition, 'illustration')) {
    const start = (issue.day - 1) * dayLength;
    const sources = issue.edition.sources.filter(source => source.minute >= start && source.minute < start + dayLength);
    issue.edition.illustration = chooseDailyIllustration(issue.edition.lead, sources);
  }
  const { waitingFor, ...clock } = state ?? {};
  return { status: 200, body: { issue, ...clock, editorConfigured: waitingFor ? keys[waitingFor] : keys.openai || keys.anthropic } };
}

const searchPageSize = 20;

function searchExcerpt(text, position, length) {
  const characters = [...text];
  const start = position - 1, end = start + length;
  const left = Math.max(0, start - 72), right = Math.min(characters.length, end + 116);
  let before = characters.slice(left, start).join(''), after = characters.slice(end, right).join('');
  if (left) before = '…' + before.replace(/^\S*\s+/, '');
  if (right < characters.length) after = after.replace(/\s+\S*$/, '') + '…';
  return { before, match: characters.slice(start, end).join(''), after };
}

export async function searchDaily(db, queryParam, pageParam = null) {
  const query = queryParam?.trim() ?? '';
  if (!query || query.length > 120 || query.includes('\0')) {
    return { status: 400, body: { error: 'Enter a word or phrase of up to 120 characters.' } };
  }
  if (pageParam !== null && !/^[1-9]\d{0,5}$/.test(pageParam)) {
    return { status: 400, body: { error: 'Invalid search results page.' } };
  }
  const page = Number(pageParam ?? 1);
  const { rows } = await db.query(`SELECT d.day, d.edition->>'headline' AS headline, passage.section,
      passage.anchor, passage.text, hit.position
    FROM dalecrest.daily_editions d
    CROSS JOIN LATERAL (
      SELECT 'headline' AS section, 'headline' AS anchor, d.edition->>'headline' AS text, 0 AS rank, 0::bigint AS ordinal
      UNION ALL
      SELECT section.name,
        section.name || '-' || CASE WHEN section.field = 'sources' THEN item.value->>'id' ELSE item.ordinal::text END,
        item.value->>'text', section.rank, item.ordinal
      FROM (VALUES ('lead', 'lead', 1), ('briefs', 'briefs', 2),
        ('sinceYesterday', 'since-yesterday', 3), ('sources', 'record', 4)) AS section(field, name, rank)
      CROSS JOIN LATERAL jsonb_array_elements(d.edition->section.field) WITH ORDINALITY AS item(value, ordinal)
    ) AS passage
    CROSS JOIN LATERAL (SELECT strpos(lower(passage.text), lower($1)) AS position) AS hit
    WHERE d.edition IS NOT NULL AND hit.position > 0 AND passage.anchor IS NOT NULL
    ORDER BY d.day DESC, passage.rank, passage.ordinal
    LIMIT $2 OFFSET $3`, [query, searchPageSize + 1, (page - 1) * searchPageSize]);
  const length = [...query].length;
  const matches = rows.slice(0, searchPageSize).map(({ text, position, ...record }) =>
    ({ ...record, ...searchExcerpt(text, position, length) }));
  return { status: 200, body: { query, page, matches, hasMore: rows.length > searchPageSize } };
}
