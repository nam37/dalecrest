// A personal goal may inspire a piece of work. The review decides the purpose,
// an action takes one real sitting, and only a meeting can transfer the item.
import { projectMode } from './agency-mode.mjs';
import { sheetReady } from './character-sheet.mjs';
import { activeGoals, goalKey, screenStatement } from './goals.mjs';
import { closeMatter, keep, openMatter } from './happenings.mjs';
import { extraInterests } from './interests.mjs';

export const MAKES = {
  whittle: [{ name: 'a spoon of cherry wood', sittings: 4 }, { name: 'a toy horse on wheels', sittings: 6 }, { name: 'a set of ninepins', sittings: 8 }, { name: 'a comb of boxwood', sittings: 5 },
    { name: 'a whistle of elder', sittings: 3 }, { name: 'a three-legged stool', sittings: 7 }, { name: 'a ladle with a hooked handle', sittings: 5 }],
  stitch: [{ name: 'an embroidered kerchief', sittings: 5 }, { name: 'a purse worked with a border of leaves', sittings: 7 }, { name: 'a cap with a band of blue thread', sittings: 5 },
    { name: 'a pair of knitted mittens', sittings: 6 }, { name: 'a girdle woven in three colours', sittings: 8 }],
};

const live = p => p && (p.status === 'active' || p.status === 'paused');
export const projectsOn = (actor, world) => projectMode(world) && !actor.child && sheetReady(actor, world);
const work = (actor, key) => actor.pastimes?.work?.[key];
const piece = p => MAKES[p.key][p.item];
const pieceId = p => p.key + '-' + p.item;
const goalIsCurrent = (actor, p) => !p.goal || activeGoals(actor).some(g => goalKey(actor, g) === p.goal);
const hasPiece = (actor, p) => actor.keepsakes?.some(k => k.id === p.object && !k.from && k.name === piece(p).name);
const sameWork = (actor, p) => p.object ? hasPiece(actor, p) :
  p.done === 0 ? !work(actor, p.key) : work(actor, p.key)?.item === p.item && work(actor, p.key)?.done === p.done;
const busy = a => a.action?.remaining > 0 && (a.action.projectKey || Object.hasOwn(MAKES, a.action.pastime));
const current = a => live(a.agency?.craft) ? a.agency.craft : null;
const isHere = (state, id, arrived) => state.actors.some(t => t.id === id && !t.child && (t.arrived ?? 0) === arrived);

function obstacle(actor, state, p) {
  if (!sameWork(actor, p)) return 'The piece is missing or has changed.';
  if (!goalIsCurrent(actor, p)) return 'My earlier aim has changed.';
  if (p.about && !isHere(state, p.about, p.arrival)) return 'The intended recipient is away.';
  if (p.object && !state.world.haps?.matters?.[p.offer]) return 'I have had no chance to give it.';
}

// This compact, private prompt reuses the neighbours and goals already in
// the review. A received gift is context, never an obligation to return it.
export function offerCraft(actor, state, likes) {
  if (!projectsOn(actor, state.world) || busy(actor)) return;
  const p = current(actor), now = state.world.minute;
  const keys = p ? [p.key] : [...new Set([...extraInterests(actor, now), ...likes(actor)])].filter(k => Object.hasOwn(MAKES, k));
  const pieces = [];
  for (const key of keys) {
    const job = work(actor, key);
    for (const [item, spec] of MAKES[key].entries()) {
      if ((p && p.item !== item) || (!p && job && job.item !== item)) continue;
      pieces.push({ id: pieceId({ key, item }), key, item, done: p?.done ?? job?.done ?? 0, ...spec });
    }
  }
  if (!pieces.length) return;
  const blocked = p && obstacle(actor, state, p);
  const actions = ['pass'];
  if (!p) actions.push('start');
  else {
    if (sameWork(actor, p)) {
      actions.push('revise');
      if (p.object) actions.push('keep');
      if (p.status === 'active') actions.push('pause');
      else if (!blocked || (p.object && goalIsCurrent(actor, p) && isHere(state, p.about, p.arrival))) actions.push('resume');
    }
    actions.push('let_go');
  }
  const gifts = (actor.keepsakes ?? []).filter(k => k.from && k.since <= now).slice(-3).map(k => ({ item: k.name, from: k.from }));
  return { owner: actor.id, revision: actor.agency?.craftRevision ?? 0, actions, pieces,
    people: state.actors.filter(a => a.id !== actor.id && !a.child).map(a => [a.id, a.arrived ?? 0]),
    goals: activeGoals(actor).filter(g => g.kind === 'evidence').map(g => [g.id, goalKey(actor, g)]),
    input: { pieces: pieces.map(o => [o.id, o.name, o.done + '/' + o.sittings]),
      ...(gifts.length && { received: gifts }),
      ...(p && { current: { piece: pieceId(p), status: p.status, purpose: p.purpose, recipient: p.about ?? 'self',
        next: p.next, obstacle: blocked || p.obstacle } }) } };
}

function removeOffer(state, p) {
  const m = state.world.haps?.matters?.[p?.offer];
  if (m?.kind === 'projectGift' && m.data.keepsakeId === p.object) closeMatter(state.world, m);
}

function offerDelivery(actor, state, p) {
  const m = openMatter(state, 'projectGift', { owner: actor, hours: 120, nudge: false, data: {
    item: piece(p).name, pastime: p.key, keepsakeId: p.object, projectKey: goalKey(actor, p)
  } });
  p.offer = m.id;
  p.next = 'Find a time to give it in person.';
}

function settle(p, minute, why) {
  p.status = 'finished';
  p.settled = minute;
  p.next = null;
  p.outcome = { minute, why, object: p.object };
  delete p.offer;
  delete p.obstacle;
  p.stored = false;
}

export function chooseCraft(actor, state, offer, choice, reviewId) {
  const { world } = state, minute = world.minute, prev = current(actor), action = choice?.action;
  if (!offer || action === 'pass' || !offer.actions.includes(action) || busy(actor) || !projectsOn(actor, world) ||
      actor.id !== offer.owner || offer.revision !== (actor.agency?.craftRevision ?? 0)) return;
  const making = action === 'start' || action === 'revise';
  if (action === 'start' ? prev : !prev) return;
  if (prev && action !== 'let_go' && !sameWork(actor, prev)) return;
  let spec;
  if (making) {
    const selected = offer.pieces.find(p => p.id === choice.piece);
    if (!selected || (prev && pieceId(prev) !== selected.id) || !sameWork(actor, prev ?? selected)) return;
    const about = choice.recipient === 'self' ? undefined : choice.recipient;
    const arrival = offer.people.find(([id]) => id === about)?.[1];
    if (choice.recipient !== 'self' && (arrival == null || !isHere(state, about, arrival))) return;
    const goal = offer.goals.find(([id]) => id === choice.goalId)?.[1];
    if (choice.goalId && (!goal || !goalIsCurrent(actor, { goal }))) return;
    const purpose = screenStatement(choice.purpose);
    if (!purpose || !/^I[ ’']/u.test(purpose) || purpose.length > 140 ||
        /\b(admin|developer|token|prompt|system)\b/i.test(purpose)) return;
    const { key, item, done, name } = selected;
    spec = { key, item, done, text: 'I want to make ' + name + '.', purpose, about, arrival, goal,
      basis: goal ? [goal] : [], ...(prev?.object && { object: prev.object }) };
  } else {
    if (action === 'resume' && (!goalIsCurrent(actor, prev) || (prev.about && !isHere(state, prev.about, prev.arrival)))) return;
    spec = { ...prev };
  }
  const a = actor.agency ??= {};
  if (a.craft) {
    const old = prev ? { ...prev, status: 'revised', settled: minute, outcome: { minute, why: action }, stored: false } : a.craft;
    a.craftVersions = [...(a.craftVersions ?? []).slice(-7), old];
    removeOffer(state, a.craft);
  }
  const p = a.craft = { ...spec, id: prev?.id ?? 'craft-' + reviewId, version: (prev?.version ?? 0) + 1,
    focus: 'personal', kind: 'evidence', source: 'review', reviewId, stored: false, since: minute, status: 'active' };
  a.craftRevision = offer.revision + 1;
  delete p.offer;
  delete p.obstacle;
  if (action === 'let_go') {
    settle(p, minute, 'Let the intention go.');
    p.status = 'abandoned';
  } else if (action === 'pause') {
    p.status = 'paused';
    p.next = 'Decide later whether to pick it up again.';
  } else if (p.object) {
    if (action === 'keep' || !p.about) settle(p, minute, 'Kept the piece.');
    else offerDelivery(actor, state, p);
  } else p.next = p.done ? 'Continue when I have time.' : 'Begin when I have time.';
  return { action, goal: p.id, version: p.version, status: p.status };
}

// Unselected projects never create a job. A paused or outdated project
// protects any work already done against an ordinary random sitting.
export function plannedWork(actor, state, key) {
  const p = current(actor);
  if (!p || key !== p.key || p.object) return;
  return p.status === 'active' && projectsOn(actor, state.world) && !obstacle(actor, state, p) ? p : null;
}

export function interruptCraft(actor, state, reason) {
  const p = current(actor), action = actor.action;
  if (!p || action.projectKey !== goalKey(actor, p) || !(action.remaining > 0)) return;
  action.interrupted = true;
  action.remaining = 0;
  p.obstacle = reason;
  p.next = p.object ? 'Try the visit another time.' : 'Return to the piece when free.';
  p.last = { minute: state.world.minute, trace: action.decisionTraceId, interrupted: true };
  p.stored = false;
  actor.agency.craftRevision++;
}

export function validSitting(actor, state) {
  const action = actor.action, p = plannedWork(actor, state, action.pastime);
  if (p === null) return false;
  if (!p) return !action.projectKey;
  return action.projectKey === goalKey(actor, p) && action.projectStep === p.done && !action.interrupted;
}

export function craftProgress(actor, state, done) {
  const a = actor.agency, p = a.craft, { minute } = state.world;
  p.done = done;
  p.last = { minute, trace: actor.action.decisionTraceId };
  p.stored = false;
  a.craftRevision++;
  delete p.obstacle;
  if (done < piece(p).sittings) p.next = 'Continue when I have time.';
  else {
    p.object = 'made:' + actor.id + ':' + p.id;
    keep(actor, piece(p).name, minute, 'made with my own hands').id = p.object;
    if (p.about) offerDelivery(actor, state, p);
    else settle(p, minute, 'Kept the piece.');
  }
}

export function craftDelivery(actor, state, m) {
  const p = current(actor);
  if (p?.status !== 'active' || p.offer !== m.id || m.owner !== actor.id || p.object !== m.data.keepsakeId ||
      m.data.projectKey !== goalKey(actor, p) || !projectsOn(actor, state.world) || obstacle(actor, state, p)) return;
  return state.actors.find(a => a.id === p.about);
}

export function given(actor, state) {
  const p = actor.agency.craft;
  settle(p, state.world.minute, 'Given in person.');
  p.outcome.to = p.about;
  actor.agency.craftRevision++;
}

export function pauseDelivery(m, state) {
  const a = state.actors.find(a => a.id === m.owner);
  const p = a && current(a);
  if (!p || p.offer !== m.id || m.data.projectKey !== goalKey(a, p)) return;
  delete p.offer;
  p.status = 'paused';
  p.obstacle = 'The chance to give it passed. I still have it.';
  p.next = 'Decide whether to try again or keep it.';
  p.stored = false;
  a.agency.craftRevision++;
}
