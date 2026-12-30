import { dist, hash2, r2, segDist } from './geom.mjs';
import { remember } from './memory.mjs';
import { clearWalk, nearestOnRoads, place, route, touch, walkingSpeed } from './roads.mjs';
import { daylight as sunHours } from './seasons.mjs';
import { addPlace } from './sites.mjs';
import { riverEast } from './terrain.mjs';
import { leatherJobs, provisionJobs, salmonCure, peddlerTrade } from './commodities.mjs';
import { salmonSeason } from './salmon.mjs';
import { shelfReservations } from './skills.mjs';
import { catalogRecipe, catalogWork } from './custom-commodities.mjs';

export const CAST_MINUTES = provisionJobs.fish.duration;
export const BAIT_MINUTES = 12;
export const LINE_WEAR_LIMIT = 3;
export const EAST_FISHING_BANK = 'fishing-bank-east';
const FISHING_BANK = 'fishing-bank';
const SIGHT_DISTANCE = 4;

export const forageJobs = { hunt: leatherJobs.hunt, dressGame: leatherJobs.dressGame, tanHide: leatherJobs.tanHide, ...provisionJobs };

export const processing = {
  dressGame: { input: 'game', effect: 'Dressing one animal yields three portions of meat to cook or smoke and one hide to tan.' },
  cookFish: { input: 'fish', effect: '2 fish for 5 portions of pottage at the hall. Use one wood bundle or hot embers.' },
  cureFish: { input: 'fish', effect: '2 fish for 4 salted portions at the storehouse. Use one wood bundle or hot embers.' },
  cookMeat: { input: 'meat', effect: '2 game portions for 5 portions of pottage at the hall. Use one wood bundle or hot embers.' },
  smokeMeat: { input: 'meat', effect: '3 game portions for 6 smoked portions at the storehouse. Use one wood bundle or hot embers.' },
  cookMutton: { input: 'mutton', effect: '2 mutton portions for 5 portions of pottage at the hall. Use one wood bundle or hot embers.' },
  smokeMutton: { input: 'mutton', effect: '3 mutton portions for 6 smoked portions at the storehouse. Use one wood bundle or hot embers.' },
  tanHide: { input: 'hide', effect: 'Tanning uses a hide and two buckets of water, then delivers a piece of leather that can mend worn shoes.' },
};

export function preparedBatchFits(actor, state, job, includeOtherCooks = true) {
  const portions = forageJobs[job]?.makes?.cooked;
  if (!portions) return true;
  const { world, actors } = state;
  // Aim to serve half the village, rounded up to whole pots. A small hall
  // can start the next pot while there is still one helping left.
  const pots = Math.ceil(actors.length / (2 * portions));
  const target = Math.min(world.capacity.cooked, Math.max(portions + 1, portions * pots));
  const pending = includeOtherCooks ? actors.reduce((total, other) => {
    const action = other.action;
    if (other === actor || action.remaining <= 0 || action.carrying) return total;
    if (action.kind === 'skillWork' && action.benefit?.output === 'cooked') return total + action.benefit.quantity * (action.batches ?? 1);
    if (action.kind !== 'work') return total;
    return total + (forageJobs[action.job]?.makes?.cooked ?? 0);
  }, 0) : 0;
  return world.supplies.cooked + pending + portions <= target;
}

// Salt fish and smoked meat compete for the same shelf. A load on the
// road holds its place until delivery, including across a save and reload.
export function preservedRoom({ world, actors }, includeCooks = false, owner, except) {
  let room = world.capacity.preserved - world.supplies.preserved;
  const slots = shelfReservations(world, owner);
  for (const actor of actors) {
    if (actor === except) continue;
    const { action } = actor;
    if (!action) continue;
    if (action.carrying) room -= action.carrying.preserved ?? 0;
    else if (includeCooks && action.kind === 'skillWork' && action.remaining > 0 && action.benefit?.output === 'preserved') {
      const claimed = action.benefit.quantity * (action.batches ?? 1);
      room -= claimed;
      const key = action.skill + '/' + action.node;
      if (slots?.has(key)) slots.set(key, Math.max(0, slots.get(key) - claimed));
    } else if (includeCooks && action.kind === 'work' && action.remaining > 0) {
      const item = (slots || owner) && action.catalogTask && catalogWork(world, action);
      const job = action.largeCure ? salmonCure : item ? catalogRecipe(item, action.catalogTask) :
        (slots || owner) && action.job === 'trade' ? peddlerTrade : forageJobs[action.job];
      room -= job?.makes?.preserved ?? 0;
    }
  }
  if (slots) for (const held of slots.values()) room -= held;
  return Math.max(0, room);
}

function unclaimedIngredients(actor, { world, actors }) {
  const remaining = { ...world.supplies };
  for (const other of actors) {
    if (other === actor || other.action.remaining <= 0 || other.action.carrying) continue;
    if (other.action.kind === 'skillWork' && other.action.benefit?.kind === 'recipe') {
      for (const [item, count] of Object.entries(other.action.benefit.inputs)) remaining[item] -= count * (other.action.batches ?? 1);
    }
    if (other.action.kind !== 'work') continue;
    const job = other.action.job, food = processing[job];
    if (food) remaining[food.input] -= other.action.largeCure ? salmonCure.takes.fish : forageJobs[job].takes[food.input];
  }
  return remaining;
}

const dayOf = minute => Math.floor(minute / 1440);
const outingsToday = (actor, job, minute) => actor.outings?.[job] === dayOf(minute);

// Dalecrest lifts the close after Martinmas and lets the run last through
// Christmas. The travelling fisher already has the village's only net.
function netAvailable({ world, actors, map }) {
  return salmonSeason(world.minute) && world.lastSalmonDay !== dayOf(world.minute) &&
    world.supplies.fish <= 4 && place(map, FISHING_BANK) &&
    !actors.some(other => other.action.salmonNet);
}

const fishingPreference = { job: 'fish', reason: 'I enjoy fishing from the bank and would like to bring back fish for supper.' };
const outingPreferences = new Map([
  ['oswin', { job: 'hunt', reason: 'I enjoy looking for game in the coppice and would like to bring some back for the village.' }],
  ['hugh', fishingPreference],
  ['alice', fishingPreference],
]);

export const enjoysFishing = actor => actor.trade === 'fish' || outingPreferences.get(actor.id)?.job === 'fish';

export function preferredOuting(actor, menu) {
  const options = [...menu];
  const seasonal = options.find(([, action]) => action.seasonalForage);
  if (seasonal) return { choice: seasonal[0], reason: seasonal[1].seasonalForage };
  const preference = actor.trade === 'fish' ? fishingPreference : outingPreferences.get(actor.id);
  if (!preference) return;
  const option = options.find(([, action]) => action.kind === 'work' && action.job === preference.job);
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
  const keen = enjoysFishing(actor) && Number.isInteger(actor.outings?.fish);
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
    const canFish = !outingsToday(actor, 'fish', world.minute) && sky.snow < 0.55;
    if (canFish && netAvailable(state)) {
      offer('fish', FISHING_BANK, 58 - weary, 'The salmon are running. I can take the village net.',
        { salmonNet: true, label: 'Netting salmon for winter', duration: 80 });
    } else if (canFish && !(gear?.wear >= LINE_WEAR_LIMIT)) {
      const gather = !gear?.bait, duration = CAST_MINUTES + (gather ? BAIT_MINUTES : 0);
      const banks = fishingBanks(actor, state, duration);
      for (const [rank, { site, scouting }] of banks.entries()) {
        const score = actor.trade === 'fish' ? 55 : scouting ? 51 : actor.trade === 'mill' || actor.trade === 'draw' ? 47 : 28;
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
  let roomForSupper = false;
  for (const job of ['cookMeat', 'cookFish', 'cookMutton']) {
    if (preparedBatchFits(actor, state, job)) {
      roomForSupper = true;
      process(job, 55, 'There is room for a fresh batch of supper on the hall shelf.');
    }
  }
  const room = preservedRoom(state, true);
  for (const job of ['smokeMeat', 'cureFish', 'smokeMutton']) {
    if (room < forageJobs[job].makes.preserved) continue;
    // While the run is on, pack a larger batch on the same hearth.
    // Count only fish that other cooks have not already claimed.
    if (job === 'cureFish' && world.lastSalmonDay === dayOf(world.minute) &&
        unclaimed.fish >= salmonCure.takes.fish && room >= salmonCure.makes.preserved) {
      offer(job, 'hall', 62 - weary, 'I can salt a larger batch while the salmon are running.',
        { largeCure: true, label: salmonCure.label, duration: salmonCure.duration });
      continue;
    }
    process(job, bareShelf ? 58 : roomForSupper ? 40 : 53, 'Preserving the surplus will keep it for another day.');
  }
}

export function advanceForageShift(actor) {
  const action = actor.action;
  if (action.job === 'hunt' && action.remaining <= 34) action.label = 'Following game trails';
  if (action.job !== 'fish' || action.cast) return;
  if (action.salmonNet) {
    action.cast = true;
    action.label = 'Lifting the salmon net';
    return;
  }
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

export function outingResult(actor, { world, map, fishingFailureRate = 0 }, sky) {
  const job = actor.action.job;
  if (job !== 'hunt' && job !== 'fish') return;
  let resident = 0;
  for (const letter of actor.id) resident = Math.imul(31, resident) + letter.charCodeAt(0);
  const roll = hash2(map.seed + (job === 'fish' ? 73 : 102), dayOf(world.minute), resident);
  if (job === 'hunt') {
    return roll < (sky.snow || sky.rain > 0.5 ? 0.32 : 0.53)
      ? { makes: leatherJobs.hunt.makes, result: 'brought game back from the coppice' }
      : { makes: {}, result: 'searched the coppice and returned empty-handed' };
  }
  // Offline stress runs can thin catches without changing the weather,
  // resident choices, or the village RNG. The salmon draw belongs to the river.
  if (fishingFailureRate > 0 && hash2(map.seed + 4081, dayOf(world.minute),
      actor.action.salmonNet ? 0 : resident) < fishingFailureRate) {
    return { makes: {}, result: actor.action.salmonNet ? 'lifted an empty salmon net' : 'returned without a catch' };
  }
  if (actor.action.salmonNet) {
    // The run belongs to the river, so swapping the fisher cannot reroll it.
    const run = hash2(map.seed + 171, dayOf(world.minute), 0);
    const haul = run < 0.15 ? 0 : run < 0.4 ? 4 : run < 0.75 ? 6 : 8;
    // Other fish may have arrived. Let what cannot be stored swim on.
    const room = world.capacity.fish - world.supplies.fish;
    const extra = world.fairTrap && world.fairTrap.year === world.salmonRun?.year ? world.fairTrap.bonus : 0;
    const fish = Math.min(haul + extra, 2 * Math.floor(room / 2));
    if (!haul) return { makes: {}, result: 'lifted an empty salmon net' };
    if (fish < 2) return { makes: {}, result: 'released the salmon because the hall had no room' };
    return { makes: { fish }, result: 'netted salmon for ' + fish + ' portions of fresh fish' };
  }
  const east = actor.action.target === EAST_FISHING_BANK;
  return roll < (sky.rain > 0.5 ? 0.42 : 0.72)
    ? { makes: forageJobs.fish.makes, result: 'caught two fish at ' + (east ? 'East Fishing Bank' : 'the riverbank') }
    : { makes: {}, result: 'fished from ' + (east ? 'East Fishing Bank' : 'the bank') + ' without a catch' };
}

export function finishForageShift(actor, world, result) {
  const job = actor.action.job;
  if (job === 'mendPole') actor.fishing.wear = 0;
  if (job === 'fish' || job === 'hunt') {
    (actor.outings ??= {})[job] = dayOf(world.minute);
    if (actor.action.salmonNet) {
      world.lastSalmonDay = dayOf(world.minute);
      return result;
    }
    if (job === 'fish') {
      const gear = actor.fishing ??= { bait: 0, wear: 0 };
      gear.wear++;
      if (gear.wear === LINE_WEAR_LIMIT) return result + ', and the pole needs mending before the next outing';
    }
  }
  return result;
}
