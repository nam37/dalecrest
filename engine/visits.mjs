// A quick word at a workplace is a separate kind of casual visit from settling in for company.
const WORKPLACES = new Set(['field', 'mill', 'oven', 'wood', 'well', 'storehouse', 'fishing', 'garden',
  'orchard', 'pasture', 'barn', 'granary']);
const DAY = 1440;
const REVISIT_AFTER = 60;
export const DROP_IN_MINUTES = 12;

const duringWorkHours = minute => minute % DAY >= 7 * 60 && minute % DAY < 17 * 60;

export function isWorkplaceVisit(site, other, minute) {
  if (!duringWorkHours(minute)) return false;
  return WORKPLACES.has(site.kind) || other.action.job === 'build' ||
    (site.kind === 'hall' && ['work', 'report', 'teach', 'inspect'].includes(other.action.kind));
}

export function personAtVisitSite(other, site) {
  return Boolean(other && site && other.action.target === site.id && !['rest', 'arrive'].includes(other.action.kind) &&
    Math.hypot(other.position.x - site.at[0], other.position.y - site.at[1]) <= 3);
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
