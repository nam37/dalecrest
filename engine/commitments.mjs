// A position belongs to one edition of a proposal. An intention to attend
// belongs to one sitting. Neither is a vote or a promise to a neighbour.
import { agencyLevel } from './agency-mode.mjs';
import { villageTime } from './calendar.mjs';
import { breakfastStillShort } from './households.mjs';
import { remember, memoryKey } from './memory.mjs';

const DAY = 1440;
export const commitmentsOn = w => agencyLevel(w) === 3 && w.commitmentsEnabled !== false;
export const roundsOn = w => commitmentsOn(w) && w.ballotRoundsEnabled !== false;
export const editionOf = p => p.since + ':' + p.key;
export const definite = position => position === 'support' || position === 'oppose';

// Only the witness, a neighbour they told, or someone reading an actual
// motion receives this explanation. Never use it as a hint on a walk.
export function saltPurpose(key, world) {
  const use = world.saltPlan?.cureBonus > 0
    ? 'Local salt can preserve more fish from the same catch.' : 'We could put salt by in the storehouse.';
  if (key === 'tools') return 'Better tools and carts could bring more salt back from each successful dig.';
  return (key === 'house' ? 'Boiling the spring water takes firewood and can yield salt. ' :
    'The seam could supply salt without burning wood under every pan. It needs timber supports. ') + use;
}

// An authored, bounded account of actions the resident actually took.
// Keep internal sources and decision IDs out of the visitor's copy.
export function noteCommitment(actor, world, key, phase, text, proposal) {
  if (!commitmentsOn(world) || actor.child) return;
  const a = actor.agency ??= {};
  const last = a.commitments?.at(-1);
  if (last?.text === text && last.minute === world.minute) return;
  const event = { minute: world.minute, key, phase, text };
  if (proposal) {
    event.edition = editionOf(proposal);
    const memory = actor.memories?.at(-1);
    if (memory?.minute === world.minute && memory.text === text) event.evidence = memoryKey(actor, memory);
  }
  a.commitments = [...(a.commitments ?? []).slice(-7), event];
}

export function publicCommitments(actor, world) {
  if (!commitmentsOn(world) || !actor.agency?.commitments?.length) return;
  return { history: actor.agency.commitments.slice(-5).reverse().map(({ minute, text }) => ({ minute, text })) };
}

export function noteDiscovery(actor, world, key, text) {
  if (!commitmentsOn(world)) return;
  const record = actor.observations[key];
  const observation = actor.memories.at(-1);
  if (observation?.minute === record.minute) record.evidence = memoryKey(actor, observation);
  noteCommitment(actor, world, key === 'spring' ? 'salt:house' : 'salt:mine', 'found', text);
}

const upcoming = (p, w) => p && p.at === w.moot?.at && w.minute <= p.at + 25;
export function canSpareTime(actor, world) {
  const { hunger, fatigue, cold = 0 } = actor.needs;
  return !actor.child && !actor.illness && hunger < 50 && Math.max(fatigue, cold) < 65 &&
    !breakfastStillShort(world.cottages?.[actor.home], world.minute) &&
    !Object.values(actor.helpBook ?? {}).some(r => r.helperId === actor.id && r.status === 'accepted' &&
      r.due >= world.minute && r.due <= world.minute + 120);
}

// The resident must choose a dated plan explicitly. Only one per sitting,
// with a chance to change their mind before leaving. The original motion
// must still qualify for that evening's business.
export function attendanceOption(actor, state, business) {
  const w = state.world, at = w.moot?.at, plan = actor.agency?.mootPlan;
  if (!commitmentsOn(w) || !at || actor.child || at - w.minute <= 40 || at - w.minute > 13 * 60) return;
  const cancelling = upcoming(plan, w);
  if (cancelling ? plan.status !== 'planned' : !canSpareTime(actor, w)) return;
  const p = business.find(item => (!cancelling || editionOf(item) === plan.edition) &&
    definite(item.positions?.[actor.id]?.position) && actor.observations?.civic?.[editionOf(item)]);
  if (!p) return;
  const verb = cancelling ? 'cancelAttendance' : 'planAttendance';
  const position = p.positions[actor.id].position;
  const title = actor.observations.civic[editionOf(p)].title;
  const label = cancelling ? 'Set aside my plan to go to the moot about ' + title :
    'Plan to attend the moot about ' + title + ' on ' + villageTime(at) + ' if my duties and health allow';
  return { id: ['civic', verb, at, editionOf(p)].join(':'), kind: 'civic', verb, at,
    label, proposalKey: p.key, since: p.since, position, title, remaining: 1, onSpot: true,
    localScore: cancelling ? 5 : 55, reason: 'I have already spoken ' + (position === 'support' ? 'for' : 'against') + ' it.' };
}

export function setAttendance(actor, world, option, emit) {
  const { at, since, proposalKey: key, title, position, verb } = option;
  const status = verb === 'planAttendance' ? 'planned' : 'cancelled';
  const text = actor.name + (status === 'planned' ? ' set aside time for the moot about ' :
    ' let go of the plan to attend the moot about ') + title + '.';
  const trace = actor.action.decisionTraceId ?? null;
  const data = { civic: status === 'planned' ? 'intention' : 'cancelledIntention',
    proposalKey: key, mootId: 'moot-' + at, traceId: trace };
  remember(actor, world.minute, text, [actor.id], 'social', { ...data, concern: key });
  (actor.agency ??= {}).mootPlan = { at, key, since: world.minute, status, trace, position, title,
    edition: editionOf({ key, since }), evidence: memoryKey(actor, actor.memories.at(-1)) };
  noteCommitment(actor, world, key, status, text);
  emit('civic', text, [actor.id], data, actor.action.target);
}

export function plannedMeeting(actor, world, menu) {
  const plan = actor.agency?.mootPlan;
  if (!commitmentsOn(world) || !upcoming(plan, world) || plan.status !== 'planned' ||
      actor.mootWeighed === plan.at || !menu.has('meeting:hall') || !canSpareTime(actor, world)) return;
  const meeting = menu.get('meeting:hall');
  if (meeting.plannedFor !== plan.edition) return;
  return plan;
}

// The choice prompt gets a few relevant facts, never the village's private
// proposal ledger, another resident's intentions, or an undiscovered site.
export function commitmentContext(actor, w, menu, audit) {
  if (!commitmentsOn(w)) return;
  const evidence = new Set(), facts = [];
  const actions = [...menu.values()];
  const meeting = actions.find(a => a.kind === 'meeting');
  const keys = new Set(actions.map(a => a.proposalKey ?? a.saltProject).filter(Boolean));
  for (const p of w.proposals ?? []) {
    const stance = p.positions?.[actor.id], known = actor.observations?.civic?.[editionOf(p)];
    const onAgenda = meeting?.business?.includes(editionOf(p));
    if (!known || !stance || !definite(stance.position) || (!keys.has(p.key) && !onAgenda)) continue;
    const plan = actor.agency?.mootPlan;
    const planned = upcoming(plan, w) && plan.edition === editionOf(p) && plan.status === 'planned';
    if (planned && plan.evidence) evidence.add(plan.evidence);
    if (stance.evidence) evidence.add(stance.evidence);
    facts.push({ motion: known.title, myPosition: stance.position,
      ...(planned && { plan: 'Attend the moot at ' + villageTime(plan.at) }),
      ...(onAgenda && { attending: 'The moot meets on ' + villageTime(w.moot.at) + '. I can cast my own vote.' }) });
    if (facts.length === 2) break;
  }
  // A revived motion needs a fresh decision. Recall at most one earlier
  // position or result. Never reuse the old proposal's terms or support.
  const renewed = actions.filter(a => a.verb === 'raise' || a.verb === 'position');
  const prior = renewed.length && actor.agency?.commitments?.findLast(e =>
    e.edition && e.minute < w.minute && w.minute - e.minute <= 14 * DAY && renewed.some(a =>
      a.proposalKey === e.key && (a.verb === 'raise' || e.edition !== editionOf({ key: e.key, since: a.since }))));
  if (prior) {
    facts.push({ earlierMotion: prior.text, when: villageTime(prior.minute) });
    if (prior.evidence) evidence.add(prior.evidence);
  }
  for (const [key, observation] of [['house', 'spring'], ['mine', 'seam']]) {
    const sight = actor.observations?.[observation];
    if (!w.saltPlan?.enabled || (!keys.has('salt:' + key) &&
        !(key === 'house' && actions.some(a => a.checkReport)))) continue;
    const heard = actor.agency?.heardFind?.[observation];
    if (!sight && heard && heard.minute <= w.minute && w.minute - heard.minute <= 14 * DAY) {
      facts.push({ heard: key === 'house' ? 'A neighbour reported brine.' : 'A neighbour reported rock salt.',
        when: villageTime(heard.minute) });
      if (heard.evidence) evidence.add(heard.evidence);
    }
    if (!sight) continue;
    if (sight.evidence) evidence.add(sight.evidence);
    facts.push({ saw: key === 'house' ? 'a brine spring' : 'rock salt', when: villageTime(sight.minute),
      use: saltPurpose(key, w) });
  }
  const job = actions.find(a => a.job === 'build' && w.projects?.some(p => p.id === a.target && p.backers?.includes(actor.id)));
  if (job) facts.push({ backed: job.label, next: 'I can put in a building shift.' });
  if (!facts.length) return;
  if (audit) audit.commitment = { basis: [...evidence] };
  return facts;
}
