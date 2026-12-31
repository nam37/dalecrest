// Keep the action budget small. The archive is evidence for this resident
// only. A report stays a report, even if the original witness has left.
import { agencyLevel } from './agency-mode.mjs';
import { activePursuit } from './pursuits.mjs';
import { memoryKey } from './memory.mjs';
import { requestIsOpen } from './request-review.mjs';
import { breakfastStillShort } from './households.mjs';

const DAY = 1440;
const human = new Set(['pastime', 'gift', 'knack', 'performance', 'lesson', 'walkStory', 'thanks', 'peace']);
const personal = m => human.has(m.happening) || m.kind === 'fieldnote' || m.kind === 'life';

export const outlookDay = minute => Math.floor((minute - 360) / DAY);
export function hasOutlook(actor, world, menu) {
  if (agencyLevel(world) < 2 || actor.agency?.outlookDay === outlookDay(world.minute)) return false;
  const h = world.minute % DAY;
  return h >= 360 && h < 1260 && !actor.illness && actor.needs.hunger < 50 &&
    !breakfastStillShort(world.cottages?.[actor.home], world.minute) &&
    !Object.values(actor.helpBook ?? {}).some(r => r.helperId === actor.id && r.status === 'accepted' && r.due >= world.minute) &&
    Math.max(actor.needs.fatigue, actor.needs.cold ?? 0) < 65 &&
    [...menu.values()].some(a => a.kind === 'pastime' || a.walkStory);
}

// Small, per-person cache for the offline engine and decisions between DB
// reads. It is never added wholesale to the prompt or the public feed.
export function rememberMoment(actor, minute) {
  if (actor.memories.at(-1)?.minute !== minute) return;
  for (let i = actor.memories.length - 1; i >= 0; i--) {
    const m = actor.memories[i];
    if (m.minute !== minute) break;
    if (!personal(m)) continue;
    const a = actor.agency ??= {};
    if (!a.moments?.some(row => row.id === m.id)) a.moments = [...(a.moments || []).slice(-11), m];
  }
}

const utf8 = new TextEncoder();

// Preserve the original ranked set (especially appointments and urgent
// concerns). The extra places are for a varied selection of the resident's
// own dated experiences. A heard remark is evidence of speech only.
export function connectedMemories(actor, world, chosen, archive=[], { people=[], extra=4, audit }={}) {
  const pursuit = activePursuit(actor, world);
  const ties = new Set([...people, actor.spouse, actor.agency?.craft?.about,
    pursuit?.origin?.witnessId].filter(id => id && id !== actor.id));
  const places = new Set([pursuit?.target, actor.action?.target].filter(Boolean));
  const basis = new Set([...(pursuit?.basis ?? []), ...(actor.agency?.craft?.basis ?? [])]);
  const ids = new Set(chosen.map(m=>String(m.id))), texts = new Set(chosen.map(m=>m.text));
  const candidates = [];
  for (const m of [...actor.memories, ...(actor.agency?.moments ?? []), ...archive]) {
    if (!Number.isSafeInteger(m.id) || !Number.isSafeInteger(m.minute) || m.minute > world.minute ||
        !m.actorIds?.includes(actor.id) || !m.text || m.text.length>240 || ids.has(String(m.id)) ||
        texts.has(m.text) || m.routineCount || m.observation?.unchanged) continue;
    const age = (world.minute-m.minute)/DAY, linked = basis.has(memoryKey(actor,m));
    if (!linked && age>14) continue;
    const familiar = m.actorIds.some(id=>ties.has(id));
    const place = places.has(m.place);
    const kind = m.happening ?? m.kind;
    const meaningful = personal(m) || m.missedMeeting || ['opening','rift','promise','discovery'].includes(kind);
    if (!linked && !meaningful && !(familiar && (m.importance ?? 0)>=6)) continue;
    const score = (linked?9:0) + (familiar?4:0) + (place?2:0) + (meaningful?2:0) +
      (m.importance ?? 0)/5 - age/5;
    candidates.push({m,score,kind});
  }
  const added = [], counts = new Map();
  let room = extra*180;
  for(const {m,kind} of candidates.sort((a,b)=>b.score-a.score || b.m.id-a.m.id)) {
    const size = utf8.encode(m.text).length;
    if (size>room || ids.has(String(m.id)) || texts.has(m.text) || (counts.get(kind)??0)>=2) continue;
    added.push(m);
    ids.add(String(m.id)); texts.add(m.text);
    counts.set(kind,(counts.get(kind)??0)+1);
    room-=size;
    if (added.length>=extra) break;
  }
  if (!added.length) return chosen;
  if (audit) audit.extraMemories = added.map(m=>memoryKey(actor,m));
  return [...chosen,...added].sort((a,b)=>a.minute-b.minute || a.id-b.id);
}

// One voluntary, relevant memory can displace an old request, never a
// current obligation, a missed appointment, or a consequential life event.
export function personalRecall(actor, world, chosen, archive = [], audit) {
  if (agencyLevel(world) < 2 || chosen.length < 2) return chosen;
  const old = chosen.find(m => (m.requestId || m.exchange || m.observation?.flour != null) &&
    !m.missedMeeting && (m.importance ?? 0) < 8 && !requestIsOpen(actor.helpBook?.[m.requestId]) &&
    m.minute < (actor.decidedAt ?? world.minute) && (m.requestId || m.observation?.unchanged ||
      chosen.some(other => other !== m && (other.exchange || other.observation?.flour != null)) ||
      world.minute - m.minute > DAY));
  if (!old) return chosen;
  const current = activePursuit(actor, world);
  const person = current?.origin.witnessId ?? actor.spouse;
  const site = current?.target ?? actor.action?.target;
  const limit = utf8.encode(old.text).length;
  const candidates = [...(actor.agency?.moments ?? []), ...archive, ...actor.memories];
  const eligible = candidates.filter(m => personal(m) && m.id != null && m.minute <= world.minute &&
    m.actorIds?.includes(actor.id) && (world.minute - m.minute <= 14 * DAY || current?.basis.includes(memoryKey(actor, m))) &&
    !chosen.some(existing => existing.id === m.id || existing.text === m.text) &&
    m.text.length <= 240 && utf8.encode(m.text).length <= limit);
  const score = m => (current?.basis.includes(memoryKey(actor, m)) ? 6 : 0) +
    (site && m.place === site ? 4 : 0) + (person && m.actorIds?.includes(person) ? 2 : 0) +
    (m.happening === 'gift' || m.happening === 'knack' ? 2 : 0) + (m.importance ?? 0) / 10 -
    (world.minute - m.minute) / (5 * DAY);
  const best = eligible.sort((a, b) => score(b) - score(a) || b.id - a.id)[0];
  if (!best) return chosen;
  if (audit) audit.recall = { replaced: memoryKey(actor, old), selected: memoryKey(actor, best),
    reason: current?.basis.includes(memoryKey(actor, best)) ? 'pursuit' : site && best.place === site ? 'same place' :
      person && best.actorIds?.includes(person) ? 'familiar person' : 'personal experience' };
  return [...chosen.filter(m => m !== old), best].sort((a, b) => a.minute - b.minute);
}
