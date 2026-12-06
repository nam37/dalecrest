import { place, route, walkingSpeed } from './roads.mjs';
import { daylight } from './seasons.mjs';
import { requestIsOpen } from './request-review.mjs';
import { tradeOpen } from './workday.mjs';
import { basketBenefit, basketryJobs } from './commodities.mjs';

const DAY = 1440;
export const basketJob = 'weaveBasket';
export const cutWillow = 'cutWillow';
export const WILLOW_STAND = basketryJobs[cutWillow].site;
export const basketJobs = basketryJobs;

// Oswin keeps his woodward's trade. Basketmaking fits around it.
export function basketmakerOf({ actors, map }) {
  if (!place(map, WILLOW_STAND)) return null;
  const maker = actors.find(actor => actor.id === 'oswin');
  const home = place(map, maker?.home);
  return home?.kind === 'cottage' && home.stage === 2 ? maker : null;
}

export const openBasketOrders = world => Object.values(world.helpRequests || {}).filter(order =>
  order.job === basketJob && order.due >= world.minute && requestIsOpen(order));

export function householdNeedsBasket(actor, { world, map, actors }) {
  const cottage = world.cottages?.[actor.home];
  if (!cottage || place(map, actor.home)?.stage !== 2 || (cottage.basket?.uses ?? 0) > 0) return false;
  return Boolean(cottage.basket) || actors.some(resident => resident.home === actor.home &&
    world.minute - (resident.wildHarvests?.[0] ?? -Infinity) <= 14 * DAY);
}

export function basketRequest(actor, state) {
  const { world } = state;
  const maker = basketmakerOf(state), cottage = world.cottages?.[actor.home];
  if (!maker || maker === actor || !householdNeedsBasket(actor, state) ||
      world.minute - (cottage.lastBasketRequestAt ?? -Infinity) < 3 * DAY || openBasketOrders(world).length) return;
  return { maker, terms: cottage.basket ? 'mend the split foraging basket' : 'weave a foraging basket' };
}

export function basketCustomer(state, maker, order) {
  if (order?.job !== basketJob || order.helperId !== maker.id || order.due < state.world.minute || basketmakerOf(state) !== maker) return;
  const customer = state.actors.find(actor => actor.id === order.askerId);
  const cottage = state.world.cottages?.[order.site];
  if (customer?.home === order.site && cottage && !(cottage.basket?.uses > 0)) return customer;
}

export function basketChoices(actor, state, offer, sky, weary) {
  const { world, map } = state, { minute } = world;
  if (!tradeOpen('cut', minute) || actor !== basketmakerOf(state)) return;
  const order = Object.values(world.helpRequests || {}).find(order => order.status === 'accepted' && basketCustomer(state, actor, order));
  if (!order) return;
  const extra = { commitmentId: order.id };
  const reason = 'I promised ' + order.asker + ' to ' + order.terms + '.';
  const from = [actor.position.x, actor.position.y];
  const travel = target => {
    const path = route(map, from, target);
    if (!path) return Infinity;
    return path.pts.reduce((distance, point, i) => {
      const previous = i ? path.pts[i - 1] : from;
      return distance + Math.hypot(point[0] - previous[0], point[1] - previous[1]);
    }, 0) / walkingSpeed(actor);
  };
  if (world.supplies.willow >= basketJobs[basketJob].takes.willow) {
    if (minute + travel(actor.home) + basketJobs[basketJob].duration > order.due) return;
    const label = (world.cottages[order.site].basket ? 'Mending ' : 'Weaving ') + order.asker + '’s basket';
    offer(basketJob, actor.home, 75 - weary, reason, { ...extra, label });
    return;
  }
  const { sunrise, sunset } = daylight(minute), time = minute % DAY;
  if (sky.rain > 0.7 || sky.snow > 0.55 || time < sunrise) return;
  const cutAt = travel(WILLOW_STAND) + basketJobs[cutWillow].duration;
  if (time + cutAt + 25 > sunset || minute + cutAt > order.due) return;
  offer(cutWillow, WILLOW_STAND, 72 - weary, reason + ' I need willow rods first.',
    { ...extra, label: 'Cutting willow rods for ' + order.asker + '’s basket' });
}

export function basketWorkObstacle(actor, state) {
  const { job, target, commitmentId } = actor.action;
  const order = state.world.helpRequests?.[commitmentId];
  if (order?.status !== 'accepted' || !basketCustomer(state, actor, order)) return 'the basket order was no longer open';
  if (job === basketJob && actor.home !== target) return 'the basketmaker no longer worked at that cottage';
  if (job === cutWillow && (target !== WILLOW_STAND || !place(state.map, target))) return 'there were no willow rods to cut there';
}

export function finishBasket(actor, world) {
  const order = world.helpRequests[actor.action.commitmentId];
  const cottage = world.cottages[order.site], mending = Boolean(cottage.basket);
  cottage.basket = { uses: basketBenefit.uses };
  return (mending ? 'mended ' : 'wove ') + order.asker + '’s foraging basket';
}
