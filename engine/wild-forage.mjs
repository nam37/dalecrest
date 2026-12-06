import { dateOf } from './calendar.mjs';
import { dist, r2, segDist, TAU } from './geom.mjs';
import { remember } from './memory.mjs';
import { clearWalk, nearestOnRoads, place, placesOf, route, touch, walkingSpeed } from './roads.mjs';
import { daylight } from './seasons.mjs';
import { isWater, riverEast, slopeAt } from './terrain.mjs';
import { WILLOW_STAND } from './basketry.mjs';
import { basketBenefit, wildFoodCommodities as crops, wildFoodJobs } from './commodities.mjs';

const DAY = 1440;
const OUTING_GAP = 3 * DAY;
const REFILL_DAYS = 3;
export const wildForageJob = 'gatherWild';
export const wildForage = wildFoodJobs[wildForageJob];
const nearJuniper = 'wood-lane-juniper';
const eastJuniper = 'east-bank-juniper';
const PATCH_VERSION = 2;

// The graph ends at the road. The last leg is open ground, stays clear of trunks and water,
// and doesn't add a track or remove any trees from the saved map.
function patchSite(map, anchors, target, east, radii, wooded, used, roadGap = 0) {
  const nearest = anchors.filter(node => !isWater(map, ...map.nodes[node], 0.45))
    .sort((a, b) => dist(map.nodes[a], target) - dist(map.nodes[b], target)).slice(0, 20);
  const trees = map.trees.filter(tree => dist(tree, target) < 52);
  const candidates = [];
  for (const node of nearest) for (const radius of radii) for (let i = 0; i < 12; i++) {
    const anchor = map.nodes[node], a = i * TAU / 12;
    const at = [r2(anchor[0] + Math.cos(a) * radius), r2(anchor[1] + Math.sin(a) * radius)];
    const [x, y] = at;
    if (x < 3 || y < 3 || x > map.w - 3 || y > map.h - 3 || east !== (x > riverEast(map.terrain, y)) ||
        isWater(map, x, y, 2) || used.some(site => dist(site.at, at) < 6)) continue;
    const canopy = trees.filter(tree => dist(at, tree) < 5).length;
    if (wooded && !canopy) continue;
    const height = slopeAt(map, x, y);
    if (height > 0.6) continue;
    candidates.push({ at, node, score: dist(at, target) + height * 2 - (wooded ? Math.min(4, canopy) : 0) });
  }
  candidates.sort((a, b) => a.score - b.score);
  return candidates.find(({ at, node }) => {
    const anchor = map.nodes[node];
    return (!roadGap || nearestOnRoads(map, at).d >= roadGap) && clearWalk(map, anchor, at) &&
      !trees.some(tree => segDist(tree, anchor, at).d < 0.36);
  });
}

function woodLanePatch(map, wood, lane, used) {
  const verge = lane.filter(node => dist(map.nodes[node], wood.at) >= 12 && dist(map.nodes[node], wood.at) <= 27);
  const fromClearing = node => Math.abs(dist(map.nodes[node], wood.at) - 16);
  const entry = verge.sort((a, b) => fromClearing(a) - fromClearing(b))[0];
  if (entry == null) return;
  const target = map.nodes[entry], reach = [2.5, 3.25, 3.7];
  return patchSite(map, verge, target, false, reach, true, used, 1.65)
    || patchSite(map, verge, target, false, reach, false, used, 1.65);
}

function roadNodes(map, name) {
  return [...new Set(map.edges.filter(([, , kind, road]) => kind !== 'bridge' && map.roads[road]?.name === name)
    .flatMap(([a, b]) => [a, b]))];
}

export function addWillowStand(map) {
  if (map.willowSurveyed) return;
  const { cy } = map.terrain;
  const target = [riverEast(map.terrain, cy) + 4.5, cy];
  const spot = patchSite(map, roadNodes(map, 'High Road'), target, true, [3, 5, 7, 10], false, map.places, 1.5);
  map.willowSurveyed = true;
  if (!spot) return;
  const { at, node } = spot;
  map.places.push({ id: WILLOW_STAND, crop: 'willow', name: 'East-bank willows', kind: 'willowStand', stage: 2,
    x: at[0], y: at[1], at, node });
  touch(map);
}

export function addWildPatches(map, actors = []) {
  if (map.wildPatchVersion >= PATCH_VERSION) return;
  const wood = place(map, 'wood');
  if (!wood) return;
  const lane = roadNodes(map, 'Wood Lane'), highway = roadNodes(map, 'High Road');
  if (map.wildPatchVersion === 1) {
    const old = place(map, nearJuniper);
    const spot = woodLanePatch(map, wood, lane, map.places.filter(site => site.kind === 'wildPatch' && site !== old));
    if (spot) {
      const { at, node } = spot;
      const geometry = { x: at[0], y: at[1], at, node };
      if (old) Object.assign(old, geometry);
      else map.places.push({ id: nearJuniper, crop: 'juniper', name: 'Wood Lane clearing', kind: 'wildPatch', stage: 2, ...geometry });
      for (const actor of actors) {
        const action = actor.action;
        if (action?.kind !== 'work' || action.job !== wildForageJob || action.target !== nearJuniper || !(action.remaining > 0)) continue;
        action.phase = 'travelling';
        delete action.path;
      }
    }
    map.wildPatchVersion = PATCH_VERSION;
    touch(map);
    return;
  }
  const { cy } = map.terrain;
  const across = (north, inland) => [riverEast(map.terrain, cy + north) + inland, cy + north];
  const layouts = [
    [nearJuniper, 'juniper', 'Wood Lane clearing'],
    [eastJuniper, 'juniper', 'East-bank scrub', highway, across(4, 12), true, [5, 8], false],
    ['fell-bilberries', 'bilberries', 'Lower fell', highway, across(-16, 22), true, [12, 17, 22], false],
    ['coppice-hazels', 'hazelnuts', 'South wood', lane, [wood.x - 2, wood.y + 8], false, [6, 10, 15], true],
    ['east-bank-hazels', 'hazelnuts', 'Far-bank grove', highway, across(14, 18), true, [6, 10, 15], true],
  ];
  const placed = [];
  for (const [id, crop, name, anchors, target, east, radii, wooded] of layouts) {
    const spot = id === nearJuniper ? woodLanePatch(map, wood, lane, placed)
      : patchSite(map, anchors, target, east, radii, wooded, placed);
    if (!spot) continue;
    const { at, node } = spot;
    const site = { id, crop, name, kind: 'wildPatch', stage: 2, x: at[0], y: at[1], at, node };
    placed.push(site);
    map.places.push(site);
  }
  map.wildPatchVersion = PATCH_VERSION;
  touch(map);
}

const dayOf = minute => Math.floor(minute / DAY);
export const wildCropInSeason = (crop, month) => !crop.months || crop.months.includes(month);

export function wildAvailable(world, site) {
  const crop = crops[site?.crop];
  if (!crop) return 0;
  const { year, month } = dateOf(world.minute);
  if (!wildCropInSeason(crop, month)) return 0;
  const picked = world.wildPatches?.[site.id];
  if (!picked || (crop.months && year !== dateOf(picked.minute).year)) return crop.patchCapacity;
  const newGrowth = Math.max(0, Math.floor((dayOf(world.minute) - dayOf(picked.minute)) / REFILL_DAYS));
  return Math.min(crop.patchCapacity, picked.left + newGrowth);
}

export const wildTopic = site => 'wild-' + site;
export function knownWildPatch(actor, id) {
  const own = actor.observations?.wildPatches?.[id], reported = actor.reports?.[wildTopic(id)]?.fact;
  return !own || (reported && reported.minute > own.minute) ? reported : own;
}

function seePatch(actor, world, site, ripe, emit, picked = 0) {
  const observations = actor.observations ??= {}, known = observations.wildPatches ??= {};
  const first = !known[site.id], minute = world.minute;
  const text = actor.name + (first ? ' discovered ' : ' checked for ') + crops[site.crop].forageName + ' at ' + site.name +
    (ripe ? ' and saw a ripe crop.' : picked === 2 ? ' and picked the last two ripe handfuls.'
      : picked ? ' and picked the last ripe handful.' : ' and found the patch picked over or unripe.');
  const topic = wildTopic(site.id);
  known[site.id] = { id: topic + '-' + actor.id + '-' + minute, topic, patch: site.id, name: site.name, crop: site.crop,
    ripe, minute, text, observer: actor.name, observerId: actor.id };
  if (!first) return;
  remember(actor, minute, text, [actor.id], 'observation', { importance: 6, place: site.id });
  emit('observation', text, [actor.id], { discoveredForage: site.id, crop: site.crop, ripe }, site.id);
}

export function noticeWoodLanePatch(actor, { world, map }, emit) {
  if (actor.observations?.wildPatches?.[nearJuniper]) return;
  const site = place(map, nearJuniper), here = [actor.position.x, actor.position.y];
  if (!site || dist(here, site.at) >= 4) return;
  const time = world.minute % DAY, { sunrise, sunset } = daylight(world.minute);
  if (time >= sunrise && time <= sunset && clearWalk(map, here, site.at)) seePatch(actor, world, site, Boolean(wildAvailable(world, site)), emit);
}

export function offerWildForage(actor, { world, map }, offer, sky, weary) {
  const minute = world.minute, time = minute % DAY, sun = daylight(minute);
  const { hunger, fatigue, cold } = actor.needs;
  if (minute - (actor.lastWildOuting ?? -Infinity) < OUTING_GAP || time < sun.sunrise || time > sun.sunset - 90 ||
      sky.rain > 0.7 || sky.snow > 0.55 || Math.max(hunger, fatigue, cold || 0) >= 65) return;
  const restless = actor.traits.includes('restless'), woodLane = knownWildPatch(actor, nearJuniper);
  const hasBasket = world.cottages?.[actor.home]?.basket?.uses > 0;
  const month = dateOf(minute).month;
  const candidates = [];
  for (const site of placesOf(map, 'wildPatch')) {
    const crop = crops[site.crop];
    if (!wildCropInSeason(crop, month)) continue;
    const knowledge = knownWildPatch(actor, site.id);
    const fillBasket = hasBasket && Boolean(crop.months);
    if (!knowledge && !restless && !fillBasket && !(site.id === eastJuniper && woodLane)) continue;
    if (knowledge && !knowledge.ripe && dayOf(minute) - dayOf(knowledge.minute) < REFILL_DAYS) continue;
    const from = [actor.position.x, actor.position.y], path = route(map, from, site.id);
    if (!path) continue;
    const walk = path.pts.reduce((length, point, index) => length + dist(point, index ? path.pts[index - 1] : from), 0);
    if (time + walk / walkingSpeed(actor) + wildForage.duration + 25 > sun.sunset) continue;
    const scout = !knowledge && (site.id === eastJuniper && woodLane ? 12 : 0);
    const fresh = knowledge?.ripe && minute - knowledge.minute < REFILL_DAYS * DAY ? 6 : 0;
    const visitedAt = actor.observations?.wildPatches?.[site.id]?.minute;
    const variety = visitedAt == null ? 7 : Math.min(6, (minute - visitedAt) / DAY);
    const seasonal = Boolean(crop.months && (!knowledge || knowledge.ripe));
    candidates.push({ site, knowledge, seasonal, rank: scout + fresh + variety + (fillBasket ? 12 : 0) - walk * 0.12 });
  }
  // Give the shorter harvest seasons first claim on the outing. Scouts still have to discover the crop.
  candidates.sort((a, b) => Number(b.seasonal) - Number(a.seasonal) || b.rank - a.rank);
  const chosen = candidates[0];
  if (!chosen) return;
  const { site, knowledge, seasonal, rank } = chosen, name = crops[site.crop].forageName;
  const intent = seasonal ? 'It is the season for ' + name + '. ' + (knowledge
    ? 'I know a place to check before the crop is gone.' : 'I would like to see whether I can find a ripe patch.')
    : knowledge ? 'I know where to look for ' + name + '.' : 'I wonder if there is ' + name + ' growing there.';
  offer(wildForageJob, site.id, (restless ? 50 : 43) + rank + (seasonal ? 10 : 0) - weary, intent,
    { label: (knowledge ? 'Looking for ' : 'Scouting for ') + name + ' near ' + site.name, wildForage: true,
      ...(seasonal && { seasonalForage: intent }) });
}

export function finishWildForage(actor, { world, map, actors }, emit) {
  const site = place(map, actor.action.target), crop = crops[site?.crop];
  actor.lastWildOuting = world.minute;
  if (!crop) return { makes: {}, result: 'could not find the foraging spot' };
  const ripe = wildAvailable(world, site);
  const inbound = actors.reduce((sum, resident) => sum + (resident.action.carrying?.[site.crop] || 0), 0);
  const room = world.capacity[site.crop] - world.supplies[site.crop] - inbound;
  const basket = world.cottages?.[actor.home]?.basket;
  const limit = 1 + (basket?.uses > 0 ? basketBenefit.extraHandfuls : 0);
  const take = Math.max(0, Math.min(ripe, Math.floor(room), limit));
  if (take) (world.wildPatches ??= {})[site.id] = { minute: world.minute, left: ripe - take };
  seePatch(actor, world, site, Boolean(ripe - take), emit, take);
  if (!take) return { makes: {}, result: 'checked ' + site.name + (ripe ? ' but left the crop for another day' : ' and returned empty-handed') };
  actor.wildHarvests = [world.minute, ...(actor.wildHarvests ?? []).slice(0, 1)];
  const usedBasket = take > 1;
  if (usedBasket) basket.uses--;
  const harvest = take === 1 ? crop.portion : crop.portion.replace('a handful', 'two handfuls');
  const basketResult = usedBasket ? (basket.uses ? ' with the household basket' : ' with the household basket, which split under the load') : '';
  return { makes: { [site.crop]: take }, delivery: crop.storage,
    result: 'gathered ' + harvest + ' at ' + site.name + basketResult, foodSource: site.crop,
    ...(usedBasket && { basketUse: { household: actor.home, crop: site.crop, extraHandfuls: take - 1, usesLeft: basket.uses } }) };
}
