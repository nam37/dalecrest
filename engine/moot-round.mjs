// A continuation of last night's sitting. Two older children can carry the
// questions, but only the adults on the original roll can supply an answer.
import { ageOf } from './calendar.mjs';
import { COMES_OF_AGE } from './lives.mjs';
import { place, placeAt, route, walkingSpeed } from './roads.mjs';
import { daylight, weatherAt } from './seasons.mjs';
import { editionOf, roundsOn } from './commitments.mjs';
import { breakfastStillShort } from './households.mjs';

const DAY = 1440, STOP = 8;
const sites = new Set(['cottage', 'well', 'mill', 'oven', 'hall', 'green', 'storehouse',
  'barn', 'alehouse', 'workshop', 'granary', 'garden', 'orchard']);
const residentKey = person => [person.id, person.born ?? '', person.arrived ?? ''].join(':');
const here = (person, site) => site && Math.hypot(person.position.x - site.at[0], person.position.y - site.at[1]) < 0.05;
const weatherSafe = sky => sky.rain <= 0.7 && sky.snow <= 0.5;
const oldEnough = (child, minute) => ageOf(child, minute) >= 8 && ageOf(child, minute) < COMES_OF_AGE;
const insideHours = (round, minute) => round && minute >= round.start && minute < round.end;
// A household can have moved into a vacancy since the evening roll was
// taken. Keep old answers for the record and stop asking about that motion.
export const withdrawn = (world, item) => world.ballotRound &&
  !world.proposals.some(p => editionOf(p) === editionOf(item));
export const awaitingBallot = (world, moot, item, id) => !withdrawn(world, item) &&
  !moot.ballots.some(b => b.actorId === id && b.proposalKey === item.key);

export const electorate = actors => actors.filter(a => !a.child).map(residentKey);

export function adjournForMorning(state, moot, emit) {
  const { world: w } = state;
  if (!roundsOn(w) || !moot.electorate || !moot.agenda.length || moot.attendees.length >= moot.quorum) return false;
  const dawn = (Math.floor(moot.at / DAY) + 1) * DAY;
  if (!Object.values(w.cottages ?? {}).some(c => c.children?.some(child =>
    child.id && oldEnough(child, dawn)))) return false;
  const start = dawn + Math.max(480, Math.ceil(daylight(dawn).sunrise)), end = dawn + 720;
  if (start >= end || w.minute >= end) return false;
  w.ballotRound = { ...moot, start, end, messengers: [], visits: {} };
  w.moot = null;
  emit('civic', 'Only ' + moot.attendees.length + ' came to the hall. The moot will keep their votes and send for the others in the morning.',
    moot.attendees, { civic: 'adjourned', mootId: moot.id, quorum: moot.quorum, start, end }, 'hall');
  return true;
}

function freeToCarry(child, cottage, minute) {
  return child.id && child.action && oldEnough(child, minute) && !child.illness && !cottage.hungry &&
    !breakfastStillShort(cottage, minute) && child.privateOuting == null &&
    !['arrive','carrying','kindling','chore','apprentice'].includes(child.action.kind);
}

function freeToAnswer(actor, state) {
  const { world: w } = state, r = w.ballotRound;
  const { action, needs } = actor;
  return r.electorate.includes(residentKey(actor)) && !actor.child && !actor.illness && !action.carrying &&
    !action.saltLoad && action.phase !== 'travelling' && !['arrive','rest','teach','food','conversation','ballot'].includes(action.kind) &&
    Math.max(needs.hunger, needs.fatigue, needs.cold ?? 0) < 70 &&
    !breakfastStillShort(w.cottages?.[actor.home], w.minute) && r.agenda.some(p => awaitingBallot(w, r, p, actor.id));
}

// Rotate the first call across households. A lesson, a meal, a delivery or
// bad weather can delay or stop the round. Never enlist a replacement child
// in excess of the two messengers recorded for this morning.
export function dispatchMessengers(state, weather, lesson, workshop, emit) {
  const { world: w } = state, r = w.ballotRound;
  if (!insideHours(r, w.minute) || lesson || !weatherSafe(weather) || !roundsOn(w)) return;
  const candidates = [];
  for (const c of Object.values(w.cottages ?? {})) {
    for (const child of c.children ?? []) {
      if (child !== workshop?.child && freeToCarry(child, c, w.minute)) candidates.push(child);
    }
  }
  const available = new Map();
  for (let i = 0; i < candidates.length; i++) {
    const child = candidates[(Math.floor(w.minute / DAY) + i) % candidates.length];
    let carrier = r.messengers.find(m => m.id === child.id && m.born === child.born);
    if (!carrier && r.messengers.length < 2) {
      carrier = { id: child.id, born: child.born, name: [child.name, child.surname].filter(Boolean).join(' ') };
      // Wait for an occupied door before asking a child to leave home.
      if (!messengerDestination(child, carrier, state)) continue;
      r.messengers.push(carrier);
      emit('civic', carrier.name + ' set out to collect answers for last night’s moot.',
        [child.id], { civic: 'messenger', mootId: r.id }, child.action.target);
    }
    if (carrier) available.set(child, carrier);
  }
  return available;
}

// Walk a real route to an occupied village door. Recheck who is there upon
// arrival. Do not send children into the woods, up the fell or after travellers.
export function messengerDestination(child, carrier, state) {
  const { world: w, map, actors } = state, r = w.ballotRound;
  if (carrier.target && carrier.waitUntil == null) return carrier.target;
  if (carrier.waitUntil > w.minute && actors.some(a =>
    r.visits[a.id]?.child === child.id && r.visits[a.id].until > w.minute &&
    freeToAnswer(a, state) && here(a, place(map, carrier.target)))) return carrier.target;
  delete carrier.target;
  delete carrier.waitUntil;
  const stops = new Set();
  for (const a of actors) {
    if (r.visits[a.id] || !freeToAnswer(a, state)) continue;
    const site = placeAt(map, [a.position.x, a.position.y]);
    if (site?.stage === 2 && sites.has(site.kind) && !r.messengers.some(m => m.target === site.id)) stops.add(site);
  }
  let best;
  const speed = walkingSpeed({ child: true, age: ageOf(child, w.minute) });
  for (const site of stops) {
    const out = route(map, [child.position.x, child.position.y], site.id), back = route(map, site.at, 'hall');
    if (!out || !back || w.minute + Math.ceil(out.length / speed) + STOP + Math.ceil(back.length / speed) >= r.end) continue;
    if (!best || out.length < best.length) best = { site, length: out.length };
  }
  // Take the answers back. Once at the hall the child can resume their
  // ordinary morning until another voter is available.
  if (!best) return child.action.kind === 'messenger' && !here(child, place(map, 'hall')) ? 'hall' : null;
  carrier.target = best.site.id;
  return carrier.target;
}

// Mark only a face-to-face handoff. A visit is neither attendance nor an
// abstention. A live reply may arrive several ticks after this offer.
export function visitVoters(state, receive) {
  const { world: w, actors, map } = state, r = w.ballotRound;
  if (!insideHours(r, w.minute) || !roundsOn(w)) return;
  for (const carrier of r.messengers) {
    if (!carrier.target || carrier.waitUntil != null) continue;
    const site = place(map, carrier.target), child = messengerAt(w, carrier, site);
    if (!child) continue;
    carrier.waitUntil = Math.min(w.minute + STOP, r.end);
    for (const a of actors) {
      if (r.visits[a.id] || !here(a, site) || !freeToAnswer(a, state)) continue;
      const visit = r.visits[a.id] = { child: child.id, site: site.id, since: w.minute, until: carrier.waitUntil };
      receive(a, carrier, visit);
    }
  }
}

function messengerAt(world, carrier, site) {
  if (world.school?.lesson?.lastMinute === world.minute) return;
  for (const c of Object.values(world.cottages)) {
    const child = c.children?.find(b => b.id === carrier.id && b.born === carrier.born);
    if (child && freeToCarry(child, c, world.minute) && child.action.kind === 'messenger' &&
        child.action.phase === 'working' && child.action.target === site?.id && here(child, site)) return child;
  }
}

export function collectionVisit(actor, state) {
  const { world: w } = state, r = w.ballotRound;
  const visit = r?.visits[actor.id];
  if (!visit || w.minute < visit.since || w.minute >= visit.until || !insideHours(r, w.minute) ||
      !roundsOn(w) || !freeToAnswer(actor, state)) return;
  const carrier = r.messengers.find(m => m.id === visit.child && m.target === visit.site);
  const site = place(state.map, visit.site);
  if (carrier && here(actor, site) && messengerAt(w, carrier, site) && weatherSafe(weatherAt(w.minute, state.map.seed))) return visit;
}
