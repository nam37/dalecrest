import { catalogFor, progress, skillsOn } from './skills.mjs';
import { canExplore } from './interests.mjs';
import { commodityJobs, salmonCure } from './commodities.mjs';
import { addStock, foodMix, nextFreshExpiry, takeStock } from './fresh-food.mjs';
import { drawnItem, foodDraw } from './households.mjs';
import { requestIsOpen } from './request-review.mjs';
import { repairLoss } from './workday.mjs';
import { daylight, weatherAt } from './seasons.mjs';
import { WILLOW_STAND } from './basketry.mjs';
import { dateOf } from './calendar.mjs';
import { preservedRoom } from './foraging.mjs';
import { cropReserve } from './agriculture.mjs';

const keyOf = action => action.skill + '/' + action.node;
const toolKey = (key, benefit) => benefit.kind === 'tool' ? key : benefit.tool;

// Only the surplus rule is seasonal. A shortage of fuel or imminent
// spoilage can justify using a recipe at any time of year.
function preservationReason(world, policy, free) {
  if (policy.expiresHours != null && Object.keys(free).some(item =>
    nextFreshExpiry(world, item) <= world.minute + 60 * policy.expiresHours)) return 'expiry';
  if (policy.lowWood != null && world.supplies.wood <= policy.lowWood) return 'fuel';
  if (policy.surplus != null && Object.values(free).every(n => n >= policy.surplus) &&
      (!policy.months || policy.months.includes(dateOf(world.minute).month))) return 'surplus';
}

const reasons = {
  expiry: 'Food may spoil soon.',
  fuel: 'Firewood is low.',
  surplus: 'There is a surplus to put away for later.',
};

function workplace(state, b, started) {
  const { world, map } = state;
  const usable = p => p.stage === 2 && repairLoss(world, p.id) !== Infinity;
  const building = b.building && map.places.find(p => p.skillBuilding === b.building && usable(p));
  // A new building may open during a shift. Honour the original site and
  // duration, and never finish a short workshop shift in the open.
  if (building && (!started || started.target === building.id)) return { site: building, upgrade: b.upgrade };
  if (b.building && !b.upgrade) return;
  if (b.fair) {
    const sky = weatherAt(world.minute, map.seed);
    if (sky.rain || sky.snow) return;
  }
  const site = map.places.find(p => p.id === b.place && usable(p));
  if (site) return { site };
}

// An unfinished action is the claim. Interrupting it releases both the tool
// and the ingredients, including on a village restored partway through a walk.
function available(actor, state, key, benefit, finishing = false, trace) {
  function blocked(reason) { trace?.(reason); }
  const { world, map, actors } = state;
  const { site, upgrade } = workplace(state, benefit, finishing && actor.action) ?? {};
  if (!site) return blocked('siteOrWeather');
  const tool = toolKey(key, benefit);
  const hasTool = world.skillTools?.[tool]?.uses > 0;
  if (tool && (benefit.kind === 'recipe' ? !hasTool : hasTool)) return blocked('tool');

  const { output, inputs } = benefit;
  let room = output === 'preserved' ? preservedRoom(state, true, key, actor) :
    output && world.capacity[output] - world.supplies[output];
  const required = { ...inputs }, commitments = new Set();
  let cutting = false;
  function reserve(takes, batches = 1) {
    for (const item of Object.keys(inputs)) required[item] += (takes?.[item] ?? 0) * batches;
  }
  for (const other of actors) {
    const a = other.action;
    if (other === actor || !a) continue;
    if (a.carrying) {
      if (output === 'cooked') room -= a.carrying[output] ?? 0;
      continue;
    }
    if (!(a.remaining > 0)) continue;
    if (a.kind === 'skillWork' && a.benefit) {
      if (keyOf(a) === key || (tool && tool === toolKey(keyOf(a), a.benefit))) return blocked('busy');
      if (a.gatherWillow) {
        cutting = true;
        continue;
      }
      reserve(a.benefit.inputs, a.batches);
      if (output === 'cooked' && output === a.benefit.output) room -= a.benefit.quantity * (a.batches ?? 1);
    } else if (a.kind === 'work') {
      if (tool && a.catalogTask === 'sowPlot' && a.farm?.crop.tool === tool) return blocked('busy');
      if (a.farm) reserve(a.farm.spec.takes);
      if (a.catalogTask === 'preserveCatalogFood') reserve({[a.commodity]:2,wood:1});
      if (a.job === 'cutWillow') cutting = true;
      if (a.commitmentId && world.helpRequests?.[a.commitmentId]?.job === a.job) commitments.add(a.commitmentId);
      const job = a.largeCure ? salmonCure : commodityJobs[a.job];
      const draw = drawnItem(a);
      reserve(draw ? { [draw]: foodDraw(other, world, draw) } : job?.takes);
      if (output === 'cooked') room -= job?.makes?.[output] ?? 0;
    } else if (a.kind === 'food' && !a.mealAtHome && a.target === 'hall') {
      reserve({ [a.meal]: 1 });
    }
  }
  for (const order of Object.values(world.helpRequests ?? {})) {
    if (requestIsOpen(order) && order.due >= world.minute && !commitments.has(order.id))
      reserve(commodityJobs[order.job]?.takes);
  }
  if (benefit.kind === 'recipe') {
    const duration = upgrade?.minutes ?? benefit.minutes;
    let limit = Math.min(upgrade?.batches ?? 1, Math.floor(room / benefit.quantity),
      tool ? world.skillTools[tool].uses : Infinity);
    const free = {};
    for (const [item, count] of Object.entries(inputs)) {
      free[item] = world.supplies[item] - cropReserve(world,item) - (required[item] - count);
      limit = Math.min(limit, Math.floor((free[item] - (benefit.policy?.keep ?? 0)) / count));
      if (nextFreshExpiry(world, item) <= world.minute + (finishing ? 0 : duration)) return blocked('tooLate');
    }
    const batches = finishing ? actor.action.batches ?? 1 : limit;
    if (!Number.isSafeInteger(batches) || batches < 1 || !(limit >= batches))
      return blocked(room < benefit.quantity ? 'shelves' : 'ingredients');
    const trigger = benefit.policy && preservationReason(world, benefit.policy, free);
    if (benefit.policy && !trigger) return blocked('policy');
    return { target: site.id, batches, duration, ...(trigger && { trigger }), ...(upgrade && { upgraded: true }) };
  }
  for (const [item, quantity] of Object.entries(required)) {
    if (item === 'willow' && world.supplies.willow < inputs.willow) continue;
    if (!(world.supplies[item] >= quantity) || nextFreshExpiry(world, item) <= world.minute) return;
  }
  if (benefit.kind === 'tool' && world.supplies.willow < inputs.willow) {
    // The basketmaker cuts only for orders. Let a trained maker cut a
    // separate bundle on the same bank without taking a customer's rods.
    if (cutting || required.willow > inputs.willow || !(world.capacity.willow > world.supplies.willow) ||
        !map.places.some(p => p.id === WILLOW_STAND && p.stage === 2)) return;
    const { sunrise, sunset } = daylight(world.minute), time = world.minute % 1440;
    const sky = weatherAt(world.minute, map.seed);
    if (time < sunrise || time + (finishing ? 0 : commodityJobs.cutWillow.duration) > sunset ||
        sky.rain > 0.7 || sky.snow > 0.55) return;
    return { target: WILLOW_STAND, gatherWillow: true };
  }
  return { target: site.id };
}

// A single-recipe rehearsal can record the first failed check without
// changing the action menu or the village's random stream.
export function skillWorkChoices(actor, state, add, onlyKey, trace) {
  const { world } = state, time = world.minute % 1440;
  if (!skillsOn(world) || actor.child || actor.illness) return trace?.('unavailable');
  if (time < 360 || time >= 1200) return trace?.('hours');
  if (!canExplore(actor, world)) return trace?.('needsOrDuties');
  const choices = [];
  for (const spec of catalogFor(world).values()) {
    let earned;
    for (const node of spec.nodes) {
      const b = node.benefit, key = spec.id + '/' + node.id;
      if (!b || !['tool', 'recipe'].includes(b.kind) || (onlyKey && onlyKey !== key)) continue;
      earned ??= progress(actor, spec).earned;
      if (!earned.has(node.id)) { trace?.('untrained'); continue; }
      const work = available(actor, state, key, b, false, trace);
      if (!work) continue;
      const { target, gatherWillow, batches = 1, duration, ...details } = work;
      const remaining = gatherWillow ? commodityJobs.cutWillow.duration : duration ?? b.minutes;
      if (time + remaining > 1200) { trace?.('hours'); continue; }
      const cost = Object.entries(b.inputs).map(([item, n]) => n * batches + ' ' + item).join(', ');
      const result = b.kind === 'tool' ? b.uses + (b.uses === 1 ? ' use' : ' uses') :
        b.quantity * batches + (b.quantity * batches === 1 ? ' portion of ' : ' portions of ') + b.output + ' food';
      const site = state.map.places.find(p => p.id === target);
      const shared = b.tool && world.skillTools[b.tool];
      const using = shared ? ' and ' + batches + (batches === 1 ? ' use' : ' uses') + ' of ' + shared.name : '';
      const describe = gatherWillow ? 'I need willow rods to make ' + b.name + '.' :
        (details.trigger ? reasons[details.trigger] + ' ' : '') +
        spec.name + ' lets me make ' + b.name + ' at ' + site.name + ' from ' + cost + using + ' (' + result + ').';
      const skillRevision = world.skillRevision ?? 0;
      const id = ['skillWork', spec.id, node.id, target, 'r' + skillRevision].join(':') +
        (gatherWillow ? ':cut' : batches > 1 ? ':x' + batches : '');
      choices.push([id, { kind: 'skillWork', skill: spec.id, node: node.id, skillName: spec.name,
        label: (gatherWillow ? 'Cutting willow for ' : 'Making ') + b.name, describe, target, ...details,
        ...(gatherWillow && { gatherWillow }), ...(b.kind === 'recipe' && { batches }), remaining, skillRevision,
        benefit: { ...b, inputs: { ...b.inputs } } }, 37, describe]);
    }
  }
  // Rotate ties as before, but show a time-sensitive use of food first.
  if (!choices.length) return;
  const offset = Math.floor(world.minute / 60) % choices.length;
  const rotated = choices.slice(offset).concat(choices.slice(0, offset));
  const priority = choice => choice[1].trigger === 'expiry' ? 2 : choice[1].trigger ? 1 : 0;
  rotated.sort((a, b) => priority(b) - priority(a));
  for (const choice of rotated.slice(0, 2)) add(...choice);
}

// Database JSON round trips can reorder object keys. An unrelated catalog
// edit can change the revision without changing the terms of this shift.
function sameTerms(a, b) {
  if (a === b) return true;
  return a && b && typeof a === 'object' && typeof b === 'object' &&
    Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => Object.hasOwn(b, k) && sameTerms(a[k], b[k]));
}

export function finishSkillWork(actor, state, emit) {
  const { world } = state, a = actor.action;
  if (a?.kind !== 'skillWork' || a.phase !== 'working' || a.remaining !== 0 || a.settled) return false;
  a.settled = true;
  if (!skillsOn(world) || actor.child || actor.illness) return false;
  const spec = catalogFor(world).get(a.skill), b = spec?.nodes.find(n => n.id === a.node)?.benefit;
  if (!b || !['tool', 'recipe'].includes(b.kind) || !sameTerms(a.benefit, b) || !progress(actor, spec).earned.has(a.node)) return false;
  const work = available(actor, state, keyOf(a), b, true);
  if (!work || work.target !== a.target || work.gatherWillow !== a.gatherWillow) return false;
  if (a.gatherWillow) {
    const stockDelta = commodityJobs.cutWillow.makes;
    addStock(world, 'willow', stockDelta.willow);
    emit('work', actor.name + ' cut willow rods for ' + b.name + '.', [actor.id], {
      job: 'cutWillow', skill: a.skill, node: a.node, site: a.target, workerId: actor.id,
      status: 'completed', stockDelta: { ...stockDelta },
    }, a.target);
    return true;
  }

  const stockDelta = {}, ingredients = {}, tool = toolKey(keyOf(a), b), batches = work.batches ?? 1;
  for (const [item, count] of Object.entries(b.inputs)) {
    const n = count * batches;
    stockDelta[item] = -n;
    for (const [source, amount] of Object.entries(takeStock(world, item, n)))
      ingredients[source] = (ingredients[source] ?? 0) + amount;
  }
  if (b.kind === 'tool') {
    (world.skillTools ??= {})[tool] = { name: b.name, maker: actor.id, makerName: actor.name,
      place: a.target, minute: world.minute, inputs: { ...b.inputs }, uses: b.uses };
  } else {
    if (tool) world.skillTools[tool].uses -= batches;
    addStock(world, b.output, b.quantity * batches, foodMix(ingredients), b.reservation ? keyOf(a) : undefined);
    stockDelta[b.output] = b.quantity * batches;
  }
  const shared = tool && world.skillTools[tool];
  const using = b.tool ? ' using ' + shared.makerName + '’s ' + shared.name : '';
  emit('work', actor.name + ' made ' + b.name + using + '.', [actor.id], {
    job: 'skillWork', skill: a.skill, node: a.node, benefit: b.name, site: a.target, workerId: actor.id,
    ...(b.kind === 'recipe' && { batches, upgraded: Boolean(work.upgraded), trigger: work.trigger }),
    status: 'completed', stockDelta, ...(tool && { tool, uses: shared.uses, maker: shared.maker }),
  }, a.target);
  return true;
}
