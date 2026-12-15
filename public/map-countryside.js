import { rng, TAU } from '../engine/geom.mjs';
import { blend } from './ambient.js';
import { groundBrush } from './map-wayside.js';

// Lay down grass before the furrows. The crop cuts into the inside of each
// patch, but the outside is free to spill into the meadow in uneven tufts.
export function fieldMargins(c, strips, visible, year, snowed) {
  const brush = groundBrush(c);
  const grass = brush(snowed(blend('#ac9758', '#8b9f45', year.lush)));
  const verge = brush(snowed(blend('#87754d', '#647a39', year.lush)));
  for (const { x, y, angle, tint } of strips) {
    if (!visible(x, y, 1.2)) continue;
    grass(x, y, angle, 0.82 + tint * 0.32, 0.42 + 0.62 * tint, 0.29 + tint * 0.32);
    verge(x, y, angle, 0.39 + 0.42 * tint, 0.29, 0.18 + tint * 0.22);
  }
}

// Interrupt the pale strand with tongues of gravel, damp reed beds and the
// worn fans where the anglers leave the path. Both views use this paint.
export function riverGround(c, landscape, visible, snowed, wet, scale) {
  const brush = groundBrush(c);
  const gravel = brush(snowed(blend('#d6be92', '#b29c79', wet || 0), 0.62));
  const silt = brush(snowed(blend('#9a7955', '#684f37', wet || 0), 0.46));
  const rushes = brush(snowed('#667747', 0.75));
  c.save();
  for (const { x, y, angle, length, side, tint, gravel: pale } of landscape.bars) {
    if (!visible(x, y, length + 1)) continue;
    const rand = rng(tint * 4294967296);
    c.save(); c.translate(x, y); c.rotate(angle); c.scale(1, side);
    const wash = pale ? gravel : rushes;
    wash(0, -0.24, 0, length, 1.1, 0.78);
    for (let i = 0; i < 7; i++) {
      const t = rand() * 1.5 - 0.75;
      wash(t * length, rand() * 0.66 - 0.28, rand() * 0.3, 0.7 + rand() * 0.38,
        0.43 + (1 - Math.abs(t)) * rand() * 0.84, pale ? 0.88 : 0.54);
    }
    if (pale && scale > 6) {
      for (const tone of ['#7c715c', '#fff0ce', '#a09473']) {
        c.fillStyle = snowed(tone, 0.6); c.globalAlpha = 0.76; c.beginPath();
        for (let i = 0; i < 42; i++) {
          const t = rand() + rand() - 1, u = t * length, v = (rand() - 0.46) * (1.65 - Math.abs(t));
          c.moveTo(u, v); c.ellipse(u, v, 0.017 + 0.051 * rand(), 0.014 + 0.023 * rand(), rand() * 3, 0, TAU);
        }
        c.fill();
      }
    }
    c.restore();
  }
  for (const { from: [x, y], spots } of landscape.landings) {
    if (!visible(x, y, 10)) continue;
    const [u, v, a] = spots[2], d = Math.hypot(u - x, v - y);
    silt((x + u) / 2, (y + v) / 2, a, d * 0.65 + 0.65, 0.88, 0.83);
    gravel((x + u) / 2, (y + v) / 2, a, d * 0.64 + 0.23, 0.34, 0.65);
    for (const [i, [px, py]] of spots.entries()) {
      const strength = 1 - Math.abs(i - 2) * 0.22;
      silt(px, py, a, 1.21 * strength, 1.07, 0.92 * strength);
      gravel(px, py, a, 0.55, 0.74, 0.45 * strength);
    }
  }
  c.restore();
}

export function treeGround(c, landscape, visible, year, snowed, snow, scale) {
  const brush = groundBrush(c);
  const earth = brush(snowed('#765238', 0.69)), moss = brush(snowed('#656732'));
  const leaves = [snowed('#926235'), snowed('#c78332'), snowed('#e4b652')];
  c.save();
  for (const { x, y, r, pine, angle, tint } of landscape.bases) {
    if (!visible(x, y, r * 1.7)) continue;
    moss(x, y, angle, r * 1.45, r * 1.14, 0.29);
    earth(x, y, angle + 0.74, r * (0.69 + tint * 0.31), r * 0.74, 0.74);
    if (scale < 10 || snow > 0.5) continue;
    const rand = rng(tint * 4294967296);
    const fall = pine ? 0 : year.turn * (1 - year.leaf * 0.68);
    c.globalAlpha = (0.58 + 0.39 * fall) * (1 - snow);
    c.fillStyle = leaves[fall > 0.15 ? 1 + (tint > 0.74 ? 1 : 0) : 0];
    c.beginPath();
    for (let j = 0; j < 8 + 24 * fall; j++) {
      const a = rand() * TAU, d = r * (0.34 + rand() * 1.06);
      const u = x + Math.cos(a) * d, v = y + Math.sin(a) * d;
      c.moveTo(u, v); c.ellipse(u, v, 0.042 + rand() * 0.035, pine ? 0.012 : 0.03, a * 2.4, 0, TAU);
    }
    c.fill();
  }
  c.restore();
}

// Map sees the stones from above and looks through the bare crowns in winter.
export function drawCountryside(c, landscape, visible, year, snowed, snow, scale) {
  c.save();
  if (scale > 8 && year.leaf < 0.7 && snow < 0.75) {
    c.fillStyle = snowed('#624431', 0.55); c.beginPath();
    for (const { x, y, u, v, width } of landscape.roots) {
      if (!visible(x, y, 1)) continue;
      const k = width / Math.hypot(u - x, v - y), dx = (v - y) * k, dy = (x - u) * k;
      c.moveTo(x + dx, y + dy); c.lineTo(u, v); c.lineTo(x - dx, y - dy); c.closePath();
    }
    c.fill();
  }
  for (const { x, y, r, angle, tint } of landscape.rocks) {
    if (!visible(x, y, r) || r * scale < 0.75) continue;
    c.beginPath(); c.ellipse(x, y, r, r * 0.74, angle, 0, TAU);
    c.fillStyle = snowed(blend('#847865', '#d3c9aa', tint)); c.fill();
    c.lineWidth = 0.032; c.strokeStyle = '#5147319c'; c.stroke();
    if (r * scale > 3) {
      c.beginPath(); c.ellipse(x, y, r * 0.73, r * 0.54, angle, Math.PI, 1.6 * Math.PI);
      c.strokeStyle = '#fff6d58c'; c.stroke();
    }
  }
  const reed = snowed(blend('#b08a4d', '#617733', year.lush), 0.45);
  for (const { x, y, angle, tint, h } of landscape.rushes) {
    if (!visible(x, y, 0.8)) continue;
    const height = h * (1 - snow * 0.42), lean = Math.cos(angle) * 0.22;
    c.strokeStyle = reed; c.lineWidth = 0.041; c.beginPath();
    for (const k of [-0.64, -0.18, 0.53]) {
      c.moveTo(x, y); c.lineTo(x + (lean + k) * height, y - height * (0.92 - k * k));
    }
    c.stroke();
    if (scale > 9 && tint > 0.48) {
      c.fillStyle = snowed('#794925', 0.36);
      c.beginPath(); c.ellipse(x + (lean - 0.18) * height, y - height * 0.89, 0.039, 0.087, lean - 0.18, 0, TAU); c.fill();
    }
  }
  c.restore();
}
