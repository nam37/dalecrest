import { rectPoly, TAU } from '../engine/geom.mjs';
import { bridgeDecks } from '../engine/roads.mjs';
import { riverDistance, riverEast } from '../engine/terrain.mjs';
import { fishingStands } from './parish.js';
import { bankLayout } from './salmon.js';

// The survey is shared by the plan and Walk. Keep all positions tied to the
// stored sites, including plots laid out after the village was founded.
function fieldEdges(map, { open, circle }, at, grass) {
  const strips = [], hedges = [];
  for (const field of map.places) {
    if (field.kind !== 'field' || field.stage === 0) continue;
    const corners = rectPoly(field), runs = [];
    for (const [i, [x, y]] of corners.entries()) {
      const [u, v] = corners[(i + 1) % 4];
      const length = Math.hypot(u - x, v - y), angle = Math.atan2(v - y, u - x);
      const dx = Math.cos(angle), dy = Math.sin(angle);
      const point = (d, off) => [x + d * dx + off * dy, y + d * dy - off * dx];
      const rand = at(x, y, 302);
      for (let d = 0.42; d < length - 0.22; d += 0.52 + rand() * 0.37) {
        const [sx, sy] = point(d, 0.19 + rand() * 0.17);
        if (!open(sx, sy, 0.14)) continue;
        const tint = rand();
        strips.push({ x: sx, y: sy, angle, tint });
        for (let j = 0; j < 2 + tint * 5; j++) {
          grass(rand, ...point(d + rand() * 0.73 - 0.36, 0.11 + rand() * 0.38), 0.11, 0.23);
        }
      }
      // Pick one open stretch per established plot, breaking at lanes and gates.
      if (field.stage < 2) continue;
      let run;
      for (let d = 0.75; d < length - 0.65; d += 0.27 + rand() * 0.13) {
        const [hx, hy] = point(d, 0.54 + rand() * 0.2);
        const r = 0.25 + rand() * 0.2, tint = rand();
        if (!open(hx, hy, r + 0.08)) { run = null; continue; }
        if (!run) { run = []; runs.push(run); }
        run.push({ x: hx, y: hy, r, tint });
      }
    }
    const best = runs.sort((a, b) => b.length - a.length)[0];
    if (best?.length >= 5) {
      const rand = at(field.x, field.y, 301), n = Math.min(best.length, 12 + Math.floor(rand() * 10));
      const start = Math.floor(rand() * (best.length - n + 1));
      for (const bush of best.slice(start, start + n)) {
        hedges.push(bush);
        circle(bush.x, bush.y, bush.r);
      }
    }
  }
  return { strips, hedges };
}

function treeBases(map, parish, { open }, at, rocks) {
  const bases = [], roots = [];
  for (const [x, y, r, pine] of [...map.trees, ...parish.appleTrees]) {
    const rand = at(x, y, 320), angle = rand() * TAU;
    bases.push({ x, y, r, pine, angle, tint: rand() });
    if (r < 0.85) continue;
    const count = 3 + Math.floor(rand() * 3);
    for (let i = 0; i < count; i++) {
      const a = angle + (i + rand() * 0.43) * TAU / count;
      const d = r * (0.36 + rand() * 0.41), u = x + Math.cos(a) * d, v = y + Math.sin(a) * d;
      const width = r * (0.055 + rand() * 0.043);
      if (open(u, v, 0.06)) roots.push({ x, y, u, v, width });
    }
    if (rand() < 0.28) {
      const a = rand() * TAU, d = (0.74 + rand() * 0.45) * r;
      const u = x + d * Math.cos(a), v = y + d * Math.sin(a), size = 0.085 + rand() * 0.105;
      if (open(u, v, size)) rocks.push({ x: u, y: v, r: size, angle: a, tint: rand() });
    }
  }
  return { bases, roots };
}

function riverBanks(map, { clear, circle, line }, at, rocks) {
  const bars = [], rushes = [], landings = [];
  for (const deck of bridgeDecks(map)) {
    const { A, ux, uy, from, to } = deck;
    line([A[0] + from * ux, A[1] + from * uy], [A[0] + to * ux, A[1] + to * uy], 0.93);
  }
  for (const p of map.places) {
    if (p.kind === 'mill') circle(p.x, p.y, p.d / 2 + 1.18);
    if (p.kind !== 'fishing') continue;
    const spots = fishingStands(map, 5, p);
    for (const spot of spots) line(p.at, spot, 0.55);
    line(spots[0], spots.at(-1), 0.68);
    if (p.id === 'fishing-bank') {
      const { poles, baskets } = bankLayout(map, p);
      for (const prop of [poles, baskets]) circle(prop.x, prop.y, 0.69);
    }
    landings.push({ from: p.at, spots });
  }
  const river = map.terrain, half = river.riverWidth / 2;
  for (const side of [-1, 1]) {
    const rand = at(side, 0, 340);
    for (let y = 0.8 + rand(); y < map.h; y += 1.45 + rand() * 2.05) {
      const x = riverEast(river, y), before = riverEast(river, y - 2), after = riverEast(river, y + 2);
      const angle = Math.atan2(4, after - before), dx = Math.cos(angle), dy = Math.sin(angle);
      const point = (d, off) => [x + dx * d + side * dy * (half + off), y + dy * d - side * dx * (half + off)];
      // Gravel collects on the inside of bends. Leave stretches of open water between beds.
      const patch = at(x, y, 355 + side), inside = side * (before + after - 2 * x) > 0;
      const gravel = patch() < (inside ? 0.72 : 0.26);
      const length = 1.22 + patch() * 1.68;
      const [bx, by] = point(0, 0.32);
      if (!clear(bx, by, 0.44)) continue;
      bars.push({ x: bx, y: by, angle, side, length, gravel, tint: patch() });
      const n = Math.floor(length * (gravel ? 4 : 6));
      for (let i = 0; i < n; i++) {
        const d = (patch() + patch() - 1) * length;
        const [u, v] = point(d, 0.23 + patch() * 0.78);
        const roll = patch(), tint = patch(), turn = patch() * TAU;
        const offset = riverDistance(map, u, v) - half;
        if (offset < 0.14 || offset > 1.22 || !clear(u, v, 0.32)) continue;
        if (gravel || roll < 0.11) {
          rocks.push({ x: u, y: v, angle: turn, tint, r: 0.075 + 0.23 * roll ** 2 });
        } else {
          rushes.push({ x: u, y: v, angle: turn, tint, h: 0.26 + roll * 0.39 });
        }
      }
    }
  }
  return { bars, rushes, landings };
}

export function countryside(map, parish, space, at, grass) {
  const rocks = [];
  const banks = riverBanks(map, space, at, rocks);
  const fields = fieldEdges(map, space, at, grass);
  const trees = treeBases(map, parish, space, at, rocks);
  return { ...banks, ...fields, ...trees, rocks };
}
