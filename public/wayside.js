import { hash2, rng, segDist, TAU } from '../engine/geom.mjs';
import { HALF } from '../engine/roads.mjs';
import { isWater } from '../engine/terrain.mjs';
import { doorOf } from './parish.js';
import { countryside } from './countryside.js';

const layouts = new WeakMap();

// Only nearby things can block a patch of grass. Index the roads, buildings
// and existing plantings once per survey, including the private gardens.
function clearance(map, parish) {
  const cells = new Map(), stride = Math.ceil(map.w / 4) + 8;
  function reserve(x, y, w, h, touches) {
    for (let i = Math.floor((x - w - 1) / 4); i <= Math.floor((x + w + 1) / 4); i++) {
      for (let j = Math.floor((y - h - 1) / 4); j <= Math.floor((y + h + 1) / 4); j++) {
        const k = i + j * stride;
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push(touches);
      }
    }
  }
  function line(a, b, width) {
    reserve((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(b[0] - a[0]) / 2 + width,
      Math.abs(b[1] - a[1]) / 2 + width, (x, y, r) => segDist([x, y], a, b).d < width + r);
  }
  for (const [a, b, kind] of map.edges) line(map.nodes[a], map.nodes[b], HALF[kind]);
  for (const p of [...map.places, ...parish.gardens, ...parish.piles, parish.bench, parish.hiveStand]) {
    if (!p) continue;
    const w = p.w / 2 || p.rx || (p.kind === 'well' ? 0.72 : 0), h = p.d / 2 || p.ry || w;
    if (!w) continue;
    const c = Math.cos(p.a || 0), s = Math.sin(p.a || 0), span = Math.hypot(w, h);
    reserve(p.x, p.y, span, span, (x, y, r) =>
      Math.abs((x - p.x) * c + (y - p.y) * s) < w + r && Math.abs((y - p.y) * c - (x - p.x) * s) < h + r);
  }
  function circle(x, y, size) {
    reserve(x, y, size, size, (u, v, r) => (u - x) ** 2 + (v - y) ** 2 < (size + r) ** 2);
  }
  for (const [x, y, r] of map.trees) circle(x, y, r * 0.24);
  for (const patch of parish.wild) for (const p of patch.plants) circle(p.x, p.y, p.spread);
  if (parish.block) circle(parish.block.x, parish.block.y, 0.6);
  for (const [a, b] of parish.sheepFence) line(a, b, 0.15);
  const clear = (x, y, r) => x > r && y > r && x < map.w - r && y < map.h - r &&
    !cells.get(Math.floor(x / 4) + Math.floor(y / 4) * stride)?.some(test => test(x, y, r));
  const open = (x, y, r) => clear(x, y, r) && !isWater(map, x, y, r + 0.65);
  return { open, clear, line, circle };
}

// A tree on the edge of a stand has close neighbours on one side and
// daylight on the other. Grow the underbrush into its largest open sector.
function woodMargins(trees) {
  const cells = new Map(), edges = [];
  const key = (i, j) => i + ',' + j;
  for (const t of trees) {
    const k = key(Math.floor(t[0] / 4), Math.floor(t[1] / 4));
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(t);
  }
  for (const tree of trees) {
    const [x, y, r] = tree, rays = [], i = Math.floor(x / 4), j = Math.floor(y / 4);
    for (let u = i - 1; u <= i + 1; u++) for (let v = j - 1; v <= j + 1; v++) {
      for (const t of cells.get(key(u, v)) || []) {
        if (t !== tree && (t[0] - x) ** 2 + (t[1] - y) ** 2 < 16) rays.push(Math.atan2(t[1] - y, t[0] - x));
      }
    }
    if (rays.length < 2) continue;
    rays.sort((a, b) => a - b);
    rays.push(rays[0] + TAU);
    let gap = 2.34, angle;
    for (let k = 1; k < rays.length; k++) {
      if (rays[k] - rays[k - 1] <= gap) continue;
      gap = rays[k] - rays[k - 1];
      angle = rays[k] - gap / 2;
    }
    if (angle !== undefined) edges.push({ x, y, r, angle });
  }
  return edges;
}

export function waysideLayout(map, parish) {
  const cached = layouts.get(map);
  if (cached && cached.revision === map.revision) return cached;
  const space = clearance(map, parish), { open, line } = space;
  const yardTracks = new Map();
  const yards = [], verges = [], margins = [], tufts = [], stones = [], briars = [], fungi = [], sticks = [];
  // Seeding each group by position keeps the rest of the parish still when
  // a new track opens or a cottage is finished.
  const at = (x, y, salt) => rng(hash2(map.seed + salt, x * 100, y * 100) * 4294967296);
  function grass(rand, x, y, chance, height, roadside = false) {
    const h = height * (0.55 + rand() * 0.55), bloom = rand() < chance, tint = rand();
    if (open(x, y, 0.09)) tufts.push({ x, y, h, tint, bloom, roadside });
  }
  for (const p of map.places) {
    if (p.kind !== 'cottage' || p.stage !== 2) continue;
    const { along, side } = doorOf(p), c = Math.cos(p.a), s = Math.sin(p.a);
    const point = (u, v) => [p.x + u * c - side * v * s, p.y + u * s + side * v * c];
    const front = p.d / 2, path = [point(along, front)];
    // On a gable facing the road the track ends beside the house. Round
    // the corner before going to the same door that Walk uses.
    const u = (p.at[0] - p.x) * c + (p.at[1] - p.y) * s;
    const turned = Math.abs(u) > p.w / 2;
    if (turned) {
      path.push(point(along, front + 0.28), point(Math.sign(u) * (p.w / 2 + 0.28), front + 0.28));
    }
    path.push(p.at);
    const track = map.edges.find(([a, b, kind]) => kind === 'track' && (a === p.node || b === p.node));
    if (track) {
      path.push(map.nodes[track[0] === p.node ? track[1] : track[0]]);
      yardTracks.set(map.nodes[track[0]], map.nodes[track[1]]);
    }
    for (let i = 1; i < path.length; i++) line(path[i - 1], path[i], 0.23);
    const rand = at(p.x, p.y, 81), pile = parish.piles.find(q => q.id === p.id);
    yards.push({ id: p.id, path, pile, angle: p.a });
    const count = 2 + Math.floor(rand() * 2);
    for (let i = 0; i < count; i++) {
      const across = turned && i > 0;
      const [x, y] = across ? point(along + Math.sign(u) * 0.29 * i, front + 0.29)
        : point(along + (rand() - 0.5) * 0.105, front + 0.16 + 0.27 * i);
      stones.push({ x, y, angle: p.a + (rand() - 0.5) * 0.45, w: across ? 0.11 : 0.16 + rand() * 0.05,
        h: across ? 0.14 : 0.105, tint: rand() });
    }
    for (const end of [-1, 1]) {
      const flowers = rand() < 0.66 ? 0.28 : 0.025;
      for (let i = 0; i < 15; i++) {
        const uv = i < 8 ? [end * (p.w / 2 - rand() * 1.13), front + 0.12 + rand() * 0.24]
          : [end * (p.w / 2 + 0.12 + rand() * 0.21), front - rand() * p.d];
        grass(rand, ...point(...uv), flowers, 0.23);
      }
    }
  }
  for (const [a, b, kind] of map.edges) {
    if (kind !== 'lane' && kind !== 'road') continue;
    const [x, y] = map.nodes[a], [u, v] = map.nodes[b];
    const angle = Math.atan2(v - y, u - x), c = Math.cos(angle), s = Math.sin(angle);
    const length = Math.hypot(u - x, v - y);
    for (const side of [-1, 1]) {
      const rand = at(x, y, 138 + side);
      for (let d = rand() * 2.05; d < length; d += 1.08 + rand() * 1.82) {
        const off = side * (HALF[kind] + 0.13 + rand() ** 2 * 0.48);
        const vx = x + c * d - s * off, vy = y + s * d + c * off;
        if (!open(vx, vy, 0.105)) continue;
        verges.push({ x: vx, y: vy, angle, length: 0.82 + rand() * 1.3, tint: rand(),
          shoulder: off - side * HALF[kind] });
        const chance = rand() < 0.28 ? 0.35 : 0;
        for (let i = 0, n = 3 + rand() * 6; i < n; i++) {
          const t = (rand() - 0.5) * 1.54, z = (rand() - 0.5) * 0.72;
          grass(rand, vx + c * t - s * z, vy + s * t + c * z, chance, 0.21, true);
        }
        if (rand() < 0.36) stones.push({ x: vx, y: vy, angle: angle + rand(), w: 0.065 + rand() * 0.05,
          h: 0.056, tint: rand() * 0.72, roadside: true });
      }
    }
  }
  for (const edge of woodMargins(map.trees)) {
    const { x, y, r, angle } = edge, rand = at(x, y, 233);
    const c = Math.cos(angle), s = Math.sin(angle);
    const point = (d, t) => [x + c * d - s * t, y + s * d + c * t];
    const [bx, by] = point(r * 0.95 + rand() * 0.61, rand() - 0.5);
    if (!open(bx, by, 0.38)) continue;
    margins.push({ x: bx, y: by, angle, tint: rand() });
    if (rand() < 0.76) {
      for (let i = 0; i < 5; i++) {
        const a = 2.4 * i, size = 0.17 + rand() * 0.21;
        const u = bx + i * 0.1 * Math.cos(a), v = by + i * 0.1 * Math.sin(a);
        if (open(u, v, size)) briars.push({ x: u, y: v, r: size, tint: rand() });
      }
    }
    for (let i = 0; i < 8; i++) grass(rand, ...point(r + rand() * 1.22, (rand() - 0.5) * 1.83), 0, 0.29);
    if (rand() < 0.42) {
      const side = rand() < 0.5 ? -1 : 1;
      for (let i = 0, n = 2 + Math.floor(3 * rand()); i < n; i++) {
        const [mx, my] = point(r + rand() * 0.43, side * (0.64 + i * 0.13));
        if (open(mx, my, 0.105)) fungi.push({ x: mx, y: my, r: 0.049 + rand() * 0.045, tint: rand() });
      }
    } else {
      const [tx, ty] = point(r + 1.09, rand() * 1.4 - 0.7);
      if (!open(tx, ty, 0.59)) continue;
      const turn = angle + 0.7 + 1.9 * rand(), joint = [tx, ty];
      const tip = (a, d) => [tx + Math.cos(a) * d, ty + Math.sin(a) * d];
      const radius = 0.024 + rand() * 0.022;
      sticks.push({ a: tip(turn, -0.29 - rand() * 0.24), b: joint, radius },
        { a: joint, b: tip(turn + rand() * 0.55 - 0.275, 0.24 + rand() * 0.29), radius: radius * 0.73 });
      if (rand() < 0.76) sticks.push({ a: joint, b: tip(turn + (rand() < 0.5 ? -1 : 1) * (0.55 + rand() * 0.57),
        0.16 + rand() * 0.23), radius: radius * 0.49 });
    }
  }
  const landscape = countryside(map, parish, space, at, grass);
  const layout = { revision: map.revision, yards, yardTracks, verges, margins, tufts, stones, briars, fungi, sticks, landscape };
  layouts.set(map, layout);
  return layout;
}
