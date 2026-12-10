// A small public vocabulary for connecting records. Never send the full outcome,
// which can include decision traces, memories and other private state.
export const storyFields = `jsonb_strip_nulls(jsonb_build_object(
  'thread', outcome->'thread', 'happening', outcome->>'happening',
  'about', outcome#>'{remark,about}', 'subject', outcome#>>'{remark,happening}',
  'subjectThread', outcome#>'{remark,thread}',
  'report', CASE WHEN outcome->>'verb'='share' AND outcome->>'delivered'='true'
    THEN jsonb_build_object('topic', outcome#>>'{fact,topic}', 'site', outcome#>>'{fact,site}',
      'text', outcome#>>'{fact,text}', 'minute', outcome#>'{fact,minute}') END
)) AS story`;
