// Covered space is a stocking target. Dry bundles from a finished shift can
// always be stacked beside the shed. No household or common stock is granted.
import { ageOf, dateOf } from './calendar.mjs';
import { VILLAGE_DAY_MINUTES as DAY, breadCommodities, householdSupplyJobs, materialJobs } from './commodities.mjs';
import { restDay } from './workday.mjs';
import { weatherAt } from './seasons.mjs';

export const WOODPILE_HOLDS = 9;
export const WINTER_DAYS = 7;
const load = householdSupplyJobs.fetchWood.takes.wood;
const dry = materialJobs.cut.makes.wood;
export const woodYield = sky => sky.lying > 0.5 ? 2 : sky.snow || sky.lying > 0.1 ? 4 : dry;
export const woodTrip = job => job === 'fetchWood' || job === 'deliverWood';

// People sharing a roof share a single hearth. Only occupied cottages
// contribute private fuel. Temporary lodgings draw from the common pile.
export function hearths(world, actors) {
  const homes = new Map();
  for (const a of actors) {
    if (!homes.has(a.home)) homes.set(a.home, []);
    homes.get(a.home).push(a);
  }
  return [...homes].map(([id, residents]) => {
    const c = world.cottages?.[id];
    return { id, residents, cottage: c && !c.lodging ? c : null };
  });
}

// Build one calendar of net demand per forecast, outside the trial loop.
// Spend each private pile only at its own hearth. It cannot fuel the oven,
// warm a neighbour or be counted a second time in a specialist's trial.
export function forecastHeating(world, actors, traveller = false) {
  const homes = hearths(world, actors);
  const piles = homes.filter(h => h.cottage).map(({ cottage }) => ({
    left: cottage.woodpile ?? 0, owed: cottage.burnOwed ?? 0,
  }));
  const shared = homes.length - piles.length + Number(traveller && !homes.some(h => h.id === 'hall'));
  let carry = world.fuelCarry ?? 0;
  return rate => {
    if (!rate) { carry = 0; return { shared: 0, private: 0 }; }
    carry += rate * shared;
    let due = Math.floor(carry + 1e-9), localBurn = 0;
    carry -= due;
    for (const pile of piles) {
      pile.owed += rate;
      const whole = Math.floor(pile.owed + 1e-9);
      pile.owed -= whole;
      const local = Math.min(whole, pile.left);
      pile.left -= local;
      localBurn += local;
      due += whole - local;
    }
    return { shared: due, private: localBurn };
  };
}

export function reservePlan(world, actors) {
  const homes = hearths(world, actors);
  const children = Object.values(world.cottages ?? {}).reduce((n, c) => n + (c.children?.length ?? 0), 0);
  // Allow one firing per four residents each day for the hall and ovens.
  const kitchen = Math.max(1, Math.ceil((actors.length + children) / 4));
  const severe = homes.length + kitchen;
  const extra = world.woodshed ? severe : 0;
  const covered = Math.max(breadCommodities.wood.capacity, homes.length * 4 + 12, kitchen * WINTER_DAYS) + extra;
  const month = dateOf(world.minute).month;
  const stocking = month >= 9 || month <= 3;
  const days = month === 9 ? 4 : stocking ? WINTER_DAYS : world.hearthRate > 0 ? 4 : 2;
  const beforeRest = !restDay(world.minute) && !!restDay(world.minute + DAY);
  const aim = Math.min(WOODPILE_HOLDS, days + Number(beforeRest));
  let privateWood = 0, credit = 0, exposed = 0;
  const calls = [];
  for (const { id, residents, cottage } of homes) {
    if (!cottage) continue;
    const pile = cottage.woodpile ?? 0;
    privateWood += pile;
    credit += Math.min(pile, aim);
    if (pile < 2) exposed++;
    // An occupied household puts out a call at the morning round rather
    // than depending on its most vulnerable member meeting a neighbour.
    const vulnerable = residents.length === 1 || residents.some(a => a.illness || ageOf(a, world.minute) >= 60);
    if ((stocking || world.hearthRate > 0) && pile < (vulnerable ? 4 : 2) + Number(beforeRest)) {
      calls.push({ home: id, by: residents[0].id, vulnerable, pile });
    }
  }
  calls.sort((a, b) => a.pile - b.pile || Number(b.vulnerable) - Number(a.vulnerable));
  // Aim one dry load above a full week so the first firing or a repair
  // doesn't immediately trigger more cutting. A surge in demand can be
  // covered outside too, including a winter with many temporary lodgers.
  const target = Math.max(3 * dry, aim * severe - credit + (stocking ? dry + extra : 0));
  return { homes: homes.length, kitchen, severe, covered, stocking, beforeRest, aim, target,
    privateWood, exposed, calls };
}

export function stackWood(world, bundles) {
  world.supplies.wood += bundles;
  world.capacity.wood = Math.max(world.capacity.wood, world.supplies.wood);
}

// A public tally at the coppice, renewed on the morning round and when
// someone handles the stack. No remote read of the oven between counts.
export function postWoodPlan({ world, actors }) {
  const plan = reservePlan(world, actors);
  world.capacity.wood = Math.max(plan.covered, world.supplies.wood);
  world.woodPlan = { ...plan, minute: world.minute, shared: world.supplies.wood };
}

export function woodShortage(plan) {
  return plan.shared < Math.min(plan.target, plan.kitchen * 2 + plan.exposed * load);
}

export function cuttingOffer(actor, state, known) {
  const { actors, world, map } = state;
  const posted = world.woodPlan;
  const plan = posted && known?.minute > posted.minute ? { ...posted, shared: known.wood } : posted;
  const requested = Object.values(actor.helpBook ?? {}).some(r => r.helperId === actor.id && r.job === 'cut' &&
    (r.status === 'accepted' || r.status === 'asked') && r.due >= world.minute);
  if (requested || !plan || world.minute - plan.minute > DAY) return { score: 60, label: materialJobs.cut.label };
  const yieldNow = woodYield(weatherAt(world.minute, map.seed));
  const working = actors.filter(a => a !== actor && a.action?.job === 'cut' && a.action.remaining > 0).length;
  const expected = plan.shared + working * yieldNow;
  // Let the specialists handle routine supply. Ask everyone for help only
  // when the pile is low or the village has no fit woodworker.
  const specialist = actor.trade === 'cut';
  const short = woodShortage(plan);
  if (!specialist && !short && actors.some(a => a.trade === 'cut' && !a.illness)) return null;
  // Leave the most labour-intensive shifts for real need, even in January.
  const aim = yieldNow === 2 ? Math.min(plan.target, 4 * plan.kitchen + plan.exposed * load) : plan.target;
  if (expected >= aim) return null;
  const label = short ? 'Replenishing the village firewood' :
    plan.beforeRest ? 'Stacking firewood ahead of the day of rest' :
    plan.stocking ? 'Laying in winter firewood' : materialJobs.cut.label;
  return { score: (specialist ? 42 : 28) + 32 * (1 - expected / aim) + (short ? 12 : 0), label, short };
}

// One outstanding trip per household. Count loads still to be collected
// against the last shared tally, but never debit the same load twice.
export function woodLoad(state, home, except) {
  const { world, actors } = state, c = world.cottages?.[home];
  if (!c || c.lodging) return 0;
  let available = world.woodPlan?.shared ?? load;
  for (const a of actors) {
    const action = a.action;
    if (a === except || !woodTrip(action?.job) || action.remaining <= 0) continue;
    if ((action.woodHome ?? a.home) === home) return 0;
    if (!action.carrying) available -= action.woodLoad ?? load;
  }
  // Several households can be topping up on the same morning. Leave
  // two days of cooking fuel for a closed coppice, unless the home
  // itself risks going cold. A last bundle can reach an empty hearth.
  const plan = world.woodPlan;
  const urgent = (plan?.stocking || world.hearthRate > 0) && c.woodpile < 2;
  const keep = urgent ? Number(c.woodpile > 0) : 2 * (plan?.kitchen ?? 0);
  return Math.max(0, Math.min(load, WOODPILE_HOLDS - c.woodpile, available - keep));
}

export function offerWood(actor, state, offer, weary) {
  const { world, actors } = state, plan = world.woodPlan, cottage = world.cottages?.[actor.home];
  const aim = plan?.aim ?? WINTER_DAYS;
  const pile = cottage?.woodpile;
  if (pile < aim && (pile < load || !restDay(world.minute))) {
    const n = woodLoad(state, actor.home, actor);
    if (n) offer('fetchWood', 'wood', (pile < 2 ? 80 : pile < 4 || plan?.beforeRest ? 54 : 28) - weary,
      'My cottage has ' + pile + (pile === 1 ? ' bundle' : ' bundles') + '. I want ' + aim + ' kept at home.',
      { woodLoad: n, ...(pile < 2 && (plan?.stocking || world.hearthRate > 0) && { urgentWood: true }) });
  }
  if (!plan || !plan.calls.length || (pile < 2 && !cottage?.lodging)) return;
  for (const call of plan.calls) {
    if (call.home === actor.home) continue;
    const neighbour = actors.find(a => a.id === call.by && a.home === call.home);
    if (!neighbour || (actor.trade !== 'cut' && !call.vulnerable && call.pile >= 1 &&
        (actor.relationships?.[neighbour.id] ?? 0) < 30)) continue;
    const n = woodLoad(state, call.home, actor);
    if (!n) continue;
    offer('deliverWood', 'wood', (call.pile < 2 ? 74 : 46) + (actor.trade === 'cut' ? 10 : 0) - weary,
      neighbour.name + ' asked for help keeping the cottage warm.', {
        label: 'Taking firewood to ' + neighbour.name + '’s cottage', woodHome: call.home, woodLoad: n,
        urgentWood: call.pile < 2,
      });
    break;
  }
}
