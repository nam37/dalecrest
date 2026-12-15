import { residentJson } from './resident-store.mjs';
import { MORALE_WINDOW, STAMINA_WINDOW, startWellbeing, sustain, experiencePastime, experienceOutcome } from './engine/wellbeing.mjs';

// A replay estimates the starting scores only. It never re-runs a choice, changes
// an old event or substitutes a previous resident who happened to have the same ID.
const fields = ['hunger', 'fatigue', 'cold', 'loneliness'];
function between(a, b, minute) {
  if (!a || !b || a.minute === b.minute) return (a ?? b).needs;
  const fraction = (minute - a.minute) / (b.minute - a.minute);
  const needs = {};
  for (const key of fields) {
    const first = a.needs[key] ?? 0;
    needs[key] = first + fraction * ((b.needs[key] ?? 0) - first);
  }
  return needs;
}

export function estimateWellbeing(actor, now, history = []) {
  const start = Math.max(0, actor.arrived ?? 0, now - MORALE_WINDOW);
  const physicalStart = Math.max(start, now - STAMINA_WINDOW);
  const recent = ({ minute }) => minute >= start && minute <= now;
  const frames = [{ minute: physicalStart, reset: true }];
  // As in the live simulation, apply a completed pastime before other events
  // from that minute. Stable sorting keeps the event log's order within a minute.
  for (const session of actor.interestHistory?.sessions ?? []) {
    if (recent(session)) frames.push({ minute: session.minute, session });
  }
  frames.push(...history.filter(recent));
  const goalKey = g => g.id + ':' + g.version;
  const goals = new Set(frames.filter(f => f.outcome?.goal).map(f => goalKey(f.outcome.goal)));
  // Newer records have both a personal history and an event for the same goal.
  for (const goal of actor.goalHistory ?? []) {
    if (goal.settled >= start && goal.settled <= now && !goals.has(goalKey(goal))) {
      frames.push({ minute: goal.settled, outcome: { goal } });
    }
  }
  frames.push({ minute: now, needs: actor.needs });
  frames.sort((a, b) => a.minute - b.minute);
  const samples = frames.filter(f => f.needs);
  const replay = { id: actor.id, needs: samples[0].needs };
  startWellbeing(replay);
  let index = 0, cursor = start, activityUntil = start;
  for (const frame of frames) {
    const { minute, outcome, session } = frame;
    // A decision is a sample of needs, not a log of every minute. Estimate
    // intervening conditions and use the actual length of each activity.
    while (samples[index]?.minute <= cursor) index++;
    while (minute > cursor) {
      if (cursor >= activityUntil) replay.action = null;
      const elapsed = Math.min(30, minute - cursor, replay.action ? activityUntil - cursor : Infinity);
      replay.needs = between(samples[index - 1], samples[index], cursor + elapsed / 2);
      sustain(replay, elapsed);
      cursor += elapsed;
    }
    if (frame.reset) {
      replay.needs = between(samples[index - 1], samples[index], minute);
      delete replay.stamina;
      startWellbeing(replay);
    }
    if (frame.kind && minute >= physicalStart) {
      replay.action = { kind: frame.kind, phase: frame.phase };
      // Each usual night of sleep has several separate starts. A lone entry
      // in a sparse log is evidence for at most three hours of one activity.
      activityUntil = minute + 180;
    }
    if (session) {
      const sour = frames.some(f => f.minute === minute && f.outcome?.happening === 'pastime' && f.outcome.tone === 'sour');
      experiencePastime(replay, session, sour);
    }
    if (outcome) {
      if (outcome.life === 'ill') replay.illness = true;
      if (outcome.life === 'recovered') replay.illness = false;
      experienceOutcome(replay, minute, outcome);
    }
  }
  const { stamina, morale, wellbeingChange } = replay;
  return { stamina, morale, ...(wellbeingChange && { wellbeingChange: { ...wellbeingChange, estimated: true } }) };
}

// Only the small fields needed for the estimate leave PostgreSQL. No model
// requests, private thoughts or event prose are read from the trace archive.
export async function wellbeingPreview(db, now, actors) {
  if (!actors.length) return [];
  const ids = actors.map(a => a.id);
  const { rows } = await db.query(`
    WITH traces AS (
      SELECT id, actor_id, applied_minute, state_at_application FROM dalecrest.decision_traces
      WHERE status='applied' AND actor_id=ANY($1::text[]) AND applied_minute BETWEEN $2 AND $3
    ), history AS (
      SELECT actor_id, applied_minute AS minute, state_at_application->'needs' AS needs,
        NULL AS kind, NULL AS phase, NULL::jsonb AS outcome, 0 AS priority, id FROM traces
      UNION ALL
      SELECT actor_id, minute, NULL, CASE WHEN basis='waiting' THEN 'waiting' ELSE action->>'kind' END,
        NULL, NULL, 1, id FROM dalecrest.activity_log
        WHERE actor_id=ANY($1::text[]) AND minute BETWEEN $4 AND $3 AND basis IN ('standing','fresh','waiting')
      UNION ALL
      SELECT t.actor_id, s.minute, s.details->'needs',
        CASE WHEN s.kind='activity_ended' THEN 'waiting' ELSE s.details#>>'{action,kind}' END,
        s.details#>>'{action,phase}', NULL, CASE WHEN s.kind='activity_ended' THEN 0 ELSE 2 END, s.id
        FROM traces t JOIN dalecrest.decision_steps s ON s.trace_id=t.id
        WHERE s.minute BETWEEN $2 AND $3 AND s.details ? 'needs'
      UNION ALL
      SELECT resident, minute, NULL, NULL, NULL, outcome, 3, id
        FROM dalecrest.events CROSS JOIN LATERAL unnest(actor_ids) AS resident
        WHERE minute BETWEEN $2 AND $3 AND resident=ANY($1::text[])
          AND (outcome ?| ARRAY['goal','life','sharedMeal','happening','festival','housing','arrival'] OR outcome->>'verb' IN ('kept','broken')
            OR outcome->>'job'='fish')
    )
    SELECT actor_id, minute::float8 AS minute, needs, kind, phase, outcome FROM history
    ORDER BY history.minute, priority, id`, [ids, now - MORALE_WINDOW, now, now - STAMINA_WINDOW]);
  const byActor = Map.groupBy(rows, row => row.actor_id);
  return actors.map(actor => {
    const history = byActor.get(actor.id) ?? [];
    const samples = history.filter(r => r.needs && r.minute >= (actor.arrived ?? 0)).length;
    return { actor, samples, estimate: estimateWellbeing(actor, now, history) };
  });
}

// Called inside initialization with the village clock locked. Later starts leave
// saved reserves alone, including a genuine zero. Only the missing fields are set.
export async function backfillWellbeing(db, minute) {
  const { rows } = await db.query(`SELECT ${residentJson('a', '$1')} AS actor FROM dalecrest.actors a
    WHERE jsonb_typeof(a.state->'stamina') IS DISTINCT FROM 'number'
       OR jsonb_typeof(a.state->'morale') IS DISTINCT FROM 'number'`, [['interestHistory', 'goalHistory']]);
  const actors = rows.map(row => row.actor);
  for (const { actor, estimate } of await wellbeingPreview(db, minute, actors)) {
    // A partial repair cannot tell us how the already-saved score changed.
    if (actor.wellbeingChange || Number.isFinite(actor.stamina) || Number.isFinite(actor.morale)) delete estimate.wellbeingChange;
    if (Number.isFinite(actor.stamina)) delete estimate.stamina;
    if (Number.isFinite(actor.morale)) delete estimate.morale;
    await db.query('UPDATE dalecrest.actors SET state=state || $2::jsonb WHERE id=$1', [actor.id, estimate]);
  }
}
