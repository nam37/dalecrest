import { place, touch } from './roads.mjs';
import { requestIsOpen } from './request-review.mjs';
import { leatherJobs } from './commodities.mjs';

export const SHOE_WEAR = 160;
export const COBBLER_ID = 'thomas';
export const shoeJob = 'repairShoes';
export const cobblerJob = 'cobbleShoes';
export const cobblerPracticeJob = 'sortLeather';
export const COBBLER_PRACTICE_TO_TRAIN = 3;
export const shoePickupJob = 'collectShoes';
export const shoeRepair = leatherJobs[shoeJob];
export const cobblerJobs = {
  [cobblerJob]: leatherJobs[cobblerJob],
  [shoePickupJob]: { label: 'Collecting my mended shoes', duration: 2, makes: {} },
};
const MAX_OPEN_SHOE_ORDERS = 2;
const SHOE_ORDER_INTERVAL = 2 * 1440;

export const wornShoes = actor => (actor.shoeWear ?? 0) >= SHOE_WEAR;

export function observeWornShoes(actor, minute) {
  // Existing worn shoes predate the timer. Track the minimum wait from the first observation.
  if (wornShoes(actor)) actor.shoeWorn ??= { since: minute, lowerBound: true };
}

export function shoeRepairWait(actor, minute) {
  const worn = actor?.shoeWorn;
  return worn && { minutes: Math.max(0, minute - worn.since), lowerBound: Boolean(worn.lowerBound) };
}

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

export const repairingShoes = ({ action }) => action.kind === 'work' && action.remaining > 0 &&
  (action.job === shoeJob || action.job === cobblerJob);
const leatherFor = job => leatherJobs[job].takes.leather;

// The saved activity holds the claim during travel and work. A completed shift charges the
// ledger once, and an interrupted shift leaves the piece on the shelf for somebody else.
export function canStartShoeRepair(actor, { world, actors }, job, order = shoeOrder(actor, world)) {
  const others = actors.filter(other => other !== actor && repairingShoes(other));
  if (order && others.some(other => other.action.commitmentId === order.id ||
      (other.id === order.askerId && other.action.job === shoeJob))) return false;
  const reserved = others.reduce((sum, other) => sum + leatherFor(other.action.job), 0);
  return world.supplies.leather - reserved >= leatherFor(job);
}

function repairCapacity({ world, actors }) {
  // Accepted orders already occupy a slot, including any that the cobbler has started.
  const selfRepairs = actors.filter(actor => repairingShoes(actor) && actor.action.job === shoeJob).length;
  return Math.floor((world.supplies.leather - selfRepairs * leatherFor(shoeJob)) / leatherFor(cobblerJob));
}

export function canOrderShoes(actor, state) {
  const { world } = state;
  if (!wornShoes(actor) || actor.shoeRepairReady ||
      world.minute - (actor.lastShoeOrderAt ?? -Infinity) < SHOE_ORDER_INTERVAL) return false;
  const orders = shoeOrders(world);
  return orders.length < Math.min(MAX_OPEN_SHOE_ORDERS, repairCapacity(state)) &&
    !orders.some(order => order.askerId === actor.id);
}

export function canPromiseShoes(state) {
  return shoeOrders(state.world).filter(order => order.status === 'accepted').length < repairCapacity(state);
}

export function shoeCustomer(state, cobbler, order) {
  if (order?.job !== cobblerJob || order.helperId !== cobbler.id || order.due < state.world.minute ||
      cobblerOf(state) !== cobbler) return null;
  const customer = state.actors.find(actor => actor.id === order.askerId);
  return customer && wornShoes(customer) && !customer.shoeRepairReady ? customer : null;
}

export function walkingFatigue(actor, distance, minute) {
  const wear = actor.shoeWear ?? 0;
  actor.shoeWear = Math.min(SHOE_WEAR, wear + distance);
  if (wear < SHOE_WEAR && wornShoes(actor)) actor.shoeWorn = { since: minute };
  // Only the part of the walk made on worn soles adds this extra fatigue.
  return 0.05 * Math.max(0, wear + distance - SHOE_WEAR);
}
