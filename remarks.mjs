// What a resident says about something that has just happened to them. The engine decides what
// happened and queues the most notable of it (see queueRemark in engine/happenings.mjs). Here the goal
// model is asked for one remark in that resident's voice, which is screened and recorded in the
// chronicle as theirs. A remark changes nothing in the village: it is how the resident took it.
export const remarkSchema = `
  CREATE TABLE IF NOT EXISTS dalecrest.remarks (
    id text PRIMARY KEY, job jsonb NOT NULL, status text NOT NULL DEFAULT 'queued',
    requested_at timestamptz, token_charge integer, request_body text, reply_body text
  );
  CREATE INDEX IF NOT EXISTS pending_remarks ON dalecrest.remarks (status, id) WHERE status IN ('queued', 'requested');`;

export const remarkInstructions = `You give voice to a resident of Dalecrest, an English village in 1312. You are told who they are and something that has just happened to them. Write the one thing they say aloud about it: a single remark of at most 22 words, in the first person, in plain English a reader today understands at once.

The remark must fit what happened and add no new facts: no new people, objects, places, events or promises. Leave unexplained events unexplained. Mention a reason, an excuse or someone's whereabouts only if the account gives it. It may show feeling, pride, temper, humour or stubbornness, according to the resident's traits and how they feel. No modern words, no archaic spellings, no “thee” or “thou”, no stage directions, no quotation marks. Do not restate the event; react to it: what they make of it, whom they blame or thank, or what they have a mind to do about it. When earlier turns of the same matter are given, the remark may look back to them. The resident says "I" of themselves, never speaks their own name, and may name the others in the event. A short, dry or pointed remark is better than a full account.`;
const replySchema = { type: 'object', additionalProperties: false, required: ['remark'], properties: { remark: { type: 'string' } } };
// The model may think before it answers, so the ceiling is generous. A remark itself is some forty tokens.
const maxTokens = 2048, expected = 500;
// A remark that arrives long after the event reads as an afterthought.
const STALE_AFTER = 180;

export function remarkBudget(env = process.env) {
  const pilot = env.VILLAGE_HAPPENINGS === 'pilot' && env.PILOT_REMARK_TOKENS_PER_HOUR;
  const budget = Number(pilot || env.REMARK_TOKENS_PER_HOUR || 0);
  return Number.isSafeInteger(budget) && budget > 0 ? budget : 0;
}

// Moves what the engine queued this tick into the table, and empties the engine's list.
export async function queueRemarks(db, world) {
  const jobs = world.haps?.say;
  if (!jobs?.length) return;
  world.haps.say = [];
  if (!world.happenings) return;
  await db.query(`INSERT INTO dalecrest.remarks(id, job) SELECT value->>'id', value FROM jsonb_array_elements($1::jsonb) ON CONFLICT DO NOTHING`, [JSON.stringify(jobs)]);
}

const speakerOf = (village, job) => village.actors.find(actor => actor.id === job.actorId && (actor.arrived ?? 0) === job.lifetime);

export function remarkBody(actor, job, model) {
  const feelings = (actor.moods || []).filter(m => m.until > job.minute).map(m => m.kind + (m.whom ? ' towards ' + m.whom : ''));
  return JSON.stringify({ model, max_tokens: maxTokens, system: remarkInstructions,
    messages: [{ role: 'user', content: JSON.stringify({ speaker: actor.name, role: actor.role, traits: actor.traits, ...(feelings.length && { feels: feelings }), ...(job.before?.length && { earlier: job.before }), happened: job.text }) }],
    output_config: { format: { type: 'json_schema', schema: replySchema } } });
}

export async function claimRemark(db, village, { budget, model }) {
  if (!village.world.happenings) return null;
  await db.query(`UPDATE dalecrest.remarks SET status='expired' WHERE status='requested' AND requested_at < now() - interval '2 minutes'`);
  await db.query(`UPDATE dalecrest.remarks SET status='stale' WHERE status='queued' AND (job->>'minute')::bigint < $1`, [village.world.minute - STALE_AFTER]);
  const { rows: [row] } = await db.query(`SELECT job FROM dalecrest.remarks WHERE status='queued'
    AND NOT EXISTS (SELECT 1 FROM dalecrest.remarks WHERE status='requested')
    ORDER BY (job->>'minute')::bigint, id LIMIT 1 FOR UPDATE`);
  if (!row) return null;
  const { job } = row, actor = speakerOf(village, job);
  if (!actor) {
    await db.query("UPDATE dalecrest.remarks SET status='stale' WHERE id=$1", [job.id]);
    return null;
  }
  const body = remarkBody(actor, job, model), charge = Math.ceil(Buffer.byteLength(body) / 3) + expected;
  const { rows: [usage] } = await db.query(`SELECT coalesce(sum(token_charge), 0)::int AS spent FROM dalecrest.remarks WHERE requested_at > now() - interval '1 hour'`);
  if (usage.spent + charge > budget) return null;
  await db.query(`UPDATE dalecrest.remarks SET status='requested', requested_at=now(), token_charge=$2, request_body=$3 WHERE id=$1`, [job.id, charge, body]);
  return { id: job.id, body, charge };
}

const commonCapitals = new Set(['I', 'God', 'Lord', 'Heaven', 'Christ', 'Devil', 'Dalecrest', 'Lent', 'Easter', 'Michaelmas', 'Christmas',
  'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);
const capitals = /(?<!\p{L})\p{Lu}[\p{L}'’-]*/gu;
const baseWord = word => word.replaceAll('’', "'").replace(/'(?:s|ll|d|ve|m|re)$/, '');

export function screenRemark(text, speaker, job) {
  if (typeof text !== 'string') return null;
  const s = text.trim().replace(/\s+/g, ' ').replace(/^["“'‘]+|["”'’]+$/g, '');
  if (s.length < 4 || s.length > 180) return null;
  if (/https?:|www\.|[<>{}\[\]\\@#*_`|“”"()]/.test(s)) return null;
  if ((s.match(/[.!?](\s|$)/g) || []).length > 3 || /!!|\?\?/.test(s)) return null;
  if (speaker && new RegExp('\\b' + speaker.split(' ')[0] + '\\b', 'i').test(s)) return null;
  if (job) {
    const source = [job.text, ...(job.before || [])].join(' ');
    const given = new Set((source.match(capitals) || []).map(baseWord));
    // An ordinary opening word is capitalized too. Screen capitals within each sentence.
    for (const sentence of s.split(/[.!?]+\s*/)) {
      const rest = sentence.replace(/^\p{Lu}[\p{L}'’-]*/u, '');
      if ((rest.match(capitals) || []).map(baseWord).some(word => !commonCapitals.has(word) && !given.has(word))) return null;
    }
  }
  return /[.!?]$/.test(s) ? s : s + '.';
}

export function readRemark(reply, speaker, job) {
  if (!reply) return { status: 'transport_error' };
  if (reply.status < 200 || reply.status >= 300) return { status: 'http_error' };
  let message, remark;
  try {
    message = JSON.parse(reply.body);
    if (message.stop_reason === 'refusal') return { status: 'refused' };
    if (message.stop_reason !== 'end_turn') return { status: 'invalid' };
    remark = screenRemark(JSON.parse(message.content.find(part => part.type === 'text').text)?.remark, speaker, job);
  } catch { return { status: 'invalid' }; }
  if (!remark) return { status: 'invalid' };
  const tokens = ['input_tokens', 'output_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens']
    .reduce((total, key) => total + (Number.isSafeInteger(message.usage?.[key]) && message.usage[key] >= 0 ? message.usage[key] : 0), 0);
  return { status: 'applied', tokens, remark };
}

export async function settleRemark(db, village, claim, reply, recordEvents) {
  const { rows: [row] } = await db.query(`SELECT job FROM dalecrest.remarks WHERE id=$1 AND status='requested' FOR UPDATE`, [claim.id]);
  if (!row) return null;
  const { job } = row, minute = village.world.minute, actor = speakerOf(village, job);
  const result = village.world.happenings && actor && minute - job.minute <= STALE_AFTER ? readRemark(reply, actor.name, job) : { status: 'stale' };
  if (result.status === 'applied') {
    const r2 = n => Math.round(n * 100) / 100;
    await recordEvents(db, [{ type: 'intention', minute, actorIds: [actor.id], text: actor.name + ': “' + result.remark + '”',
      place: { x: r2(actor.position.x), y: r2(actor.position.y), ...(job.site && { id: job.site }) },
      outcome: { remark: { id: job.id, about: job.minute, happening: job.kind, ...(job.thread != null && { thread: job.thread }) } } }]);
  }
  await db.query(`UPDATE dalecrest.remarks SET status=$2, reply_body=$3, token_charge=$4 WHERE id=$1`, [claim.id, result.status, reply?.body ?? null, result.tokens || claim.charge]);
  return result.status;
}
