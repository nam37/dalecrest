import { dist, hash2, r2, segDist } from './geom.mjs';
import { remember } from './memory.mjs';
import { clearWalk, nearestOnRoads, place, route, touch, walkingSpeed } from './roads.mjs';
import { daylight as sunHours } from './seasons.mjs';
import { addPlace } from './sites.mjs';
import { riverEast } from './terrain.mjs';

export const CAST_MINUTES = 55;
export const BAIT_MINUTES = 12;
export const LINE_WEAR_LIMIT = 3;
export const EAST_FISHING_BANK = 'fishing-bank-east';
const FISHING_BANK = 'fishing-bank';
const SIGHT_DISTANCE = 4;

export const provisions = { game: 4, meat: 12, hide: 6, fish: 12, cooked: 16, preserved: 20, leather: 12 };

export const forageJobs = {
  hunt: { label: 'Looking for game', task: 'hunt', duration: 62, makes: { game: 1 }, foodSource: 'game' },
  dressGame: { label: 'Skinning and dressing game', task: 'dressing', duration: 42, takes: { game: 1 }, makes: { meat: 3, hide: 1 },
    result: 'dressed the game and brought meat and a raw hide to the common stores' },
  cookMeat: { label: 'Cooking game for supper', task: 'cooking', duration: 36, takes: { meat: 2, wood: 1 }, makes: { cooked: 3 }, indoors: true,
    result: 'cooked three portions of game for the hall' },
  smokeMeat: { label: 'Smoking game for later', task: 'smoking', duration: 76, takes: { meat: 3, wood: 1 }, makes: { preserved: 3 }, indoors: true,
    result: 'smoked three portions of game to keep' },
  cookMutton: { label: 'Cooking mutton for supper', task: 'cooking', duration: 36, takes: { mutton: 2, wood: 1 }, makes: { cooked: 3 }, indoors: true,
    result: 'cooked three portions of mutton for the hall' },
  smokeMutton: { label: 'Smoking mutton for later', task: 'smoking', duration: 76, takes: { mutton: 3, wood: 1 }, makes: { preserved: 3 }, indoors: true,
    result: 'smoked three portions of mutton to keep' },
  tanHide: { label: 'Tanning a hide', task: 'tanning', duration: 92, takes: { hide: 1, water: 2 }, makes: { leather: 1 },
    result: 'finished a piece of leather from a game hide' },
  fish: { label: 'Fishing for supper', task: 'fishing', duration: CAST_MINUTES, makes: { fish: 2 }, foodSource: 'fish' },
  mendPole: { label: 'Mending the fishing pole', task: 'pole repair', duration: 31, takes: { repair: 1 }, makes: {}, indoors: true,
    result: 'mended the fishing pole and can cast again' },
  cookFish: { label: 'Cooking the river catch', task: 'cooking', duration: 27, takes: { fish: 2, wood: 1 }, makes: { cooked: 3 }, indoors: true,
    result: 'cooked three portions of fish for the hall' },
  cureFish: { label: 'Curing fish for later', task: 'curing', duration: 62, takes: { fish: 2, wood: 1 }, makes: { preserved: 2 }, indoors: true,
    result: 'cured two portions of fish to keep' }
};

export const processing = {
  dressGame: { input: 'game', effect: 'Dressing one animal yields three portions of meat to cook or smoke and one hide to tan.' },
  cookFish: { input: 'fish', effect: 'Cooking uses two fish and one bundle of wood for three fresh portions at the hall.' },
  cureFish: { input: 'fish', effect: 'Curing uses two fish and one bundle of wood for two salt fish portions, then delivers them to the storehouse.' },
  cookMeat: { input: 'meat', effect: 'Cooking uses two portions of game meat and one bundle of wood for three fresh portions at the hall.' },
  smokeMeat: { input: 'meat', effect: 'Smoking uses three portions of game meat and one bundle of wood, then delivers three preserved portions to the storehouse.' },
  cookMutton: { input: 'mutton', effect: 'Cooking uses two raw portions of mutton and one bundle of wood for three fresh portions at the hall.' },
  smokeMutton: { input: 'mutton', effect: 'Smoking uses three raw portions of mutton and one bundle of wood for three preserved portions at the storehouse.' },
  tanHide: { input: 'hide', effect: 'Tanning uses a hide and two buckets of water, then delivers a piece of leather that can mend worn shoes.' },
};

function unclaimedIngredients(actor, { world, actors }) {
  const remaining = { ...world.supplies };
  for (const other of actors) {
    if (other === actor || other.action.kind !== 'work' || other.action.remaining <= 0 || other.action.carrying) continue;
    const job = other.action.job, food = processing[job];
    if (food) remaining[food.input] -= forageJobs[job].takes[food.input];
  }
  return remaining;
}

const dayOf = minute => Math.floor(minute / 1440);
const outingsToday = (actor, job, minute) => actor.outings?.[job] === dayOf(minute);

const fishingPreference = { job: 'fish', reason: 'I enjoy fishing from the bank and would like to bring back fish for supper.' };
const outingPreferences = new Map([
  ['oswin', { job: 'hunt', reason: 'I enjoy looking for game in the coppice and would like to bring some back for the village.' }],
  ['hugh', fishingPreference],
  ['alice', fishingPreference],
]);

export function preferredOuting(actor, menu) {
  const preference = outingPreferences.get(actor.id);
  if (!preference) return;
  const option = [...menu].find(([, action]) => action.kind === 'work' && action.job === preference.job);
  if (option) return { choice: option[0], reason: option[1].scoutingFishing
    ? 'I enjoy fishing and would like to look for a place to cast across the river.' : preference.reason };
}

export function addFishingBank(map) {
  if (place(map, FISHING_BANK)) return;
  // Find a dry near-bank landing with a clear connection to a lane or path.
  const { cx, cy, river, riverWidth } = map.terrain;
  let best, value = Infinity;
  for (const [x, y] of river) {
    if (Math.abs(y - cy) > 20) continue;
    for (let margin = 0.8; margin <= 3; margin += 0.5) {
      const point = [x - riverWidth / 2 - margin, y];
      const road = nearestOnRoads(map, point);
      if (!road || road.d < 1.6 || road.d > 12 || !clearWalk(map, [road.x, road.y], point)) continue;
      const cost = Math.hypot(point[0] - cx, y - cy) + road.d;
      if (cost < value) { best = point; value = cost; }
    }
  }
  if (best) addPlace(map, 'fishing', { x: best[0], y: best[1], at: best }, { id: FISHING_BANK, name: 'Fishing bank' });
}

export function addEastFishingBank(map) {
  if (place(map, EAST_FISHING_BANK)) return;
  const { cy, riverWidth } = map.terrain;
  const madeWay = kind => kind === 'road' || kind === 'lane';
  const east = ([x, y]) => x > riverEast(map.terrain, y);
  const anchors = [...new Set(map.edges.filter(([, , kind]) => madeWay(kind)).flatMap(([a, b]) => [a, b]))]
    .filter(node => east(map.nodes[node]));
  let best;
  // Leave a stretch of open ground after the road. The saved node is where the walk leaves the way.
  for (let y = Math.max(6, Math.round(cy - 26)); y <= Math.min(map.h - 6, cy + 30); y += 2) {
    const bank = riverEast(map.terrain, y);
    for (const margin of [0.8, 1.3, 1.8]) {
      const at = [r2(bank + riverWidth / 2 + margin), y];
      const way = nearestOnRoads(map, at, kind => madeWay(kind) || kind === 'bridge');
      if (!way || way.d < 7 || way.d > 18 || map.places.some(site => dist(site.at, at) < 4)) continue;
      for (const node of anchors) {
        const anchor = map.nodes[node], walk = dist(anchor, at);
        if (walk > 18) continue;
        const score = Math.abs(way.d - 11) + Math.abs(y - cy - 16) * 0.25 + walk * 0.15;
        if (score >= (best?.score ?? Infinity) || !clearWalk(map, anchor, at) ||
          map.trees.some(tree => segDist(tree, anchor, at).d < 0.38)) continue;
        best = { at, node, score };
      }
    }
  }
  if (!best) return;
  const { at, node } = best;
  map.places.push({ id: EAST_FISHING_BANK, name: 'East Fishing Bank', kind: 'fishing', stage: 2, x: at[0], y: at[1], at, node });
  touch(map);
}

export function knownEastFishingBank(actor) {
  return actor.observations?.eastFishingBank ?? actor.reports?.[EAST_FISHING_BANK]?.fact;
}

export function noticeEastFishingBank(actor, { world, map }, emit) {
  if (actor.observations?.eastFishingBank) return;
  const site = place(map, EAST_FISHING_BANK), here = [actor.position.x, actor.position.y];
  if (!site || dist(here, site.at) > SIGHT_DISTANCE) return;
  const { minute } = world, { sunrise, sunset } = sunHours(minute);
  if (minute % 1440 < sunrise || minute % 1440 > sunset || !clearWalk(map, here, site.at)) return;
  const text = actor.name + ' found a quiet place to cast on the far side of the river.';
  (actor.observations ??= {}).eastFishingBank = { id: [site.id, actor.id, minute].join('-'), topic: site.id,
    fishingBank: site.id, observer: actor.name, observerId: actor.id, minute, text };
  remember(actor, minute, text, [actor.id], 'observation', { importance: 6, place: site.id });
  emit('observation', text, [actor.id], { discoveredFishingBank: site.id }, site.id);
}

function fishingBanks(actor, { map, world, actors }, duration) {
  const west = place(map, FISHING_BANK), east = place(map, EAST_FISHING_BANK);
  const familiar = west ? [{ site: west }] : [];
  if (!east) return familiar;
  const from = [actor.position.x, actor.position.y];
  const knowledge = knownEastFishingBank(actor);
  const keen = outingPreferences.get(actor.id)?.job === 'fish' && Number.isInteger(actor.outings?.fish);
  const scouting = !knowledge && (keen || (actor.traits.includes('restless') && from[0] > riverEast(map.terrain, from[1])));
  if (!knowledge && !scouting) return familiar;
  const time = world.minute % 1440, { sunrise, sunset } = sunHours(world.minute);
  if (time < sunrise) return familiar;
  const travel = site => {
    const path = site && route(map, from, site.id);
    if (!path) return Infinity;
    return path.pts.reduce((length, point, i) => length + dist(point, i ? path.pts[i - 1] : from), 0) / walkingSpeed(actor);
  };
  const eastWalk = travel(east);
  if (time + eastWalk + duration > sunset) return familiar;
  if (scouting) return [{ site: east, scouting }, ...familiar];

  const crowd = site => site && dist(from, site.at) <= 9 && clearWalk(map, from, site.at)
    ? actors.filter(other => other !== actor && other.action.job === 'fish' && other.action.target === site.id &&
      other.action.phase === 'working' && other.action.remaining > 0).length : 0;
  // A tip gives a resident a reason to try the bank once. After seeing it, favour a shorter, quieter walk.
  const heardAbout = actor.observations?.eastFishingBank ? 0 : 18;
  const eastCost = eastWalk + crowd(east) * 7 - heardAbout;
  const westCost = travel(west) + crowd(west) * 7;
  return eastCost < westCost ? [{ site: east }, ...familiar] : [...familiar, { site: east }];
}

export function offerForaging(actor, state, offer, sky, daylight, weary) {
  const { world, map } = state;
  const gear = actor.fishing;
  if (gear?.wear >= LINE_WEAR_LIMIT) {
    offer('mendPole', actor.home, 49 - weary * 0.6, 'My fishing pole needs work before I can cast again.');
  }
  if (daylight) {
    if (place(map, 'wood') && !outingsToday(actor, 'hunt', world.minute)) {
      offer('hunt', 'wood', (actor.trade === 'cut' ? 48 : 27) - weary, 'I can look for game in the coppice.');
    }
    if (!outingsToday(actor, 'fish', world.minute) && !(gear?.wear >= LINE_WEAR_LIMIT) && sky.snow < 0.55) {
      const gather = !gear?.bait, duration = CAST_MINUTES + (gather ? BAIT_MINUTES : 0);
      const banks = fishingBanks(actor, state, duration);
      for (const [rank, { site, scouting }] of banks.entries()) {
        const score = scouting ? 51 : actor.trade === 'mill' || actor.trade === 'draw' ? 47 : 28;
        const bait = gather ? 'I can gather bait on the bank before I cast.' : 'I have bait and can cast from the riverbank.';
        const reason = scouting ? 'I wonder if there is a quiet place to cast across the river.' : bait;
        const label = scouting ? 'Looking for a place to fish across the river' : gather ? 'Gathering bait and fishing for supper' : forageJobs.fish.label;
        offer('fish', site.id, score - weary - rank * 5, reason, { duration, label, ...(scouting && { scoutingFishing: true }) });
      }
    }
  }
  // A cook and a curer cannot both start work on the same catch. A shift frees its claim as soon
  // as it ends or begins carrying its finished goods. The engine checks real stock again on completion.
  const unclaimed = unclaimedIngredients(actor, state);
  const process = (job, score, reason) => {
    const { input } = processing[job];
    if (unclaimed[input] >= forageJobs[job].takes[input]) offer(job, 'hall', score - weary, reason);
  };
  const bareShelf = world.supplies.preserved === 0;
  process('dressGame', bareShelf ? 61 : 49, 'Dressing game gives us meat and a raw hide.');
  process('tanHide', 41, 'A tanned hide gives the village leather to mend shoes.');
  const roomForSupper = world.supplies.cooked < 5;
  for (const job of ['cookMeat', 'cookFish', 'cookMutton']) {
    process(job, roomForSupper ? 55 : 32, 'Cooking fresh food gives the village another supper.');
  }
  for (const job of ['smokeMeat', 'cureFish', 'smokeMutton']) {
    process(job, bareShelf ? 58 : roomForSupper ? 40 : 53, 'Preserving the surplus will keep it for another day.');
  }
}

export function advanceForageShift(actor) {
  const action = actor.action;
  if (action.job === 'hunt' && action.remaining <= 34) action.label = 'Following game trails';
  if (action.job !== 'fish' || action.cast) return;
  if (action.remaining > CAST_MINUTES) {
    action.label = 'Gathering bait on the bank';
    return;
  }
  const gear = actor.fishing ??= { bait: 0, wear: 0 };
  if (!gear.bait) gear.bait = 3;
  gear.bait--;
  action.cast = true;
  action.label = 'Fishing from the bank';
}

export function outingResult(actor, { world, map }, sky) {
  const job = actor.action.job;
  if (job !== 'hunt' && job !== 'fish') return;
  let resident = 0;
  for (const letter of actor.id) resident = Math.imul(31, resident) + letter.charCodeAt(0);
  const roll = hash2(map.seed + (job === 'fish' ? 73 : 102), dayOf(world.minute), resident);
  if (job === 'hunt') {
    return roll < (sky.snow || sky.rain > 0.5 ? 0.32 : 0.53)
      ? { makes: { game: 1 }, result: 'brought game back from the coppice' }
      : { makes: {}, result: 'searched the coppice and returned empty-handed' };
  }
  const east = actor.action.target === EAST_FISHING_BANK;
  return roll < (sky.rain > 0.5 ? 0.42 : 0.72)
    ? { makes: { fish: 2 }, result: 'caught two fish at ' + (east ? 'East Fishing Bank' : 'the riverbank') }
    : { makes: {}, result: 'fished from ' + (east ? 'East Fishing Bank' : 'the bank') + ' without a catch' };
}

export function finishForageShift(actor, world, result) {
  const job = actor.action.job;
  if (job === 'mendPole') actor.fishing.wear = 0;
  if (job === 'fish' || job === 'hunt') {
    (actor.outings ??= {})[job] = dayOf(world.minute);
    if (job === 'fish') {
      const gear = actor.fishing ??= { bait: 0, wear: 0 };
      gear.wear++;
      if (gear.wear === LINE_WEAR_LIMIT) return result + ', and the pole needs mending before the next outing';
    }
  }
  return result;
}
