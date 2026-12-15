import { isLodger, householdHead, vacantCottages } from './households.mjs';
import { prepareCottage } from './village-work.mjs';

export const SPARE_COTTAGE = 'cottage:next-household';
export const daysWaiting = (actor, minute) => Math.max(0, Math.floor((minute - (actor.arrived ?? 0)) / 1440));

export function moveLodgersIn(state, owner, site) {
  const { actors, world, map } = state;
  const moved = actors.filter(a => a === owner || (a.id === owner.spouse && isLodger(a, map)));
  for (const a of moved) {
    if (a.trade === 'weave' && a.workplace === a.home) a.workplace = site.id;
    a.home = site.id;
  }
  prepareCottage(world, owner, site);
  world.proposals = (world.proposals || []).filter(p => !moved.some(a => p.key === 'cottage:' + a.id));
  return moved;
}

// Match the dawn move-in order. A vacant home or an unassigned cottage
// already being built can cover one household, never two.
export function uncoveredHouseholds(state) {
  const { actors, world } = state;
  const family = a => Number(!!world.familyArrivals?.some(f => f.lodging && f.parents.includes(a.id)));
  const queue = actors.filter(a => householdHead(a, state) === a)
    .sort((a, b) => family(a) - family(b) || (a.arrived ?? 0) - (b.arrived ?? 0));
  if (!queue.length) return [];
  const works = world.projects.filter(p => p.kind === 'cottage');
  const reserved = new Set();
  for (const p of works) {
    const owner = p.for && queue.find(a => a.id === p.for || a.spouse === p.for);
    if (owner) reserved.add(owner);
  }
  return queue.filter(a => !reserved.has(a)).slice(vacantCottages(state).length + works.length - reserved.size);
}

export function needsSpare(state) {
  return !state.actors.some(a => isLodger(a, state.map)) &&
    !state.world.projects.some(p => p.kind === 'cottage') && !vacantCottages(state).length;
}
