import { dateOf } from './calendar.mjs';
import { craftCommodities, craftJobs } from './commodities.mjs';
import { atBuilding } from './hall.mjs';
import { knownStores } from './observations.mjs';
import { place, route, walkingSpeed } from './roads.mjs';
import { daylight } from './seasons.mjs';
import { feastOf, repairLoss, tradeOpen } from './workday.mjs';

const DAY = 1440;
const day = at => Math.floor(at / DAY);
const goods = {
  blanket: { job: 'weaveBlanket', name: 'woollen blanket', terms: 'weave a woollen blanket' },
  jar: { job: 'fireJar', name: 'larder jar', terms: 'fire a larder jar', uses: 6 },
  jug: { job: 'fireJug', name: 'serving jug', terms: 'fire a serving jug for the alehouse', uses: 8 },
};
export const isCraftOrder = r => !!r && Object.hasOwn(goods, r.item) && goods[r.item].job === r.job;
export const craftItem = item => Object.hasOwn(goods, item);
const active = (map, site) => place(map, site)?.stage === 2;
const find = (actors, id, trade) => actors.find(a => a.id === id) ?? actors.find(a => a.trade === trade);
const artisan = (actors, item) => item === 'blanket' ? find(actors, 'edith', 'weave') : find(actors, 'mabel', 'bake');
const record = (actor, at) => ({ id: actor.id, name: actor.name, at });
// Residents cannot see the common woodpile remotely. Their latest count
// guides an offer. Before spending the wood, check the real reserve.
function supplied(actor, world, job, atWork = false) {
  const wood = atWork ? world.supplies.wood : knownStores(actor)?.wood;
  return Object.entries(craftJobs[job].takes ?? {}).every(([key, n]) => key === 'wood'
    ? (wood == null && !atWork) || wood >= n + 6 : world.supplies[key] >= n);
}

export const craftAt = (world, item, site) => item === 'jug'
  ? (world.crafts?.jug?.site === site ? world.crafts.jug : null) : world.cottages?.[site]?.[item];

function wants(actor, state, item) {
  const { world, actors, map } = state;
  const cottage = world.cottages?.[actor.home];
  if (item === 'jug') {
    const trial = world.alehouseTrial;
    if (!trial || !active(map, trial.site) || !trial.evenings.some(e => e.openedAt != null)) return;
    const keeper = actors.find(a => a.id === trial.keeper) ?? actors.find(a => a.trade === 'keep');
    if (keeper === actor && !(craftAt(world, item, trial.site)?.uses > 0)) return trial.site;
  } else if (cottage && active(map, actor.home)) {
    if (item === 'blanket' && !cottage.blanket && (cottage.lodging || world.coldHearths?.includes(actor.home)
        || cottage.children?.length || [11, 12, 1, 2].includes(dateOf(world.minute).month))) return actor.home;
    if (item === 'jar' && !(cottage.jar?.uses > 0) && (cottage.jar || cottage.lastLarderFill != null ||
        cottage.children?.length)) return actor.home;
  }
}

// One piece on a maker's bench at a time. A cold household can ask again
// after a refusal. The offer and the actual conversation both check the need.
export function craftRequest(actor, state, requested) {
  const { world, actors } = state;
  if (!requested && (actor.needs.hunger >= 50 || actor.needs.fatigue >= 70)) return;
  for (const item of requested ? [requested] : ['jug', 'blanket', 'jar']) {
    if (!craftItem(item) || !supplied(actor, world, goods[item].job)) continue;
    const site = wants(actor, state, item);
    if (!site) continue;
    const maker = artisan(actors, item);
    if (!maker || maker === actor || (maker.home === site && item !== 'jug')) continue;
    const holder = item === 'jug' ? world.crafts : world.cottages[site];
    if (world.minute - (holder?.asked?.[item] ?? -Infinity) < 4 * DAY) continue;
    if (Object.values(world.helpRequests ?? {}).some(r => isCraftOrder(r) && r.due >= world.minute &&
        (r.helperId === maker.id || r.site === site && r.item === item))) continue;
    return { maker, item, site, job: goods[item].job, terms: goods[item].terms };
  }
}

export function noteCraftRequest(world, order) {
  const holder = order.item === 'jug' ? world.crafts ??= {} : world.cottages[order.site];
  (holder.asked ??= {})[order.item] = world.minute;
}

export function craftCustomer(state, maker, order) {
  const { world, actors, map } = state;
  if (!isCraftOrder(order) || order.due < world.minute || maker.id !== order.helperId ||
      artisan(actors, order.item) !== maker || !active(map, order.site)) return;
  const customer = actors.find(a => a.id === order.askerId);
  if (!customer || (order.item === 'jug' ? place(map, order.site).kind !== 'alehouse'
    : !world.cottages?.[order.site] || customer.home !== order.site)) return;
  const current = craftAt(world, order.item, order.site);
  if (!current || current.uses === 0) return customer;
}

const worksite = (actor, job) => craftJobs[job].site === 'cottage' ? actor.home : craftJobs[job].site;
const enoughRoom = (world, makes) => Object.entries(makes).every(([k, n]) => world.capacity[k] - world.supplies[k] >= n);
const grown = flock => flock ? flock.ewes + flock.rams + flock.spare : 0;
const shearing = (world, flock) => ({ fleece: Math.min(grown(flock), world.capacity.fleece - world.supplies.fleece) });

function canWork(actor, state, job, sky, order, atWork = false) {
  const { world, map, actors } = state, { minute, supplies, crafts, smallholding } = world;
  const spec = craftJobs[job], site = worksite(actor, job);
  if (!active(map, site) || spec.delivery && !active(map, spec.delivery)) return false;
  if (!enoughRoom(world, spec.makes) || !supplied(actor, world, job, atWork)) return false;
  if (order || spec.householdOutput || job === 'fireJug') {
    return order?.job === job && order.status === 'accepted' && craftCustomer(state, actor, order) &&
      (job === 'weaveBlanket' || repairLoss(world, site) !== Infinity);
  }
  const { month, year } = dateOf(minute);
  const dry = !sky.snow && !sky.rain;
  const flock = smallholding?.flock;
  switch (job) {
    case 'shearSheep': return actor === find(actors, 'oswin', 'cut') && grown(flock) && month >= 5 && month <= 7
      && dry && flock.shorn !== year;
    case 'gatherWool': return actor === find(actors, 'oswin', 'cut') && grown(flock) && dry && flock.tufts >= 3;
    case 'spinWool': return actor === (actors.find(a => a.trade === 'weave' && a.id !== 'edith') ?? artisan(actors, 'blanket'))
      && supplies.fleece > 0;
    case 'setHives': return month >= 3 && month <= 11 && actor === find(actors, 'agnes', 'harvest') && !crafts?.hives && smallholding?.orchard?.trees > 0
      && !sky.snow;
    case 'gatherHoney': return actor === find(actors, 'agnes', 'harvest') && crafts?.hives && dry && month >= 7 && month <= 9
      && minute - crafts.hives.at >= 60 * DAY && crafts.hives.harvest !== year;
    case 'dipCandles': return actor === find(actors, 'agnes', 'harvest') && supplies.wax > 0;
    case 'digClay': return actor === artisan(actors, 'jar') && supplies.clay < 1 && !sky.snow && sky.rain < 0.7
      && actors.some(a => a !== actor && (wants(a, state, 'jug') || wants(a, state, 'jar')));
  }
}

function walk(map, from, target, actor) {
  const path = route(map, from, target);
  if (!path) return Infinity;
  return path.pts.reduce((total, point, i) => {
    const last = i ? path.pts[i - 1] : from;
    return total + Math.hypot(point[0] - last[0], point[1] - last[1]);
  }, 0) / walkingSpeed(actor);
}

export function craftChoices(actor, state, offer, sky, weary, outdoors) {
  const { world, map } = state, { minute } = world;
  if (!tradeOpen('mend', minute)) return;
  const order = Object.values(world.helpRequests ?? {}).find(r => r.helperId === actor.id && r.status === 'accepted'
    && isCraftOrder(r) && r.due >= minute);
  if (order && canWork(actor, state, order.job, sky, order)) {
    const job = order.job, site = worksite(actor, job);
    const time = walk(map, [actor.position.x, actor.position.y], site, actor) + craftJobs[job].duration
      + walk(map, place(map, site).at, order.site, actor);
    if (minute + Math.ceil(time) + 2 <= order.due) offer(job, site, 78 - weary,
      'I promised ' + order.asker + ' to ' + order.terms + '.',
      { commitmentId: order.id, label: craftJobs[job].label + ' for ' + order.asker });
    return;
  }
  if (actor.needs.hunger >= 50 || actor.needs.fatigue >= 70 || world.foodReserve?.readyDays < 0.5) return;
  for (const job of ['shearSheep', 'gatherHoney', 'gatherWool', 'spinWool', 'dipCandles', 'setHives', 'digClay']) {
    const spec = craftJobs[job];
    if (!spec.indoors && !outdoors || !canWork(actor, state, job, sky)) continue;
    const reasons = {
      shearSheep: 'The grown sheep are ready to be shorn while their wool is dry.',
      gatherWool: 'Enough loose wool has caught on the hedges to spin another skein.',
      spinWool: 'The fleece can be spun into yarn for a blanket.',
      setHives: 'The orchard has space for a pair of straw hives.',
      gatherHoney: 'There is honey for the feast and wax for the hall.',
      dipCandles: 'The hall could use candles on dark evenings.',
      digClay: 'The riverbank has clay for new jars and jugs.',
    };
    offer(job, worksite(actor, job), (job === 'gatherHoney' || job === 'shearSheep' ? 67 : 54) - weary, reasons[job]);
    break;
  }
}

export function craftObstacle(actor, state, sky) {
  const { job, target, commitmentId } = actor.action;
  if (target !== worksite(actor, job) || !canWork(actor, state, job, sky, state.world.helpRequests?.[commitmentId], true)) {
    return 'the materials, timing or order no longer allowed the work';
  }
}

export function beforeFeast(actor, world) {
  if (actor.id !== 'mabel' || !(world.supplies.honey >= 1)) return;
  for (const offset of [1, 2]) {
    const feast = feastOf(world.minute + offset * DAY);
    if (feast && world.crafts?.bake?.forDay !== day(world.minute) + offset) return { feast, forDay: day(world.minute) + offset };
  }
}

export function craftBatch(world, job) {
  if (job === 'shearSheep') return shearing(world, world.smallholding.flock);
  return craftJobs[job].makes;
}

export function finishCraft(actor, world, spec) {
  const { job } = actor.action, { minute } = world, crafts = world.crafts ??= {};
  if (job === 'shearSheep') {
    const flock = world.smallholding.flock;
    flock.shorn = dateOf(minute).year;
    crafts.shearing = { ...record(actor, minute), count: spec.makes.fleece };
    return 'sheared the grown sheep and bundled the fleece';
  }
  if (job === 'gatherWool') world.smallholding.flock.tufts = 0;
  if (job === 'setHives') crafts.hives = { ...record(actor, minute), site: actor.action.target, count: 2 };
  if (job === 'gatherHoney') {
    crafts.hives.harvest = dateOf(minute).year;
    crafts.hives.last = minute;
  }
  return spec.result;
}

// A small FIFO follows material through the hall. Only delivered batches enter
// the ledger. The maker takes their sources with them on the walk to a customer.
export function useMaterials(world, takes) {
  const sources = [];
  for (const [item, count] of Object.entries(takes ?? {})) {
    if (!Object.hasOwn(craftCommodities, item)) continue;
    const queue = world.crafts?.lots?.[item];
    let left = count;
    while (left > 0 && queue?.length) {
      const batch = queue[0], n = Math.min(left, batch.count);
      sources.push({ ...batch, count: n, item });
      batch.count -= n;
      left -= n;
      if (!batch.count) queue.shift();
    }
  }
  return sources;
}

export function stockMaterials(actor, world, delta) {
  for (const [item, count] of Object.entries(delta)) {
    if (!Object.hasOwn(craftCommodities, item) || count <= 0) continue;
    const lots = (world.crafts ??= {}).lots ??= {};
    (lots[item] ??= []).push({ ...record(actor, world.minute), count, ...(actor.action.sources && { from: actor.action.sources }) });
  }
}

export function deliverCraft(actor, state) {
  const { action } = actor, { world, map } = state;
  const order = world.helpRequests?.[action.commitmentId];
  if (order?.status !== 'accepted' || order.site !== action.target || order.job !== action.job ||
      action.parcel !== order.item || !craftCustomer(state, actor, order)) return;
  const { item, site } = order;
  const holder = item === 'jug' ? world.crafts ??= {} : world.cottages[site];
  holder[item] = { ...record(actor, world.minute), orderId: order.id, for: order.asker, site, ...(action.sources && { from: action.sources }),
    ...(goods[item].uses && { uses: goods[item].uses }) };
  return 'delivered a ' + goods[item].name + ' to ' + (item === 'jug' ? place(map, site).name : order.asker + '’s household');
}

// The first real gathering after sundown can use one candle. Nobody burns a
// second one by going outside and coming back, or by reloading the village.
export function lightHall(state, hall, emit) {
  const { world, actors } = state, { minute, crafts } = world;
  if (!(world.supplies.candles > 0) || hall?.stage !== 2 || day(crafts?.candle?.at) === day(minute)
      || minute % DAY < daylight(minute).sunset) return;
  const here = actors.filter(a => atBuilding(a, hall) && ['meeting', 'food', 'leisure', 'social', 'pastime'].includes(a.action.kind));
  if (here.length < 2) return;
  world.supplies.candles--;
  (world.crafts ??= {}).candle = { at: minute, until: minute + 180, from: useMaterials(world, { candles: 1 }) };
  for (const a of here) a.needs.loneliness = Math.max(0, a.needs.loneliness - 4);
  emit('village', here[0].name + ' lit a beeswax candle for the company at the hall.', here.map(a => a.id),
    { craft: 'candle', commonUsed: { candles: 1 } }, hall.id);
}

export function passJug(state, site, a, b, emit) {
  const { world } = state, jug = craftAt(world, 'jug', site);
  if (!(jug?.uses > 0) || day(jug.last) === day(world.minute)) return;
  jug.last = world.minute;
  jug.uses--;
  for (const p of [a, b]) p.needs.loneliness = Math.max(0, p.needs.loneliness - 5);
  emit('social', a.name + ' passed ' + jug.name + '’s jug to ' + b.name +
    (jug.uses ? '.' : '. A crack opened along the handle.'), [a.id, b.id], { craft: 'jug', uses: jug.uses }, site);
}
