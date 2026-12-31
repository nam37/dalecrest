-- Stage 7I.0. Use psql -XqAt -v ON_ERROR_STOP=1 -v first_day=178 -v span=2.
-- Only full village days. The day index is zero-based. No prompts, memories,
-- replies, dialogue or private goal text leave PostgreSQL.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '20s';

WITH bounds AS (
  SELECT :'first_day'::int * 1440 AS lo,
    least(:'first_day'::int + :'span'::int, (state->>'minute')::int / 1440) * 1440 AS hi,
    state, clock_pace
  FROM dalecrest.world WHERE id = 1 AND :'span'::int BETWEEN 1 AND 14
), days AS (
  SELECT generate_series(lo / 1440, hi / 1440 - 1) AS day FROM bounds
), events AS MATERIALIZED (
  -- One day to answer and a second day to spot another appeal after closure.
  SELECT id, minute::int AS at, kind, actor_ids[1] AS actor, outcome AS o
  FROM dalecrest.events CROSS JOIN bounds
  WHERE minute >= lo - 2880 AND minute < hi AND outcome IS NOT NULL
), finishes AS (
  -- Some performances produce several events. One trace can only finish once.
  SELECT coalesce(o->>'actionTraceId', o#>>'{song,decisionTraceId}') AS trace,
    min(at) FILTER (WHERE o->>'happening' IN ('pastime','performance')
      OR (o ? 'skill' AND o->>'status' = 'completed')
      OR o#>>'{song,status}' IN ('session','no_material','set_aside','finished')) AS finished,
    bool_or(o ? 'interruptedWalk' OR o#>>'{song,status}' = 'interrupted') AS interrupted
  FROM events WHERE o ? 'actionTraceId' OR o ? 'song' GROUP BY 1
), starts AS (
  SELECT a.actor_id, a.minute::int AS at, a.id, a.trace_id, a.waited_minutes,
    extract(epoch FROM a.recorded_at)::double precision AS stamp,
    a.action->>'kind' AS kind, a.action->'ownTime' AS own,
    row_number() OVER (PARTITION BY a.actor_id, a.minute / 1440 ORDER BY a.minute DESC, a.id DESC) AS rn
  FROM dalecrest.activity_log a CROSS JOIN bounds
  WHERE a.minute >= lo AND a.minute < hi AND a.basis = 'fresh'
), choices AS (
  SELECT s.*, split_part(t.choice, ':', 1) AS verb,
    CASE WHEN s.kind='pastime' THEN split_part(t.choice, ':', 2) END AS pastime,
    least(t.ended_minute, b.hi) AS stop,
    CASE WHEN activity.phase='working' THEN s.at ELSE activity.arrived END AS working,
    CASE WHEN s.rn=1 THEN CASE WHEN t.endpoint='https://api.openai.com/v1/responses' THEN (t.request_body::jsonb->>'input')::jsonb#>'{observation,wellbeing}' ELSE t.request_body::jsonb#>'{input,0,content,0,data,wellbeing}' END END AS score,
    f.finished, f.interrupted, t.menu_audit ? 'recall' AS recalled,
    t.menu_audit->>'mindRebuild' AS pilot,
    CASE WHEN split_part(t.choice, ':', 1) = 'share' THEN activity.phase = 'travelling' END AS trip,
    activity.topic
  FROM starts s CROSS JOIN bounds b LEFT JOIN dalecrest.decision_traces t ON t.id=s.trace_id
  LEFT JOIN finishes f ON f.trace=s.trace_id::text
  -- state_at_application describes the previous action. The selected step
  -- is the first record with the new action and its actual starting phase.
  LEFT JOIN LATERAL (
    SELECT (min(d.minute) FILTER (WHERE d.kind='arrived'))::int AS arrived,
      max(d.details#>>'{action,phase}') FILTER (WHERE d.kind='selected') AS phase,
      max(d.details#>>'{action,fact,topic}') FILTER (WHERE d.kind='selected') AS topic
    FROM dalecrest.decision_steps d
    WHERE d.trace_id=s.trace_id AND d.kind IN ('arrived','selected') AND d.minute < b.hi
      AND (s.kind IN ('pastime','skill','skillWork','compose') OR split_part(t.choice, ':', 1)='share')
  ) activity ON true
), requests AS (
  SELECT at, id, actor, o->>'verb' AS verb, o->>'requestId' AS request,
    o#>>'{terms,item}' AS item, o#>>'{terms,helperId}' AS helper,
    (o#>>'{terms,basedOn,count}')::numeric AS amount, o#>>'{evidence,factId}' AS evidence,
    (o->>'delivered')::boolean AS delivered, o#>>'{fact,topic}' AS topic, o#>>'{fact,id}' AS fact,
    at - (o#>>'{fact,minute}')::int AS age, o#>>'{fact,requestId}' IS NOT NULL AS proof
  FROM events WHERE o->>'verb' IN ('ask','accept','decline','retain','defer','release',
      'withdraw','kept','broken','unanswered','share')
), usage AS (
  SELECT 'actions' AS worker, actor_id, model, observed_minute AS at, requested_at, response_at, token_charge
  FROM dalecrest.decision_traces CROSS JOIN bounds
  WHERE observed_minute >= lo - 1440 AND observed_minute < hi AND token_charge IS NOT NULL
  UNION ALL
  SELECT 'reviews', actor_id, model, observed_minute, requested_at, response_at, token_charge
  FROM dalecrest.goal_reviews CROSS JOIN bounds
  WHERE observed_minute >= lo - 1440 AND observed_minute < hi AND token_charge IS NOT NULL
), costs AS (
  SELECT *, sum(token_charge) OVER (PARTITION BY worker ORDER BY requested_at
    RANGE BETWEEN interval '59 minutes 59.999999 seconds' PRECEDING AND CURRENT ROW) AS peak,
    sum(token_charge) OVER (PARTITION BY worker, actor_id ORDER BY requested_at
    RANGE BETWEEN interval '59 minutes 59.999999 seconds' PRECEDING AND CURRENT ROW) AS personal_peak,
    extract(epoch FROM response_at - requested_at) AS latency
  FROM usage
)
SELECT jsonb_build_object('type','window','from',lo,'until',hi,'minute',(state->>'minute')::int,
    'span',:'span'::int,'pace',clock_pace,'pilot',state->>'mindRebuild','agency',state->>'personalAgency',
    'recorded',now(),'residents',(SELECT jsonb_agg(id ORDER BY id) FROM dalecrest.actors))
FROM bounds
UNION ALL
SELECT jsonb_build_object('type','day','day',day,
    'hunger',(SELECT state#>ARRAY['hungerWatch','days',day::text] FROM bounds),
    'dawns',count(*) FILTER (WHERE o ? 'foodReserve'),
    'ready',min((o#>>'{foodReserve,readyDays}')::numeric),
    'hungry',max((o->>'hungryAdults')::int),'missed',max((o->>'missedBreakfasts')::int),
    'cold',coalesce(sum((o->>'hearths')::int-(o->>'lit')::int),0),
    'oven',count(*) FILTER (WHERE kind='observation' AND o->>'source'='oven inspection'),
    'unchanged',count(*) FILTER (WHERE kind='observation' AND o->>'unchanged'='true'))
FROM days LEFT JOIN events ON at/1440=day GROUP BY day
UNION ALL
SELECT jsonb_strip_nulls(jsonb_build_object('type','choice','at',at,'who',actor_id,'stamp',stamp,
    'kind',kind,'own',own,'verb',verb,'pastime',pastime,'wait',waited_minutes,'stop',stop,'trip',trip,
    'working',working,'finished',finished,'interrupted',interrupted,'recall',recalled,'pilot',pilot,'topic',topic,
    'stamina',score->'stamina','morale',score->'morale'))
FROM choices
UNION ALL
SELECT jsonb_strip_nulls(to_jsonb(r)) || '{"type":"exchange"}'::jsonb FROM requests r
UNION ALL
SELECT jsonb_build_object('type','tokens','day',at/1440,'worker',worker,'model',model,'who',actor_id,
    'calls',count(*),'tokens',sum(token_charge),'peak',max(peak),'personalPeak',max(personal_peak),
    'timed',count(latency),'latency',sum(latency),'slowest',max(latency))
FROM costs CROSS JOIN bounds WHERE at >= lo GROUP BY at/1440, worker, model, actor_id;
ROLLBACK;
