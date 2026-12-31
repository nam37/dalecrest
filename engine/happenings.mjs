// Happenings: the part of village life that is not upkeep. Residents carry feelings that events cause,
// some pairs get on better than others, and things come up that someone has to deal with: a quarrel to
// mend, a wager to settle, a ewe in the kitchen garden. This file holds what those share. The content
// lives in encounters.mjs, incidents.mjs and pastimes.mjs.
//
// The engine decides what happened and what it cost. A resident's own choices (whether to make peace,
// whether to go after the ewe) are offered on the same menu as work and rest, so a model or the local
// rules make them. Everything here is switched by world.happenings and draws on its own seed, so a
// village with the switch off replays exactly as before.
import { warm, rely, warmthOf } from './bonds.mjs';
import { remember } from './memory.mjs';
import { place, route, walkingSpeed } from './roads.mjs';
import { restoreLandmarks } from './landmarks.mjs';
import { together } from './visits.mjs';
export { together };

const DAY = 1440;
const clamp = (n, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, n));
export const on = world => Boolean(world?.happenings);

// The bounded pilot gets one window, measured by the village clock. Restarts reuse that window.
export function configureHappenings(world, mode, interests = false) {
  const wasOn = on(world), previousEnd = world.happeningsUntil, previousInterests = world.interests;
  if (mode === 'pilot') {
    world.happeningsPilot ??= { start: world.minute, end: world.minute + 7 * DAY };
    world.happeningsUntil = world.happeningsPilot.end;
  } else delete world.happeningsUntil;
  const active = mode === '1' || (mode === 'pilot' && world.minute < world.happeningsUntil);
  if (active) world.happenings = true;
  else delete world.happenings;
  if (active && interests) world.interests = true;
  else delete world.interests;
  return { changed: wasOn !== active || previousEnd !== world.happeningsUntil || previousInterests !== world.interests, stopped: wasOn && !active };
}

export function clearHappenings(world, actors) {
  restoreLandmarks(world);
  delete world.happenings;
  delete world.interests;
  delete world.festival;
  if (world.haps?.next != null) world.nextHappeningId = world.haps.next;
  delete world.haps;
  for (const actor of actors) {
    delete actor.needs.tedium;
    delete actor.lastMatterAt;
    delete actor.moods;
    if (['matter', 'pastime', 'skill', 'skillWork', 'festival'].includes(actor.action.kind)) actor.action.remaining = 0;
  }
}

// ---------------------------------------------------------------- state and dice

export function book(world) {
  return world.haps ??= { seed: (Math.imul((world.seed ^ 0x9e3779b9) >>> 0, 2654435761) >>> 0) || 7, next: world.nextHappeningId ?? 1, matters: {}, talk: [], tallies: {}, today: [] };
}
export function roll(world) {
  const h = book(world);
  h.seed = (Math.imul(h.seed, 1664525) + 1013904223) >>> 0;
  return h.seed / 4294967296;
}
export const chance = (world, p) => roll(world) < p;
export const pick = (world, list) => list[Math.floor(roll(world) * list.length)];
// rows: [[weight, value], ...]. Returns undefined when nothing has weight.
export function draw(world, rows) {
  const live = rows.filter(([w]) => w > 0);
  let r = roll(world) * live.reduce((s, [w]) => s + w, 0);
  return (live.find(([w]) => (r -= w) <= 0) ?? live.at(-1))?.[1];
}
export const first = actor => actor.name.split(' ')[0];
export const byId = (state, id) => state.actors.find(a => a.id === id);
// Where someone can be found just now. Nowhere while they are on the road or resting.
export const whereabouts = (state, other) => other.action.phase === 'travelling' || other.action.kind === 'rest' ? null : place(state.map, other.action.target);
export const has = (actor, trait) => actor.traits?.includes(trait);
const hash = text => { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return h >>> 0; };
// A fixed number from 0 to 1 for a resident and a salt: the same answer every time it is asked.
export const quirk = (actor, salt) => hash(actor.id + ':' + salt) / 4294967296;

// ---------------------------------------------------------------- how two people get on

// Some pairs simply suit each other and some do not. From -1 to 1, fixed for the pair.
export function affinity(state, a, b) {
  const [x, y] = [a.id, b.id].sort();
  const raw = hash(state.map.seed + ':' + x + ':' + y) / 2147483648 - 1;
  return a.spouse === b.id ? raw * 0.5 + 0.45 : raw;
}
// Where the warmth of plain company settles for a pair. Beyond it, warmth has to be earned.
export const ease = (state, a, b) => 58 + 36 * affinity(state, a, b);

// Changes what each feels for the other. Pleasant company counts for less as a pair nears its ease;
// what is earned (a peace made, a favour done) counts in full. text, when given, is kept as evidence.
export function bond(state, a, b, delta, { earned = false, text, back = delta, backText = text } = {}) {
  const minute = state.world.minute;
  for (const [x, y, d, t] of [[a, b, delta, text], [b, a, back, backText]]) {
    if (!d) continue;
    const room = d > 0 && !earned ? clamp((ease(state, x, y) - warmthOf(x, y.id)) / 25, 0.08, 1) : 1;
    warm(x, y.id, d * room, minute, t);
  }
}
export function trust(state, a, b, delta, text) { rely(a, b.id, delta, state.world.minute, text); }

// At dawn, warmth that plain company carried past a pair's ease slips back towards it.
export function settleBonds(state) {
  for (const a of state.actors) for (const [id, value] of Object.entries(a.relationships || {})) {
    const b = byId(state, id);
    if (!b) continue;
    const rest = ease(state, a, b);
    if (value > rest + 1) a.relationships[id] = Math.round((value - Math.max(0.4, (value - rest) * 0.05)) * 100) / 100;
  }
}

// ---------------------------------------------------------------- feelings

const GOOD = new Set(['cheerful', 'proud', 'grateful', 'content', 'hopeful']);
const WORDS = { cheerful: 'in good spirits', proud: 'proud', grateful: 'grateful', content: 'content', hopeful: 'hopeful', sore: 'sore',
  ashamed: 'ashamed', worried: 'worried', low: 'low in spirits', shaken: 'shaken', envious: 'envious', restless: 'restless' };
// A feeling lasts some hours and is always about something that happened. cause is a short clause.
export function feel(actor, kind, minute, hours, cause, about) {
  actor.moods = (actor.moods || []).filter(m => m.until > minute && !(m.kind === kind && m.about === about?.id));
  actor.moods.push({ kind, since: minute, until: minute + Math.round(hours * 60), cause, ...(about && { about: about.id, whom: about.name }) });
  if (actor.moods.length > 4) actor.moods.shift();
}
// A feeling's cause is kept as the resident would say it. This turns it to how the village would.
export const third = (cause, actor) => { const f = actor.sex === 'f', m = actor.sex === 'm';
  return cause.replace(/\bI\b/g, f ? 'she' : m ? 'he' : 'they').replace(/\bmy\b/g, f ? 'her' : m ? 'his' : 'their').replace(/\bme\b/g, f ? 'her' : m ? 'him' : 'them').replace(/\bmine\b/g, f ? 'hers' : m ? 'his' : 'theirs'); };
export const moodsOf = (actor, minute) => (actor.moods || []).filter(m => m.until > minute);
export const feels = (actor, kind, minute, about) => moodsOf(actor, minute).find(m => m.kind === kind && (about === undefined || m.about === about.id));
export const unfeel = (actor, kind, about) => { actor.moods = (actor.moods || []).filter(m => !(m.kind === kind && (about === undefined || m.about === about.id))); };
// From about -2 to 2: how a resident's day is going.
export const spirits = (actor, minute) => moodsOf(actor, minute).reduce((s, m) => s + (GOOD.has(m.kind) ? 1 : -1), 0);
export const troubled = (actor, minute) => moodsOf(actor, minute).find(m => !GOOD.has(m.kind));

// ---------------------------------------------------------------- tedium

// The one need that is not about staying alive. It builds with work and with days that are all alike,
// and eases with a pastime, an outing, a show or good company. Before it existed nothing a resident
// could do for its own sake answered any pressure, so nothing of the kind was ever chosen.
export function tickTedium(actor, minute) {
  const n = actor.needs, action = actor.action;
  n.tedium ??= Math.round(15 + 35 * quirk(actor, 'tedium'));
  const asleep = action.kind === 'rest' && action.phase === 'working';
  n.tedium = clamp(n.tedium + (asleep ? 0 : action.kind === 'work' && action.phase === 'working' ? 0.05 : 0.018));
  // Past a point it tells on the temper.
  if (n.tedium >= 75 && minute % 240 === 0 && !feels(actor, 'restless', minute)) feel(actor, 'restless', minute, 16, 'one day too much like the last');
}
export function relieve(actor, amount) {
  if (actor.needs.tedium == null) return;
  actor.needs.tedium = clamp(actor.needs.tedium - amount);
  if (actor.needs.tedium < 60) unfeel(actor, 'restless');
}

// ---------------------------------------------------------------- things kept, things said

export function keep(actor, name, minute, note, from) {
  const keepsake = { name, since: minute, ...(note && { note }), ...(from && { from }) };
  actor.keepsakes ??= [];
  actor.keepsakes.push(keepsake);
  if (actor.keepsakes.length > 8) {
    const p = actor.agency?.craft;
    const held = p && ['active', 'paused'].includes(p.status) ? p.object : null;
    actor.keepsakes.splice(held && actor.keepsakes[0].id === held ? 1 : 0, 1);
  }
  return keepsake;
}

// The offer and the physical item share a stable identity across saves and changes of owner.
export function prepareGift(state, owner, item, note, { pastime, nudge = true } = {}) {
  const gift = openMatter(state, 'gift', { owner, hours: 120, data: { item, ...(pastime && { pastime }) }, nudge });
  gift.data.keepsakeId = 'gift:' + gift.id;
  keep(owner, item, gift.since, note).id = gift.data.keepsakeId;
  return gift;
}

// Something worth telling. how completes "X told Y how ...". heard lists who already knows.
export function talk(world, how, who, weight = 1, extra = {}) {
  const h = book(world);
  h.talk.push({ id: h.next++, minute: world.minute, how, who, weight, heard: [...who], ...extra });
  if (h.talk.length > 14) h.talk.shift();
}
// What this teller could tell this listener: word gets round within a couple of hours, nobody tells
// news until they have witnessed or heard it, and nobody is told twice.
export const fresh = (world, teller, listener) => book(world).talk.filter(t => world.minute - t.minute < 3 * DAY && world.minute - t.minute >= 120
  && t.heard.includes(teller.id) && !t.heard.includes(listener.id));

// One of several ways of putting a thing, taking each in turn so the same words do not come round twice
// running.
export function vary(world, key, list) {
  const turn = book(world).turn ??= {};
  turn[key] = ((turn[key] ?? Math.floor(roll(world) * list.length)) + 1) % list.length;
  return list[turn[key]];
}

export function tally(world, key, id, n = 1) {
  const t = book(world).tallies[key] ??= {};
  t[id] = (t[id] || 0) + n;
  return t;
}

// ---------------------------------------------------------------- telling it

// Records one thing that happened: in the chronicle, and in the memory of everyone it happened to.
// notable is its salience (3 or more is public). thread ties entries of one story together.
export function told(state, emit, { text, ids = [], kind, tone = 'plain', notable = 2, thread, site, importance, type = 'social', also = [], details = {}, cap, most = 2 }) {
  const minute = state.world.minute;
  // cap names a kind of small moment: the third of a kind in one day is not news.
  if (cap && notable >= 3) {
    const h = book(state.world), day = Math.floor(minute / DAY);
    if (h.shownDay !== day) { h.shownDay = day; h.shown = {}; }
    h.shown[cap] = (h.shown[cap] || 0) + 1;
    if (h.shown[cap] > most) notable = 2;
  }
  const recipients = [...new Set(also)].filter(id => !ids.includes(id));
  emit(type, text, ids, { happening: kind, tone, notable, ...(thread != null && { thread }),
    ...(recipients.length && { memoryRecipients: recipients }), ...details }, site);
  // What has been told of a thread so far, so that whoever speaks of its next turn knows how it began.
  const before = thread != null && notable >= 3 ? (book(state.world).threads ??= {})[thread] ??= [] : null;
  if (type === 'social' && notable >= 5 && kind !== 'secret') queueRemark(state, { ids, text, kind, thread, site, before: before?.slice(-2) });
  if (before) {
    before.push(text);
    const threads = book(state.world).threads, keys = Object.keys(threads);
    if (keys.length > 40) delete threads[keys[0]];
  }
  for (const id of new Set([...ids, ...also])) {
    const actor = byId(state, id);
    if (actor) remember(actor, minute, text, ids, 'social', { importance: importance ?? Math.min(9, notable + 1), happening: kind,
      ...(thread != null && { thread }), ...(details.learnedBy === id && { source: 'told', toldBy: details.toldBy, storyId: details.storyId }) });
  }
}

// The most notable things that happen to a resident are put aside for the voice model, which may give
// them a line to say about it (see remarks.mjs). No more than one from a resident in three hours and
// twelve in a day. The village keeps the list short when nothing is there to collect it.
export function queueRemark(state, { ids, text, kind, thread, site, before }) {
  const { world } = state, h = book(world), minute = world.minute, day = Math.floor(minute / DAY);
  if (h.saidDay !== day) { h.saidDay = day; h.saidToday = 0; }
  h.spoke ??= {};
  const speaker = ids.map(id => byId(state, id)).find(a => a && minute - (h.spoke[a.id] ?? -Infinity) >= 180);
  if (!speaker || h.saidToday >= 12) return;
  h.saidToday++;
  h.spoke[speaker.id] = minute;
  (h.say ??= []).push({ id: minute + '-' + h.next++, actorId: speaker.id, lifetime: speaker.arrived ?? 0, minute, text, kind, ...(thread != null && { thread }), ...(site && { site }), ...(before?.length && { before }) });
  if (h.say.length > 12) h.say.shift();
}

// ---------------------------------------------------------------- matters

// A matter is something left open: it has an owner who can act on it, usually someone else it concerns,
// and a time after which it settles itself. Kinds are defined by the content files.
const KINDS = {};
export function defineMatter(kind, spec) { KINDS[kind] = spec; }

// owner and other are residents. Their names are kept so the matter can be described without them.
export function openMatter(state, kind, { owner, other = null, hours = 48, data = {}, nudge = true, stage = 'open' }) {
  const h = book(state.world), minute = state.world.minute;
  const matter = { id: h.next++, kind, owner: owner?.id ?? null, ownerName: owner?.name, other: other?.id ?? null, otherName: other?.name,
    since: minute, due: minute + Math.round(hours * 60), stage, data };
  h.matters[matter.id] = matter;
  if (nudge) for (const a of [owner, other]) if (a) a.lastMatterAt = minute;
  return matter;
}
// One resident has done another a real kindness. The one helped may return it (see storylines.mjs).
export function owe(state, debtor, creditor, forWhat) {
  if (!debtor || !creditor || debtor === creditor || matterBetween(state.world, debtor, creditor, 'thanks')) return;
  openMatter(state, 'thanks', { owner: debtor, other: creditor, hours: 60, data: { forWhat }, nudge: false });
}
export function closeMatter(world, matter) { delete book(world).matters[matter.id]; }
export const mattersOf = (world, actor, kind) => Object.values(book(world).matters)
  .filter(m => (m.owner === actor.id || m.other === actor.id || m.data.open?.includes(actor.id)) && (!kind || m.kind === kind));
export const matterBetween = (world, a, b, kind) => Object.values(book(world).matters)
  .find(m => m.kind === kind && ((m.owner === a.id && m.other === b.id) || (m.owner === b.id && m.other === a.id)));
// Calls a fresh choice for these residents the next time one of their activities ends.
export function nudge(state, ids) { for (const id of ids) { const a = byId(state, id); if (a) a.lastMatterAt = state.world.minute; } }

// Whether the one an errand is for will still be where they are when the caller gets there. Someone
// about to move on is not set out after: the errand comes up again once they have settled somewhere.
const SLACK = 3;
function willKeep(actor, peer, choice, map) {
  if (peer.action.phase !== 'working') return false;
  const from = [actor.position.x, actor.position.y], path = choice.onSpot ? null : route(map, from, choice.target);
  if (!choice.onSpot && !path) return false;
  let distance = 0, last = from;
  for (const point of path?.pts || []) { distance += Math.hypot(point[0] - last[0], point[1] - last[1]); last = point; }
  return peer.action.remaining >= Math.ceil(distance / walkingSpeed(actor)) + SLACK;
}

// What a resident can do about the matters that concern them. add(id, action, score, reason) receives
// each: the score and reason are for villages run on local rules.
export function matterChoices(actor, state, add) {
  const { world, map } = state, t = world.minute % DAY;
  // Nobody goes calling in the small hours.
  if (t >= 1275 || t < 345) return;
  for (const matter of Object.values(book(world).matters)) {
    const spec = KINDS[matter.kind];
    for (const choice of spec?.choices?.(actor, matter, state) || []) {
      if (!choice.onSpot && !place(map, choice.target)) continue;
      const { key, score = 50, reason = '', minutes = 20, ...action } = choice;
      if (choice.peerId && matter.kind !== 'tryst' && matter.kind !== 'forfeit') {
        const peer = byId(state, choice.peerId);
        if (!peer || peer.action.target !== choice.target) continue;
        // Both choosers rebuild this menu when starting the action. A person already here is met immediately.
        if (together(actor, peer, choice.abed)) action.met = world.minute;
        else if (!willKeep(actor, peer, choice, map)) continue;
      }
      add('matter:' + matter.id + ':' + key, { kind: 'matter', matterId: matter.id, response: key, remaining: minutes, ...action }, score, reason);
    }
  }
}

// The resident has done what they chose. The matter's kind says what came of it.
export function finishMatter(actor, state, emit) {
  const { world } = state;
  const matter = on(world) && world.haps?.matters[actor.action.matterId];
  if (!matter) return;   // someone else settled it first
  const peerId = actor.action.peerId;
  if (peerId && matter.kind !== 'tryst' && matter.kind !== 'forfeit') {
    const peer = byId(state, peerId);
    if (!peer || !(actor.action.met != null || together(actor, peer, actor.action.abed))) {
      if (peer) told(state, emit, { text: actor.name + ' called for ' + peer.name + ' but did not meet them.',
        ids: [actor.id], kind: 'missedMeeting', thread: matter.id, notable: 1 });
      return;
    }
  }
  KINDS[matter.kind]?.finish?.(actor, matter, actor.action, state, emit);
}

export function noteErrandMeeting(actor, state) {
  const action = actor.action;
  if (action.kind !== 'matter' || !action.peerId || action.met != null || action.phase !== 'working') return;
  const peer = byId(state, action.peerId);
  if (peer && together(actor, peer, action.abed)) action.met = state.world.minute;
}

// Called each minute: matters whose time has run out settle themselves, and kinds with a clock tick.
export function tickMatters(state, emit) {
  const { world } = state, minute = world.minute;
  // Someone who has come to see another has met them once the two stand together, whether that is
  // on arrival or a little after. What they came to do still takes its time.
  for (const actor of state.actors) noteErrandMeeting(actor, state);
  for (const matter of Object.values(book(world).matters)) {
    const spec = KINDS[matter.kind];
    spec?.tick?.(matter, state, emit);
    if (book(world).matters[matter.id] && minute >= matter.due) {
      spec?.lapse?.(matter, state, emit);
      if (book(world).matters[matter.id] && minute >= matter.due) closeMatter(world, matter);
    }
  }
}

// When someone leaves the village, what concerned them is dropped.
export function forgetResident(world, id) {
  if (!world.haps) return;
  for (const m of Object.values(world.haps.matters)) if (m.owner === id || m.other === id) delete world.haps.matters[m.id];
}

// ---------------------------------------------------------------- what the action model is told

const ago = (minute, now) => { const d = now - minute; return d < 90 ? 'just now' : d < DAY ? Math.round(d / 60) + ' hours ago' : Math.round(d / DAY) + ' days ago'; };
export function happeningsContext(actor, world, audit) {
  if (!on(world)) return {};
  const minute = world.minute, out = {};
  const moods = moodsOf(actor, minute).map(m => WORDS[m.kind] + (m.whom ? ' towards ' + m.whom : '') + ': ' + m.cause + ' (' + ago(m.since, minute) + ')');
  if (moods.length) out.feelings = moods;
  const open = mattersOf(world, actor).map(m => ({ id: m.id, text: KINDS[m.kind]?.says?.(actor, m, world) })).filter(m => m.text);
  if (open.length) {
    out.openMatters = open.map(m => m.text);
    if (world.happeningsPilot && audit) audit.happeningMatterIds = open.map(m => m.id);
  }
  if (actor.keepsakes?.length) out.keepsakes = actor.keepsakes.slice(-2).map(k => k.name);
  if (actor.pursuit) out.pursuit = actor.pursuit.says;
  return out;
}
