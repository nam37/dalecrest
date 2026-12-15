// Scene details are derived from the stored map in both views, including older maps.
import { clamp, dist, hash2, lerp, polysTouch, rectPoly, rng, segDist, smooth, TAU } from '../engine/geom.mjs';
import { heightAt, isWater, WATER_LEVEL } from '../engine/terrain.mjs';
import { dateOf } from '../engine/calendar.mjs';
import { nearestOnRoads, place } from '../engine/roads.mjs';
import { freeGround } from '../engine/sites.mjs';
import { herdLoose } from '../engine/visitors.mjs';
import { WOODPILE_HOLDS } from '../engine/households.mjs';
import { farmSites, FRUIT_RIPE } from '../engine/smallholding.mjs';
import { cobblerJob, cobblerPracticeJob } from '../engine/footwear.mjs';

function besideBuilding(p, u, v, w, d) {
  const c = Math.cos(p.a), s = Math.sin(p.a);
  return { x: p.x + u * c - v * s, y: p.y + u * s + v * c, w, d, a: p.a };
}

const wildPlants = {
  juniper: { greens: ['#415944', '#536e53', '#617a5c'], fruit: '#464961', width: 0.53, height: 0.77 },
  bilberries: { greens: ['#4b613d', '#5c7346', '#71834e'], fruit: '#424f75', width: 0.49, height: 0.27 },
  hazelnuts: { greens: ['#596343', '#6e794c', '#818a55'], fruit: '#997647', width: 0.64, height: 0.95 },
  willow: { greens: ['#495e42', '#667950', '#88976b'], width: 0.5, height: 1.65 },
};

export function wildPatchPlants(site, map) {
  const { greens, fruit, width, height } = wildPlants[site.crop];
  const road = nearestOnRoads(map, site.at), away = Math.atan2(site.y - road.y, site.x - road.x);
  const rand = rng(Math.floor(hash2(map.seed + 71, site.x * 100, site.y * 100) * 0x100000000));
  const plants = [], count = 4 + Math.floor(rand() * 3), trees = map.trees.filter(tree => dist(tree, site.at) < 5);
  for (let attempt = 0; attempt < 26 && plants.length < count; attempt++) {
    const angle = away + (rand() - 0.5) * 3.15, reach = lerp(0.68, 2.85, rand());
    const x = site.x + Math.cos(angle) * reach, y = site.y + Math.sin(angle) * reach;
    const spread = width * lerp(0.56, 1.24, rand());
    if (isWater(map, x, y, spread) || trees.some(tree => dist(tree, [x, y]) < spread * 0.75) ||
        plants.some(plant => dist([plant.x, plant.y], [x, y]) < (plant.spread + spread) * 0.78) ||
        nearestOnRoads(map, [x, y]).d < 0.64 + spread) continue;
    const rise = height * lerp(0.57, 1.24, rand()), turn = rand() * TAU;
    const foliage = [];
    for (const [index, color] of [...greens, greens[1], greens[2]].entries()) {
      const bearing = turn + index * 2.4 + rand() * 0.52;
      const offset = spread * lerp(0.14, 0.69, rand());
      const radius = spread * lerp(0.39, 0.75, rand());
      const dx = Math.cos(bearing) * offset, dy = Math.sin(bearing) * offset;
      const z = rise * lerp(0.38, 0.76, rand()), depth = rise * lerp(0.25, 0.45, rand());
      const outline = Array.from({ length: 9 }, (_, i) => {
        const a = bearing + TAU * i / 9, r = radius * lerp(0.68, 1.22, rand());
        return [Math.cos(a) * r, Math.sin(a) * r];
      });
      foliage.push({ dx, dy, z, depth, radius, color, outline });
    }
    const berries = !fruit ? [] : foliage.slice(2, 2 + Math.floor(lerp(1, 4, rand()))).map(({ dx, dy, z, depth }) =>
      ({ dx: dx + (rand() - 0.5) * spread / 2, dy: dy + (rand() - 0.5) * spread / 2, z: z + depth * 0.85,
        radius: lerp(0.031, 0.057, rand()) }));
    plants.push({ x, y, spread, fruit, foliage, berries });
  }
  return plants;
}

export function doorOf(p) {
  const dx = p.at[0] - p.x, dy = p.at[1] - p.y, c = Math.cos(p.a || 0), s = Math.sin(p.a || 0);
  const edge = p.w / 2 - 0.3;
  return { along: clamp(dx * c + dy * s, -edge, edge), side: dy * c - dx * s > 0 ? 1 : -1 };
}

// Exterior stacks show empty, low, middling or full stocks without implying one prop per item.
export function displayedStock(world, item) {
  const amount = world?.supplies?.[item], capacity = world?.capacity?.[item];
  return amount > 0 && capacity > 0 ? Math.ceil(clamp(amount / capacity) * 3) : 0;
}

export function storehouseStacks(site) {
  const { along, side } = doorOf(site);
  return [
    { item: 'bread', u: along - 0.57, step: -0.08, v: 0.27, tint: '#b99762' },
    { item: 'preserved', u: along + 0.62, step: 0.05, v: 0.26, tint: '#856543' },
    { item: 'cloth', u: along + 1.08, step: 0.04, v: 0.26, tint: '#b48571' },
  ].map(({ item, u, v, step, tint }) => ({ item, tint,
    slots: Array.from({ length: 3 }, (_, i) => [u + i * step, side * (site.d / 2 + v + i * 0.3)]) }));
}

export const servingAle = (site, world) => site?.kind === 'alehouse' && site.stage === 2 &&
  world?.alehouseTrial?.site === site.id && Boolean(world.alehouseTrial.current);

export function alehouseLanternAt(p) {
  const { along, side } = doorOf(p);
  return { u: along - 0.42, v: side * (p.d / 2 + 0.11), height: 0.57 };
}

export function parishLayout(map) {
  const gardens = [], piles = [], occupied = [];
  function reserve(options, roadGap = 0.15) {
    for (const p of options) {
      const shape = rectPoly(p, 0.1);
      if (!freeGround(map, shape, { gap: 0.08, roadGap, bank: 0.4 })) continue;
      if (occupied.some(other => polysTouch(shape, other))) continue;
      if (map.trees.some(t => dist([p.x, p.y], t) < Math.hypot(p.w, p.d) / 2 + t[2] * 0.5)) continue;
      occupied.push(shape);
      return p;
    }
    return null;
  }

  const wood = place(map, 'wood');
  if (wood) {
    const [x, y] = wood.at, options = [];
    for (const radius of [1.35, 1.9, 2.6, 3.3, 4.2]) {
      for (let i = 0; i < 12; i++) {
        const a = TAU * i / 12;
        options.push({ x: x + radius * Math.cos(a), y: y + radius * Math.sin(a), w: 1.2, d: 0.76, a });
      }
    }
    const p = reserve(options);
    if (p) piles.push({ ...p, id: wood.id, common: true, columns: 4, rows: 4 });
  }
  // The woodward splits logs on a block between where they stand and the common pile, and the chips
  // lie about it.
  const pile = piles.find(q => q.common), block = wood && pile ? chopping(map, wood.at, pile) : null;

  const cobblerHome = place(map, map.cobblerHome);
  let bench = null;
  if (cobblerHome?.stage === 2) {
    const p = cobblerHome;
    const door = Math.sign((p.at[0] - p.x) * -Math.sin(p.a) + (p.at[1] - p.y) * Math.cos(p.a)) || 1;
    const options = [0.25, -0.35, 0.7].flatMap(offset => [-1, 1].map(side =>
      besideBuilding(p, side * (p.w / 2 + 0.88), door * offset, 1.25, 0.56)));
    const selected = reserve(options, 0.08);
    if (selected) {
      const stand = besideBuilding(selected, 0, door * 0.46, 0, 0);
      const pupil = besideBuilding(selected, 0.41, -door * 0.44, 0, 0);
      bench = { ...selected, id: 'cobbler-bench', kind: 'cobblerBench', name: 'Cobbler’s bench', stage: 2, home: p.id,
        workAt: { x: stand.x, y: stand.y, heading: p.a - door * Math.PI / 2 },
        learnAt: { x: pupil.x, y: pupil.y, heading: p.a + door * Math.PI / 2 } };
    }
  }
  for (const p of map.places) {
    if (p.kind !== 'cottage' || p.stage !== 2) continue;
    const door = Math.sign((p.at[0] - p.x) * -Math.sin(p.a) + (p.at[1] - p.y) * Math.cos(p.a)) || 1;
    const garden = reserve([1.5, 1.15, 0.8].map(d => besideBuilding(p, 0, -door * (p.d / 2 + 0.26 + d / 2), p.w, d)));
    if (garden) gardens.push({ ...garden, id: p.id, door });
    const options = [-1, 1].map(side => besideBuilding(p, side * (p.w / 2 + 0.74), -door * p.d * 0.18, 0.8, 0.48));
    options.push(besideBuilding(p, 0, -door * (p.d / 2 + (garden?.d ?? 0) + 0.85), 0.8, 0.48));
    const pile = reserve(options);
    if (pile) piles.push({ ...pile, id: p.id, columns: 3, rows: 3 });
  }

  const kitchen = place(map, farmSites.garden.id), orchard = place(map, farmSites.orchard.id);
  const pasture = place(map, farmSites.pasture.id), green = place(map, 'green'), meadowOptions = [];
  if (kitchen) {
    const door = Math.sign((kitchen.at[0] - kitchen.x) * -Math.sin(kitchen.a) + (kitchen.at[1] - kitchen.y) * Math.cos(kitchen.a)) || 1;
    gardens.push({ ...kitchen, door });
  }
  if (!pasture && green) {
    for (const radius of [7, 10, 13, 17]) {
      for (let i = 0; i < 16; i++) {
        const a = i * TAU / 16;
        meadowOptions.push({ x: green.x + Math.cos(a) * radius, y: green.y + Math.sin(a) * radius, w: 4.4, d: 3.6, a: 0 });
      }
    }
  }
  const meadow = pasture ?? reserve(meadowOptions, 0.6);
  const sheepFence = meadow ? encloseMeadow(map, meadow) : [];
  const sheep = meadow ? [[-1.35, 0.1], [-0.48, -1.05], [0.1, 0.82], [0.76, -0.25], [1.42, 0.89], [-1.68, -0.88], [0.57, -1.27], [-0.91, 1.26]]
    .map(([u, v], i) => {
      const { x, y } = besideBuilding(meadow, u, v, 0, 0);
      return { kind: 'sheep', x, y, phase: (map.seed % 17 + i * 5) * 0.6, coat: i % 3 };
    }) : [];
  const appleTrees = orchard ? [-1.4, 0, 1.4].map(u => {
    const { x, y } = besideBuilding(orchard, u, 0, 0, 0);
    return [x, y, 0.66, 0];
  }) : [];
  for (const pile of piles) pile.logs = woodLogs(pile);
  const wild = map.places.filter(site => site.kind === 'wildPatch' || site.kind === 'willowStand')
    .map(site => ({ site, plants: wildPatchPlants(site, map) }));
  const hiveStand = orchard && besideBuilding(orchard, 0, Math.min(1, orchard.d / 2 - 0.32), 1.38, 0.58);
  return { gardens, piles, sheep, sheepFence, appleTrees, hiveStand, pasture, orchard, common: piles.find(p => p.common), block, bench, wild };
}

export function atCobblerBench(position, actor, bench) {
  if (!bench || position.moving || actor.action.phase !== 'working' || actor.action.target !== bench.home) return position;
  if (actor.action.job === cobblerJob) return { ...position, ...bench.workAt };
  if (actor.action.job === cobblerPracticeJob) return { ...position, ...bench.learnAt };
  return position;
}

// The flock as drawn: the grown sheep in their places, and each lamb at its mother's side, small and
// keeping step with her.
export function visibleSheep(layout, world) {
  const flock = world?.smallholding?.flock;
  if (!layout.pasture || !flock) return layout.sheep.slice(0, 5);
  const grown = Math.min(layout.sheep.length, flock.ewes + flock.rams + flock.spare), out = layout.sheep.slice(0, grown);
  for (let i = flock.ewes; i < Math.min(grown, flock.ewes + flock.rams); i++) out[i] = { ...out[i], ram: true };
  const mothers = Math.max(1, Math.min(flock.ewes, grown));
  // Offset in pasture coordinates so the pair stay inside the rails on a rotated site.
  const a = layout.pasture.a ?? 0, c = Math.cos(a), s = Math.sin(a);
  for (let i = 0; i < flock.lambs && out.length < layout.sheep.length && grown; i++) {
    const mother = layout.sheep[i % mothers], side = Math.floor(i / mothers) % 2 ? -1 : 1;
    out.push({ ...mother, x: mother.x - 0.42 * c - side * 0.32 * s, y: mother.y - 0.42 * s + side * 0.32 * c, lamb: true });
  }
  return out;
}

export function workHeading(position, activity, commonPile) {
  if (!activity.working || !commonPile || !['cut', 'fetchWood'].includes(activity.job)) return position.heading;
  return Math.atan2(commonPile.y - position.y, commonPile.x - position.x);
}

function rails(a, b) {
  const n = Math.ceil(dist(a, b) / 0.95);
  const point = t => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
  return Array.from({ length: n }, (_, i) => [point(i / n), point((i + 1) / n)]);
}

export function fenceSpans(garden) {
  const [nw, ne, se, sw] = rectPoly(garden);
  // The side facing the cottage stays open.
  const sides = garden.door > 0 ? [[sw, nw], [nw, ne], [ne, se]] : [[nw, sw], [sw, se], [se, ne]];
  return sides.flatMap(([a, b]) => rails(a, b));
}

// Face the existing approach, or the nearest lane on older maps without a pasture site.
function encloseMeadow(map, meadow) {
  const corners = rectPoly(meadow);
  const road = !meadow.at && nearestOnRoads(map, [meadow.x, meadow.y]);
  const entrance = meadow.at || (road ? [road.x, road.y] : [meadow.x, meadow.y]);
  const edges = corners.map((a, i) => {
    const b = corners[(i + 1) % corners.length];
    return { a, b, ...segDist(entrance, a, b) };
  });
  const approach = edges.reduce((best, edge) => edge.d < best.d ? edge : best);
  return edges.flatMap(edge => {
    const { a, b } = edge;
    if (edge !== approach) return rails(a, b);
    const length = dist(a, b), half = 0.46 / length;
    const t = clamp(edge.t, half + 0.1, 0.9 - half);
    const point = u => [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
    const hinge = point(t - half), latch = point(t + half);
    return [...rails(a, hinge), [hinge, latch, 'gate'], ...rails(latch, b)];
  });
}

export function logsIn(pile, world) {
  const stock = pile.common ? world?.supplies?.wood : world?.cottages?.[pile.id]?.woodpile;
  const capacity = pile.common ? world?.capacity?.wood || 32 : WOODPILE_HOLDS;
  return Math.ceil(clamp((stock || 0) / capacity) * pile.rows * pile.columns);
}

function woodLogs(pile) {
  const diameter = pile.d / pile.columns;
  return Array.from({ length: pile.rows * pile.columns }, (_, i) => {
    const row = Math.floor(i / pile.columns), column = i % pile.columns;
    return { u: Math.sin(i * 2.6) * diameter * 0.26, v: (column - (pile.columns - 1) / 2) * diameter * (1 - row * 0.13),
      height: (row * 0.84 + 0.55) * diameter, length: pile.w * (0.86 + (i % 3) * 0.07), radius: diameter * 0.49 };
  });
}

export function strayCattle(map, world) {
  const field = world && herdLoose(world) && place(map, world.herd.field);
  if (field?.stage !== 2) return [];
  return [[-1.6, 0.2], [0.48, -1.02], [1.42, 1.04]].map(([u, v], i) => ({
    ...besideBuilding(field, u, v, 0, 0), kind: 'cattle', phase: 3 + i * 3.3, coat: i,
  }));
}

export function animalPose(animal, now) {
  const cycle = now / 11000 + animal.phase / TAU;
  const lap = Math.floor(cycle), f = cycle - lap, walk = clamp(f / 0.52);
  const angle = animal.phase + (lap + walk * walk * (3 - 2 * walk)) * 2.3;
  const graze = clamp(Math.min((f - 0.52) * 12, (1 - f) * 12));
  return { x: animal.x + Math.cos(angle) * 0.32, y: animal.y + Math.sin(angle) * 0.27, heading: angle + Math.PI / 2,
    stride: Math.sin(angle * 9) * 4 * walk * (1 - walk), lift: Math.cos(angle * 9) * 4 * walk * (1 - walk), graze };
}

export const animalCoats = {
  sheep: ['#e8dfc2', '#d7c8ad', '#f2ebd5'], cattle: ['#a8754d', '#87573b', '#bd9474'], pony: ['#7b5a3e', '#9a8a74'],
};

// The apples showing in the orchard, or null when the trees carry none worth drawing.
//   each  how many hang on a tree: more while the crop is unpicked, and a couple left out of reach once it is in
//   red   how far they have coloured, from 0 (green) to 1
//   size  how far they have swelled, as a share of a ripe apple
// The fruit sets at blossom and is ripe 150 days on. It shows from about half way, colours over the
// last weeks, and is gone with October whether or not it was picked.
export function orchardFruit(world, minute = world?.minute) {
  const orchard = world?.smallholding?.orchard, fruit = orchard?.fruit;
  if (!fruit || !Number.isFinite(minute)) return null;
  const { month, year } = dateOf(minute);
  if (fruit.year !== year || month > 10) return null;
  const grown = clamp(1 - (fruit.readyAt - minute) / FRUIT_RIPE);
  if (grown < 0.5) return null;
  const full = Math.max(1, orchard.trees * (orchard.prunedYear === year ? 4 : 3));
  return { each: 2 + Math.round(5 * clamp(fruit.remaining / full)), red: smooth(0.58, 0.85, grown), size: 0.65 + 0.35 * smooth(0.5, 1, grown) };
}

// Where apples hang on a tree at [x, y], spread round the crown. Each is [round, out, up]: the bearing
// round the trunk, how far out from it as a share of the crown's radius, and how high, from -1 at the
// skirt of the crown to 1 at its top. A tree keeps its first apples as others are picked.
export function appleSpots([x, y], seed, count) {
  const turn = hash2(seed, x * 10, y * 10) * TAU;
  return Array.from({ length: count }, (_, i) => [turn + i * 2.4 + (hash2(seed + 11, x * 10 + i, y * 10) - 0.5) * 0.7,
    0.42 + 0.4 * hash2(seed + 12, x * 10 + i, y * 10), hash2(seed + 13, x * 10 + i, y * 10) * 1.1 - 0.55]);
}

// Where people fishing stand: at the water's edge off the fishing bank, a few steps apart when there
// are several, each looking out over the water. Gives [x, y, heading] for each of count anglers.
export function fishingStands(map, count, bank = map.places.find(p => p.kind === 'fishing')) {
  const river = map.terrain.river;
  if (!bank || !count) return [];
  let near = null;
  for (let i = 1; i < river.length; i++) {
    const hit = segDist([bank.x, bank.y], river[i - 1], river[i]);
    if (!near || hit.d < near.d) near = hit;
  }
  const d = near.d || 1, out = [(near.x - bank.x) / d, (near.y - bank.y) / d], along = [-out[1], out[0]];
  return Array.from({ length: count }, (_, i) => {
    const shift = (i - (count - 1) / 2) * 0.9;
    let x = bank.x + along[0] * shift, y = bank.y + along[1] * shift;
    // Out from the landing until one more step would be in the water.
    for (let s = 0; s < 8 && heightAt(map, x + out[0] * 0.3, y + out[1] * 0.3) > WATER_LEVEL + 0.04; s += 0.1) { x += out[0] * 0.1; y += out[1] * 0.1; }
    return [x, y, Math.atan2(out[1], out[0])];
  });
}

// Someone at the fishing bank with a line in the water.
const angling = (actor, p) => Boolean(p) && !p.moving && actor.action?.phase === 'working' &&
  (actor.action.kind === 'salmonWatch' || (actor.action.job === 'fish' && actor.action.cast) ||
    (actor.action.kind === 'pastime' && ['angle', 'swim'].includes(actor.action.pastime))) && !actor.action.queued && !actor.action.indoors;

// The engine leaves anglers on the landing. A view walks each of them the last few steps to their
// place at the water's edge, and back to the landing when they finish. Make one for each view, then
// for each frame call begin with the actors and their places, and place for each resident.
export function createAnglers() {
  const stood = new Map(), stands = new Map(), assigned = new Map();
  let seen = null;
  return {
    begin(map, actors, at) {
      if (map !== seen) { seen = map; stands.clear(); }
      assigned.clear();
      const groups = new Map();
      for (const actor of actors) {
        if (!angling(actor, at(actor.id))) continue;
        const bank = place(map, actor.action.target);
        if (bank?.kind !== 'fishing') continue;
        if (!groups.has(bank)) groups.set(bank, []);
        groups.get(bank).push(actor.id);
      }
      for (const [bank, fishers] of groups) {
        const key = bank.id + ':' + fishers.length;
        if (!stands.has(key)) stands.set(key, fishingStands(map, fishers.length, bank));
        const spots = stands.get(key);
        fishers.sort().forEach((id, i) => {
          const [x, y, a] = spots[i];
          const bathing = actors.find(actor => actor.id === id)?.action.pastime === 'swim';
          assigned.set(id, bathing ? [x + Math.cos(a) * 0.65, y + Math.sin(a) * 0.65, a] : spots[i]);
        });
      }
    },
    // Where to draw a resident whose place on the path is p, dt seconds after the last frame.
    place(id, p, dt) {
      const stand = assigned.get(id), was = stood.get(id);
      if (!stand && !was) return p;
      const [tx, ty] = stand ?? [p.x, p.y], cur = was ?? { x: p.x, y: p.y };
      const gap = Math.hypot(tx - cur.x, ty - cur.y), step = gap > 6 ? gap : Math.min(gap, dt * (stand ? 1.1 : 3));
      if (gap) { cur.x += (tx - cur.x) / gap * step; cur.y += (ty - cur.y) / gap * step; }
      const left = gap - step;
      if (!stand && left < 0.01) { stood.delete(id); return p; }
      stood.set(id, cur);
      return { ...p, x: cur.x, y: cur.y, moving: p.moving || left > 0.02,
        heading: left > 0.02 ? Math.atan2(ty - cur.y, tx - cur.x) : stand ? stand[2] : p.heading };
    },
  };
}

// A chopping block a little way from where the woodward stands, toward the pile, with chips scattered
// round it as [x, y, size, turn].
function chopping(map, [sx, sy], pile) {
  const d = Math.hypot(pile.x - sx, pile.y - sy) || 1, x = sx + (pile.x - sx) / d * 0.55, y = sy + (pile.y - sy) / d * 0.55;
  const chips = Array.from({ length: 34 }, (_, i) => {
    const a = hash2(map.seed + 171, i, 1) * TAU, r = 0.18 + Math.pow(hash2(map.seed + 171, i, 2), 0.7) * 0.85;
    return [x + Math.cos(a) * r, y + Math.sin(a) * r, 0.035 + hash2(map.seed + 171, i, 3) * 0.05, hash2(map.seed + 171, i, 4) * TAU];
  });
  return { x, y, chips };
}

// How far the walls and roof of a building in progress have gone, from 0 as its frame goes up to 1 as
// it is finished. The frame stands at 35% of the work.
export function raisedOf(world, id) {
  const project = world?.projects?.find(p => p.id === id);
  return project ? clamp((project.done / project.need - 0.35) / 0.65) : 0;
}

// While a bake is on, loaves come out onto a board by the oven mouth, up to five. Gives how many show,
// and where the board stands as { x, y, a } with a the way the oven faces.
export function ovenLoaves(map, actors) {
  const oven = map.places.find(p => p.kind === 'oven' && p.stage === 2);
  if (!oven) return null;
  let made = 0;
  for (const a of actors) {
    const action = a.action;
    if (action?.job !== 'bake' || action.phase !== 'working' || action.target !== oven.id) continue;
    made = Math.max(made, Math.min(5, Math.floor(clamp(1 - (action.remaining ?? 58) / 58) * 6)));
  }
  const side = (oven.at[0] - oven.x) * -Math.sin(oven.a) + (oven.at[1] - oven.y) * Math.cos(oven.a) > 0 ? 1 : -1;
  const lx = oven.w * 0.27 + 0.72, ly = side * 0.78;
  return { count: made, x: oven.x + lx * Math.cos(oven.a) - ly * Math.sin(oven.a), y: oven.y + lx * Math.sin(oven.a) + ly * Math.cos(oven.a), a: oven.a };
}

// The peddler's pitch on the green: the cloth is spread between the spot where villagers gather and the
// way in, and the peddler stands behind it on the road side, facing the customers.
export function pitchOf(map) {
  const green = map.places.find(p => p.kind === 'green');
  if (!green) return null;
  // The way in is the path that leaves the green's gathering spot and runs furthest from the middle of
  // the green, rather than the short spur to the well.
  const [ax, ay] = green.at, out = (map.edges || []).filter(([a, b]) => a === green.node || b === green.node)
    .map(([a, b]) => map.nodes[a === green.node ? b : a]).sort((m, n) => Math.hypot(n[0] - green.x, n[1] - green.y) - Math.hypot(m[0] - green.x, m[1] - green.y));
  const [nx, ny] = out[0] ?? [green.x, green.y + 1];
  let dx = nx - ax, dy = ny - ay, d = Math.hypot(dx, dy);
  if (d < 0.5) { dx = ax - green.x; dy = ay - green.y; d = Math.hypot(dx, dy) || 1; }
  const ux = dx / d, uy = dy / d, step = Math.min(1.3, Math.max(0.9, d * 0.4));
  return { x: ax + ux * step, y: ay + uy * step, a: Math.atan2(uy, ux), stand: [ax + ux * (step + 0.75), ay + uy * (step + 0.75)],
    graze: [ax + ux * (step + 0.6) - uy * 2, ay + uy * (step + 0.6) + ux * 2], face: Math.atan2(-uy, -ux) };
}
// Where children run round in their game on the green: a ring in the open grass, kept clear of the
// well and of the spot by the way in where people gather and a peddler sets out the pack. The ring is
// as large as fits, as near the middle as it can be. Worked out once for each map.
const rings = new WeakMap();
export function playRing(map) {
  if (rings.has(map)) return rings.get(map);
  const green = map.places.find(p => p.kind === 'green');
  let found = null;
  if (green) {
    const grx = green.rx ?? 4, gry = green.ry ?? 3, pitch = pitchOf(map);
    const inGreen = ([x, y], k) => ((x - green.x) / (grx * k)) ** 2 + ((y - green.y) / (gry * k)) ** 2 <= 1;
    // What the children keep clear of, and by how much.
    const keep = map.places.filter(p => p.kind === 'well' && inGreen([p.x, p.y], 1.2)).map(p => [p.x, p.y, 1.3]);
    if (pitch) keep.push([green.at[0], green.at[1], 0.9], [pitch.x, pitch.y, 1.1], [...pitch.stand, 0.9]);
    const clear = r => {
      // Not running round the well or the pack either: everything kept clear lies outside the ring.
      if (keep.some(([x, y]) => ((x - r.x) / r.rx) ** 2 + ((y - r.y) / r.ry) ** 2 < 1.3)) return false;
      for (let i = 0; i < 28; i++) {
        const a = i * TAU / 28, pt = [r.x + Math.cos(a) * r.rx, r.y + Math.sin(a) * r.ry];
        if (!inGreen(pt, 0.9) || keep.some(([x, y, d]) => Math.hypot(pt[0] - x, pt[1] - y) < d)) return false;
      }
      return true;
    };
    for (const scale of [1, 0.85, 0.72, 0.6, 0.5]) {
      const rx = Math.max(1.2, grx * 0.5 * scale), ry = Math.max(1, gry * 0.5 * scale);
      let best = null;
      for (let u = -grx; u <= grx; u += 0.25) for (let v = -gry; v <= gry; v += 0.25) {
        const r = { x: green.x + u, y: green.y + v, rx, ry };
        if (clear(r) && (!best || Math.hypot(u, v) < best.d)) best = { ...r, d: Math.hypot(u, v) };
      }
      if (best) { found = { x: best.x, y: best.y, rx, ry }; break; }
    }
    found ??= { x: green.x, y: green.y, rx: Math.max(1.2, grx * 0.5), ry: Math.max(1, gry * 0.5) };
  }
  rings.set(map, found);
  return found;
}

// Children at play on the green. The engine leaves them standing where they arrived; a view sets them
// running round a ring on the grass, spaced out as in a chasing game, now and then all turning to run
// the other way. Each eases onto the ring when play begins and back to where the engine has them when
// it ends. Make one for each view, then each frame call begin with the actors, their places and the
// time, and place for each resident.
export function createPlay() {
  const stood = new Map();
  let players = [], ring = null, time = 0, run = 0, last = 0;
  return {
    begin(map, actors, at, now) {
      const green = map.places.find(p => p.kind === 'green');
      players = green ? actors.filter(a => a.child && a.action?.kind === 'play' && a.action.phase === 'working' && a.action.target === green.id && at(a.id) && !at(a.id).moving)
        .map(a => a.id).sort() : [];
      ring = green && playRing(map);
      // The game turns about every twenty seconds, so the ring runs one way and then the other.
      const dt = Math.min(0.25, Math.max(0, (now - last) / 1000)); last = now; time = now;
      run += dt * (Math.floor(now / 20000) % 2 ? -0.55 : 0.55);
    },
    place(id, p, dt) {
      const i = players.indexOf(id), was = stood.get(id);
      if (i < 0 && !was) return p;
      let tx = p.x, ty = p.y, heading = p.heading;
      if (i >= 0) {
        const a = run + i * TAU / players.length, wobble = 1 + 0.12 * Math.sin(time * 0.0017 + i * 2.1);
        tx = ring.x + Math.cos(a) * ring.rx * wobble; ty = ring.y + Math.sin(a) * ring.ry * wobble;
        heading = Math.atan2(Math.cos(a) * ring.ry, -Math.sin(a) * ring.rx) + (Math.floor(time / 20000) % 2 ? Math.PI : 0);
      }
      const cur = was ?? { x: p.x, y: p.y, gone: 0 }, gap = Math.hypot(tx - cur.x, ty - cur.y);
      const step = gap > 8 ? gap : Math.min(gap, dt * (i >= 0 ? 2.2 : 3));
      if (gap) { cur.x += (tx - cur.x) / gap * step; cur.y += (ty - cur.y) / gap * step; }
      cur.gone += i >= 0 ? Math.max(step, dt * 0.55 * Math.hypot(ring.rx, ring.ry) * 0.7) : step;
      if (i < 0 && gap - step < 0.01) { stood.delete(id); return p; }
      stood.set(id, cur);
      return { ...p, x: cur.x, y: cur.y, moving: true, gone: cur.gone * 1.6, heading: gap - step > 0.05 ? Math.atan2(ty - cur.y, tx - cur.x) : heading };
    },
  };
}
