// Only the planner and the goal reviewer share this policy. The paper pays
// for its own editing. No extra model calls are made when a turn qualifies.
export const actionModel = 'gpt-6-luna';
export const reviewModel = 'claude-haiku-5-5';
export const tiers = Object.freeze({
  action: { model:'gpt-6.1-terra', every:10, daily:450000 },
  review: { model:'claude-sonnet-5-5', every:4, daily:260000 },
});

// Judge the actual alternatives before the choice, not what we hope the
// resident does. A routine visit or a chance to check stocks is insufficient.
export function importantChoice(actor, menu) {
  const offers = [...menu.values()];
  if (offers.some(a => a.kind === 'ballot')) return 'ballot';
  if (menu.size < 2 || actor.illness ||
      ['cold','fatigue','hunger'].some(k => actor.needs[k] >= 70)) return;
  if (offers.some(a => a.requestId && ['accept','decline','release'].includes(a.verb))) return 'promise';
  if (offers.some(a => a.projectKey || a.pursuitKey)) return 'personal plan';
  if (offers.some(a => a.kind === 'matter' && a.peerId)) return 'unfinished business';
  if (offers.some(a => a.friendId && actor.goalBook?.some(g =>
    g.status === 'active' && g.kind === 'evidence' && g.about === a.friendId))) return 'relationship';
  if (offers.some(a => a.commitmentId) && offers.some(a => a.kind === 'pastime')) return 'competing plans';
}

export function importantReview(actor, minute) {
  const since = actor.lastReview ?? -1;
  if (actor.memories?.some(m => m.minute > since && m.minute <= minute &&
      (m.kind === 'life' || m.missedMeeting || m.happening === 'rift'))) return 'personal event';
  if (actor.reviewDue?.why === 'learned something consequential') return 'important news';
  if (actor.goalBook?.some(g => g.status === 'active' && g.kind === 'evidence' && g.about)) return 'relationship';
  if (actor.agency?.craft?.status === 'active' || actor.agency?.pursuit?.status === 'active')
    return 'unfinished plan';
}

// Run under the same world lock as the normal claim. Count reservations,
// retries and failures. Let other people have a turn before using the same
// premium model for this resident again. On any limit, keep the base model.
export async function tierAvailable(db, kind, actorId, reserve) {
  const tier = tiers[kind];
  const table = kind === 'action' ? 'decision_traces' : 'goal_reviews';
  const { rows:[r] } = await db.query(`SELECT
    count(*) FILTER (WHERE requested_at > now() - interval '1 hour')::int AS recent_calls,
    count(*) FILTER (WHERE model=$1 AND requested_at > now() - interval '1 hour')::int AS deeper,
    count(*) FILTER (WHERE model=$1 AND actor_id=$2 AND requested_at > now() - interval '1 hour')::int AS own,
    coalesce(sum(token_charge) FILTER (WHERE model=$1),0)::float8 AS premium_tokens
    FROM dalecrest.${table}
    WHERE requested_at > now() - interval '24 hours' AND token_charge IS NOT NULL`, [tier.model,actorId]);
  return r.own === 0 && (r.deeper + 1) * tier.every <= r.recent_calls + 1 &&
    r.premium_tokens + reserve <= tier.daily;
}
