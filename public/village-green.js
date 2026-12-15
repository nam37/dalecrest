// Presentation only. Use the stored roads, well and gathering point without
// changing the simulation's routes, lots or random sequence.
import { rng, segDist, TAU } from '../engine/geom.mjs';

export const swingPoint = green => [green.x - 1.04, green.y - green.ry * 0.68];
export const benchPoint = green => [green.x + green.rx * 0.59, green.y + 0.59];
export const swingHeight = 1.045;
export const crownRadius = (r, tint, leaf) => leaf > tint * 0.72 ? r * (0.44 + 0.56 * leaf) : 0;
const layouts = new WeakMap();

function makeAsh(green) {
  const [sx, sy] = swingPoint(green);
  const x = sx - 2, y = sy - 0.32;
  // The same spreading limbs give the ash its silhouette on the plan and
  // in the walk. Points are [east, height, south] relative to the roots.
  const fork = [0.06, 0.94, -0.03];
  const wood = [], leaves = [];
  const limb = (a, b, r, tip) => wood.push({ a, b, r, tip });
  limb([0, -0.12, 0], [-0.03, 0.48, 0.015], 0.23, 0.156);
  limb([-0.03, 0.46, 0.015], fork, 0.16, 0.13);
  // A low bough with a short horizontal span where the ropes can hang.
  const elbow = [0.74, 1.09, 0.22], inner = [1.59, swingHeight, 0.32], outer = [2.19, swingHeight, 0.32];
  const bud = [2.37, 1.46, 0.14], spur = [1.33, 1.56, -0.07];
  limb([0.03, 0.76, 0], elbow, 0.122, 0.089);
  limb(elbow, inner, 0.091, 0.06);
  limb(inner, outer, 0.064, 0.049);
  limb(elbow, spur, 0.069, 0.035);
  limb(spur, [1.61, 1.88, -0.44], 0.038, 0.013);
  limb(spur, [1.92, 1.81, 0.05], 0.032, 0.012);
  limb(outer, bud, 0.051, 0.022);
  limb(bud, [2.51, 1.77, -0.1], 0.026, 0.008);
  limb(bud, [2.24, 1.84, 0.02], 0.023, 0.007);
  leaves.push({ at: [2.26, 1.82, -0.11], r: 0.38, tint: 0.55 }, { at: [1.75, 2, -0.26], r: 0.51, tint: 0.84 });
  const random = rng(173);
  for (let i = 0; i < 9; i++) {
    const a = TAU * (i + random() * 0.4) / 9;
    const reach = 0.87 + random() * 0.53, h = 1.86 + random() * 0.66;
    const point = (angle, d, height) => [Math.cos(angle) * d, height, Math.sin(angle) * d * 0.82];
    limb([0, 0.24, 0], point(a, 0.42 + random() * 0.25, -0.045), 0.102, 0.018);
    const knee = point(a - 0.22, 0.32 + (i % 3) * 0.13, 1.2 + random() * 0.42);
    const end = point(a, reach * 0.86, h - 0.27);
    limb(fork, knee, 0.087, 0.062);
    limb(knee, end, 0.065, 0.042);
    for (const side of [-1, 1]) {
      const tip = point(a + side * 0.18, reach + random() * 0.2, h);
      limb(end, tip, 0.038, 0.018);
      limb(tip, point(a + side * 0.29, reach + 0.39, h + 0.12), 0.019, 0.005);
      limb(tip, point(a + side * 0.12, reach + 0.41, h + 0.28), 0.016, 0.004);
      leaves.push({ at: tip, r: 0.44 + random() * 0.19, tint: random() });
    }
    if (i % 2 === 0) {
      const top = point(a, 0.51, h + 0.5);
      limb(knee, top, 0.052, 0.014);
      leaves.push({ at: top, r: 0.57 + i * 0.023, tint: 0.29 + random() * 0.7 });
    }
  }
  leaves.sort((a, b) => a.at[1] - b.at[1]);
  return { x, y, wood, leaves, swing: [sx, sy] };
}

export function villageGreen(map) {
  if (layouts.has(map)) return layouts.get(map);
  const lawn = map.places.find(p => p.kind === 'green');
  if (!lawn) return null;
  const { x, y, rx, ry } = lawn;
  const well = map.places.find(p => p.id === 'well');
  const ash = makeAsh(lawn), bench = benchPoint(lawn);
  const paths = map.edges.filter(([a, b]) => segDist([x, y], map.nodes[a], map.nodes[b]).d < rx + 1);
  const onPath = (point, radius) => paths.some(([a, b]) => segDist(point, map.nodes[a], map.nodes[b]).d < radius);
  const random = rng(map.seed + 509);
  const stones = [], tufts = [], litter = [];
  // Broken fan of flat stones on the side where people stand to draw water.
  if (well) {
    const angle = Math.atan2(well.at[1] - well.y, well.at[0] - well.x);
    for (const [d, count] of [[0.744, 6], [1.02, 4], [1.27, 2]]) {
      for (let i = 0; i < count; i++) {
        const a = angle + (i - (count - 1) / 2) * 0.37 / d;
        const r = d + random() * 0.038;
        stones.push({ x: well.x + Math.cos(a) * r, y: well.y + Math.sin(a) * r,
          angle: a + random() * 0.42, w: 0.092 + random() * 0.04, h: 0.13 + random() * 0.05, tint: random() });
      }
    }
  }
  // Little colonies in the rough, leaving the dance floor and approaches open.
  for (const [u, v, size] of [[-0.82, -0.09, 11], [-0.68, 0.56, 18], [-0.35, 0.77, 7],
    [0.47, 0.68, 14], [0.84, 0.28, 9], [0.75, -0.32, 18], [0.34, -0.83, 11], [-0.08, -0.83, 6]]) {
    for (let i = 0; i < size; i++) {
      const tx = x + u * rx + (random() + random() - 1) * 1.03;
      const ty = y + v * ry + (random() + random() - 1) * 0.62;
      if (onPath([tx, ty], 0.38) || Math.hypot(tx - bench[0], ty - bench[1]) < 1.04) continue;
      tufts.push({ x: tx, y: ty, h: 0.085 + random() * 0.15, bloom: random() < 0.36, tint: random() });
    }
  }
  for (let i = 0; i < 96; i++) {
    const a = random() * TAU, d = Math.sqrt(random()) * 1.95;
    litter.push({ x: ash.x + Math.cos(a) * d, y: ash.y + Math.sin(a) * d, angle: a, tint: random() });
  }
  const entries = new Set([map.nodes[lawn.node]]);
  if (well) entries.add(map.nodes[well.node]);
  const layout = { lawn, well, ash, bench, stones, tufts, litter, entries, benchPath: !onPath(bench, 0.55) };
  layouts.set(map, layout);
  return layout;
}
