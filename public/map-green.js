import { rng, TAU } from '../engine/geom.mjs';
import { blend } from './ambient.js';
import { crownRadius } from './village-green.js';

function wash(c, x, y, radius, color, alpha) {
  const brush = c.createRadialGradient(x, y, 0, x, y, radius);
  brush.addColorStop(0, color); brush.addColorStop(1, color + '00');
  c.globalAlpha = alpha; c.fillStyle = brush;
  c.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
  c.globalAlpha = 1;
}

// Paint the same earth under both views. Pencil strokes taper out into
// rubbed turf. Keep the ends on the actual waypoints so roads still join.
export function greenGround(c, green, ways, bench, year, snow, snowed, wet, scale) {
  const { lawn, ash, well } = green, { x, y, rx, ry } = lawn;
  const detail = scale > 6;
  c.save();
  c.lineCap = c.lineJoin = 'round';
  const turf = snowed(blend('#aaa47a', '#889f58', year.lush));
  for (const [u, v, r] of [[-0.32, 0.08, 0.79], [0.24, -0.2, 0.93], [0.38, 0.27, 0.62], [-0.4, -0.52, 0.55]]) {
    wash(c, x + u * rx, y + v * ry, r * rx, turf, 0.51);
  }
  if (detail) {
    const shade = snowed('#748748');
    for (const t of green.tufts) {
      wash(c, t.x, t.y, 0.52, shade, 0.13);
      if (t.tint < 0.54 || !year.leaf || snow) continue;
      // Three low clover leaves at the foot of the taller grasses.
      c.globalAlpha = 0.7 * year.leaf;
      c.fillStyle = t.tint > 0.8 ? '#889845' : '#6c8644';
      for (let i = 0; i < 3; i++) {
        const a = t.tint * 6 + i * TAU / 3;
        c.beginPath(); c.ellipse(t.x + Math.cos(a) * 0.067, t.y + Math.sin(a) * 0.067, 0.06, 0.044, a, 0, TAU); c.fill();
      }
    }
  }
  const earth = snowed(blend('#c4a579', '#8f7759', wet || 0), 0.58);
  const dust = snowed(blend('#ecd3a2', '#b0956e', wet || 0), 0.45);
  if (well) wash(c, well.x, well.y, 1.71, earth, 0.9);
  wash(c, ash.x, ash.y, 0.77, snowed('#746240'), 0.49);
  wash(c, ...lawn.at, 1.27, earth, 0.65);
  if (well) wash(c, ...well.at, 0.83, earth, 0.62);
  if (bench) wash(c, ...green.bench, 0.91, earth, 0.65);
  function trail(pts, width, strength, seed) {
    const random = rng(1181 + seed);
    c.beginPath(); c.moveTo(...pts[0]);
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 1;
      const bend = Math.min(d * 0.11, 0.32) * (i % 2 ? 1 : -1);
      c.quadraticCurveTo(ax + dx * 0.45 - dy / d * bend, ay + dy * 0.45 + dx / d * bend, bx, by);
    }
    for (const [w, alpha, color] of [[2.15, 0.1, earth], [1.5, 0.21, earth], [1, 0.46, dust], [0.59, 0.32, dust]]) {
      c.globalAlpha = alpha * strength; c.strokeStyle = color; c.lineWidth = width * w; c.stroke();
    }
    if (!detail) return;
    c.globalAlpha = 0.38 * strength;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      for (let j = 0; j < Math.hypot(bx - ax, by - ay) * 13; j++) {
        const t = random(), u = ax + (bx - ax) * t, v = ay + (by - ay) * t;
        c.fillStyle = random() < 0.6 ? dust : earth;
        c.fillRect(u + (random() - 0.5) * width * 1.9, v + (random() - 0.5) * width * 1.9, 0.03 + random() * 0.07, 0.045);
      }
    }
  }
  for (const way of ways) {
    const faint = way.kind === 'track';
    trail(way.pts, faint ? 0.28 : 0.36, faint ? 0.58 : 1, way.n);
  }
  if (bench && green.benchPath) trail([lawn.at, green.bench], 0.24, 0.74, -1);
  // The paths fan out into scuffed earth where people stop and gather.
  wash(c, ...lawn.at, 0.87, dust, 0.53);
  if (well) wash(c, ...well.at, 0.57, dust, 0.45);
  c.globalAlpha = (1 - snow) * year.turn * (1 - year.leaf * 0.7);
  if (detail && year.turn > 0) for (const l of green.litter) {
    c.fillStyle = l.tint > 0.45 ? '#bf873c' : '#886237';
    c.beginPath(); c.ellipse(l.x, l.y, 0.064, 0.026, l.angle, 0, TAU); c.fill();
  }
  c.restore();
}

export function drawVerge(c, details, year, snow, snowed, scale, visible) {
  c.save();
  // Keep road edges quiet on the plan, especially when zoomed out.
  const roadsideAlpha = Math.min(0.3, scale / 110);
  for (const s of details.stones) {
    if (!visible(s.x, s.y, 0.24) || scale * s.w < 0.65) continue;
    c.globalAlpha = s.roadside ? roadsideAlpha : 1;
    c.beginPath(); c.ellipse(s.x, s.y, s.w, s.h, s.angle, 0, TAU);
    c.fillStyle = snowed(blend('#a3977e', '#ded3b4', s.tint)); c.fill();
    c.strokeStyle = '#65533999'; c.lineWidth = 0.024; c.stroke();
  }
  const greens = ['#617c40', '#829647'].map(tone => blend('#ac8650', tone, year.lush));
  if (scale > 6) for (const t of details.tufts) {
    const { x, y, h } = t;
    if (!visible(x, y, 0.4) || (!t.bloom && h * scale < 1.7)) continue;
    const alpha = t.roadside ? roadsideAlpha : 1;
    c.globalAlpha = alpha * 0.78 * (1 - 0.8 * snow);
    c.strokeStyle = greens[t.tint > 0.5 ? 0 : 1];
    c.lineWidth = 0.034; c.beginPath();
    const lean = (t.tint - 0.5) * 0.76;
    for (const angle of [-2.46 + lean, -1.57, -0.7 + lean]) {
      c.moveTo(x, y); c.lineTo(x + Math.cos(angle) * h, y + Math.sin(angle) * h);
    }
    c.stroke();
    if (!t.bloom || !year.leaf) continue;
    c.globalAlpha = alpha * year.leaf * (1 - year.turn) * (1 - snow);
    c.fillStyle = t.tint < 0.28 ? '#ebc35a' : '#fff9df';
    c.beginPath(); c.arc(x, y - h, 0.061, 0, TAU); c.fill();
    c.fillStyle = '#b48534'; c.beginPath(); c.arc(x, y - h, 0.024, 0, TAU); c.fill();
  }
  c.restore();
}

// A crown seen from directly above. Reveal its forked limbs in winter.
export function drawAsh(c, ash, year, snowed, scale, lx, ly) {
  c.save(); c.translate(ash.x, ash.y);
  c.lineCap = 'round';
  c.strokeStyle = snowed('#644b33', 0.38);
  const branch = (x, y, u, v, size) => {
    c.lineWidth = size; c.beginPath(); c.moveTo(x, y); c.lineTo(u, v); c.stroke();
  };
  for (const { a, b, r } of ash.wood) branch(a[0], a[2], b[0], b[2], r * 1.65);
  for (const { at: [x, , y], r, tint } of ash.leaves) {
    const radius = crownRadius(r, tint, year.leaf);
    if (!radius) continue;
    const leaf = blend(blend('#678143', '#9aa94e', tint), blend('#a96029', '#dfae49', tint), year.turn);
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8 + tint, u = Math.cos(a), v = Math.sin(a);
      const d = radius * (0.71 + 0.058 * Math.sin(i * 3 + tint * 24));
      c.arc(x + u * d, y + v * d, radius * 0.37, a - 1.24, a + 1.24);
    }
    c.closePath(); c.fillStyle = snowed(leaf, 0.6); c.fill();
    c.lineWidth = Math.max(0.028, 0.6 / scale); c.strokeStyle = '#39442688'; c.stroke();
    if (scale > 7) {
      c.fillStyle = '#ffffaf55';
      for (let j = 0; j < 7; j++) {
        const angle = Math.atan2(ly, lx) + (j - 3) * 0.29 + tint - 0.5;
        const d = radius * (0.55 + 0.24 * Math.cos(j * 4 + tint * 7));
        c.beginPath(); c.ellipse(x + Math.cos(angle) * d, y + Math.sin(angle) * d,
          radius * 0.145, radius * 0.07, angle + j, 0, TAU); c.fill();
      }
    }
  }
  c.restore();
}
