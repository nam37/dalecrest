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

// One voluntary, relevant memory can displace an old request, never a
// current obligation, a missed appointment, or a consequential life event.
const utf8 = new TextEncoder();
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
