// A pursuit is an optional, versioned personal goal. Its review shares the
// existing goal call, but it cannot displace the resident's ordinary goals.
// Only named, witnessed experiences can lead to an executable intention.
import { agencyLevel } from './agency-mode.mjs';
import { FELL } from './fell-paths.mjs';
import { memoryKey } from './memory.mjs';
import { quirk } from './happenings.mjs';
import { villageTime } from './calendar.mjs';

const DAY = 1440;
const places = {
  wood: ['the coppice', 'birds', 'woodland'],
  'fishing-bank': ['the riverbank', 'eddies', 'tracks'],
  [FELL]: ['the Lower fell', 'light', 'path']
};
const questions = {
  birds: 'I want to find a quiet part of the coppice to listen for birds.',
  woodland: 'I want to walk the woodland trail at a different hour.',
  trail: 'I want to follow a game trail through the coppice just to see where it leads.',
  wildlife: 'I want to return to the riverbank and watch for wildlife.',
  eddies: 'I want to see where the eddies turn along the riverbank.',
  tracks: 'I want to look for tracks along the muddy bank.',
  light: 'I want to see how the village looks from the Lower fell in different light.',
  path: 'I want to walk the winding trail on the Lower fell again.'
};
const live = p => p && ['active', 'paused'].includes(p.status);
export const pursuitsOn = world => agencyLevel(world) === 3 && world.explorationEnabled !== false;
export function activePursuit(actor, world) {
  const p = actor.agency?.pursuit;
  return pursuitsOn(world) && p?.status === 'active' ? p : undefined;
}

function entry(actor, minute, kind, text, id) {
  const a = actor.agency ??= {};
  a.trail = [...(a.trail ?? []).slice(-15), { minute, kind, text, id }];
}

export const walkPlace = target => places[target]?.[0];

// The public trail follows both sides of an actual exchange. A listener
// who learnt about a new place may already have that entry from notePlace.
export function noteWalkExchange(actor, minute, text) {
  const last = actor.agency?.trail?.at(-1);
  if (last?.minute !== minute || last.text !== text) entry(actor, minute, 'conversation', text);
}

// A goal reviewer can choose a question suggested by a walk or a first-hand
// account received in person. A resident's curiosity can stay entirely private.
export function offerPursuit(actor, world) {
  if (!pursuitsOn(world) || actor.child || (actor.action?.pursuitKey && actor.action.remaining > 0)) return;
  const a = actor.agency, p = a?.pursuit, now = world.minute;
  const options = [{ id: 'keep', text: live(p) ? 'Keep my intention as it is.' : 'Leave my time open.' }];
  if (live(p)) {
    options.push(p.status === 'active' ? { id: 'pause', text: 'Put this aside for now.' } :
      { id: 'resume', text: 'Pick it up again.' });
    if (p.visits) options.push({ id: 'finish', text: 'I have seen enough for now.' });
    options.push({ id: 'abandon', text: 'Let this idea go.' });
  }
  const sources = Object.values(a?.places ?? {}).filter(s => s.minute <= now && now - s.minute <= 14 * DAY &&
    (!p || live(p) || s.minute > p.settled)).sort((x, y) => y.minute - x.minute || x.target.localeCompare(y.target));
  for (const source of sources.slice(0, 2)) {
    const [where, first, second] = places[source.target];
    const alternative = p?.target === source.target ? p.topic === first : quirk(actor, 'question:' + source.key) < 0.5;
    const topic = source.activity === 'hunt' ? 'trail' : source.activity === 'birds' ? 'wildlife' : alternative ? second : first;
    if (live(p) && p.target === source.target && p.basis.includes(source.key)) continue;
    if (live(p) && p.topic === topic) continue;
    options.push({ id: 'follow-' + source.target, text: questions[topic], topic, where, source: { ...source } });
  }
  if (options.length < 2) return;
  const evidence = source => ({ key: source.key, when: villageTime(source.minute), text: source.text });
  return { owner: actor.id, revision: a?.revision ?? 0, options,
    ...(live(p) && { current: { intention: p.text, status: p.status, visits: p.visits,
      ...(p.purpose && { purpose: p.purpose }), origin: evidence(p.origin),
      ...(p.last && { last: evidence(p.last) }), ...(p.wait && { waiting: p.wait }),
      ...(p.delay && { interrupted: evidence(p.delay) }) } }) };
}

export function choosePursuit(actor, world, offer, choice, reviewId, purpose) {
  if (!offer || !choice || choice === 'keep') return;
  if (actor.action?.pursuitKey && actor.action.remaining > 0) return;
  if (!pursuitsOn(world) || offer.owner !== actor.id || offer.revision !== (actor.agency?.revision ?? 0)) return;
  const option = offer.options.find(o => o.id === choice);
  if (!option) return;
  const source = option.source, a = actor.agency, p = a?.pursuit, minute = world.minute;
  if (source && (a?.places?.[source.target]?.key !== source.key || source.minute > minute ||
      minute - source.minute > 14 * DAY)) return;
  if (!source && !live(p)) return;
  const changing = live(p);
  const status = choice === 'pause' ? 'paused' : choice === 'finish' ? 'finished' :
    choice === 'abandon' ? 'abandoned' : 'active';
  const verb = source ? (changing ? 'revise' : 'start') : choice;
  const id = changing ? p.id : 'walk-' + minute;
  if (p) {
    const old = changing ? { ...p, status: 'revised', settled: minute, outcome: { minute, why: verb }, stored: false } : p;
    a.versions = [...(a.versions ?? []).slice(-7), old];
  }
  const g = source ? { text: option.text, topic: option.topic, target: source.target, origin: source, basis: [source.key], visits: 0 } :
    { ...p, basis: [...new Set([...p.basis, ...(p.last ? [p.last.key] : [])])] };
  if (source && /^I[ ’']/u.test(purpose) && purpose.length <= 140 &&
      !/\b(salt|brine|mines?|seam|developer|admin|token|prompt|system)\b/i.test(purpose)) g.purpose = purpose;
  const version = changing ? p.version + 1 : 1;
  Object.assign(g, { id, version, focus: 'personal', kind: 'evidence', since: minute, status, source: 'review', reviewId, stored: false });
  if (status === 'active') {
    delete g.wait;
    delete g.delay;
  }
  if (!live(g)) {
    g.settled = minute;
    g.outcome = { minute, why: option.text };
  }
  a.pursuit = g;
  a.revision++;
  const where = places[g.target][0];
  const headline = {
    start: 'Decided to explore ' + where + '.',
    revise: 'Changed course. ' + g.text.replace(/^I want to /, 'Decided to '),
    pause: 'Put the plan for ' + where + ' aside for now.',
    resume: 'Picked up the plan for ' + where + ' again.',
    abandon: 'Let the idea of another trip to ' + where + ' go.',
    finish: 'Decided the visits to ' + where + ' were enough.'
  }[verb];
  entry(actor, minute, verb, headline, id);
  return { action: verb, goal: g.id, version, status };
}

// Called after told() has recorded a real event in the resident's own memory.
// A listener's record is separate from a visit and confers no exploration credit.
export function notePlace(actor, world, target, witness = null) {
  if (!pursuitsOn(world) || !Object.hasOwn(places, target)) return;
  const m = actor.memories?.at(-1);
  if (m?.minute !== world.minute || !m.actorIds?.includes(actor.id)) return;
  const activity = witness ? 'story' : actor.action.pastime ?? actor.action.job;
  if (witness) {
    if (m.toldBy !== witness || !['walkStory', 'gossip'].includes(m.happening)) return;
  } else if (activity === 'hunt') {
    if (m.kind !== 'work' || (actor.action.workedAt ?? actor.action.target) !== target) return;
  } else if (m.happening !== 'pastime' || !['explore', 'ramble', 'birds'].includes(activity) ||
      actor.action.target !== target) return;
  const a = actor.agency ??= {}, key = memoryKey(actor, m);
  a.places ??= {};
  if (a.places[target]?.key === key) return;
  const prior = a.places[target];
  if (witness && prior && !prior.witnessId && prior.minute >= world.minute - 14 * DAY) return;
  // A work trip can sow an idea. It is never counted as a walk or a
  // return, and frequent hunts cannot crowd out a recent personal visit.
  if (activity === 'hunt' && prior && world.minute - prior.minute < 7 * DAY) return;
  const source = { target, minute: m.minute, key, text: m.text, activity, ...(witness && { witnessId: witness }) };
  a.places[target] = source;
  a.revision = (a.revision ?? 0) + 1;
  const p = activePursuit(actor, world);
  if (activity === 'hunt') return;
  const linked = !witness && p?.target === target && actor.action.pursuitKey === pursuitKey(actor, p);
  if (linked) {
    p.visits++;
    p.last = source;
    p.basis = [...new Set([p.origin.key, ...p.basis.slice(-4), key])];
    p.stored = false;
    delete p.wait;
    delete p.delay;
  }
  entry(actor, world.minute, witness ? 'heard' : linked ? 'followed' : 'visited', source.text, linked ? p.id : undefined);
}

export const pursuitKey = (actor, p) => actor.id + ':' + p.id + ':' + p.version;

export function deferred(actor, world, why) {
  const p = activePursuit(actor, world);
  if (!p || actor.action.pursuitKey !== pursuitKey(actor, p)) return;
  p.wait = why;
  const m = actor.memories.at(-1);
  if (m?.minute === world.minute && m.happening === 'walkInterrupted') {
    const key = memoryKey(actor, m);
    p.delay = { key, minute: m.minute, text: m.text };
    p.basis = [...new Set([p.origin.key, ...p.basis.slice(-4), key])];
    p.stored = false;
  }
  actor.agency.revision++;
  entry(actor, world.minute, 'interrupted', why, p.id);
}

export function pursuitContext(actor, world) {
  const p = activePursuit(actor, world);
  if (!p) return;
  const prior = p.last ?? p.origin;
  return { intention: p.purpose ?? p.text, when: villageTime(prior.minute), experience: prior.text,
    ...(p.wait && { interrupted: p.wait }) };
}

// Public copy is limited to the selected, authored descriptions and actual
// events. Model responses, sources, candidates and private notes stay private.
export function publicPursuit(actor, world) {
  if (!pursuitsOn(world) || !actor.agency?.trail?.length) return;
  const { pursuit: p, trail } = actor.agency;
  const history = trail.slice(-6).reverse().map(({ minute, text }) => ({ minute, text }));
  // A busy week of other visits shouldn't bury the reason for the plan
  // or the last thing that happened when the resident tried it.
  for (const e of [p?.origin, p?.last, p && trail.findLast(row => row.id === p.id)]) {
    if (e && !history.some(row => row.minute === e.minute && row.text === e.text)) {
      history.push({ minute: e.minute, text: e.text });
    }
  }
  return { ...(p && { purpose: p.text, status: p.status, visits: p.visits, place: places[p.target][0],
    ...(live(p) && p.wait && { interrupted: p.wait }) }),
    history: history.sort((a, b) => b.minute - a.minute) };
}
