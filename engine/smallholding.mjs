import { dateOf } from './calendar.mjs';
import { dist } from './geom.mjs';
import { place } from './roads.mjs';
import { addPlace, pickLot } from './sites.mjs';
import { farmCommodities, farmJobs } from './commodities.mjs';

export { farmJobs };

const DAY = 1440;
export const PEAS_RIPE = 56 * DAY, PEAS_LAST = 25 * DAY;
export const LATE_PEAS_RIPE = 42 * DAY;
const LATE_PEAS_LAST = 18 * DAY;
export const FRUIT_RIPE = 150 * DAY;
const SPRING_MONTHS = [30, 31, 30, 31, 31, 30, 31];
const MAX_SHEEP = 8;
export const WINTER = new Set([12, 1, 2]);
export const farmSites = {
  garden: { id: 'kitchen-garden', name: 'Kitchen garden' },
  orchard: { id: 'apple-orchard', name: 'Apple orchard' },
  pasture: { id: 'sheep-pasture', name: 'Sheep pasture' },
};
export const isFarmSite = kind => Object.hasOwn(farmSites, kind);
export const sheepCount = flock => flock.ewes + flock.rams + flock.spare + flock.lambs;
export const oxCount = world => (world.familyArrivals ?? []).reduce((total, family) => total + (family.cart?.oxen || 0), 0);

export function normalizeSmallholding({ world, map }) {
  const green = place(map, 'green');
  const { minute } = world, { month } = dateOf(minute);
  if (!world.smallholding) {
    for (const [kind, site] of Object.entries(farmSites)) {
      if (place(map, site.id)) continue;
      const lot = pickLot(map, kind, candidate => -dist([green.x, green.y], [candidate.x, candidate.y]));
      if (lot) addPlace(map, kind, lot, { ...site, road: lot.road });
    }
    world.smallholding = {
      // The founding gardens were already being worked. A new spring still needs sowing.
      garden: { sownAt: month === 7 || month === 8 ? minute - PEAS_RIPE : null, tended: false, picked: 0 },
      orchard: { trees: 3, saplings: [], fruit: null, prunedYear: null },
      flock: { ewes: 3, rams: 1, spare: 1, lambs: 0, lastTended: minute, hayOwed: 0, shortDays: 0 },
    };
    beginFruit(world);
  }
}

function beginFruit(world) {
  const { minute, smallholding: { orchard } } = world, { month, year, day } = dateOf(minute);
  if (month < 4 || month > 10 || orchard.fruit?.year === year) return;
  const sinceBloom = SPRING_MONTHS.slice(0, month - 4).reduce((sum, days) => sum + days, day - 1);
  const bloom = Math.floor(minute / DAY) * DAY + 360 - sinceBloom * DAY;
  orchard.fruit = { year, readyAt: bloom + FRUIT_RIPE, remaining: orchard.trees * (orchard.prunedYear === year ? 4 : 3) };
}

export function winterHayTarget(world) {
  const hay = farmCommodities.hay;
  const daily = sheepCount(world.smallholding.flock) * hay.sheepDaily + oxCount(world) * hay.oxDaily;
  return Math.min(world.capacity.hay ?? hay.capacity, Math.ceil(91 * daily));
}
const room = (world, item) => Math.max(0, world.capacity[item] - world.supplies[item]);
const daysSinceSown = (garden, minute) => garden.sownAt == null ? Infinity : minute - garden.sownAt;
const peaYield = garden => garden.tended ? farmJobs.harvestPeas.maximumOutput.peas : 4;
const peaRipe = garden => garden.late ? LATE_PEAS_RIPE : PEAS_RIPE;
const peaEnds = garden => peaRipe(garden) + (garden.late ? LATE_PEAS_LAST : PEAS_LAST);
// Only fruit already set and peas already sown can be counted towards a future meal.
export function standingProduce(holding, minute, { month, year } = dateOf(minute)) {
  const garden = holding?.garden, fruit = holding?.orchard?.fruit;
  const age = garden && daysSinceSown(garden, minute);
  return {
    peas: garden && age >= peaRipe(garden) && age < peaEnds(garden) ? Math.max(0, peaYield(garden) - garden.picked) : 0,
    apples: month <= 10 && fruit?.year === year && minute >= fruit.readyAt ? fruit.remaining : 0,
  };
}
const latePlanting = month => month === 7 || month === 8;
const roomForOrchard = orchard => orchard.trees + orchard.saplings.length < (orchard.fruit?.remaining === 0 ? 6 : 4);

// Used both when making a menu and when a shift finishes. Another worker may have got there first.
function ready(world, job, date) {
  const { month, year } = date;
  const { minute, smallholding: { garden, orchard, flock }, supplies } = world;
  const age = daysSinceSown(garden, minute);
  switch (job) {
    case 'sowPeas': return ((month >= 3 && month <= 6) || (latePlanting(month) && garden.lateSownYear !== year))
      && (age >= peaEnds(garden) || garden.picked >= peaYield(garden));
    case 'tendPeas': return age >= 10 * DAY && age < peaRipe(garden) && !garden.tended;
    case 'harvestPeas': return standingProduce(world.smallholding, minute, date).peas > 0 && room(world, 'peas') > 0;
    case 'plantApple': return (month === 3 || month === 11) && roomForOrchard(orchard);
    case 'pruneApples': return (month === 2 || month === 3) && orchard.trees > 0 && orchard.prunedYear !== year;
    case 'harvestApples': return standingProduce(world.smallholding, minute, date).apples > 0 && room(world, 'apples') > 0;
    case 'tendSheep': return sheepCount(flock) > 0 && minute - flock.lastTended >= 6 * DAY;
    case 'cutHay': return month >= 6 && month <= 9 && supplies.hay < winterHayTarget(world);
    case 'takeMutton': return flock.spare > 0 && room(world, 'mutton') >= farmJobs.takeMutton.actualOutput.mutton && supplies.mutton === 0;
    default: return false;
  }
}

export function farmChoices(actor, { world, actors, map }, offer, weary, daylight) {
  if (!daylight || !world.smallholding) return;
  const gardener = actors.find(person => person.id === 'agnes') ?? actors.find(person => person.trade === 'harvest') ?? actors[0];
  const shepherd = actors.find(person => person.id === 'oswin') ?? actors.find(person => person.trade === 'cut') ?? gardener;
  const shared = world.agriculture?.enabled && world.agriculture.sharedGarden;
  const gardens = actor === gardener || shared && actor.trade === 'harvest';
  if (!gardens && actor !== shepherd) return;
  const date = dateOf(world.minute);
  const choices = Object.entries(farmJobs).filter(([job, spec]) => (spec.site === 'pasture' ? actor === shepherd : gardens)
    && (!shared || !actors.some(other => other !== actor && other.action?.job === job && other.action.remaining > 0 && !other.action.carrying))
    && place(map, farmSites[spec.site].id) && ready(world, job, date));
  const first = choices.reduce((best, entry) => !best || entry[1].score > best[1].score ? entry : best, null);
  for (const [job, spec] of choices) {
    const late = job === 'sowPeas' && latePlanting(date.month);
    const expand = job === 'plantApple' && world.smallholding.orchard.fruit?.remaining === 0;
    const reason = late ? 'The first pea crop is finished. A late sowing can feed us in autumn.'
      : expand ? 'The orchard was picked bare. Another tree could yield fruit in later years.'
        : job === 'cutHay' && oxCount(world) ? 'The sheep and the oxen will need hay through winter.' : spec.reason;
    offer(job, farmSites[spec.site].id, spec.score - weary, reason,
      { seasonalFood: job === first?.[0] || late || expand, ...(late && { label: 'Sowing a late crop of peas' }),
        ...(expand && { label: 'Planting another apple tree after the orchard was picked bare' }) });
  }
}

export function farmObstacle(world, job) {
  return ready(world, job, dateOf(world.minute)) ? null : 'the crop or flock no longer needed that work';
}

export function farmOutput(world, key, job) {
  const { garden, orchard } = world.smallholding;
  if (key === 'harvestPeas') return { peas: Math.min(peaYield(garden) - garden.picked, room(world, 'peas')) };
  if (key === 'harvestApples') return { apples: Math.min(job.maximumOutput.apples, orchard.fruit?.remaining ?? 0, room(world, 'apples')) };
  if (key === 'cutHay') return { hay: Math.min(job.maximumOutput.hay, Math.max(0, winterHayTarget(world) - world.supplies.hay), room(world, 'hay')) };
  if (key === 'takeMutton') return job.actualOutput;
  return job.makes;
}

export function finishFarmWork(world, job, made) {
  const { garden, orchard, flock } = world.smallholding, { minute } = world;
  switch (job) {
    case 'sowPeas': {
      const { month, year } = dateOf(minute);
      const late = latePlanting(month);
      Object.assign(garden, { sownAt: minute, tended: false, picked: 0, late });
      if (late) garden.lateSownYear = year;
      return late ? 'sowed a late crop of peas in the kitchen garden' : 'sowed peas in the kitchen garden';
    }
    case 'tendPeas': garden.tended = true; return 'weeded and watered the pea rows';
    case 'harvestPeas': garden.picked += made.peas; return 'picked ' + made.peas + ' bowls’ worth of peas';
    case 'plantApple': orchard.saplings.push(minute + 2 * 365 * DAY); return 'planted an apple sapling';
    case 'pruneApples': orchard.prunedYear = dateOf(minute).year; return 'pruned the apple trees before blossom';
    case 'harvestApples': orchard.fruit.remaining -= made.apples; return 'picked ' + made.apples + (made.apples === 1 ? ' apple' : ' apples');
    case 'tendSheep':
      flock.lastTended = minute;
      if (flock.ewes + flock.rams + flock.spare > 0) flock.tufts = Math.min(3, (flock.tufts ?? 0) + 1);
      return 'checked the sheep and tended their pasture';
    case 'cutHay': return 'stored ' + made.hay + ' bundles of hay for ' + (oxCount(world) ? 'the sheep and oxen' : 'the flock');
    case 'takeMutton': flock.spare--; return 'took a sheep from the flock and prepared four portions of mutton';
  }
}

export function dawnSmallholding({ world, map }, emit) {
  const { minute, smallholding: { orchard, flock }, supplies } = world, { month, year } = dateOf(minute);
  if (place(map, farmSites.orchard.id)) {
    const stillYoung = orchard.saplings.filter(due => due > minute);
    orchard.trees += orchard.saplings.length - stillYoung.length;
    orchard.saplings = stillYoung;
    beginFruit(world);
  }
  if (!place(map, farmSites.pasture.id) || sheepCount(flock) === 0) return;
  if (flock.lambs && minute >= flock.maturesAt) {
    const keepEwes = Math.min(flock.lambs, Math.max(0, 3 - flock.ewes));
    flock.ewes += keepEwes;
    flock.spare += flock.lambs - keepEwes;
    flock.lambs = 0;
    delete flock.maturesAt;
  }
  if (WINTER.has(month)) {
    flock.hayOwed += sheepCount(flock) * farmCommodities.hay.sheepDaily;
    const due = Math.floor(flock.hayOwed);
    if (due === 0) return;
    flock.hayOwed -= due;
    const used = Math.min(due, supplies.hay);
    supplies.hay -= used;
    flock.shortDays = used < due ? flock.shortDays + 1 : 0;
    if (flock.shortDays < 5) return;
    const lost = ['lambs', 'spare', 'ewes', 'rams'].find(group => flock[group] > 0);
    flock[lost]--;
    flock.shortDays = 0;
    emit('village', 'The flock lost a sheep after five days short of winter hay.', [], { flock: 'winterLoss', sheep: sheepCount(flock) }, farmSites.pasture.id);
    return;
  }
  flock.shortDays = 0;
  if (month === 4 && flock.lambedYear !== year && flock.ewes && flock.rams && minute - flock.lastTended < 9 * DAY) {
    const lambs = Math.min(flock.ewes, MAX_SHEEP - sheepCount(flock));
    if (lambs <= 0) return;
    flock.lambedYear = year;
    flock.lambs += lambs;
    flock.maturesAt = minute + 150 * DAY;
    emit('village', lambs + (lambs === 1 ? ' lamb was' : ' lambs were') + ' born in the pasture.', [], { flock: 'lambing', lambs }, farmSites.pasture.id);
  }
}
