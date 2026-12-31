// The archive stays in the village database. Read only dated, structured
// evidence. A character sheet never needs a transcript or a new model call.
import { buildSheet, sheetIssues } from './engine/character-sheet.mjs';
import { agencyLevel, quietPilot } from './engine/agency-mode.mjs';
import { readResidents, writeResidentParts } from './resident-store.mjs';

export const sheetsEnabled = world => !!world.mindRebuild && agencyLevel(world) === 3;

function seed(actor, world, archive) {
  actor.sheet = buildSheet(actor, world, archive);
  // Once this version has been reviewed village-wide, newcomers follow
  // the same rules automatically after their own evidence checks pass.
  if (world.reviewedSheetVersion === actor.sheet.version && quietPilot(world, actor) && !sheetIssues(actor, world.minute).length)
    Object.assign(actor.sheet, { reviewed: true, reviewedAt: world.minute, reviewRevision: 1 });
}

// The household's children keep their own routines. Adults who join later
// start with their own experience, never a copy of a parent or predecessor.
export function seedNewAdults({ actors, world }) {
  if (!sheetsEnabled(world)) return;
  for (const a of actors) if (!a.sheet) seed(a, world);
}

async function archiveFor(db, ids, minute) {
  const evidence = new Map(ids.map(id => [id, { memories: [], statements: [], sittings: [] }]));
  const read = async (key, sql) => {
    const result = await db.query(sql, [ids, minute]);
    for (const row of result.rows) evidence.get(row.owner)[key].push(row);
  };
  await read('memories', `WITH mine AS (
    SELECT actor_id AS owner, seq AS id, minute::int, kind, source, actor_ids AS "actorIds",
      event_id AS "eventId", details->>'happening' AS happening, details->>'missedMeeting' AS "missedMeeting",
      row_number() OVER (PARTITION BY actor_id, coalesce(details->>'happening',kind) ORDER BY seq DESC) AS rn
    FROM dalecrest.observations
    WHERE actor_id = ANY($1) AND actor_id = ANY(actor_ids) AND minute <= $2 AND
      (kind='life' OR details ? 'missedMeeting' OR details->>'happening' IN
      ('gift','knack','lesson','peace','walkStory','performance','thanks')))
    SELECT * FROM mine WHERE rn <= 2 ORDER BY owner,id`);
  await read('statements', `WITH spoken AS (
    SELECT actor_id AS owner, id, applied_minute::int AS minute,
      cardinality(regexp_split_to_array(btrim(statement), '\\s+')) AS words,
      row_number() OVER (PARTITION BY actor_id ORDER BY applied_minute DESC,id DESC) AS rn
    FROM dalecrest.goal_reviews WHERE actor_id = ANY($1) AND status='applied'
      AND applied_minute <= $2 AND statement_event_id IS NOT NULL AND btrim(statement) <> '')
    SELECT * FROM spoken WHERE rn <= 5 ORDER BY owner,minute`);
  // Count one completion per action. A sitting that generated several
  // events or also appears in the short-term record still counts once.
  await read('sittings', `WITH finished AS (
    SELECT outcome->>'actionTraceId' AS trace, actor_ids[1] AS owner, min(minute)::int AS minute
    FROM dalecrest.events WHERE minute <= $2 AND outcome->>'happening'='pastime'
      AND outcome ? 'actionTraceId' AND actor_ids[1] = ANY($1) GROUP BY 1,2
    ), sittings AS (
    SELECT f.*, split_part(t.choice,':',2) AS key,
      row_number() OVER (PARTITION BY f.owner, split_part(t.choice,':',2) ORDER BY f.minute DESC,t.id DESC) AS rn
    FROM finished f JOIN dalecrest.decision_traces t ON t.actor_id=f.owner AND t.id::text=f.trace
    WHERE t.status='applied' AND t.choice LIKE 'pastime:%' AND t.applied_minute <= f.minute)
    SELECT * FROM sittings WHERE rn <= 8 ORDER BY owner,minute`);
  return evidence;
}

// Called under the world's existing lock at startup. Repeated calls
// neither refresh old impressions nor rewrite a previously seeded part.
export async function seedMissingSheets(db, world) {
  if (!sheetsEnabled(world)) return 0;
  const missing = (await readResidents(db)).filter(a => !a.sheet);
  if (!missing.length) return 0;
  const history = await archiveFor(db, missing.map(a => a.id), world.minute);
  for (const a of missing) seed(a, world, history.get(a.id));
  await writeResidentParts(db, missing);
  return missing.length;
}

export function inspectSheet(actor, world) {
  const issues = sheetIssues(actor, world.minute);
  if (issues.length) return { id: actor.id, issues };
  const s = actor.sheet, i = s.impressions;
  return { id: actor.id, version: s.version, asOf: s.asOf, reviewed: !!s.reviewed,
    selected: quietPilot(world, actor), issues, facts: s.facts.length,
    sessions: s.facts.filter(f => f.kind === 'sitting').length,
    family: s.facts.filter(f => ['child','spouse'].includes(f.kind)).length,
    gifts: s.facts.filter(f => f.kind === 'gift').length, voice: i.voice?.confidence ?? null,
    opinions: i.opinions.length, preferences: i.preferences.length, habits: i.habits.length,
    concerns: i.concerns.length, wants: s.wants.length };
}

// Check the inspected generation under the same lock as regular turns.
export async function reviewSheets(db, ids, asOf, enabled) {
  const { rows: [{ state: world }] } = await db.query('SELECT state FROM dalecrest.world WHERE id=1 FOR UPDATE');
  const all = ids.length === 1 && ids[0] === 'all';
  const people = (await readResidents(db)).filter(a => all || ids.includes(a.id));
  if (!people.length || (!all && people.length !== ids.length) ||
    (enabled && (!Number.isSafeInteger(asOf) || asOf > world.minute)) ||
    people.some(a => !a.sheet || (enabled && (a.sheet.asOf > asOf || (!all && a.sheet.asOf !== asOf) ||
      !quietPilot(world, a) || sheetIssues(a, world.minute).length))))
    throw new Error('Review requires the same inspected sheets and eligible residents.');
  if (all && Boolean(world.reviewedSheetVersion) !== enabled) {
    if (enabled) world.reviewedSheetVersion = 1;
    else delete world.reviewedSheetVersion;
    await db.query('UPDATE dalecrest.world SET state=$1 WHERE id=1', [world]);
  }
  for (const a of people) {
    if (!!a.sheet.reviewed === enabled) continue;
    a.sheet.reviewed = enabled;
    a.sheet.reviewedAt = world.minute;
    a.sheet.reviewRevision = (a.sheet.reviewRevision ?? 0) + 1;
  }
  return writeResidentParts(db, people);
}
