-- Candidate chains to read alongside the stored chooser request. A link shows recall and
-- a matching action, not a counterfactual about what the resident would otherwise choose.
WITH pilot AS (
  SELECT (state->'happeningsPilot'->>'start')::bigint AS start_minute,
         (state->'happeningsPilot'->>'end')::bigint AS end_minute
  FROM dalecrest.world WHERE id = 1
)
SELECT t.actor_id, m->>'key' AS memory_key, origin.id AS origin_event, origin.description AS experience,
       t.observed_minute - origin.minute AS elapsed_minutes, t.id AS trace_id, t.choice,
       t.ended_minute, result.id AS result_event, result.description AS outcome
FROM dalecrest.decision_traces t
CROSS JOIN pilot p
CROSS JOIN LATERAL jsonb_array_elements(t.menu_audit->'happeningMemories') m
JOIN dalecrest.events origin ON origin.minute = (m->>'minute')::bigint
  AND origin.outcome->>'happening' = m->>'kind'
  AND EXISTS (
    SELECT 1 FROM jsonb_array_elements_text(CASE WHEN t.endpoint='https://api.openai.com/v1/responses'
      THEN (t.request_body::jsonb->>'input')::jsonb#>'{observation,recentMemories}'
      ELSE t.request_body::jsonb #> '{input,0,content,0,data,recentMemories}' END) recalled(line)
    WHERE right(recalled.line, length(origin.description) + 2) = ': ' || origin.description
  )
  AND origin.outcome->>'thread' = m->>'thread' AND t.actor_id = ANY(origin.actor_ids)
LEFT JOIN LATERAL (
  SELECT e.id, e.description FROM dalecrest.decision_steps s
  JOIN dalecrest.events e ON e.id = s.event_id
  WHERE s.trace_id = t.id AND e.outcome->>'thread' = m->>'thread'
    AND e.minute >= t.applied_minute AND e.minute < p.end_minute
  ORDER BY e.minute DESC, e.id DESC LIMIT 1
) result ON true
WHERE t.status = 'applied' AND t.observed_minute >= p.start_minute AND t.applied_minute < p.end_minute
  AND origin.minute >= p.start_minute AND t.observed_minute - origin.minute >= 1440
  AND split_part(t.choice, ':', 1) = 'matter' AND split_part(t.choice, ':', 2) = m->>'thread'
ORDER BY elapsed_minutes DESC, t.id, origin.id LIMIT 100;
