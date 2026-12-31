// Compare with the same live interval after the Codex answers are locked.
// Runs on the DB host. No request, goal, dialogue, decision text or memory
// leaves this process. Digests let us compare byte-identical requests only.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import pg from 'pg';
import { readReply } from '../goal-reviews.mjs';
const [from, until, captured, trigger] = process.argv.slice(2);
const start = Number(from), end = Number(until);
assert.ok(Number.isSafeInteger(start) && Number.isSafeInteger(end) && start>=0 && end>start && end-start<=360);
assert.ok(Number.isFinite(Date.parse(captured)));
const at = Number(trigger ?? start);
assert.ok(Number.isSafeInteger(at) && at<=start && at>=0);
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const db = new pg.Client({ connectionString:process.env.DATABASE_URL, connectionTimeoutMillis:5000 });
await db.connect();
try {
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await db.query("SET LOCAL statement_timeout = '10s'");
  const { rows:[live] } = await db.query(`SELECT (state->>'minute')::int AS minute,
    state->>'mindRebuild' AS mode, now() AS observed,
    (SELECT count(*)::int FROM dalecrest.actors WHERE state->'reviewDue'->>'since' IS NOT NULL) AS waiting,
    (SELECT count(*)::int FROM dalecrest.actors WHERE (state#>>'{reviewDue,since}')::int=$1) AS waitingForTrigger,
    (SELECT count(*)::int FROM dalecrest.actors) AS adults
    FROM dalecrest.world WHERE id=1`,[at]);
  const hi = Math.max(start, Math.min(live.minute,end));
  const params = [start,hi,captured];
  const { rows:actions } = await db.query(`SELECT actor_id AS actor, model, observed_minute::int AS minute,
      applied_minute::int AS applied, status, choice, request_body, token_charge AS tokens
    FROM dalecrest.decision_traces WHERE observed_minute >= $1 AND observed_minute < $2
      AND requested_at >= $3 AND decision_since IS NOT NULL ORDER BY id`,params);
  const { rows:reviews } = await db.query(`SELECT actor_id AS actor, model, observed_minute::int AS minute,
      applied_minute::int AS applied, status, request_body, token_charge AS tokens,
      CASE WHEN status='applied' THEN response_body END AS response,
      result#>>'{project,action}' AS project, jsonb_array_length(result->'rejected') AS rejected,
      (SELECT count(*)::int FROM jsonb_array_elements(result->'applied') d WHERE d->>'action' <> 'keep') AS changes
    FROM dalecrest.goal_reviews WHERE observed_minute >= $1 AND observed_minute < $2
      AND requested_at >= $3 ORDER BY id`,params);
  const { rows:standing } = await db.query(`SELECT split_part(routine,':',1) AS routine, count(*)::int AS starts
    FROM dalecrest.activity_log WHERE basis='standing' AND minute > $1 AND minute <= $2 GROUP BY 1 ORDER BY 1`,[start,hi]);
  // Match the simulation's half-open clock. The engine spends its first
  // working minute on arrival, and its last on the tick ending the activity.
  // A selection that starts on-site first receives time on the next tick.
  // Pastimes and performances cannot be standing instructions. Include
  // earlier choices still in progress, including overnight activities.
  const {rows:[interestTime]} = await db.query(`WITH spans AS (
    SELECT s.actor_id, s.trace_id, least($2::bigint,t.ended_minute) AS stop,
      CASE WHEN bool_or(d.kind='selected' AND d.details#>>'{action,phase}'='working')
        THEN s.minute+1 ELSE min(d.minute) FILTER (WHERE d.kind='arrived'
          OR d.kind='activity_ended' AND d.details#>>'{action,phase}'='working') END AS first
    FROM dalecrest.activity_log s
    JOIN dalecrest.decision_traces t ON t.id=s.trace_id
    JOIN dalecrest.decision_steps d ON d.trace_id=s.trace_id
    WHERE s.minute >= $1::bigint-1440 AND s.minute < $2 AND s.basis='fresh'
      AND s.action->>'kind' IN ('pastime','skill','skillWork','compose','song_lead')
      AND (t.ended_minute IS NULL OR t.ended_minute>$1)
      AND d.kind IN ('selected','arrived','activity_ended') AND d.minute <= $2
    GROUP BY s.actor_id,s.trace_id,s.minute,t.ended_minute
  ), worked AS (
    SELECT actor_id, stop-greatest($1::bigint+1,first)+1 AS minutes
    FROM spans WHERE first IS NOT NULL AND first<=stop
  )
  SELECT coalesce(sum(minutes),0)::int AS minutes, count(DISTINCT actor_id)::int AS adults,
    (SELECT count(*)::int FROM dalecrest.resident_parts p
      CROSS JOIN LATERAL jsonb_array_elements(p.value->'sessions') AS session
      WHERE p.part='interestHistory' AND (session->>'minute')::bigint>$1
        AND (session->>'minute')::bigint<=$2) AS sittings
  FROM worked`, [start,hi]);
  const { rows:events } = await db.query(`SELECT kind, count(*)::int AS n
    FROM dalecrest.events WHERE minute > $1 AND minute <= $2 AND kind NOT IN ('plan','intention')
    GROUP BY kind ORDER BY kind`, [start,hi]);
  // watchGoals checks the last memory of a minute. People can remember a
  // verdict and have another, less important memory a moment later.
  const { rows:causes } = await db.query(`SELECT o.kind, o.details->>'happening' AS happening, o.importance,
      count(DISTINCT o.actor_id)::int AS observers, count(DISTINCT o.event_id)::int AS events,
      count(DISTINCT o.actor_id) FILTER (WHERE o.rn=1)::int AS newest
    FROM (SELECT actor_id, kind, importance, details, event_id,
      row_number() OVER (PARTITION BY actor_id ORDER BY seq DESC) rn
      FROM dalecrest.observations WHERE minute=$1) o
    WHERE o.importance>=8 AND o.kind<>'goal' GROUP BY 1,2,3`,[at]);
  const { rows:prior } = await db.query(`SELECT observed_minute::int AS minute, token_charge AS tokens,
      status, why, request_body::jsonb#>'{output_config,format,schema,properties}' ? 'project' AS handwork,
      result#>>'{project,action}' AS project
    FROM dalecrest.goal_reviews WHERE requested_at > $1::timestamptz-interval '1 hour'
      AND requested_at < $1::timestamptz ORDER BY requested_at`,[captured]);
  await db.query('ROLLBACK');
  const turns = actions.map(({request_body, choice, ...row}) => {
    const body = JSON.parse(request_body);
    const turn = body.text?.format?.name==='resident_turn' ? JSON.parse(body.input) : null;
    const input = turn?.observation ?? body.input[0].content[0].data;
    const ids = (turn?.choices ?? body.questions[0].choices).map(c => c.value);
    return { ...row, choice:choice?.split(':')[0], requestDigest:digest(request_body), selectionDigest:digest(choice),
      personalCues:!!input.personalCues, personalAim:!!input.personalCues?.ownAim, drives:!!input.drives, rawNeeds:!!input.needs,
      hunger:input.needs?.hunger, food:ids.some(id => id.startsWith('food:')),
      interest:ids.some(id => /^(pastime|skill|skillWork|compose|song_lead):/.test(id)) };
  });
  const goals = reviews.map(({request_body,response,...row}) => {
    const body = JSON.parse(request_body);
    const answer = response && readReply({status:200,body:response}).review?.project?.action;
    return { ...row, requestDigest:digest(request_body),
      projectAnswer:['pass','start','revise','keep','let_go','pause','resume'].includes(answer) ? answer : null,
      handwork:!!body.output_config.format.schema.properties.project };
  });
  console.log(JSON.stringify({ start, end, through:hi, captured, live, turns, goals, standing, events, interestTime,
    triggerMinute:at, causes, prior }));
} finally {
  await db.end();
}
