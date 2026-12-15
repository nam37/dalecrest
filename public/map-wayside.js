import { rng, TAU } from '../engine/geom.mjs';
import { blend } from './ambient.js';

// These soft marks are also the ground texture in Walk. Reuse a brush
// across a whole stand or strip of road, varying its width and direction.
export function groundBrush(c) {
  return function brush(color) {
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, color); g.addColorStop(0.45, color + 'a0'); g.addColorStop(1, color + '00');
    return (x, y, a, w, h, strength) => {
      c.save(); c.translate(x, y); c.rotate(a); c.scale(w, h);
      c.fillStyle = g; c.globalAlpha = strength; c.fillRect(-1, -1, 2, 2); c.restore();
    };
  };
}

export function waysideGround(c, details, visible, year, snowed, wet, scale, groundOnly) {
  const brush = groundBrush(c);
  const shade = brush(snowed(blend('#998255', '#62743f', year.lush)));
  const grass = brush(snowed(blend('#c0a678', '#899f51', year.lush)));
  const soil = snowed(blend('#b48e5e', '#80644c', wet || 0), 0.72);
  const dust = brush(soil);
  c.save();
  for (const { x, y, angle, tint } of details.margins) {
    if (!visible(x, y, 3.3)) continue;
    shade(x - Math.cos(angle) * 0.83, y - Math.sin(angle) * 0.83, angle, 2.28, 1.45 + tint, 0.39);
    grass(x, y, angle, 1.46, 0.68 + tint * 0.5, 0.52);
    shade(x, y, angle, 0.84, 0.69, 0.42);
    if (scale > 9) {
      const random = rng(tint * 4294967296);
      c.fillStyle = snowed(blend('#8e733c', '#bf712b', year.turn));
      c.globalAlpha = 0.42 + year.turn * 0.35;
      c.beginPath();
      for (let i = 0; i < 27; i++) {
        const a = random() * TAU, r = random() * 1.28;
        const u = x + r * Math.cos(a), v = y + r * Math.sin(a);
        c.moveTo(u, v); c.ellipse(u, v, 0.032 + random() * 0.037, 0.025, a * 3, 0, TAU);
      }
      c.fill();
    }
  }
  for (const { x, y, angle, length, tint } of details.verges) {
    if (!visible(x, y, length)) continue;
    grass(x, y, angle, length, 0.43 + tint * 0.44, 0.33 + 0.14 * tint);
    shade(x, y, angle, length * 0.68, 0.26 + tint * 0.13, 0.13 + tint * 0.09);
  }
  for (const { path, pile, angle } of details.yards) {
    const door = path[0];
    if (!visible(...door, 5)) continue;
    if (pile) dust(pile.x, pile.y, pile.a, 0.95, 0.68, 0.88);
    dust(...door, angle, 1.08, 0.81, 0.93);
    for (let i = 1; i < path.length; i++) {
      const [x, y] = path[i - 1], [u, v] = path[i];
      const d = Math.hypot(u - x, v - y), a = Math.atan2(v - y, u - x);
      dust((x + u) / 2, (y + v) / 2, a, d * 0.76 + 0.31, 0.45, 0.86);
    }
    c.beginPath(); c.moveTo(...door);
    for (let i = 1; i < path.length - 1; i++) {
      const [x, y] = path[i], [u, v] = path[i + 1];
      c.quadraticCurveTo(x, y, (x + u) / 2, (y + v) / 2);
    }
    c.lineTo(...path.at(-1));
    c.strokeStyle = snowed(blend('#f0d49e', '#b49769', wet || 0), 0.52);
    c.lineWidth = 0.39; c.globalAlpha = 0.24; c.stroke();
    c.lineWidth = 0.25; c.globalAlpha = 0.59; c.stroke(); c.globalAlpha = 1;
  }
  // On the plan the soft verge is enough shade behind the faint roadside grass.
  if (scale > 6) for (const { x, y, h, tint, roadside } of details.tufts) {
    if (roadside && !groundOnly) continue;
    if (tint > 0.6 && visible(x, y, 0.6)) shade(x, y, tint * 6, h * 1.92, h * 1.4, 0.24);
  }
  c.restore();
}

// Let broken patches of turf extend just over the outer road ink.
export function roadEdges(c, verges, visible, year, snowed, scale) {
  if (scale < 7) return;
  c.save();
  c.fillStyle = snowed(blend('#b7a170', '#93a85e', year.lush));
  c.globalAlpha = 0.53;
  c.beginPath();
  for (const { x, y, angle, tint, shoulder } of verges) {
    if (!visible(x, y, 1.55)) continue;
    const dx = Math.cos(angle), dy = Math.sin(angle), random = rng(tint * 4294967296);
    for (let i = 0; i < 11; i++) {
      const along = random() * 1.54 - 0.77, offset = shoulder + (random() - 0.43) * 0.25;
      const u = x + dx * along + dy * offset, v = y + dy * along - dx * offset;
      c.moveTo(u, v); c.ellipse(u, v, 0.02 + random() * 0.094, 0.013 + random() * 0.035, angle, 0, TAU);
    }
  }
  c.fill(); c.restore();
}

export function drawUnderbrush(c, details, visible, year, snowed, snow, scale) {
  c.save();
  if (scale > 7 && snow < 0.75) {
    c.strokeStyle = snowed('#785438', 0.52);
    for (const { a, b, radius } of details.sticks) {
      if (!visible(...a, 0.55)) continue;
      c.lineWidth = radius * 1.8;
      c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.stroke();
    }
  }
  const greens = ['#516639', '#6a7d3c', '#859249', '#798d4c'].map(col =>
    snowed(blend('#8b7049', blend(col, '#a66c32', year.turn * 0.76), year.leaf), 0.68));
  for (const cluster of [details.briars, details.landscape.hedges]) for (const { x, y, r, tint } of cluster) {
    if (!visible(x, y, r)) continue;
    const size = r * (0.61 + 0.39 * year.leaf);
    c.beginPath();
    for (let i = 0; i < 7; i++) {
      const a = TAU * i / 7 + tint * 6, d = size * (i % 2 ? 1 : 0.75);
      c.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    }
    c.closePath(); c.fillStyle = greens[Math.floor(tint * 4)]; c.fill();
    if (scale > 7) {
      c.lineWidth = 0.043; c.strokeStyle = '#3a472876'; c.stroke();
      c.fillStyle = '#f2ecaa6b';
      c.beginPath(); c.ellipse(x - size * 0.26, y - size * 0.32, r * 0.26, r * 0.1, tint * 4, 0, TAU); c.fill();
    }
  }
  if (scale > 12 && snow < 0.25 && year.leaf > 0.1) for (const { x, y, r, tint } of details.fungi) {
    if (!visible(x, y, 0.14)) continue;
    c.fillStyle = tint < 0.5 ? '#a4552e' : '#cb8240';
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    c.lineWidth = 0.024; c.strokeStyle = '#6b4029'; c.stroke();
    c.fillStyle = '#ffe2a7'; c.beginPath(); c.arc(x - r * 0.3, y - r * 0.3, r * 0.26, 0, TAU); c.fill();
  }
  c.restore();
}
