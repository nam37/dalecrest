import { hash2 } from './geom.mjs';
import { familiarSeat } from './customs.mjs';
import { place } from './roads.mjs';
import { daylight, weatherAt } from './seasons.mjs';
import { duringWorkHours, feastOn, repairLoss } from './workday.mjs';

// A quick word at a workplace is a separate kind of casual visit from settling in for company.
const WORKPLACES = new Set(['field', 'mill', 'oven', 'wood', 'well', 'storehouse', 'fishing', 'garden',
  'orchard', 'pasture', 'barn', 'granary']);
const REVISIT_AFTER = 60;
export const DROP_IN_MINUTES = 12;
export const VISIT_MINUTES = 28;
export const chatGap = world => world.happenings ? 110 : 135;

// Count casual callers on the way as well as those who have arrived. Work,
// food, school and public events never have to compete for a social seat.
export function busyForVisits(actor, actors, target) {
  let count = 0;
  for (const other of actors) {
    const a = other.action;
    if (other === actor || a.target !== target || !(a.remaining > 0) || a.feast) continue;
    if (a.kind === 'social' || a.kind === 'leisure') count++;
  }
  return count >= (target === 'hall' ? 3 : 4);
}

export function hallCompanyOpen(actor, { world, actors, map }) {
  const minute = world.minute, time = minute % 1440, moot = world.moot;
  if (time < 360 || time >= 1200 || world.school?.lesson || world.school?.practice || feastOn(minute)
      || (moot && minute >= moot.at - 120 && minute <= moot.at + 100)
      || place(map, 'hall')?.stage !== 2 || repairLoss(world, 'hall') === Infinity) return false;
  const there = actors.filter(other => other !== actor && other.action.target === 'hall' && other.action.remaining > 0);
  return there.length < 5 && !there.some(other => ['meeting', 'ballot', 'teach'].includes(other.action.kind))
    && !busyForVisits(actor, there, 'hall');
}

// Use one existing company slot. The preference is stable for this resident
// and hour without advancing the village's random sequence. A choice already
// made always refers to the exact destination that was offered.
export function companyVenue(actor, { world, actors, map }, venues) {
  if (!venues.size) return;
  const minute = world.minute, time = minute % 1440;
  if (feastOn(minute) && venues.has('green')) return 'green';
  const sky = weatherAt(minute, map.seed), sun = daylight(minute);
  const dark = time < sun.sunrise || time >= sun.sunset;
  const shelter = dark || sky.rain || sky.snow || sky.temp < 6;
  const meal = time < 480 || (time >= 690 && time < 840) || time >= 1050;
  const previous = actor.action.previous ?? (actor.action.remaining <= 0 ? actor.action : null);
  const options = [];
  const familiar = new Map();
  for (const id of venues) {
    const seat = familiarSeat(actor, world, id);
    if (seat && !busyForVisits(actor, actors, id)) familiar.set(id, seat);
  }
  for (const id of venues) {
    if (busyForVisits(actor, actors, id)) continue;
    const site = place(map, id);
    if (!site) continue;
    const near = Math.hypot(actor.position.x - site.at[0], actor.position.y - site.at[1]) <= 3;
    const repeat = previous?.target === id && ['leisure', 'social'].includes(previous.kind);
    if (near && !repeat && (id !== 'green' || !shelter) && (!familiar.size || familiar.has(id))) return id;
    let weight = id === 'green' ? (shelter ? 1 : 5)
      : id === 'hall' ? (meal || shelter ? 5 : 2)
        : (dark || actor.traits.includes('gregarious') ? 10 : 6);
    if (repeat) weight *= 0.4;
    else weight *= 1 + 4 * (familiar.get(id)?.appeal ?? 0);
    options.push({ id, weight });
  }
  let draw = hash2(map.seed, actor.born, Math.floor(minute / 60)) * options.reduce((n, o) => n + o.weight, 0);
  return options.find(o => (draw -= o.weight) < 0)?.id;
}

// A named call involves two people, even while the caller is on the road. Going to
// the green for company, asking for help and attending events are separate choices.
export function casualHosts(actor, { actors, world }) {
  const occupied = new Set();
  for (const { id, action } of actors) {
    if (action.kind !== 'social' || action.remaining <= 0) continue;
    occupied.add(id);
    occupied.add(action.friendId);
  }
  if (occupied.has(actor.id)) return [];
  return actors.filter(other => other !== actor && !occupied.has(other.id) && mayVisitAgain(actor, other, world.minute));
}

// A call need not start with conversation, but both people should be able to talk
// before it ends. Use the same interval as the encounter itself.
export function canChatDuringVisit(actor, other, world) {
  return other.action.phase === 'working' &&
    Math.max(actor.lastChat ?? -Infinity, other.lastChat ?? -Infinity) + chatGap(world) <= world.minute + VISIT_MINUTES;
}

export function hostStillThere(action, other, site) {
  if (action.workplaceVisit) return personAtVisitSite(other, site);
  return other?.action.target === action.target && !['rest', 'arrive'].includes(other.action.kind);
}

export function isWorkplaceVisit(site, other, minute) {
  if (!duringWorkHours(minute)) return false;
  return WORKPLACES.has(site.kind) || other.action.job === 'build' ||
    (site.kind === 'hall' && ['work', 'report', 'teach', 'inspect'].includes(other.action.kind));
}

export function personAtVisitSite(other, site) {
  return Boolean(other && site && other.action.target === site.id && !['rest', 'arrive'].includes(other.action.kind) &&
    Math.hypot(other.position.x - site.at[0], other.position.y - site.at[1]) <= 3);
}

// abed counts someone resting where they are, for a caller who has come to their bedside.
export const together = (a, b, abed = false) => a.action.target === b.action.target && b.action.phase !== 'travelling'
  && (abed || b.action.kind !== 'rest') && Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y) <= 4;

export function exchange(action) {
  if (action?.kind !== 'matter' || !action.peerId) return null;
  if (action.response === 'to-' + action.peerId) return 'gift';
  if (['peace', 'amends'].includes(action.response)) return 'peace';
  return null;
}

// A recipient standing to meet someone is not also sitting on the bench. The record of first use
// and both views must agree about who is free, even when several callers arrive at once.
export function outdoorExchanges(people) {
  const pairs = new Map();
  const ready = a => a?.action?.phase === 'working' && !a.action.queued && !a.action.indoors &&
    a.action.job !== 'repairBed' && a.action.kind !== 'rest' && !pairs.has(a.id);
  for (const a of people) {
    const kind = exchange(a.action);
    if (!kind || !ready(a)) continue;
    const b = people.find(other => other.id === a.action.peerId);
    if (!ready(b) || !together(a, b)) continue;
    pairs.set(a.id, { peer: b, kind, initiator: true });
    pairs.set(b.id, { peer: a, kind, initiator: false });
  }
  return pairs;
}

export function mayVisitAgain(actor, other, minute) {
  if (!duringWorkHours(minute)) return true;
  const last = Math.max(actor.lastDropIns?.[other.id] ?? -Infinity, other.lastDropIns?.[actor.id] ?? -Infinity);
  if (minute - last < REVISIT_AFTER) return false;
  const action = other.action;
  // A finished action can still be on the resident until the next activity boundary records its end.
  return !(action.workplaceVisit && action.friendId === actor.id);
}

export function finishWorkplaceVisit(actor, minute) {
  const { workplaceVisit, friendId } = actor.action;
  if (!workplaceVisit) return;
  const recent = Object.entries(actor.lastDropIns || {}).filter(([, ended]) => minute - ended < REVISIT_AFTER);
  actor.lastDropIns = { ...Object.fromEntries(recent), [friendId]: minute };
}
