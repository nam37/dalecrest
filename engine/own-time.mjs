// Measure choices independently of the pilot switch, so a village can
// establish a baseline before enabling it. A by-product (such as fish)
// never changes the recorded reason for leaving home.
import { breakfastStillShort } from './households.mjs';
import { HUNGRY_AT_DAWN } from './nutrition.mjs';
import { isNight, PILOT } from './standing.mjs';

const interests = new Set(['pastime', 'skill', 'skillWork', 'compose']);
export function personalActivity(action) {
  if (action.pursuitKey) return 'follow';
  if (action.walkStory) return 'story';
  if (interests.has(action.kind)) return 'interest';
  if (action.kind === 'social' || action.kind === 'leisure' || action.kind === 'festival') return 'company';
}

export function supplyDecision(action) {
  if (action.kind === 'inspect' || action.kind === 'review') return true;
  return action.kind === 'conversation' && ['ask', 'share', 'retain', 'withdraw', 'release'].includes(action.verb);
}

// A conservative opportunity at a fresh choice. Time after an offer is
// measured separately from time actually spent, with a one-hour cap.
export function ownTimeOffer(actor, world, feasible, menu) {
  const now = world.minute, needs = actor.needs;
  const free = !actor.illness && !isNight(now) && needs.hunger < PILOT.mealAt &&
    Math.max(needs.fatigue, needs.cold ?? 0) < PILOT.urgent &&
    !breakfastStillShort(world.cottages?.[actor.home], now) &&
    !Object.values(actor.helpBook ?? {}).some(r => r.helperId === actor.id && r.status === 'accepted' && r.due >= now);
  const possible = free && [...feasible.values()].some(a => interests.has(a.kind));
  const offered = possible && [...menu.values()].some(a => interests.has(a.kind));
  return { possible, offered };
}

// Dawn alone can miss a whole morning without food. Keep two complete
// weeks and today, with start times only for residents still hungry.
// This observation never issues work, creates a memory or changes a need.
export function recordHunger({ world, actors }) {
  const now = world.minute, day = Math.floor(now / 1440);
  let watch = world.hungerWatch;
  if (watch?.through === now) return;
  if (!watch || watch.through > now) watch = world.hungerWatch = { days: {} };
  if (!watch.days[day]) {
    for (const key of Object.keys(watch.days)) if (Number(key) < day - 14) delete watch.days[key];
    watch.days[day] = { minutes: 0, episodes: 0 };
  }
  const today = watch.days[day], since = {};
  today.minutes++;
  for (const actor of actors) {
    if (!(actor.needs.hunger >= HUNGRY_AT_DAWN)) continue;
    const start = watch.through === now - 1 ? watch.since?.[actor.id] ?? now : now;
    since[actor.id] = start;
    if (now - start + 1 === 120) today.episodes++;
  }
  watch.since = since;
  watch.through = now;
}
