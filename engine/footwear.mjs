import { place, touch } from './roads.mjs';
import { requestIsOpen } from './request-review.mjs';

export const SHOE_WEAR = 160;
export const COBBLER_ID = 'thomas';
export const shoeJob = 'repairShoes';
export const cobblerJob = 'cobbleShoes';
export const cobblerPracticeJob = 'sortLeather';
export const COBBLER_PRACTICE_TO_TRAIN = 3;
export const shoePickupJob = 'collectShoes';
export const shoeRepair = { label: 'Mending my shoes', task: 'shoe repair', duration: 36,
  takes: { leather: 1 }, makes: {}, indoors: true };
export const cobblerJobs = {
  [cobblerJob]: { label: 'Re-soling shoes at the bench', task: 'cobbling', duration: 28, takes: shoeRepair.takes, makes: {} },
  [shoePickupJob]: { label: 'Collecting my mended shoes', duration: 2, makes: {} },
};
const MAX_OPEN_SHOE_ORDERS = 2;
const SHOE_ORDER_INTERVAL = 2 * 1440;

export const wornShoes = actor => (actor.shoeWear ?? 0) >= SHOE_WEAR;

// Thomas keeps his carpentry trade. The bench follows his household when it moves.
export function cobblerOf({ actors, map }) {
  const actor = actors.find(person => person.id === COBBLER_ID);
  const home = actor && place(map, actor.home);
  return home?.kind === 'cottage' && home.stage === 2 ? actor : null;
}

export function syncCobblerBench(state) {
  const home = cobblerOf(state)?.home;
  if (state.map.cobblerHome === home) return;
  if (home) state.map.cobblerHome = home;
  else delete state.map.cobblerHome;
  touch(state.map);
}

const shoeOrders = world => Object.values(world.helpRequests || {}).filter(r =>
  r.job === cobblerJob && r.due >= world.minute && requestIsOpen(r));
export const shoeOrder = (actor, world) => shoeOrders(world).find(r => r.askerId === actor.id);

export function canOrderShoes(actor, world) {
  if (!wornShoes(actor) || actor.shoeRepairReady ||
      world.minute - (actor.lastShoeOrderAt ?? -Infinity) < SHOE_ORDER_INTERVAL) return false;
  const orders = shoeOrders(world);
  return orders.length < Math.min(MAX_OPEN_SHOE_ORDERS, world.supplies.leather) &&
    !orders.some(order => order.askerId === actor.id);
}

export function canPromiseShoes(world) {
  return shoeOrders(world).filter(order => order.status === 'accepted').length < world.supplies.leather;
}

export function shoeCustomer(state, cobbler, order) {
  if (order?.job !== cobblerJob || order.helperId !== cobbler.id || order.due < state.world.minute ||
      cobblerOf(state) !== cobbler) return null;
  const customer = state.actors.find(actor => actor.id === order.askerId);
  return customer && wornShoes(customer) && !customer.shoeRepairReady ? customer : null;
}

export function walkingFatigue(actor, distance) {
  const wear = actor.shoeWear ?? 0;
  actor.shoeWear = Math.min(SHOE_WEAR, wear + distance);
  // Only the part of the walk made on worn soles adds this extra fatigue.
  return 0.05 * Math.max(0, wear + distance - SHOE_WEAR);
}
