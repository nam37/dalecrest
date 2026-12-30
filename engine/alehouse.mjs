// A vote can authorize three weekly evenings. The resident who proposes the trial
// volunteers to keep it, and still chooses whether to do each shift.
import { dateOf } from './calendar.mjs';
import { place, route, walkingSegment } from './roads.mjs';
import { foodDays, mouths } from './stores.mjs';
import { aleCommodity, brewAle } from './commodities.mjs';

const DAY = 1440, WEEK = 7 * DAY;
const EARLIEST = 18 * 60, OPEN_FOR = 120;
const RECONSIDER_AFTER_VISIT = 90;
export const ALEHOUSE_MOTION = 'alehouseEvenings';
export const ALEHOUSE_EVENINGS = 3;
export const MIN_ALEHOUSE_FOOD_DAYS = 2;
export const alehouseJobs = {
  brewAle,
  hostAlehouse: { label: 'Hosting an evening at the alehouse', duration: 60, makes: {}, indoors: true },
};

// Old saves retain the three results with nextAt set to null. Give the village
// a week off, then let a new visit lead to a new proposal and vote.
export function trialReviewAt(trial) {
  if (!trial || trial.nextAt != null || trial.current || trial.evenings?.length !== ALEHOUSE_EVENINGS) return null;
  const end = trial.evenings.at(-1).endedAt;
  return Number.isFinite(end) ? end + WEEK : null;
}

function canPropose(trial, minute) {
  if (!trial) return true;
  const review = trialReviewAt(trial);
  return review != null && minute >= review;
}

export function alehouseProposal(actor, { world, map }) {
  const visit = actor.lastAlehouseVisit, trial = world.alehouseTrial;
  // Raise a renewal while a new visit is fresh, instead of putting the
  // question to every recent guest throughout the next seven days.
  if (!canPropose(trial, world.minute) || !visit || visit.minute > world.minute ||
      world.minute - visit.minute > (trial ? RECONSIDER_AFTER_VISIT : WEEK) ||
      (trial && visit.minute <= trial.evenings.at(-1).endedAt) ||
      !actor.traits.includes('gregarious') || !finishedAlehouse(map, visit.site)) return null;
  return visit.site;
}

function finishedAlehouse(map, id) {
  const site = place(map, id);
  return site?.kind === 'alehouse' && site.stage === 2 ? site : null;
}

export function viableAlehouseMotion(proposal, { world, map, actors }) {
  return proposal.key === ALEHOUSE_MOTION && canPropose(world.alehouseTrial, proposal.since) &&
    finishedAlehouse(map, proposal.site) && actors.some(actor => actor.id === proposal.by);
}

export function enactAlehouseTrial(proposal, { world, actors }, mootId) {
  const keeper = actors.find(actor => actor.id === proposal.by);
  // Leave time to brew and a full day for the batch to be ready, even after a Friday vote.
  let nextAt = (Math.floor(world.minute / DAY) + 2) * DAY + EARLIEST;
  while (dateOf(nextAt).weekday !== 'Saturday') nextAt += DAY;
  const last = world.alehouseTrial;
  world.alehouseTrial = { site: proposal.site, keeper: keeper.id, keeperName: keeper.name,
    mootId, nextAt, evenings: [], ...(last && { previous: { mootId: last.mootId, keeperName: last.keeperName, evenings: last.evenings } }) };
}

function brewingWindow(trial, minute) {
  return minute >= trial.nextAt - 3 * DAY && minute <= trial.nextAt - DAY;
}

function surplus(state) {
  const { world } = state, takes = alehouseJobs.brewAle.takes;
  if (Object.entries(takes).some(([item, amount]) => !(world.supplies[item] >= amount))) return false;
  const supplies = { ...world.supplies, grain: world.supplies.grain - takes.grain };
  return foodDays({ supplies, foodRecovery: world.foodRecovery }, mouths(state)) >= MIN_ALEHOUSE_FOOD_DAYS;
}

function canReachIn(actor, map, site, minutes) {
  if (minutes < 1) return false;
  const path = route(map, [actor.position.x, actor.position.y], site);
  return path && walkingSegment(actor, path.pts, minutes).passed === path.pts.length;
}

export function alehouseWorkChoices(actor, state, offer, weary) {
  const { world, map } = state, trial = world.alehouseTrial, minute = world.minute;
  if (trial?.keeper !== actor.id || trial.nextAt == null || !finishedAlehouse(map, trial.site)) return;
  const { nextAt, site, batch, current } = trial;
  if (!batch && brewingWindow(trial, minute) && surplus(state) &&
      canReachIn(actor, map, site, nextAt - DAY - minute - alehouseJobs.brewAle.duration + 1)) {
    offer('brewAle', site, 72 - weary, 'I volunteered to brew for the trial. There are enough supplies for one small batch.');
  }
  if (!current && batch?.readyAt <= minute && minute >= nextAt &&
      canReachIn(actor, map, site, nextAt + OPEN_FOR - minute)) {
    offer('hostAlehouse', site, 80 - weary, 'The ale is ready and I volunteered to host tonight.');
  }
}

export function brewObstacle(actor, state) {
  const trial = state.world.alehouseTrial;
  if (trial?.keeper !== actor.id || trial.site !== actor.action.target || trial.nextAt == null ||
      trial.batch || !brewingWindow(trial, state.world.minute)) return 'the batch was no longer needed for the trial';
  return surplus(state) ? null : 'the batch would leave the village short of supplies';
}

export function finishBrew(world) {
  world.alehouseTrial.batch = { readyAt: world.minute + aleCommodity.readyAfter };
  return 'brewed one small batch of ale for the trial';
}

export function beginHostedEvening(actor, { world, map }, emit) {
  const trial = world.alehouseTrial, minute = world.minute, site = finishedAlehouse(map, actor.action.target);
  if (!site || trial?.site !== site.id || trial.keeper !== actor.id || trial.nextAt == null) return false;
  if (actor.action.hostedAt != null) return trial.current?.openedAt === actor.action.hostedAt;
  if (trial.current || !(trial.batch?.readyAt <= minute) || minute < trial.nextAt || minute > trial.nextAt + OPEN_FOR) return false;
  trial.current = { openedAt: minute, attendees: [], cups: 0 };
  actor.action.hostedAt = minute;
  emit('civic', actor.name + ' opened ' + site.name + ' for the trial evening.', [actor.id],
    { alehouse: 'opened', mootId: trial.mootId }, site.id);
  return true;
}

export function hostedEveningFor(actor, { world, map }) {
  const trial = world.alehouseTrial;
  if (!trial?.current || trial.keeper === actor.id) return null;
  const left = trial.current.openedAt + alehouseJobs.hostAlehouse.duration - world.minute;
  if (!canReachIn(actor, map, trial.site, left - 4)) return null;
  const site = finishedAlehouse(map, trial.site);
  return site && { site, duration: Math.min(30, left), openedAt: trial.current.openedAt };
}

export function tickAlehouse({ world, actors, map }, emit) {
  const trial = world.alehouseTrial;
  if (trial?.nextAt == null) return;
  const site = place(map, trial.site), title = site?.name || 'the alehouse', minute = world.minute;
  const keeper = actors.find(actor => actor.id === trial.keeper);
  const evening = trial.current;
  let result;
  if (evening) {
    for (const guest of actors) {
      const action = guest.action;
      if (guest.id === trial.keeper || action.kind !== 'leisure' || action.phase !== 'working' ||
          action.target !== trial.site || evening.attendees.includes(guest.id)) continue;
      evening.attendees.push(guest.id);
      if (evening.cups < aleCommodity.batchCups) evening.cups++;
    }
    if (keeper?.action.hostedAt === evening.openedAt && keeper.action.remaining > 0 &&
        minute < evening.openedAt + alehouseJobs.hostAlehouse.duration) return;
    result = { ...evening, status: 'held' };
  } else {
    if (minute <= trial.nextAt + OPEN_FOR) return;
    const reason = !keeper ? 'the keeper had left Dalecrest'
      : !trial.batch ? 'there was no batch ready' : 'the keeper did not open the alehouse';
    result = { status: 'missed', reason };
  }
  trial.evenings.push({ at: trial.nextAt, endedAt: minute, ...result });
  delete trial.current;
  delete trial.batch;
  trial.nextAt = trial.evenings.length < ALEHOUSE_EVENINGS ? trial.nextAt + WEEK : null;
  const summary = evening ? evening.attendees.length + ' ' + (evening.attendees.length === 1 ? 'guest came' : 'guests came') +
    ' to the trial evening at ' + title + '.' : title + ' did not open for the trial evening because ' + result.reason + '.';
  emit('civic', summary, evening?.attendees ?? [], { ...result, alehouse: result.status, mootId: trial.mootId }, trial.site);
  if (trial.nextAt == null) {
    const held = trial.evenings.filter(item => item.status === 'held').length;
    emit('civic', title + ' finished its trial with ' + held + ' of ' + ALEHOUSE_EVENINGS + ' evenings held.', [],
      { alehouse: 'finished', held, mootId: trial.mootId }, trial.site);
  }
}
