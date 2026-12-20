// The plan view. Everything here is drawn from the village's stored map, so a new lane,
// field or cottage appears as soon as the residents have made it.
import { heightAt, TREE_LINE } from '/engine/terrain.mjs';
import { bridgeDecks, place } from '/engine/roads.mjs';
import { clamp, inPoly, rectPoly, rng, hash2, smooth, TAU } from '/engine/geom.mjs';
import { createMotion } from '/motion.js';
import { roomReadings } from './rooms.js';
import { light, hearths, indoors, yearLook, skyOver, sunOver, blend, frostOver, PLAIN_LIGHT } from '/ambient.js';
import { sunDay, windAt } from '/engine/seasons.mjs';
import { cloudField, cloudsOver, cloudShade, cloudDrift, SHADE_EDGE } from './clouds.js';
import { puddleFill, puddles, rainRings, wetness } from './wet.js';

import { drawMapFigure } from './map-figure.js';
import { drawAlehouseLantern, drawAnimal, drawBeast, drawCart, drawCobblerBench, drawDuck, drawFence, drawGarden, drawOx, drawPet, drawPitch, drawRicks, drawStorehouseStock, drawWildPatch, drawWoodpile } from './map-parish.js';
import { cartsOf } from './carts.js';
import { liveMinute, visitorsOf } from './travellers.js';
import { createDucks, createTracks, fellStroke, furrowBow, millWork, peaRows, ricksOf, roofWear, stooksOf, treadLines, washingOf } from './touches.js';
import { createPets } from './pets.js';
import { drawGame, drawFish } from './map-wildlife.js';
import { atRun, riverCard, salmonScene } from './salmon.js';
import { drawSalmon } from './map-salmon.js';
import { createFestivalGreen } from './festival-green.js';
import { drawFestival } from './map-festival.js';
import { wildlife } from './wildlife.js';
import { appleSpots, atCobblerBench, createAnglers, createPlay, doorOf, orchardFruit, ovenLoaves, parishLayout, raisedOf, servingAle, strayCattle, visibleSheep, workHeading } from './parish.js';
import { storehouseOf } from '../engine/storehouse.mjs';
import { wildAvailable } from '../engine/wild-forage.mjs';
import { isFarmSite } from '../engine/smallholding.mjs';
import { residentActivity, residentScale } from './resident-pose.js';
import { createGatherings } from './landmarks.js';
import { drawLandmark, landmarkHit } from './map-landmarks.js';
import { crownRadius, villageGreen } from './village-green.js';
import { drawAsh, drawVerge, greenGround } from './map-green.js';
import { waysideLayout } from './wayside.js';
import { drawUnderbrush, roadEdges, waysideGround } from './map-wayside.js';
import { drawCountryside, fieldMargins, riverGround, treeGround } from './map-countryside.js';

export { villageColors } from './resident-pose.js';

const ink = '#524d3b', ground = '#cdd6a4';
const roofs = ['#a57456', '#a88c5d', '#aa7352', '#90907a', '#9c8259', '#b19769', '#a17c58', '#a96e50'];
const fieldTones = ['#c4b77e', '#cbbd87', '#c4b07c', '#b9b18a', '#c7bc8c', '#c9b67c'];
const leaf = ['#74935f', '#7f9d66', '#8ca872', '#688858'], needle = ['#577a5c', '#4f7056', '#628263'];
const russet = ['#b98a4e', '#c39c57', '#a9743f', '#b9a45c'], SNOW = '#f5f4ec';
const WAYS = { road: [0.98, '#ead7b1'], lane: [0.66, '#e7d3ae'], path: [0.34, '#dccba3'], track: [0.22, '#d8c8a2'] };
const tag = id => { let h = 0; for (const ch of id) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0; return h; };

function trace(c, pts, close = false) {
  c.beginPath();
  pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
  if (close) c.closePath();
}
function curve(c, pts) {
  c.beginPath();
  c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    c.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
  }
  c.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
}
function disc(c, x, y, r, fill, stroke, width) {
  c.beginPath(); c.arc(x, y, r, 0, TAU);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = width; c.stroke(); }
}

// The convex outline of a set of points.
function hull(points) {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = list => { const out = []; for (const p of list) { while (out.length > 1 && turn(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop(); out.push(p); } out.pop(); return out; };
  return [...half(pts), ...half(pts.reverse())];
}

// The river's centre line moved sideways: positive distances lie to the east of a south-flowing river.
export function beside(river, offset) {
  return river.map((p, i) => {
    const a = river[Math.max(0, i - 1)], b = river[Math.min(river.length - 1, i + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] + (b[1] - a[1]) / len * offset, p[1] - (b[0] - a[0]) / len * offset];
  });
}

// Joins each way's short edges back into one line so it can be drawn as a smooth stroke.
export function chains(map) {
  const groups = new Map(), out = [];
  for (const [a, b, kind, road] of map.edges) {
    if (road < 0) { out.push({ kind, road, pts: [map.nodes[a], map.nodes[b]] }); continue; }
    if (!groups.has(road)) groups.set(road, []);
    groups.get(road).push([a, b]);
  }
  for (const [road, edges] of groups) {
    const next = new Map();
    for (const [a, b] of edges) {
      if (!next.has(a)) next.set(a, []);
      if (!next.has(b)) next.set(b, []);
      next.get(a).push(b); next.get(b).push(a);
    }
    let at = [...next.keys()].find(n => next.get(n).length === 1) ?? edges[0][0], from = -1;
    const ids = [at];
    while (ids.length <= edges.length) {
      const to = next.get(at).find(n => n !== from);
      if (to === undefined) break;
      ids.push(to); from = at; at = to;
    }
    const fell=ids.length===2&&map.fellWalks?.some(leg=>leg.path&&leg.from===ids[0]&&leg.to===ids[1]);
    const pts=ids.map(n=>map.nodes[n]);
    out.push({ kind: map.roads[road].kind, road, name: map.roads[road].name, pts: fell?fellStroke(...pts):pts });
  }
  // Stable brush seeds even when the close view skips distant roads.
  out.forEach((way, n) => { way.n = n; });
  return out;
}

// Cottage approaches and the common get their own wet and dry surfaces. Split them out
// once so neither the ordinary road ink nor its rain overlay draws them twice.
function surveyWays(look, map) {
  look.green = villageGreen(map);
  look.wayside = waysideLayout(map, look.parish);
  look.chains = [];
  look.greenWays = [];
  for (const way of chains(map)) {
    if (way.kind === 'track' && look.wayside.yardTracks.get(way.pts[0]) === way.pts[1]) continue;
    const trail = look.green && (way.kind === 'path' || way.kind === 'track')
      && way.pts.some(p => look.green.entries.has(p));
    (trail ? look.greenWays : look.chains).push(way);
  }
}

// The window of a building: the middle of the wall that faces its door. After dark a lit window
// shows there for whoever is inside.
function windowAt(p) {
  const side = (p.at[0] - p.x) * -Math.sin(p.a) + (p.at[1] - p.y) * Math.cos(p.a) > 0 ? 1 : -1;
  return [p.x - Math.sin(p.a) * side * p.d * 0.5, p.y + Math.cos(p.a) * side * p.d * 0.5];
}

function building(c, p, line, lodgers, snowed = color => color, toward = PLAIN_LIGHT.toward, raised = 0, worn = null) {
  const [w, d] = [p.w, p.d], hw = w / 2, hd = d / 2;
  c.save();
  c.translate(p.x, p.y); c.rotate(p.a);
  const h = tag(p.id);
  if (p.stage === 0) {
    c.setLineDash([0.35, 0.3]); c.strokeStyle = '#7b6d50'; c.lineWidth = line;
    c.strokeRect(-hw, -hd, w, d); c.setLineDash([]);
    for (const [x, y] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]) disc(c, x, y, 0.14, '#6e5b3f');
    c.restore(); return;
  }
  if (p.stage === 1) {
    c.fillStyle = '#d9cba3'; c.fillRect(-hw, -hd, w, d);
    c.strokeStyle = '#8a6f4c'; c.lineWidth = line * 1.6;
    c.strokeRect(-hw, -hd, w, d);
    c.beginPath();
    for (let x = -hw + 0.45; x < hw; x += 0.45) { c.moveTo(x, -hd); c.lineTo(x, hd); }
    c.moveTo(-hw, 0); c.lineTo(hw, 0);
    c.lineWidth = line; c.stroke();
    // The thatch goes on from one gable as the work goes on.
    if (raised > 0.02) {
      const span = w * raised;
      c.fillStyle = snowed('#b59a66'); c.fillRect(-hw, -hd, span, d);
      c.strokeStyle = '#7d6a4688'; c.lineWidth = line * 0.7; c.beginPath();
      for (let x = -hw + 0.2; x < -hw + span; x += 0.36) { c.moveTo(x, -hd + 0.1); c.lineTo(x, -0.08); c.moveTo(x + 0.18, 0.08); c.lineTo(x + 0.18, hd - 0.1); }
      c.stroke();
      c.strokeStyle = ink; c.lineWidth = line; c.beginPath(); c.moveTo(-hw, 0); c.lineTo(-hw + span, 0); c.moveTo(-hw + span, -hd); c.lineTo(-hw + span, hd); c.stroke();
    }
    c.restore(); return;
  }
  // The roof plane turned to the light is the paler one.
  const sunny = toward[1] * Math.cos(p.a) - toward[0] * Math.sin(p.a) > 0 ? 1 : -1;
  const roof = p.kind === 'hall' ? '#8e7459' : p.kind === 'mill' ? '#9b7858' : p.kind === 'granary' ? '#a8935f' : p.kind === 'alehouse' ? '#9a6a4c' : p.kind === 'storehouse' ? '#7d6b52' : p.kind === 'barn' ? '#8a7656' : roofs[h % roofs.length];
  const finish = { timber:'#99704c', slate:'#62727a', tile:'#b35e40' }[p.improvement?.appearance];
  c.fillStyle = snowed(finish ?? roof); c.fillRect(-hw, -hd, w, d);
  c.fillStyle = '#fff5d02e'; c.fillRect(-hw, sunny < 0 ? -hd : 0, w, hd);
  c.fillStyle = '#3a2f2026'; c.fillRect(-hw, sunny < 0 ? 0 : -hd, w, hd);
  // Thatch that has gone without mending: dark weathered patches and moss, more as it wears, and below
  // a certain state a strip torn away down to the battens. A newly mended patch shows pale gold for a
  // few days before it weathers in.
  if (worn) {
    for (let i = 0, n = Math.round(worn.wear * 8); i < n; i++) {
      const u = (hash2(h, i, 3) - 0.5) * (w - 0.7), v = (hash2(h, i, 5) - 0.5) * (d - 0.45), moss = i % 3 === 2;
      c.fillStyle = moss ? 'rgba(86,104,56,' + (0.22 + 0.3 * worn.wear).toFixed(3) + ')' : 'rgba(54,43,29,' + (0.16 + 0.24 * worn.wear).toFixed(3) + ')';
      c.beginPath(); c.ellipse(u, v, 0.22 + hash2(h, i, 7) * 0.34, 0.13 + hash2(h, i, 9) * 0.14, 0, 0, TAU); c.fill();
    }
    if (worn.bare) {
      const span = Math.min(w * 0.4, 1.1), u = (hash2(h, 1, 11) - 0.5) * (w - span - 0.4), top = hash2(h, 1, 13) < 0.5 ? -hd + 0.1 : 0.1;
      c.fillStyle = '#5e4d38'; c.fillRect(u - span / 2, top, span, hd - 0.2);
      c.strokeStyle = '#8a7350'; c.lineWidth = line * 0.9; c.beginPath();
      for (let y = top + 0.12; y < top + hd - 0.2; y += 0.22) { c.moveTo(u - span / 2, y); c.lineTo(u + span / 2, y); }
      c.stroke();
    }
    if (worn.fresh > 0) {
      const u = (hash2(h, worn.at, 17) - 0.5) * (w - 1.2), top = hash2(h, worn.at, 19) < 0.5 ? -hd + 0.12 : 0.12;
      c.fillStyle = 'rgba(234,207,138,' + (0.7 * worn.fresh).toFixed(3) + ')'; c.fillRect(u - 0.45, top, 0.9, hd - 0.24);
    }
  }
  c.strokeStyle = '#695b4866'; c.lineWidth = line * 0.7;
  c.beginPath();
  for (let x = -hw + 0.3 + (h % 3) * 0.08; x < hw; x += 0.42) { c.moveTo(x, -hd + 0.12); c.lineTo(x, -0.1); c.moveTo(x + 0.2, 0.1); c.lineTo(x + 0.2, hd - 0.12); }
  c.stroke();
  c.strokeStyle = ink; c.lineWidth = line * 1.25; c.strokeRect(-hw, -hd, w, d);
  c.beginPath(); c.moveTo(-hw, 0); c.lineTo(hw, 0); c.stroke();
  if (p.kind === 'granary') { c.beginPath(); c.moveTo(-hw, -hd); c.lineTo(-hw + hd, 0); c.lineTo(-hw, hd); c.moveTo(hw, -hd); c.lineTo(hw - hd, 0); c.lineTo(hw, hd); c.stroke(); }
  if (p.kind === 'cottage' || p.kind === 'alehouse' || p.kind === 'hall') {
    c.fillStyle = '#6b5a47'; c.fillRect(hw * 0.45, -0.17, 0.34, 0.34); c.strokeRect(hw * 0.45, -0.17, 0.34, 0.34);
  }
  // A mark on the eaves facing the lane shows the door.
  const side = (p.at[0] - p.x) * -Math.sin(p.a) + (p.at[1] - p.y) * Math.cos(p.a) > 0 ? 1 : -1;
  const along = p.kind === 'cottage' ? doorOf(p).along : (p.at[0] - p.x) * Math.cos(p.a) + (p.at[1] - p.y) * Math.sin(p.a);
  // A barn has great doors, wide enough for a laden cart.
  const door = p.kind === 'barn' ? 0.55 : 0.2;
  if (Math.abs(along) < hw) { c.fillStyle = '#4c3f2e'; c.fillRect(along - door, side * hd - 0.09, door * 2, 0.18); }
  // An ale-stake: a pole out over the door with a bush tied to it, the old sign that ale is sold.
  if (p.kind === 'alehouse' && p.stage === 2 && Math.abs(along) < hw) {
    c.strokeStyle = '#5f4e39'; c.lineWidth = line * 1.6; c.beginPath(); c.moveTo(along + 0.45, side * hd); c.lineTo(along + 0.45, side * (hd + 0.55)); c.stroke();
    disc(c, along + 0.45, side * (hd + 0.6), 0.17, snowed('#5f7a45'), '#3e5230', line * 0.8);
  }
  // The mill wheel's frame. Its paddles are drawn turning over it with the moving water.
  if (p.kind === 'mill') {
    c.fillStyle = '#a1845b'; c.strokeStyle = ink; c.lineWidth = line;
    c.fillRect(-0.75, -side * hd - (side > 0 ? 0.7 : 0), 1.5, 0.7); c.strokeRect(-0.75, -side * hd - (side > 0 ? 0.7 : 0), 1.5, 0.7);
  }
  if (lodgers && p.kind === 'hall') { c.fillStyle = '#f3e4b1'; c.fillRect(-hw + 0.25, -0.14, 0.28, 0.28); }
  c.restore();
}

// Darken wet ways in one pass so their crossings are no darker than the rest.
function paintWetWays(c, look, scale, sodden, bright) {
  const wet = look.wet;
  if (sodden.width !== c.canvas.width || sodden.height !== c.canvas.height) {
    sodden.width = c.canvas.width; sodden.height = c.canvas.height;
  }
  const s = sodden.getContext('2d');
  s.setTransform(1, 0, 0, 1, 0, 0); s.clearRect(0, 0, sodden.width, sodden.height);
  s.setTransform(c.getTransform());
  s.strokeStyle = '#8f7a5e'; s.lineCap = 'round'; s.lineJoin = 'round';
  for (const way of look.chains) {
    if (!WAYS[way.kind]) continue;
    s.lineWidth = WAYS[way.kind][0]; curve(s, way.pts); s.stroke();
  }
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.34 * wet;
  c.drawImage(sodden, 0, 0); c.restore();

  const shine = blend('#7e949b', '#c8d7db', bright);
  for (const [x, y, size, turn, lasts] of look.puddles) {
    const r = size * puddleFill(wet, lasts);
    if (r * scale < 0.8) continue;
    c.save(); c.translate(x, y); c.rotate(turn);
    c.fillStyle = 'rgba(110,92,66,.35)'; c.beginPath(); c.ellipse(0, 0, r * 1.5, r * 0.82, 0, 0, TAU); c.fill();
    c.fillStyle = shine; c.beginPath(); c.ellipse(0, 0, r * 1.32, r * 0.66, 0, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.ellipse(-r * 0.35, -r * 0.18, r * 0.5, r * 0.16, 0, 0, TAU); c.fill();
    c.restore();
  }
}

function paintWashes(c, map, look, year, snow, snowed) {
  c.fillStyle = snowed(blend('#e3dcc6', ground, year.lush)); c.fillRect(-40, -40, map.w + 80, map.h + 80);
  for (const [x, y, r, warm] of look.washes) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, warm ? '#eef2c244' : '#8ea86a44'); g.addColorStop(1, '#cdd6a400');
    c.globalAlpha = (1 - snow * 0.85) * (warm ? 1 : 0.3 + 0.7 * year.lush);
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  c.globalAlpha = 1;
  // Relief: slopes turned to the north-west light are lifted and those turned away are shaded.
  for (const [x, y, r, lit] of look.relief) {
    const g = c.createRadialGradient(x, y, 0, x, y, r), a = Math.min(0.15, Math.abs(lit) * 1.05) * (1 - snow * 0.4);
    g.addColorStop(0, lit > 0 ? 'rgba(252,255,214,' + a.toFixed(3) + ')' : 'rgba(38,62,48,' + a.toFixed(3) + ')');
    g.addColorStop(1, lit > 0 ? 'rgba(252,255,214,0)' : 'rgba(38,62,48,0)');
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Bare rock and scree above the tree line, greyer the higher it stands.
  for (const [x, y, bare] of look.crags) {
    const g = c.createRadialGradient(x, y, 0, x, y, 2.9);
    g.addColorStop(0, 'rgba(' + (snow > 0.4 ? '238,238,232,' : '196,188,166,') + (0.5 * bare).toFixed(3) + ')'); g.addColorStop(1, 'rgba(196,188,166,0)');
    c.fillStyle = g; c.fillRect(x - 2.9, y - 2.9, 5.8, 5.8);
  }
  // Its faces are lit and shaded more strongly than the low ground's, so the mountain stands up off the sheet.
  for (const [x, y, bare, , , , lit] of look.crags) {
    // Each wash overlaps its neighbours several times over, so each one is faint.
    const a = Math.min(lit > 0 ? 0.075 : 0.1, Math.abs(lit) * 0.13) * bare * (1 - snow * 0.3);
    if (a < 0.008) continue;
    const g = c.createRadialGradient(x, y, 0, x, y, 4.2), tone = lit > 0 ? '255,250,224,' : '66,62,52,';
    g.addColorStop(0, 'rgba(' + tone + a.toFixed(3) + ')'); g.addColorStop(1, 'rgba(' + tone + '0)');
    c.fillStyle = g; c.fillRect(x - 4.2, y - 4.2, 8.4, 8.4);
  }
}

// With a canopy context the trees are painted there instead, on a clear sheet of their own, so that
// what stands under them on the live map, such as a dog or a pile of wood, is drawn beneath their crowns.
function paintPaper(c, map, look, scale, { canopy, sodden, bright, groundOnly } = {}) {
  const line = Math.max(0.085, 1.05 / scale);
  // Cull in map coordinates, allowing for antialiasing at the paper edge.
  // The plan, the archive and the walk all use an axis-aligned transform.
  const { a, d, e, f } = c.getTransform();
  const left = (-e - 2) / a, right = (c.canvas.width - e + 2) / a;
  const top = (-f - 2) / d, bottom = (c.canvas.height - f + 2) / d;
  const visible = (x, y, r) => x + r >= left && x - r <= right && y + r >= top && y - r <= bottom;
  c.lineCap = 'round'; c.lineJoin = 'round';
  // The season and any lying snow change the colours the sheet is painted in.
  const year = look.year || { leaf: 1, turn: 0, lush: 1, barley: null }, snow = look.snow || 0;
  // Where the light comes from, and how far a thing one unit tall throws its shadow across the sheet.
  const sun = look.sun || PLAIN_LIGHT, [lx, ly] = sun.toward, castX = -lx * 1.24 * sun.reach, castY = -ly * 1.24 * sun.reach;
  const snowed = (color, k = 0.82) => snow ? blend(color, SNOW, snow * k) : color;
  if (canopy || groundOnly) {
    // The broad washes stay put as the camera or sun moves. Only the
    // richness of the grass and the snow cover affect this layer.
    const base = look.undercoat, border = PAPER_BORDER;
    if (base.lush !== year.lush || base.snow !== snow) {
      paintWashes(base.context, map, look, year, snow, snowed);
      base.lush = year.lush; base.snow = snow;
    }
    c.drawImage(base.context.canvas, -border, -border, map.w + border * 2, map.h + border * 2);
  } else paintWashes(c, map, look, year, snow, snowed);
  c.strokeStyle = '#6b6450aa'; c.lineWidth = line * 1.1; c.beginPath();
  for (const [x, y, bare, gx, gy, k] of look.crags) {
    if (!visible(x, y, 3)) continue;
    const steep = Math.hypot(gx, gy);
    if (steep < 0.2 || bare < 0.25) continue;
    // Three short strokes side by side, each pointing downhill.
    const dx = -gx / steep, dy = -gy / steep, len = Math.min(1.25, 0.4 + steep * 1.6);
    for (const side of [-0.6, 0, 0.6]) {
      const sx = x + (k - 0.5) * 1.2 - dy * side, sy = y + (k - 0.5) * 0.9 + dx * side;
      c.moveTo(sx, sy); c.lineTo(sx + dx * len * (side ? 0.75 : 1), sy + dy * len * (side ? 0.75 : 1));
    }
  }
  c.stroke();
  // Fine brown contours mark each rise in the ground. They are drawn as unbroken hairlines, since a
  // dotted line on the sheet reads as a footpath.
  c.strokeStyle = snow > 0.4 ? '#7f8a8255' : '#7a6a4a40'; c.lineWidth = line * 0.75;
  c.beginPath();
  for (const [a, b] of look.contours) {
    if (groundOnly && !visible(a[0], a[1], 3)) continue;
    c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]);
  }
  c.stroke();
  if (scale > 5) {
    c.strokeStyle = '#6f8a5566'; c.lineWidth = line * 0.8; c.fillStyle = '#5f7a4a40';
    for (const [x, y, tuft] of look.specks) {
      if (!visible(x, y, 0.6)) continue;
      if (tuft) { c.beginPath(); c.moveTo(x, y); c.lineTo(x - 0.16, y - 0.2); c.moveTo(x, y); c.lineTo(x + 0.1, y - 0.28); c.moveTo(x + 0.25, y); c.lineTo(x + 0.4, y - 0.2); c.stroke(); }
      else c.fillRect(x, y, 0.08, 0.06);
    }
  }
  const places = map.places;
  const green = look.green;
  const details = look.wayside;
  waysideGround(c, details, visible, year, snowed, look.wet, scale, groundOnly);
  // River: an earth bank, a pale strand, then water that deepens toward a channel that wanders
  // from one side to the other. The current itself is drawn live, over this.
  const river = map.terrain.river, rw = map.terrain.riverWidth;
  const band = (pts, width, color) => { curve(c, pts); c.strokeStyle = color; c.lineWidth = width; c.stroke(); };
  band(river, rw + 1.7, '#5f7a5233');
  band(river, rw + 1.05, '#8f9a7c');
  band(river, rw + 0.78, '#e4dcb6');
  band(river, rw + 0.1, '#4f6f6a');
  band(river, rw, '#9fcbcc');
  band(river, rw * 0.84, '#8fc1c6');
  const channel = river.map((p, i) => {
    const a = river[Math.max(0, i - 1)], b = river[Math.min(river.length - 1, i + 1)], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const sway = Math.sin(i * 0.9 + (map.seed % 7)) * rw * 0.16;
    return [p[0] + (b[1] - a[1]) / len * sway, p[1] - (b[0] - a[0]) / len * sway];
  });
  band(channel, rw * 0.5, '#7fb4bf');
  band(channel, rw * 0.24, '#6fa6b6');
  for (const side of [-1, 1]) band(beside(river, side * (rw / 2 - 0.42)), line * 1.6, '#eef8f2b0');
  // The west bank throws a little shade on the water and the east edge catches the light.
  band(beside(river, -rw * 0.4), rw * 0.14, '#3f5f5c26');
  band(beside(river, rw * 0.41), rw * 0.07, '#f4fbf266');
  riverGround(c, details.landscape, visible, snowed, look.wet, scale);
  fieldMargins(c, details.landscape.strips, visible, year, snowed);
  // Fields with furrows along their long side.
  places.filter(p => p.kind === 'field').forEach((f, i) => {
    if (!visible(f.x, f.y, Math.hypot(f.w, f.d) / 2 + 1)) return;
    const poly = rectPoly(f);
    if (f.stage === 0) {
      c.setLineDash([0.4, 0.35]); trace(c, poly, true); c.strokeStyle = '#7b6d50'; c.lineWidth = line; c.stroke(); c.setLineDash([]);
      for (const [x, y] of poly) disc(c, x, y, 0.15, '#6e5b3f');
      return;
    }
    c.save();
    // A worked field takes the colour of the barley's year, with a little of its own tone.
    const tone = fieldTones[tag(f.id) % fieldTones.length];
    c.translate(f.x, f.y); c.rotate(f.a);
    c.beginPath();
    if (c.roundRect) c.roundRect(-f.w / 2, -f.d / 2, f.w, f.d, 1.1); else c.rect(-f.w / 2, -f.d / 2, f.w, f.d);
    c.fillStyle = snowed(f.stage === 1 ? '#b9a488' : year.barley ? blend(year.barley, tone, 0.28) : tone); c.fill();
    c.strokeStyle = '#7d70545c'; c.lineWidth = line * 0.85; c.stroke(); c.clip();
    const until = f.stage === 1 ? 0 : f.d / 2, bow = furrowBow(f);
    for (let y = -f.d / 2 - 0.4; y < until + 0.6; y += 0.5) {
      c.beginPath(); c.moveTo(-f.w / 2, y); c.quadraticCurveTo(0, y + bow, f.w / 2, y); c.strokeStyle = '#6f624680'; c.lineWidth = line * 0.8; c.stroke();
      c.beginPath(); c.moveTo(-f.w / 2, y + 0.14); c.quadraticCurveTo(0, y + bow + 0.14, f.w / 2, y + 0.14); c.strokeStyle = '#f0e6b380'; c.lineWidth = line; c.stroke();
    }
    c.restore();
  });
  // Stooks of sheaves on the reaped ground: a little tent of straw, gold on the side to the light, with
  // its shadow beside it.
  for (const [x, y, a] of look.stooks || []) {
    c.save(); c.translate(x, y); c.rotate(a);
    c.fillStyle = '#6b5a3a33'; c.beginPath(); c.ellipse(castX * 0.35, castY * 0.35, 0.34, 0.22, 0, 0, TAU); c.fill();
    c.fillStyle = snowed('#c9a95a'); c.strokeStyle = '#7a6236'; c.lineWidth = line * 0.8;
    c.beginPath(); c.ellipse(0, 0, 0.3, 0.2, 0, 0, TAU); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(-0.3, 0); c.lineTo(0.3, 0); c.moveTo(0, -0.2); c.lineTo(0, 0.2); c.stroke();
    c.fillStyle = '#f0dc9a99'; c.beginPath(); c.ellipse(lx * -0.08, ly * -0.08, 0.12, 0.08, 0, 0, TAU); c.fill();
    c.restore();
  }
  for (const grass of [look.parish.orchard, look.parish.pasture].filter(Boolean)) {
    trace(c, rectPoly(grass), true);
    c.fillStyle = snowed('#a9b584'); c.fill();
    c.strokeStyle = '#7d865b88'; c.lineWidth = line; c.stroke();
  }
  const { pasture, sheepFence } = look.parish;
  if (sheepFence.length) {
    if (pasture?.at) {
      // Worn grass connects the end of the footpath to the latch.
      const [a, b] = sheepFence.find(span => span[2] === 'gate');
      const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2;
      const [px, py] = pasture.at;
      const endX = x + (x - px) * 0.7, endY = y + (y - py) * 0.7;
      const worn = c.createLinearGradient(px, py, endX, endY);
      worn.addColorStop(0, snowed(WAYS.track[1], 0.4));
      worn.addColorStop(1, '#b6a47700');
      c.beginPath(); c.moveTo(px, py); c.lineTo(endX, endY);
      c.strokeStyle = worn; c.lineWidth = WAYS.track[0]; c.stroke();
    }
    if (!groundOnly) drawFence(c, sheepFence, snow, line);
  }
  for (const garden of look.parish.gardens) {
    if (!visible(garden.x, garden.y, Math.hypot(garden.w, garden.d) / 2 + 1)) continue;
    drawGarden(c, garden, year, snow, line, garden.id === 'kitchen-garden' ? look.peas : null);
  }
  // Grass worn thin where people keep walking straight across between two places. Very faint at first,
  // a little plainer as the walks near the number that wears a real path.
  if (snow < 0.4) {
    for (const t of look.treads || []) {
      if(t.fell){
        curve(c,t.pts);
        c.strokeStyle='rgba(126,97,57,'+(0.08+t.worn*0.32)+')';
        c.lineWidth=0.16+0.32*t.worn;
        c.stroke();
        c.strokeStyle='rgba(228,201,146,'+(0.12+t.worn*0.6)+')';
        c.lineWidth=0.08+0.21*t.worn;
        c.stroke();
        continue;
      }
      curve(c, t.pts); c.strokeStyle = 'rgba(128,112,78,' + (0.035 + 0.075 * t.worn).toFixed(3) + ')'; c.lineWidth = 0.32; c.stroke();
    }
  }
  // Ways. Every edge line is laid first and every surface after it, so where a lane meets the road the
  // two run together with no line across the mouth. Surfaces go down narrowest first.
  const close = groundOnly && scale > 32;
  const nearby = ways => close ? ways.filter(way => way.pts.some(([x, y], i) => {
    const [px, py] = way.pts[i - 1] ?? [x, y];
    return visible(x, y, 2 + Math.max(Math.abs(px - x), Math.abs(py - y)));
  })) : ways;
  const ways = nearby(look.chains);
  if (green) {
    const trails = nearby(look.greenWays);
    if (trails.length || visible(green.lawn.x, green.lawn.y, 8)) {
      greenGround(c, green, trails, look.greenBench, year, snow, snowed, look.wet, scale);
    }
  }
  const made = ways.filter(way => way.kind === 'lane' || way.kind === 'road');
  for (const way of ways) {
    if (way.kind === 'track') continue;
    curve(c, way.pts);
    // A footpath is trodden earth with a soft worn edge into the grass, not a kerbed line.
    if (way.kind === 'path') { c.strokeStyle = '#a8977255'; c.lineWidth = WAYS.path[0] + line * 2.4; c.stroke(); }
    else { c.strokeStyle = '#b3a281'; c.lineWidth = WAYS[way.kind][0] + line * 2.2; c.stroke(); }
  }
  for (const kind of ['track', 'path', 'lane', 'road']) {
    const surface = groundOnly && look.wet ? blend(WAYS[kind][1], '#968261', look.wet * 0.65) : WAYS[kind][1];
    c.strokeStyle = snowed(surface, 0.4); c.lineWidth = WAYS[kind][0];
    for (const way of ways) if (way.kind === kind) { curve(c, way.pts); c.stroke(); }
  }
  // The surface of a made way: a paler crown where feet have worn it, two broken ruts left by carts,
  // and grit lying toward the edges. Under snow the ruts show dark.
  if (scale > 3) {
    for (const way of made) {
      const width = WAYS[way.kind][0];
      curve(c, way.pts); c.strokeStyle = snow > 0.4 ? '#ffffff38' : '#fff6de5c'; c.lineWidth = width * 0.3; c.stroke();
      c.strokeStyle = snow > 0.4 ? '#8a836c70' : '#ae9a7378'; c.lineWidth = line * 0.85;
      for (const side of [-1, 1]) {
        const rut = beside(way.pts, side * width * 0.25);
        c.lineDashOffset = way.n * 1.7 + side * 0.6;
        if (close) {
          // A broad worn strip, interrupted by thinner scuffs and light
          // catching one lip. The cart wanders slightly along the road.
          c.save();
          for (const [i, p] of rut.entries()) {
            p[0] += (hash2(map.seed, way.n, i) - 0.5) * 0.065;
            p[1] += (hash2(map.seed + 1, way.n, i) - 0.5) * 0.065;
          }
          curve(c, rut); c.globalAlpha = 0.54; c.stroke();
          c.setLineDash([0.42, 0.13, 0.09, 0.05, 0.81, 0.36, 0.2, 0.55]);
          c.strokeStyle = '#826c4b70'; c.lineWidth = 0.028; c.stroke();
          curve(c, beside(rut, side * 0.036));
          c.lineDashOffset += 0.12; c.lineWidth = 0.014; c.strokeStyle = '#fff5d887'; c.stroke();
          c.restore();
        } else {
          curve(c, rut);
          c.setLineDash([1.2 + (way.n % 3) * 0.45, 0.3, 0.45, 0.55]); c.stroke();
        }
      }
      c.setLineDash([]); c.lineDashOffset = 0;
    }
    for (const [tone, salt] of [['#9a896580', 61], ['#fffaea99', 67]]) {
      c.fillStyle = snow > 0.4 ? '#8a836c66' : tone; c.beginPath();
      for (const way of made) {
        const width = WAYS[way.kind][0];
        for (let i = 1; i < way.pts.length; i++) {
          const a = way.pts[i - 1], b = way.pts[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, key = way.n * 211 + i;
          if (close && !visible(a[0], a[1], len + width)) continue;
          // Flecks of chalk and earth follow the grain of the lane.
          if (close) {
            const dx = (b[0] - a[0]) / len, dy = (b[1] - a[1]) / len;
            for (let j = 0; j < len * 14; j++) {
              const t = hash2(map.seed + salt + 9, key, j) * len;
              const u = (hash2(map.seed + salt + 10, key, j) - 0.5) * (width + 0.2);
              const x = a[0] + dx * t - dy * u, y = a[1] + dy * t + dx * u;
              const size = 0.008 + 0.049 * hash2(map.seed + salt + 11, key, j);
              c.moveTo(x, y); c.lineTo(x + dx * size, y + dy * size);
              c.lineTo(x - dy * 0.012, y + dx * 0.012); c.closePath();
            }
          }
          for (let j = 0, n = Math.ceil(len * (salt === 61 ? 1.5 : 0.8)); j < n; j++) {
            const t = hash2(map.seed + salt, key, j), u = (hash2(map.seed + salt + 1, key, j) - 0.5) * width * 0.8, r = 0.03 + hash2(map.seed + salt + 2, key, j) * 0.045;
            const x = a[0] + (b[0] - a[0]) * t - (b[1] - a[1]) / len * u, y = a[1] + (b[1] - a[1]) * t + (b[0] - a[0]) / len * u;
            if (close) {
              const angle = Math.atan2(b[1] - a[1], b[0] - a[0]) + t;
              c.moveTo(x + Math.cos(angle) * r * 0.6, y + Math.sin(angle) * r * 0.6);
              c.ellipse(x, y, r * 0.6, r * 0.32, angle, 0, TAU);
            } else { c.moveTo(x + r, y); c.arc(x, y, r, 0, TAU); }
          }
        }
      }
      c.fill();
    }
  }
  treeGround(c, details.landscape, visible, year, snowed, snow, scale);
  roadEdges(c, details.verges, visible, year, snowed, scale);
  // Wet paths and puddles belong to the ground beneath bridges, roofs and trees.
  if (sodden && look.wet) paintWetWays(c, look, scale, sodden, bright);
  if (groundOnly) return; // The walk supplies its own decks, shadows and everything above ground.
  drawCountryside(c, details.landscape, visible, year, snowed, snow, scale);
  drawVerge(c, details, year, snow, snowed, scale, visible);
  drawUnderbrush(c, details, visible, year, snowed, snow, scale);
  if (green) drawVerge(c, green, year, snow, snowed, scale, visible);
  for (const { A, B, from, to } of look.bridges) {
    c.save(); c.translate(A[0], A[1]); c.rotate(Math.atan2(B[1] - A[1], B[0] - A[0]));
    c.fillStyle = '#2f454433'; c.fillRect(from + 0.1, -0.36, to - from - 0.2, 1.3);
    c.fillStyle = '#b79a72'; c.fillRect(from - 0.05, -0.62, to - from + 0.1, 1.24);
    c.strokeStyle = '#7d6a4f'; c.lineWidth = line * 0.8; c.beginPath();
    for (let x = from + 0.2; x < to; x += 0.42) { c.moveTo(x, -0.6); c.lineTo(x, 0.6); }
    c.stroke();
    c.strokeStyle = '#675e48'; c.lineWidth = line * 2; c.beginPath(); c.moveTo(from - 0.05, -0.62); c.lineTo(to + 0.05, -0.62); c.moveTo(from - 0.05, 0.62); c.lineTo(to + 0.05, 0.62); c.stroke();
    c.restore();
  }
  // Shadows first, then buildings, then the trees that overhang them. Everything that falls on the
  // ground, from buildings and trees alike, is gathered into one shape and filled once, so shadows
  // that meet run together instead of darkening one another. A tree's shade is its crown's own
  // outline drawn out away from the light: a round end under the tree and another where its top falls.
  const leafy = year.leaf > 0.3, roofed = [], shady = sun.depth > 0.01;
  const shade = 'rgba(38,56,46,' + (0.3 * sun.depth).toFixed(3) + ')', small = 'rgba(90,83,57,' + (0.18 * sun.depth).toFixed(3) + ')';
  const ring = pts => { pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); };
  const away = Math.atan2(castY, castX);
  const treeShade = () => {
    if (green && leafy) for (const { at: [dx, height, dy], r, tint } of green.ash.leaves) {
      const radius = crownRadius(r, tint, year.leaf);
      if (!radius) continue;
      const x = green.ash.x + dx + castX * height * 0.54, y = green.ash.y + dy + castY * height * 0.54;
      c.moveTo(x + radius, y); c.arc(x, y, radius, 0, TAU);
    }
    for (const [x, y, r, pine] of look.woods) {
      if (!pine && !leafy) continue;
      if (!visible(x, y, r * (1.04 + Math.max(Math.abs(castX), Math.abs(castY)) * 0.73))) continue;
      const fx = x + castX * r * 0.73, fy = y + castY * r * 0.73;
      c.moveTo(x + Math.cos(away + Math.PI / 2) * r * 1.03, y + Math.sin(away + Math.PI / 2) * r * 1.03);
      c.arc(x, y, r * 1.03, away + Math.PI / 2, away + Math.PI * 1.5);
      c.arc(fx, fy, r * 0.95, away - Math.PI / 2, away + Math.PI / 2);
      c.closePath();
    }
  };
  if (shady) {
    c.beginPath();
    for (const p of places) {
      if (!p.w || p.kind === 'field' || isFarmSite(p.kind) || p.stage !== 2) continue;
      const tall = p.kind === 'hall' || p.kind === 'mill' ? 1.25 : 0.9, foot = rectPoly(p);
      ring(hull([...foot, ...foot.map(([x, y]) => [x + castX * tall, y + castY * tall])]));
    }
    treeShade();
    c.fillStyle = shade; c.fill();
  }
  for (const p of places) {
    if (p.kind === 'well') {
      if (p.stage < 2) { c.setLineDash([0.25, 0.22]); disc(c, p.x, p.y, 0.6, p.stage ? '#cbbf9c' : null, '#7b6d50', line); c.setLineDash([]); continue; }
      disc(c, p.x + castX * 0.18, p.y + castY * 0.18, 0.62, small); disc(c, p.x, p.y, 0.58, '#beb294', ink, line * 1.2); disc(c, p.x, p.y, 0.32, '#6f7f7a', ink, line * 0.8);
      c.strokeStyle = '#6d6049'; c.lineWidth = line * 2; c.beginPath(); c.moveTo(p.x - 0.62, p.y); c.lineTo(p.x + 0.62, p.y); c.stroke();
    } else if (p.kind === 'oven' && p.stage === 2) {
      const house = { ...p, w: p.w * 0.6, x: p.x - Math.cos(p.a) * p.w * 0.2, y: p.y - Math.sin(p.a) * p.w * 0.2 };
      building(c, house, line, false, snowed, sun.toward); roofed.push(rectPoly(house));
      const ox = p.x + Math.cos(p.a) * p.w * 0.27, oy = p.y + Math.sin(p.a) * p.w * 0.27;
      disc(c, ox + castX * 0.16, oy + castY * 0.16, 0.62, small); disc(c, ox, oy, 0.6, '#c2946e', ink, line * 1.2); disc(c, ox - 0.15, oy - 0.15, 0.2, '#d8b08a'); disc(c, ox, oy, 0.14, '#5f5142');
    } else if(p.kind==='saltSite') {
      c.save();
      c.translate(p.x,p.y);
      if(p.id==='salt-spring'){
        disc(c,0,0,0.88,'#eee5c4','#947f62',line);
        disc(c,-0.08,0,0.62,'#64938b','#426b64',line);
        disc(c,-0.2,-0.23,0.16,'#cbe4cf');
        if(p.saltWorks){
          building(c,{...p,x:-0.7,y:-0.8,w:2.45,d:1.5,a:-0.16},line,false,snowed,sun.toward);
          c.fillStyle='#5d493c';c.fillRect(-1.45,-1.37,0.35,0.35);
          disc(c,0.83,-0.3,0.43,'#dedbc0','#604d3b',line);
        }
      }else{
        for(const [x,y,r] of [[-0.78,-0.4,0.56],[0.65,-0.48,0.63],[0,-0.88,0.86],[1.1,0,0.4]]){
          disc(c,x,y,r,'#998b79','#625846',line);
          disc(c,x-0.09,y-0.12,r*0.68,snowed('#d3c6ac'));
        }
        if(p.saltWorks){
          c.fillStyle='#362a20';c.fillRect(-0.6,-0.85,1.2,1.05);
          for(const x of [-0.67,0.52]){
            c.fillStyle='#794b29';c.fillRect(x,-1,0.16,1.33);
            c.fillStyle='#ad7d4c';c.fillRect(x/2,0,0.085,1.1);
          }
          c.fillStyle='#ac7744';c.fillRect(-0.86,-1.04,1.72,0.26);
          if(p.saltWorks==='tools'){
            c.fillStyle='#62482d';c.fillRect(-1.92,-0.43,1.3,1.01);
            c.fillStyle=snowed('#a97742');c.fillRect(-1.84,-0.36,1.14,0.86);
            c.fillStyle='#794b29';c.fillRect(-1.84,0.06,1.14,0.44);
            c.fillStyle='#794b29';c.fillRect(0.72,0.22,1,0.75);
            c.fillStyle='#f1e9cd';c.fillRect(0.83,0.31,0.75,0.56);
            for(const x of [0.88,1.54])disc(c,x,1,0.17,'#423121');
          }
        }
      }
      c.restore();
    } else if (p.w && p.kind !== 'field' && !isFarmSite(p.kind)) { building(c, p, line, look.lodgers, snowed, sun.toward, look.raised?.get(p.id), look.worn?.get(p.id)); if (p.stage === 2) roofed.push(rectPoly(p)); }
  }
  // Chips about the chopping block where the woodward splits logs.
  const block = look.parish?.block;
  if (block) {
    c.fillStyle = snowed('#d9c39a');
    for (const [x, y, r, turn] of block.chips) { c.save(); c.translate(x, y); c.rotate(turn); c.fillRect(-r, -r * 0.45, r * 2, r * 0.9); c.restore(); }
    disc(c, block.x, block.y, 0.2, '#8a6d48', ink, line);
    disc(c, block.x, block.y, 0.12, '#b8996b');
  }
  // A roof covers the shade beneath it, so the trees' shade is laid again over the roofs alone.
  if (roofed.length && shady) {
    c.save();
    c.beginPath(); roofed.forEach(ring); c.clip();
    c.beginPath(); treeShade(); c.fillStyle = shade; c.fill();
    c.restore();
  }
  if (canopy) {
    // The shadows above follow every sun update. Only the small highlights
    // move on the crowns themselves. Reuse them until even the largest one
    // would shift a quarter of a device pixel from its last painted position.
    const key = [a, d, e, f, scale, look.key, look.fruitKey].join(':');
    const previous = look.crowns;
    if (previous?.key === key && Math.hypot(lx - previous.lx, ly - previous.ly) * a * look.maxRadius * 0.305 < 0.25) return;
    look.crowns = { key, lx, ly };
    canopy.resetTransform();
    canopy.clearRect(0, 0, canopy.canvas.width, canopy.canvas.height);
    canopy.setTransform(c.getTransform()); canopy.lineCap = 'round'; canopy.lineJoin = 'round';
  }
  const trees = c => {
    for (const tree of look.woods) {
      const [x, y, r, pine] = tree;
      if (!visible(x, y, r * 1.3 + line)) continue;
      const k = hash2(map.seed, x * 10, y * 10);
      if (pine) {
        const star = (cx, cy, size) => { c.beginPath(); for (let i = 0; i < 16; i++) { const a = i * TAU / 16 + k, rr = i % 2 ? size * 0.72 : size; c.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } c.closePath(); };
        const tone = needle[Math.floor(k * 3)];
        star(x, y, r); c.fillStyle = snowed(blend(tone, '#22382e', 0.4), 0.45); c.fill(); c.strokeStyle = '#2f4638'; c.lineWidth = line; c.stroke();
        star(x + lx * r * 0.156, y + ly * r * 0.156, r * 0.68); c.fillStyle = snowed(tone, 0.6); c.fill();
        disc(c, x + lx * r * 0.156, y + ly * r * 0.156, r * 0.13, '#3a5544');
      } else {
        // Out of leaf, a broadleaved tree is its trunk and branches. The crown thickens over them in
        // spring, turns in autumn and thins again as it falls.
        if (year.leaf < 0.7) {
          c.strokeStyle = snow > 0.4 ? '#8d8672' : '#7a6e55'; c.lineWidth = line * 1.1; c.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = i * TAU / 6 + k * 6, rr = r * (0.62 + 0.3 * hash2(map.seed + 5, x * 10 + i, y * 10));
            c.moveTo(x, y); c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
            c.moveTo(x + Math.cos(a) * rr * 0.55, y + Math.sin(a) * rr * 0.55); c.lineTo(x + Math.cos(a + 0.5) * rr * 0.9, y + Math.sin(a + 0.5) * rr * 0.9);
          }
          c.stroke();
          disc(c, x, y, r * 0.13, '#6b5f49');
        }
        if (year.leaf < 0.08) continue;
        c.globalAlpha = Math.min(1, 0.25 + year.leaf * 0.85);
        // Seven lobes of uneven size. The outline starts on the first lobe and ends there, so the
        // crown closes on itself with no straight edge left over.
        const lobe = i => { const a = (i % 7) * TAU / 7 + k * 6, rr = 0.86 + 0.16 * Math.sin((i % 7) * 2.3 + k * 9); return [a, rr]; };
        const crown = (cx, cy, size) => {
          const [a0, r0] = lobe(0);
          c.beginPath(); c.moveTo(cx + Math.cos(a0) * r0 * size, cy + Math.sin(a0) * r0 * size);
          for (let i = 1; i <= 7; i++) { const [a, rr] = lobe(i); c.quadraticCurveTo(cx + Math.cos(a - 0.45) * rr * size * 1.13, cy + Math.sin(a - 0.45) * rr * size * 1.13, cx + Math.cos(a) * rr * size, cy + Math.sin(a) * rr * size); }
          c.closePath();
        };
        // Each tree turns in its own week.
        const turned = Math.min(1, Math.max(0, year.turn * 1.5 - hash2(map.seed + 6, x * 10, y * 10) * 0.5));
        const tone = blend(leaf[Math.floor(k * 4)], russet[Math.floor(k * 4)], turned);
        // The shaded skirt of the crown, then its lit top, set toward the light.
        crown(x, y, r); c.fillStyle = snowed(blend(tone, turned > 0.5 ? '#6b4a2a' : '#2b4a3a', 0.38), 0.4); c.fill();
        c.strokeStyle = blend('#2f4638', '#6d5230', turned); c.lineWidth = line; c.stroke();
        crown(x + lx * r * 0.184, y + ly * r * 0.184, r * 0.74); c.fillStyle = snowed(tone, 0.55); c.fill();
        crown(x + lx * r * 0.305, y + ly * r * 0.305, r * 0.42); c.fillStyle = snowed(blend(tone, '#e9f0b8', 0.22), 0.6); c.fill();
        // A few scallops give the foliage its grain.
        c.strokeStyle = blend('#2f463866', '#6d523066', turned); c.lineWidth = line * 0.8; c.setLineDash([0.16, 0.14]);
        for (let i = 0; i < 3; i++) {
          const a = k * 9 + i * 2.2, d = r * (0.28 + 0.14 * i);
          c.beginPath(); c.arc(x - r * 0.1 + Math.cos(a) * d * 0.5, y - r * 0.1 + Math.sin(a) * d * 0.5, r * 0.34, a + 0.4, a + 2.3); c.stroke();
        }
        c.setLineDash([]);
        c.globalAlpha = 1;
        // Apples on the orchard trees. They are kept large enough to see as red specks from far off.
        if (look.fruit && look.orchardTrees?.has(tree)) {
          const size = Math.min(r * 0.24, Math.max(r * 0.14 * look.fruit.size, 1.15 / scale));
          c.fillStyle = blend('#a9b651', '#c8402c', look.fruit.red); c.strokeStyle = blend('#5f6b2c', '#74201a', look.fruit.red); c.lineWidth = Math.min(line * 0.7, size * 0.3);
          for (const [round, out] of appleSpots(tree, map.seed, look.fruit.each)) {
            c.beginPath(); c.arc(x + Math.cos(round) * out * r * 0.95, y + Math.sin(round) * out * r * 0.95, size, 0, TAU); c.fill(); c.stroke();
          }
        }
      }
    }
  };
  trees(canopy || c);
  if (green) drawAsh(canopy || c, green.ash, year, snowed, scale, lx, ly);
}

// Decoration that depends only on the terrain is worked out once per map.
function prepare(map) {
  const rand = rng(map.seed + 3), look = { washes: [], relief: [], contours: [], specks: [], crags: [] };
  for (let i = 0; i < 150; i++) look.washes.push([rand() * map.w, rand() * map.h, 5 + rand() * 13, i % 3 !== 0]);
  // A grid of heights gives both the shading of each slope and the contour lines between levels.
  const step = 2, nx = Math.ceil(map.w / step), ny = Math.ceil(map.h / step), H = [];
  for (let j = 0; j <= ny; j++) { H.push([]); for (let i = 0; i <= nx; i++) H[j].push(heightAt(map, i * step, j * step)); }
  let top = 0;
  for (let j = 1; j < ny; j++) {
    for (let i = 1; i < nx; i++) {
      top = Math.max(top, H[j][i]);
      if (H[j][i] < 0.06) continue;
      // High ground is bare. Where it is steep as well, hachures run down the slope.
      if (H[j][i] > TREE_LINE - 1.2) {
        const gx = (H[j][i + 1] - H[j][i - 1]) / (2 * step), gy = (H[j + 1][i] - H[j - 1][i]) / (2 * step);
        look.crags.push([i * step, j * step, smooth(TREE_LINE - 1.2, TREE_LINE + 1, H[j][i]), gx, gy, hash2(map.seed + 9, i, j), (gx + gy) / Math.SQRT2]);
      }
      // Ground that rises toward the south-east faces the north-west light.
      const lit = ((H[j][i + 1] - H[j][i - 1]) + (H[j + 1][i] - H[j - 1][i])) / (2 * step) / Math.SQRT2;
      if (Math.abs(lit) > 0.012) look.relief.push([i * step, j * step, step * 1.9, lit]);
    }
  }
  // Contours stand closer together on the low ground than on the mountain, where every fourth is drawn.
  for (let level = 0.42; level < top; level += level < TREE_LINE ? 0.4 : 1.6) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const x = i * step, y = j * step, pts = [];
        const cross = (h1, h2, x1, y1, x2, y2) => { if ((h1 < level) !== (h2 < level)) { const t = (level - h1) / (h2 - h1); pts.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]); } };
        cross(H[j][i], H[j][i + 1], x, y, x + step, y); cross(H[j][i + 1], H[j + 1][i + 1], x + step, y, x + step, y + step);
        cross(H[j + 1][i], H[j + 1][i + 1], x, y + step, x + step, y + step); cross(H[j][i], H[j + 1][i], x, y, x, y + step);
        if (pts.length >= 2) look.contours.push([pts[0], pts[1]]);
        if (pts.length === 4) look.contours.push([pts[2], pts[3]]);
      }
    }
  }
  for (let i = 0; i < 5200; i++) look.specks.push([rand() * map.w, rand() * map.h, i % 6 === 0]);
  return look;
}

// Share the terrain survey between the two live views. Give each its own
// copy of the changing fields (sun, harvest, roof wear, roads and so on).
let lastSurvey;
export const PAPER_BORDER = 8;
const terrainKey = map => [map.seed, map.w, map.h, JSON.stringify(map.terrain)].join(':');
function liveSurvey(map, ground = terrainKey(map)) {
  if (lastSurvey?.ground === ground) return { ...lastSurvey };
  const look = prepare(map);
  const canvas = document.createElement('canvas');
  const w = map.w + 2 * PAPER_BORDER, h = map.h + 2 * PAPER_BORDER;
  canvas.width = Math.ceil(w * 2); canvas.height = Math.ceil(h * 2);
  const context = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  context.scale(canvas.width / w, canvas.height / h);
  context.translate(PAPER_BORDER, PAPER_BORDER);
  look.ground = ground;
  look.undercoat = { context };
  lastSurvey = look;
  return { ...look };
}

// The walk wraps just the flat artwork around its terrain.
export function groundPainter(map) {
  const look = liveSurvey(map);
  return (map, parish, world, minute, snow, wet) => {
    look.year = yearLook(minute);
    look.snow = snow;
    look.wet = wet;
    look.greenBench = world?.landmarks?.some(f => f.key === 'bench');
    look.parish = parish;
    surveyWays(look, map);
    look.treads = treadLines(map, world?.wear, world?.salt);
    look.peas = peaRows(world, minute);
    // Walk raises the sheaves above the furrows in its barley mesh.
    return (c, scale) => paintPaper(c, map, look, scale, { groundOnly: true });
  };
}

export function surveyBounds(maps, cells = [], cellSize = 0) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  function include(x, y, rx, ry) {
    left = Math.min(left, x - rx); right = Math.max(right, x + rx);
    top = Math.min(top, y - ry); bottom = Math.max(bottom, y + ry);
  }
  for (const map of maps) {
    for (const p of map.places) {
      const radius = p.r ?? (p.w ? Math.hypot(p.w, p.d) / 2 : 2);
      include(p.x, p.y, p.rx ?? radius, p.ry ?? radius);
    }
    for (const [a, b, kind] of map.edges) {
      if (kind !== 'lane') continue;
      for (const node of [a, b]) include(...map.nodes[node], 0, 0);
    }
  }
  for (const [x, y] of cells) include((x + 0.5) * cellSize, (y + 0.5) * cellSize, cellSize / 2, cellSize / 2);
  return Number.isFinite(left) ? [left - 6, top - 5, right + 6, bottom + 5] : [0, 0, maps[0].w, maps[0].h];
}

// A still plate for the archive and resident records, using the live map's terrain and buildings.
export function createSurvey(canvas) {
  const c = canvas.getContext('2d');
  let groundKey, look, lastMap;
  return (map, { minute = 720, bounds, changes = [], heat } = {}) => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    // The ground is drawn again when the terrain itself changes, as when the high country was raised.
    const key = [map.seed, map.w, map.h, JSON.stringify(map.terrain.fell ?? 0)].join(':');
    if (key !== groundKey) { look = prepare(map); groundKey = key; lastMap = null; }
    if (map !== lastMap) {
      look.parish = parishLayout(map);
      surveyWays(look, map);
      look.bridges = bridgeDecks(map);
      look.woods = [...map.trees, ...look.parish.appleTrees].sort((a, b) => a[1] - b[1]);
      lastMap = map;
    }
    look.year = yearLook(minute);
    look.snow = Math.round(skyOver(minute, map.seed).lying * 4) / 4;
    const [left, top, right, bottom] = bounds ?? surveyBounds([map], heat?.cells, heat?.cellSize);
    const scale = Math.min(w / (right - left), h / (bottom - top));
    const cx = (left + right) / 2, cy = (top + bottom) / 2;
    c.setTransform(scale * dpr, 0, 0, scale * dpr, dpr * (w / 2 - cx * scale), dpr * (h / 2 - cy * scale));
    paintPaper(c, map, look, scale);
    if (heat?.cells.length) {
      c.fillStyle = '#f7efdb70';
      c.fillRect(cx - w / scale / 2, cy - h / scale / 2, w / scale, h / scale);
      const { cells, cellSize } = heat, strongest = Math.log1p(cells[0][2]);
      for (const [x, y, minutes] of cells) {
        const intensity = Math.log1p(minutes) / strongest;
        c.fillStyle = blend('#edc060', '#a22e20', intensity);
        c.globalAlpha = 0.36 + 0.51 * intensity;
        c.fillRect(x * cellSize, y * cellSize, cellSize, cellSize);
      }
      c.globalAlpha = 1;
      c.strokeStyle = '#6d2c21'; c.lineWidth = 1.2 / scale;
      c.strokeRect(cells[0][0] * cellSize, cells[0][1] * cellSize, cellSize, cellSize);
      return;
    }
    for (const p of changes) {
      if (p.w) trace(c, rectPoly(p, 0.24), true);
      else { c.beginPath(); c.arc(p.x, p.y, 1, 0, TAU); }
      c.strokeStyle = '#f7ead1'; c.lineWidth = 4 / scale; c.stroke();
      c.strokeStyle = '#a44d2b'; c.lineWidth = 1.85 / scale; c.stroke();
    }
    if (w > 540) {
      c.font = 'italic ' + (15 / scale) + 'px "IM Fell English", Georgia, serif';
      c.textAlign = 'center'; c.textBaseline = 'top';
      c.strokeStyle = '#f6eddb'; c.fillStyle = ink; c.lineWidth = 3 / scale;
      for (const p of map.places) {
        if (!p.name || !['green', 'mill', 'wood'].includes(p.kind)) continue;
        const y = p.y + (p.ry ?? p.d ?? 1.5) / 2 + 1;
        c.strokeText(p.name, p.x, y); c.fillText(p.name, p.x, y);
      }
    }
  };
}

// cards.resident(actor, others) and cards.event(events, spot) return what the card over a resident or a
// chronicle note should say. Without them there is no card.
export function createMap(canvas, onSelect, cards) {
  const c = canvas.getContext('2d');
  const paper = document.createElement('canvas'), canopy = document.createElement('canvas');
  const underAsh = document.createElement('canvas').getContext('2d');
  const motion = createMotion();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const compactWatch = window.matchMedia('(max-width: 690px), (max-width: 960px) and (pointer: coarse)');
  let map = null, look = null, locations = {}, actors = [], selectedId = null, frame = 0, stale = true, moved = false, clock = 720;
  let w = 0, h = 0, dpr = 1, hits = [], hover = null;
  // A pointer preview can take over from a pinned card or the resident being watched.
  let pinned = null, pointed = null, shown = null, cardStale = true, cardSize = [0, 0], pointerExit = 0;
  let watchCards = false;
  // Notes mark where something lately happened. One may be held open, as a resident's card may.
  let marks = [], noteHits = [], pointedMark = null, pinnedMark = null, awaiting = null;
  const card = cards ? document.createElement('div') : null, cardBody = document.createElement('div');
  const pin = cards ? document.createElement('button') : null;
  const mootButton = cards?.moot ? document.createElement('button') : null;
  let mootMark = null;
  let rooms = new Map(), roomLabels = [];
  const tools = canvas.parentElement.querySelector('.plate-tools');
  const dial = canvas.parentElement.querySelector('.plate-clock');
  const caption = canvas.parentElement.querySelector('.scene-caption');
  if (mootButton) {
    mootButton.type = 'button'; mootButton.className = 'map-moot'; mootButton.hidden = true;
    mootButton.title = 'Moot in session';
    mootButton.setAttribute('aria-label', 'Moot in session at the village hall');
    mootButton.setAttribute('aria-controls', 'map-place-card');
    mootButton.setAttribute('aria-expanded', 'false');
    card.id = 'map-place-card';
    mootButton.addEventListener('click', () => {
      if (!mootMark) return;
      if (pinnedMark?.key === mootMark.key) dismissCard();
      else { steered(); keepCard(null, mootMark); }
    });
    canvas.parentElement.append(mootButton);
  }
  if (card) {
    card.className = 'map-card'; card.hidden = true; card.setAttribute('role', 'group');
    cardBody.className = 'map-card-body';
    pin.type = 'button'; pin.className = 'map-card-pin'; pin.setAttribute('aria-label', 'Pin map card');
    pin.addEventListener('click', togglePin);
    card.addEventListener('pointerenter', cancelPointerExit);
    card.addEventListener('pointerleave', queuePointerExit);
    card.append(pin, cardBody);
    canvas.parentElement.append(card);
  }
  // The weather over the village now, and the houses that got no firewood this morning.
  let wx = null, cold = [], world = null, cattle = [];
  // The wind now blowing, and the cloud cover as it is drawn, which eases from one spell of weather to the next.
  let wind = null, cover = null, coverAt = 0;
  // The ways as they look wet, drawn whole on a sheet of their own so that crossings darken no more than the rest.
  const sodden = document.createElement('canvas');
  // The grain of hoar frost, a scatter of white crystals laid over the sheet as a pattern.
  let rime = null;
  // Anglers step down from the landing to the water's edge.
  const anglers = createAnglers();
  const gatherings = createGatherings();
  const festival = createFestivalGreen();
  // Children at play run about the green.
  const play = createPlay();
  // Dogs and cats, placed from where their owners are drawn.
  const petsAt = createPets(), drawnAt = new Map();
  let stepAt = 0;
  // The current tick, so visitors from outside can walk smoothly between village minutes.
  let tick = null;
  // Ducks on the river, and footprints left in lying snow.
  const ducksAt = createDucks(), tracks = createTracks();
  const salmon = riverCard(canvas);
  let lastDuckAt = 0;
  // How far round the mill wheel has turned, and how fast it is going: fast with the sluice open.
  const millSpin = { angle: 0, rate: 0.0007, at: 0 };
  // How far the wind has carried the rain or snow sideways, kept as a running sum so a shift of wind bends its path without a jump.
  let blown = 0, blownAt = 0;
  const veil = document.createElement('canvas');
  const view = { x: 80, y: 60, scale: 6 };
  // The sheet is repainted when the day changes, when snow settles or goes, and as the sun moves.
  function seasonal() {
    if (!map || !look) return;
    const bench = world?.landmarks?.some(f => f.key === 'bench');
    if (look.greenBench !== bench) { look.greenBench = bench; stale = true; }
    wx = skyOver(clock, map.seed);
    wind = windAt(clock, map.seed);
    const snow = Math.round(wx.lying * 4) / 4;
    const wet = snow > 0.3 || wx.temp < 0 ? 0 : wetness(clock, map.seed);
    const roadWet = wet < 0.03 ? 0 : wet;
    if (roadWet !== look.wet) { look.wet = roadWet; stale = true; }
    // Thatch on a building in progress spreads as the work is done.
    const raised = new Map(), raisedKey = map.places.filter(p => p.stage === 1).map(p => { const f = Math.round(raisedOf(world, p.id) * 12) / 12; raised.set(p.id, f); return p.id + f; }).join();
    if (raisedKey !== look.raisedKey) { look.raisedKey = raisedKey; look.raised = raised; stale = true; }
    // The orchard is redrawn as its apples swell, colour and are picked.
    const fruit = orchardFruit(world, clock), fruitKey = fruit ? [fruit.each, Math.round(fruit.red * 6), Math.round(fruit.size * 10)].join(':') : '';
    if (fruitKey !== look.fruitKey) { look.fruitKey = fruitKey; look.fruit = fruit; stale = true; }
    // Roofs weather and are mended; the grass wears where people walk; the pea rows grow and are picked.
    const worn = new Map(), wornKey = Object.entries(world?.condition || {}).map(([id, condition]) => {
      const roof = roofWear(condition, world.mended?.[id], clock); worn.set(id, roof); return id + roof.key;
    }).join();
    if (wornKey !== look.wornKey) { look.wornKey = wornKey; look.worn = worn; stale = true; }
    const treadKey = JSON.stringify([world?.wear,world?.salt?.wear,world?.salt?.walkRules]);
    if (treadKey !== look.treadKey) { look.treadKey = treadKey; look.treads = treadLines(map, world?.wear,world?.salt); stale = true; }
    const peas = peaRows(world, clock), peaKey = JSON.stringify(peas);
    if (peaKey !== look.peaKey) { look.peaKey = peaKey; look.peas = peas; stale = true; }
    // Stooks stand in the fields from the reaping until they are carted in.
    const stooks = stooksOf(map, clock);
    if (stooks.length !== (look.stooks?.length ?? 0)) { look.stooks = stooks; stale = true; }
    // Shadows move with the sun, a few minutes at a time, and soften as cloud comes over.
    const sunKey = Math.floor(clock / 5) + ':' + Math.round(wx.cloud * 6);
    if (sunKey !== look.sunKey) { look.sunKey = sunKey; look.sun = sunOver(clock, wx.cloud); stale = true; }
    const key = Math.floor(clock / 1440) + ':' + snow;
    if (key === look.key) return;
    look.key = key; look.year = yearLook(clock); look.snow = snow; stale = true;
  }
  const pointers = new Map();
  let drag = null, engaged = false;
  // What the sheet is keeping in view for a watcher: a resident, a spot, or the whole village.
  let watching = null;

  const least = () => Math.max(w / (map?.w || 160), h / (map?.h || 120));
  function clampView() {
    view.scale = Math.min(34, Math.max(least(), view.scale));
    if (!map) return;
    const hx = w / 2 / view.scale, hy = h / 2 / view.scale;
    view.x = Math.min(map.w - hx, Math.max(hx, view.x));
    view.y = Math.min(map.h - hy, Math.max(hy, view.y));
  }
  // Frames everything people have built, with a margin of open country.
  let whole = 0;
  function framed() {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of map.places) {
      const r = p.kind === 'wood' ? p.r * 0.7 : p.w ? Math.max(p.w, p.d) / 2 : 2;
      x0 = Math.min(x0, p.x - r); y0 = Math.min(y0, p.y - r); x1 = Math.max(x1, p.x + r); y1 = Math.max(y1, p.y + r);
    }
    return [(x0 + x1) / 2, (y0 + y1) / 2, Math.min(w / (x1 - x0 + 14), h / (y1 - y0 + 12))];
  }
  function fit() {
    if (!map || !w) return;
    [view.x, view.y, view.scale] = framed();
    clampView();
    whole = view.scale;
  }
  // Eases the sheet towards what is being watched. Once a resident is in the middle the sheet rests,
  // and it moves again only when they come near its edge, so a walk is followed in a few unhurried pans.
  function follow(time) {
    if (!map || !w) return;
    let gx, gy, gs;
    if (watching.whole) [gx, gy, gs] = framed();
    else {
      const p = watching.id ? motion.at(watching.id, time) : watching;
      if (!p) return;
      gx = p.x; gy = p.y; gs = Math.min(34, Math.max(least(), watching.scale ?? (whole || view.scale) * (watching.id ? 2 : 2.2)));
      const [sx, sy] = toScreen(gx, gy);
      if (watching.settled && Math.abs(sx - w / 2) < w * 0.22 && Math.abs(sy - h / 2) < h * 0.22) return;
    }
    const dt = Math.min(0.1, Math.max(0.016, (time - (watching.at ?? time)) / 1000)), k = reduced.matches ? 1 : 1 - Math.exp(-dt * 2.6);
    const was = [view.x, view.y, view.scale];
    watching.at = time;
    view.x += (gx - view.x) * k; view.y += (gy - view.y) * k; view.scale *= Math.pow(gs / view.scale, k);
    clampView();
    // The edge of the parish can keep the subject off centre. Then this is as far as the sheet goes.
    const still = Math.abs(view.x - was[0]) < 0.004 && Math.abs(view.y - was[1]) < 0.004 && Math.abs(view.scale / was[2] - 1) < 0.0006;
    watching.settled = still;
    if (!still) { moved = true; stale = true; }
  }
  // The reader has taken the sheet in hand, so a watch lets go of it.
  function steered() { if (watching) { watching = null; cards?.steered?.(); } }
  const toScreen = (x, y) => [(x - view.x) * view.scale + w / 2, (y - view.y) * view.scale + h / 2];
  const toWorld = (sx, sy) => [(sx - w / 2) / view.scale + view.x, (sy - h / 2) / view.scale + view.y];

  // The crown and the long swing branch fit within three map units of the ash.
  // Only nearby figures need a separate layer. Keep names and selection marks
  // on the main canvas so a resident can still be followed under the tree.
  function drawByAsh(ashAt, x, y, size, draw) {
    const reach = 3 * view.scale;
    if (!ashAt || Math.hypot(x - ashAt[0], y - ashAt[1]) > reach + 2 * size) return draw(c);
    const half = Math.ceil(2 * size * dpr), tile = underAsh.canvas;
    const left = Math.floor(x * dpr) - half, top = Math.floor((y - size / 2) * dpr) - half;
    if (tile.width !== 2 * half) tile.width = tile.height = 2 * half;
    underAsh.resetTransform();
    underAsh.clearRect(0, 0, tile.width, tile.height);
    underAsh.setTransform(dpr, 0, 0, dpr, -left, -top);
    draw(underAsh);
    // Use the already painted tree as a mask. Gaps between bare branches
    // stay open and we keep the weather and lighting on the original tree.
    underAsh.save();
    underAsh.beginPath();
    underAsh.rect(ashAt[0] - reach, ashAt[1] - reach, 2 * reach, 2 * reach);
    underAsh.clip();
    underAsh.globalCompositeOperation = 'destination-out';
    underAsh.drawImage(canopy, 0, 0, w, h);
    underAsh.restore();
    c.save();
    c.resetTransform();
    c.drawImage(tile, left, top);
    c.restore();
  }

  const face = '"IM Fell English", Georgia, serif';
  function label(text, x, y, size, italic = true, angle = 0) {
    c.save(); c.translate(x, y); c.rotate(angle);
    c.font = (italic ? 'italic ' : '') + size + 'px ' + face;
    c.lineWidth = 3.6; c.strokeStyle = '#efe6cde6'; c.lineJoin = 'round'; c.strokeText(text, 0, 0);
    c.fillStyle = '#37331f'; c.fillText(text, 0, 0);
    c.restore();
  }

  // A point a given fraction of the way down the river.
  function alongRiver(f) {
    const pts = map.terrain.river, at = Math.max(0, Math.min(0.9999, f)) * (pts.length - 1), i = Math.floor(at), k = at - i;
    return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k];
  }

  // Everything that moves or changes with the hour, drawn over the paper and under the residents.
  function ambient(time, sky, lit) {
    const k = view.scale;
    const want = wx ? wx.cloud : 0.3;
    cover = cover === null || !time ? want : cover + (want - cover) * (1 - Math.exp(-Math.min(0.25, Math.max(0, (time - coverAt) / 1000)) * 0.3));
    coverAt = time;
    // The current: long broken lines that travel downstream, each at its own pace.
    const rw = map.terrain.riverWidth, calm = 0.5 + 0.5 * sky.bright;
    c.lineCap = 'round';
    look.flow ??= [-0.3, -0.12, 0.07, 0.25, 0.36].map(f => beside(map.terrain.river, f * rw));
    look.flow.forEach((pts, i) => {
      c.beginPath();
      pts.forEach(([wx, wy], n) => {
        const [x, y] = toScreen(wx, wy);
        if (!n) c.moveTo(x, y);
        else { const [px, py] = toScreen(pts[n - 1][0], pts[n - 1][1]); c.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2); }
      });
      c.setLineDash([k * (1.1 + i * 0.35), k * (1.9 + (i % 2)), k * 0.45, k * (2.6 - i * 0.2)]);
      c.lineDashOffset = -time * 0.0011 * k * (0.75 + i * 0.13);
      c.strokeStyle = 'rgba(240,249,243,' + ((i % 2 ? 0.5 : 0.36) * calm).toFixed(3) + ')';
      c.lineWidth = Math.max(0.9, k * (i === 2 ? 0.085 : 0.06));
      c.stroke();
    });
    c.setLineDash([]);
    // Sun on the water, when there is sun.
    if (sky.bright > 0.3 && cover < 0.7) {
      for (let i = 0; i < 9; i++) {
        const blink = Math.sin(time * 0.0013 + i * 2.4);
        if (blink < 0.55) continue;
        const [wx, wy] = alongRiver((i * 0.113 + Math.floor(time / 4200 + i) * 0.37) % 1);
        const [x, y] = toScreen(wx + Math.sin(i * 5.1) * rw * 0.3, wy), r = k * 0.2 * (blink - 0.45) * 2;
        c.strokeStyle = 'rgba(255,255,246,' + ((blink - 0.5) * 1.6).toFixed(3) + ')'; c.lineWidth = 1;
        c.beginPath(); c.moveTo(x - r, y); c.lineTo(x + r, y); c.moveTo(x, y - r); c.lineTo(x, y + r); c.stroke();
      }
    }
    // Each drop of rain leaves a ring on the river, too small to see until the reader leans in.
    const ringed = wx?.rain ? smooth(3, 6, k) : 0;
    if (ringed > 0.02) {
      c.lineWidth = Math.max(0.8, k * 0.035);
      for (const [rx, ry, age] of rainRings(map, time, wx.rain)) {
        const [x, y] = toScreen(rx, ry), r = (0.05 + age * 0.32) * k;
        if (x < -r || y < -r || x > w + r || y > h + r) continue;
        c.strokeStyle = 'rgba(238,247,245,' + ((1 - age) * 0.6 * ringed * calm).toFixed(3) + ')';
        c.beginPath(); c.ellipse(x, y, r, r * 0.8, 0, 0, TAU); c.stroke();
      }
    }
    // A bridge stands over the water. Its deck is laid back, from the sheet, on top of the current, the
    // glints and the fish that pass beneath it.
    c.save(); c.beginPath();
    for (const { A, ux, uy, from, to } of look.bridges) {
      const half = 0.64 + 1.4 / k;
      for (const [along, side, first] of [[from - 0.06, -1, true], [to + 0.06, -1], [to + 0.06, 1], [from - 0.06, 1]]) {
        const [x, y] = toScreen(A[0] + ux * along - uy * half * side, A[1] + uy * along + ux * half * side);
        if (first) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.closePath();
    }
    c.clip(); c.drawImage(paper, 0, 0, w, h); c.restore();
    hoarFrost();
    cornWind(time, sky);
    cloudShadows(time, sky);
    // Mist lies along the river as the light comes up, and the sun burns it off through the morning.
    const mist = wx?.rain || wx?.snow ? 0 : smooth(0, 0.05, sky.p) * (1 - smooth(0.1, 0.2, sky.p));
    if (mist > 0.02) {
      for (let i = 0; i < 16; i++) {
        const [mx, my] = alongRiver((i + 0.5) / 16 + Math.sin(time * 0.00003 + i) * 0.012);
        const [x, y] = toScreen(mx + Math.sin(i * 3.7) * rw * 0.5, my), r = k * rw * (1.3 + hash2(map.seed, i, 31) * 1.2);
        if (x < -r || y < -r || x > w + r || y > h + r) continue;
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(246,247,240,' + (0.4 * mist).toFixed(3) + ')'); g.addColorStop(1, 'rgba(246,247,240,0)');
        c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }
    // White water below the mill wheel.
    for (const p of map.places) {
      if (p.kind !== 'mill' || p.stage !== 2) continue;
      const side = (p.at[0] - p.x) * -Math.sin(p.a) + (p.at[1] - p.y) * Math.cos(p.a) > 0 ? 1 : -1;
      // The wheel idles round once in about nine seconds, and runs three times as fast while someone is
      // grinding. Seen from above, each paddle comes up over the top, runs across the wheel and goes
      // down the far side, so they bunch together at its ends.
      const work = millWork(map, actors), milling = Boolean(work?.milling);
      const spun = Math.min(250, Math.max(0, time - (millSpin.at || time)));
      millSpin.rate += ((milling ? 0.0021 : 0.0007) - millSpin.rate) * Math.min(1, spun / 1500);
      millSpin.angle = (millSpin.angle + spun * millSpin.rate) % TAU; millSpin.at = time;
      const ca = Math.cos(p.a), sa = Math.sin(p.a), turn = time ? millSpin.angle : 0, foam = Math.min(1, (millSpin.rate - 0.0007) / 0.0014);
      const at = (lx, ly) => toScreen(p.x + lx * ca - ly * sa, p.y + lx * sa + ly * ca);
      c.lineWidth = Math.max(1, k * 0.07);
      for (let i = 0; i < 10; i++) {
        const th = turn + i * TAU / 10, lift = Math.sin(th);
        if (lift <= 0) continue;
        const lx = 0.68 * Math.cos(th), [x0, y0] = at(lx, -side * (p.d / 2 + 0.06)), [x1, y1] = at(lx, -side * (p.d / 2 + 0.64));
        c.strokeStyle = 'rgba(66,52,36,' + (0.3 + 0.55 * lift).toFixed(3) + ')';
        c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
      }
      const fx = p.x + Math.sin(p.a) * side * (p.d / 2 + 0.75), fy = p.y - Math.cos(p.a) * side * (p.d / 2 + 0.75);
      // More white water, and quicker, with the sluice open.
      const spill = 4 + Math.round(foam * 3);
      for (let i = 0; i < spill; i++) {
        const f = (time * (0.0005 + foam * 0.0004) + i / spill) % 1, [x, y] = toScreen(fx + Math.sin(i * 2.1) * (0.25 + foam * 0.2), fy + 0.5 + f * (2.2 + foam * 1.2));
        c.strokeStyle = 'rgba(250,253,248,' + ((1 - f) * (0.75 + foam * 0.2) * calm).toFixed(3) + ')'; c.lineWidth = Math.max(1, k * 0.09);
        c.beginPath(); c.arc(x, y, k * (0.22 + f * 0.4), Math.PI * 0.15, Math.PI * 0.85); c.stroke();
      }
    }
    // Smoke from every hearth with someone at it.
    for (const p of lit) {
      const cx = p.x + Math.cos(p.a) * p.w * 0.32, cy = p.y + Math.sin(p.a) * p.w * 0.32;
      // Smoke stands nearly straight up in still air and lies along the wind when it blows.
      const lean = 0.9 + 2.6 * wind.strength, lift = 1.9 * (1 - 0.65 * wind.strength);
      for (let i = 0; i < 5; i++) {
        const f = (time * 0.00016 + i / 5 + (tag(p.id) % 10) / 10) % 1;
        const [x, y] = toScreen(cx + f * lean * wind.toward[0] + Math.sin(f * 6 + i) * 0.25, cy + f * lean * wind.toward[1] - f * lift);
        c.fillStyle = 'rgba(246,240,224,' + ((1 - f) * 0.5).toFixed(3) + ')';
        c.beginPath(); c.arc(x, y, (0.22 + f * 0.75) * k, 0, TAU); c.fill();
      }
    }
  }

  // Hoar frost whitens everything but the river, with a glitter of crystals over it.
  function hoarFrost() {
    const f = frostOver(clock, map.seed);
    if (f < 0.02) return;
    if (!rime) {
      const tile = document.createElement('canvas'); tile.width = tile.height = 96;
      const t = tile.getContext('2d');
      for (let i = 0; i < 260; i++) {
        const x = hash2(5, i, 1) * 96, y = hash2(5, i, 2) * 96, r = 0.4 + hash2(5, i, 3) * 0.9;
        t.fillStyle = 'rgba(255,255,255,' + (0.35 + hash2(5, i, 4) * 0.55).toFixed(2) + ')';
        t.beginPath(); t.arc(x, y, r, 0, TAU); t.fill();
      }
      rime = c.createPattern(tile, 'repeat');
    }
    const half = map.terrain.riverWidth / 2, left = beside(map.terrain.river, -half), right = beside(map.terrain.river, half).reverse();
    c.save(); c.beginPath(); c.rect(0, 0, w, h);
    [...left, ...right].forEach(([x, y], i) => { const [sx, sy] = toScreen(x, y); if (i) c.lineTo(sx, sy); else c.moveTo(sx, sy); });
    c.closePath(); c.clip('evenodd');
    c.fillStyle = 'rgba(228,237,244,' + (0.42 * f).toFixed(3) + ')'; c.fillRect(0, 0, w, h);
    c.globalAlpha = 0.8 * f; c.fillStyle = rime; c.fillRect(0, 0, w, h);
    c.restore();
  }

  // Wind running over standing barley. The ears bow before each gust and show their paler side, so
  // light bands roll across the corn the way the wind blows: faint and slow in a breeze, broad and
  // quick in a gale. The corn stands from late spring until the harvest.
  function cornWind(time, sky) {
    if (!time || !wind || look.snow > 0.3) return;
    const day = (sunDay(clock) - 1) % 365 + 1, standing = smooth(120, 160, day) * (1 - smooth(226, 238, day));
    const strength = standing * smooth(0.12, 0.5, wind.strength) * (0.35 + 0.65 * sky.bright);
    if (strength < 0.02) return;
    const k = view.scale, [tx, ty] = wind.toward, nx = -ty, ny = tx, gap = 3.4, run = time * 0.001 * (1.2 + 3.2 * wind.strength);
    for (const f of map.places) {
      if (f.kind !== 'field' || f.stage !== 2) continue;
      const [sx, sy] = toScreen(f.x, f.y), reach = Math.hypot(f.w, f.d) / 2 + gap;
      if (sx < -reach * k || sy < -reach * k || sx > w + reach * k || sy > h + reach * k) continue;
      c.save(); c.translate(sx, sy); c.rotate(f.a); c.beginPath();
      if (c.roundRect) c.roundRect(-f.w / 2 * k, -f.d / 2 * k, f.w * k, f.d * k, 1.1 * k); else c.rect(-f.w / 2 * k, -f.d / 2 * k, f.w * k, f.d * k);
      c.rotate(-f.a); c.clip();
      c.lineCap = 'butt';
      // Each band sits at its own distance along the wind and drifts on with it.
      for (let u = -reach - (run % gap); u < reach; u += gap) {
        const gust = 0.55 + 0.45 * Math.sin((u + run) * 0.9 + tag(f.id) * 0.01 + time * 0.0004);
        const [ax, ay] = [(tx * u - nx * reach) * k, (ty * u - ny * reach) * k], [bx, by] = [(tx * u + nx * reach) * k, (ty * u + ny * reach) * k];
        for (const [wide, alpha] of [[1, 0.1], [0.6, 0.12], [0.3, 0.12]]) {
          c.strokeStyle = 'rgba(255,247,214,' + (alpha * gust * strength).toFixed(3) + ')'; c.lineWidth = gap * wide * 0.5 * k;
          c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke();
        }
      }
      c.restore();
    }
  }

  // The shadows of the clouds, drifting over the parish with the wind. They are drawn small on a sheet of
  // their own and laid over the plan in one piece, so their edges come out soft and two clouds that
  // overlap are no darker than one. Each is filled at four sizes to give its edge a gradual falling-off.
  function cloudShadows(time, sky) {
    const drift = cloudDrift(time, wind), firm = sky.bright * cloudShade(cover);
    if (firm < 0.02) return;
    const k = view.scale, cell = Math.min(10, Math.max(2, k * 0.5));
    const vw = Math.ceil(w / cell) + 1, vh = Math.ceil(h / cell) + 1;
    if (veil.width !== vw || veil.height !== vh) { veil.width = vw; veil.height = vh; }
    const v = veil.getContext('2d'), [x0, y0] = toWorld(0, 0), [x1, y1] = toWorld(w, h);
    v.setTransform(1, 0, 0, 1, 0, 0); v.clearRect(0, 0, vw, vh);
    v.globalCompositeOperation = 'lighter'; v.fillStyle = 'rgba(104,110,118,.25)';
    const clouds = cloudsOver(look.clouds ??= cloudField(map.seed), cover, drift, x0, y0, x1, y1);
    for (const step of [0, 1, 2, 3]) {
      const edge = SHADE_EDGE[0] + (SHADE_EDGE[1] - SHADE_EDGE[0]) * step / 3;
      v.beginPath();
      for (const { lobes } of clouds) {
        for (const [lx, ly, r] of lobes) {
          const [x, y] = toScreen(lx, ly);
          v.moveTo((x + r * edge * k) / cell, y / cell); v.arc(x / cell, y / cell, r * edge * k / cell, 0, TAU);
        }
      }
      v.fill();
    }
    c.save(); c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.36 * firm; c.imageSmoothingEnabled = true;
    c.drawImage(veil, 0, 0, vw * cell, vh * cell);
    c.restore();
  }

  // Cloud takes the warmth out of the light, and rain or snow greys it further.
  function overcast(sky) {
    const k = wx ? Math.max(wx.cloud * 0.5, wx.rain * 0.85, wx.snow * 0.6) * (0.35 + 0.65 * sky.bright) : 0;
    if (k < 0.02) return;
    c.save();
    c.globalCompositeOperation = 'multiply';
    c.fillStyle = blend('#ffffff', '#b4bcc4', k); c.fillRect(0, 0, w, h);
    c.restore();
  }

  // Rain slants across the sheet with the wind. Snow drifts down, sways and is carried along by it.
  function falling(time) {
    if (!wx || !(wx.rain || wx.snow)) return;
    const spanX = w + 80, spanY = h + 60, wrap = v => ((v % spanX) + spanX) % spanX;
    const slant = wind.toward[0] * (0.05 + 0.55 * wind.strength);
    blown += slant * Math.min(250, Math.max(0, time - blownAt)); blownAt = time;
    if (wx.rain) {
      const n = Math.round(w * h / 4200 * (0.3 + wx.rain)), len = 9 + wx.rain * 10;
      c.strokeStyle = 'rgba(58,80,102,' + (0.3 + wx.rain * 0.22).toFixed(2) + ')'; c.lineWidth = 1.1; c.lineCap = 'round';
      c.beginPath();
      for (let i = 0; i < n; i++) {
        const speed = 0.5 + hash2(7, i, 1) * 0.35;
        const y = (hash2(7, i, 2) * spanY + time * speed) % spanY - 30, x = wrap(hash2(7, i, 3) * spanX + blown * speed) - 40;
        c.moveTo(x, y); c.lineTo(x + len * slant, y + len);
      }
      c.stroke();
      return;
    }
    const n = Math.round(w * h / 3600 * (0.3 + wx.snow));
    c.fillStyle = 'rgba(255,255,255,.96)'; c.strokeStyle = 'rgba(96,108,130,.42)'; c.lineWidth = 0.8;
    for (let i = 0; i < n; i++) {
      const speed = 0.026 + hash2(9, i, 1) * 0.03, sway = Math.sin(time * 0.0011 + i) * 9;
      const y = (hash2(9, i, 2) * spanY + time * speed) % spanY - 30, x = wrap(hash2(9, i, 3) * spanX + blown * speed * 3) - 40 + sway;
      c.beginPath(); c.arc(x, y, 1.1 + hash2(9, i, 4) * 1.5, 0, TAU); c.fill(); c.stroke();
    }
  }

  // A pair of coiled straw hives on the stand built by the orchard keeper.
  function drawHives(stand) {
    if (!stand || !world?.crafts?.hives) return;
    const [x, y] = toScreen(stand.x, stand.y);
    c.save();
    c.translate(x, y); c.rotate(stand.a); c.scale(view.scale, view.scale);
    c.fillStyle = '#68442c';
    c.fillRect(-stand.w / 2, -stand.d / 2, stand.w, stand.d);
    for (const u of [-0.34, 0.34]) {
      for (let i = 0; i < 4; i++) {
        c.beginPath(); c.arc(u, -0.018 * i, 0.27 - i * 0.058, 0, TAU);
        c.fillStyle = i % 2 ? '#e1b558' : '#f1ca73'; c.fill();
        c.lineWidth = 0.025; c.strokeStyle = '#926629'; c.stroke();
      }
      c.fillStyle = '#47311e'; c.fillRect(u - 0.06, 0.17, 0.12, 0.07);
    }
    c.restore();
  }

  // Night falls as a wash over the whole sheet. Lit windows are added back on top of it.
  function nightfall(sky, lit) {
    if (sky.dark <= 0.01 && sky.dusk <= 0.01) return;
    c.save();
    c.globalCompositeOperation = 'multiply';
    const d = Math.pow(sky.dark, 1.15) * 0.9, mix = (a, b) => Math.round(a + (b - a) * d);
    c.fillStyle = 'rgb(' + mix(255, 84) + ',' + mix(255, 104) + ',' + mix(255, 164) + ')';
    c.fillRect(0, 0, w, h);
    if (sky.dusk > 0.01) { c.fillStyle = 'rgba(255,170,104,' + (sky.dusk * 0.32).toFixed(3) + ')'; c.fillRect(0, 0, w, h); }
    c.globalCompositeOperation = 'lighter';
    if (sky.dark > 0.25) {
      const candle = world?.crafts?.candle?.until > clock && map.places.find(p => p.id === 'hall');
      const windows = candle && !lit.includes(candle) ? [...lit, candle] : lit;
      for (const p of windows) {
        const [x, y] = toScreen(p.x, p.y), r = (p === candle ? 4.5 : 3.4) * view.scale, a = Math.min(1, (sky.dark - 0.25) * 1.6);
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(255,196,104,' + (0.62 * a).toFixed(3) + ')'); g.addColorStop(0.35, 'rgba(255,170,80,' + (0.2 * a).toFixed(3) + ')'); g.addColorStop(1, 'rgba(255,160,70,0)');
        c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
        c.fillStyle = 'rgba(255,232,170,' + (0.9 * a).toFixed(3) + ')';
        const [wx, wy] = toScreen(...windowAt(p));
        c.beginPath(); c.arc(wx, wy, Math.max(1.4, view.scale * 0.16), 0, TAU); c.fill();
      }
    }
    c.restore();
  }

  // The flock crosses the parish itself, so it keeps its line over the ground as the sheet is moved
  // or zoomed. Seen closer, the birds are drawn a little larger and further apart.
  function birds(time, sky) {
    const cycle = Math.floor(time / 47000), f = (time % 47000) / 47000;
    if (sky.bright < 0.5 || f > 0.42) return;
    const dir = cycle % 2 ? -1 : 1, across = (f / 0.42) * (map.w + 24) - 12;
    const [x0, y0] = toScreen(dir > 0 ? across : map.w - across, map.h * (0.16 + 0.5 * hash2(map.seed, cycle, 5)));
    const k = Math.min(2.2, Math.max(1, Math.sqrt(view.scale / (whole || view.scale))));
    if (x0 < -80 * k || x0 > w + 80 * k || y0 < -40 * k || y0 > h + 40 * k) return;
    c.strokeStyle = 'rgba(52,47,32,.62)'; c.lineWidth = 1.3 * Math.sqrt(k); c.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const x = x0 - dir * Math.abs(i - 2) * 13 * k, y = y0 + ((i - 2) * 8 + Math.sin(time * 0.002 + i) * 2) * k, flap = (2.2 + Math.sin(time * 0.012 + i * 1.3) * 2.4) * k;
      c.beginPath(); c.moveTo(x - 4.5 * k, y - flap); c.quadraticCurveTo(x - 1.5 * k, y - flap * 0.2, x, y + k); c.quadraticCurveTo(x + 1.5 * k, y - flap * 0.2, x + 4.5 * k, y - flap); c.stroke();
    }
  }

  // A compass rose in the corner of the plate.
  function rose() {
    const x = w - 54, y = h - 58, R = 25;
    c.save(); c.translate(x, y);
    c.strokeStyle = '#4d4631'; c.fillStyle = '#efe6cdcc'; c.lineWidth = 1;
    c.beginPath(); c.arc(0, 0, R * 0.62, 0, TAU); c.fill(); c.stroke();
    c.beginPath(); c.arc(0, 0, R * 0.74, 0, TAU); c.setLineDash([1.5, 2.5]); c.stroke(); c.setLineDash([]);
    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8, long = i % 2 === 0, len = long ? R : R * 0.55, wd = long ? R * 0.17 : R * 0.12;
      c.save(); c.rotate(a);
      c.beginPath(); c.moveTo(0, -len); c.lineTo(wd, 0); c.lineTo(0, 0); c.closePath(); c.fillStyle = '#4d4631'; c.fill();
      c.beginPath(); c.moveTo(0, -len); c.lineTo(-wd, 0); c.lineTo(0, 0); c.closePath(); c.fillStyle = '#f3ead0'; c.fill(); c.stroke();
      c.restore();
    }
    c.font = '13px "IM Fell English SC", Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 3; c.strokeStyle = '#efe6cde6'; c.strokeText('N', 0, -R - 9); c.fillStyle = '#37331f'; c.fillText('N', 0, -R - 9);
    c.restore();
  }

  // The village's name and size, as a surveyor would head the sheet.
  function title() {
    // The heading belongs to the whole sheet, so it fades once the reader leans in.
    const near = whole ? view.scale / whole : 1, show = Math.max(0, Math.min(1, (1.5 - near) / 0.3));
    if (w < 820 || !show) return;
    c.save(); c.globalAlpha = show; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    const write = (text, y, size, space, halo) => {
      if ('letterSpacing' in c) c.letterSpacing = space + 'px';
      c.font = size + 'px "IM Fell English SC", Georgia, serif';
      c.lineWidth = halo; c.strokeStyle = '#efe6cdd9'; c.strokeText(text, w / 2, y);
      c.fillStyle = '#2b271d'; c.fillText(text, w / 2, y);
    };
    write('Dalecrest', 40, 36, 5, 6);
    write('Pop. ' + actors.length, 68, 16, 2, 4);
    c.restore();
  }

  let lastPaint = 0, lastPetAt = 0;
  function paint(time) {
    frame = 0;
    if (!map || !w || canvas.offsetParent === null) {
      if (card) { card.hidden = true; shown = null; }
      if (mootButton) mootButton.hidden = true;
      return;
    }
    // The scene moves gently, so about twenty frames a second is plenty, except while the sheet itself is gliding.
    if (!stale && time - lastPaint < 46 && !reduced.matches && (!watching || watching.settled)) { schedule(); return; }
    lastPaint = time;
    if (watching) follow(time);
    const sky = light(clock);
    if (stale) {
      stale = false;
      const p = paper.getContext('2d');
      p.setTransform(1, 0, 0, 1, 0, 0);
      p.fillStyle = ground; p.fillRect(0, 0, paper.width, paper.height);
      const k = dpr * view.scale;
      const t = canopy.getContext('2d');
      p.setTransform(k, 0, 0, k, dpr * (w / 2 - view.x * view.scale), dpr * (h / 2 - view.y * view.scale));
      paintPaper(p, map, look, view.scale, { canopy: t, sodden, bright: sky.bright });
    }
    const lit = hearths(map, actors, cold), still = reduced.matches ? 0 : time;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.drawImage(paper, 0, 0, w, h);
    const storehouse = storehouseOf(map);
    if (storehouse) drawStorehouseStock(c, storehouse, world, toScreen, view.scale);
    for (const { site, plants } of look.parish.wild) drawWildPatch(c, plants, world ? wildAvailable(world, site) : 0, toScreen, view.scale);
    for (const pile of look.parish.piles) drawWoodpile(c, pile, world, look.snow, toScreen, view.scale);
    if (look.parish.bench) drawCobblerBench(c, look.parish.bench, toScreen, view.scale);
    drawHives(look.parish.hiveStand);
    drawRicks(c, ricksOf(map, world), toScreen, view.scale, look.sun, look.snow);
    for (const animal of visibleSheep(look.parish, world)) drawAnimal(c, animal, still, toScreen, view.scale, look.sun);
    for (const animal of cattle) drawAnimal(c, animal, still, toScreen, view.scale, look.sun);
    // Loaves out on a board by the oven while a bake is on.
    const bake = ovenLoaves(map, actors);
    if (bake?.count) {
      const [bx, by] = toScreen(bake.x, bake.y), k = view.scale;
      c.save(); c.translate(bx, by); c.rotate(bake.a);
      c.fillStyle = '#9a7a52'; c.strokeStyle = '#524d3b'; c.lineWidth = Math.max(0.6, k * 0.03);
      c.fillRect(-0.25 * k, -0.09 * k, 0.5 * k, 0.18 * k); c.strokeRect(-0.25 * k, -0.09 * k, 0.5 * k, 0.18 * k);
      for (let i = 0; i < bake.count; i++) {
        c.beginPath(); c.ellipse((-0.18 + i * 0.09) * k, 0, 0.04 * k, 0.055 * k, 0, 0, TAU); c.fillStyle = '#c98f55'; c.fill(); c.stroke();
        c.beginPath(); c.ellipse((-0.19 + i * 0.09) * k, -0.015 * k, 0.016 * k, 0.022 * k, 0, 0, TAU); c.fillStyle = '#e2b97e'; c.fill();
      }
      c.restore();
    }
    // Footprints in lying snow, fading as they fill in.
    if (look.snow >= 0.25) {
      const k = view.scale, pw = Math.max(0.8, k * 0.06), pl = Math.max(1.3, k * 0.11);
      for (const q of tracks.prints(clock)) {
        const [x, y] = toScreen(q.x, q.y);
        if (x < -4 || y < -4 || x > w + 4 || y > h + 4) continue;
        c.fillStyle = 'rgba(112,124,140,' + (0.42 * q.fresh * look.snow).toFixed(3) + ')';
        c.beginPath(); c.ellipse(x, y, pl, pw, q.a, 0, TAU); c.fill();
      }
    }
    // Washing out on the line, blowing out downwind and flapping as the wind gusts.
    for (const line of washingOf(map, world, clock, map.seed, wx)) {
      const k = view.scale, [ax, ay] = toScreen(...line.a), [bx, by] = toScreen(...line.b);
      const blow = wind ? 0.12 + 0.55 * Math.min(1, wind.strength * 1.6) : 0.12, [tx, ty] = wind ? wind.toward : [0, 1];
      c.strokeStyle = '#5f4e39'; c.lineWidth = Math.max(0.8, k * 0.035);
      c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke();
      disc(c, ax, ay, Math.max(1.4, k * 0.07), '#7a6446', ink, 0.6); disc(c, bx, by, Math.max(1.4, k * 0.07), '#7a6446', ink, 0.6);
      for (const [i, cloth] of line.cloths.entries()) {
        const mx = ax + (bx - ax) * cloth.t, my = ay + (by - ay) * cloth.t, len = Math.hypot(bx - ax, by - ay) || 1;
        const ux = (bx - ax) / len, uy = (by - ay) / len, half = cloth.wide * k / 2;
        const flap = still ? 1 : 1 + 0.22 * Math.sin(still * 0.011 * (0.7 + (wind?.strength || 0)) + i * 1.9) * Math.min(1, blow * 2);
        // A cloth swings out across its line to the downwind side, and a wind along the line leans it
        // that way too. Its face always shows, even when the wind runs straight down the line.
        const nx = -uy, ny = ux, across = tx * nx + ty * ny, lean = (tx * ux + ty * uy) * blow * 0.3 * k;
        const out = (0.18 + blow * 0.5 * Math.max(0.4, Math.abs(across))) * flap * k * (across >= 0 ? 1 : -1);
        const wob = still ? 0 : Math.sin(still * 0.017 + i * 2.7) * 0.05 * k * blow;
        const dx = nx * out + ux * (lean + wob), dy = ny * out + uy * (lean + wob);
        c.fillStyle = cloth.color; c.strokeStyle = '#6b604c'; c.lineWidth = Math.max(0.6, k * 0.025);
        c.beginPath(); c.moveTo(mx - ux * half, my - uy * half); c.lineTo(mx + ux * half, my + uy * half);
        c.lineTo(mx + ux * half * 0.92 + dx, my + uy * half * 0.92 + dy); c.lineTo(mx - ux * half * 0.92 + dx, my - uy * half * 0.92 + dy);
        c.closePath(); c.fill(); c.stroke();
      }
    }
    // Sacks of meal by the mill door while the stones are grinding, and a little flour dust in the air.
    const mill = millWork(map, actors);
    if (mill?.sacks) {
      const k = view.scale, [mx, my] = toScreen(...mill.at), [dx, dy] = toScreen(...mill.door);
      for (let i = 0; i < mill.sacks; i++) {
        const along = (i % 3) * 0.4 - 0.4, up = i >= 3 ? -0.16 : 0;
        const sx = mx + (Math.cos(mill.a) * along) * k, sy = my + (Math.sin(mill.a) * along + up) * k;
        c.beginPath(); c.ellipse(sx, sy, 0.19 * k, 0.15 * k, mill.a, 0, TAU); c.fillStyle = '#e4d8b8'; c.fill();
        c.strokeStyle = '#6f6248'; c.lineWidth = Math.max(0.6, k * 0.03); c.stroke();
        c.beginPath(); c.arc(sx, sy - 0.1 * k, 0.04 * k, 0, TAU); c.fillStyle = '#a58b5f'; c.fill();
      }
      if (still) for (let i = 0; i < 4; i++) {
        const f = (still * 0.0004 + i / 4) % 1;
        c.fillStyle = 'rgba(250,246,232,' + ((1 - f) * 0.45).toFixed(3) + ')';
        c.beginPath(); c.arc(dx + Math.sin(i * 2.3 + f * 3) * 0.3 * k, dy - f * 0.7 * k, (0.08 + f * 0.18) * k, 0, TAU); c.fill();
      }
    }
    const walkers = actors.filter(a => !indoors(a)).map(a => motion.at(a.id, time)).filter(Boolean);
    // Families' ox-carts, on the road in or standing by the house, with the oxen.
    for (const cart of cartsOf(map, world, actors, id => drawnAt.get(id) ?? motion.at(id, time), still)) {
      for (const ox of cart.oxen) drawOx(c, ox, toScreen, view.scale, look.sun);
      drawCart(c, cart, toScreen, view.scale, look.sun);
    }
    for (const pet of petsAt(map, world?.pets, actors, id => drawnAt.get(id) ?? motion.at(id, time), still, sky.dark, reduced.matches ? 10 : Math.min(0.25, Math.max(0, (time - (lastPetAt || time)) / 1000)))) drawPet(c, pet, toScreen, view.scale, look.sun);
    lastPetAt = time;
    // The trees' crowns stand over the pets, the woodpiles and whatever else waits beneath them.
    c.drawImage(canopy, 0, 0, w, h);
    // Visitors from beyond the parish: a peddler with a pack pony, the reeve, a drover and the strays.
    const visiting = visitorsOf(map, world, reduced.matches ? clock : liveMinute(clock, tick, performance.now()), still);
    if (visiting.pitch) drawPitch(c, visiting.pitch, toScreen, view.scale, look.sun);
    for (const beast of visiting.animals) drawBeast(c, beast, toScreen, view.scale, look.sun);
    for (const [i, v] of visiting.walkers.entries()) {
      const [vx, vy] = toScreen(v.x, v.y), size = Math.max(11, Math.min(22, view.scale * 1.55));
      drawMapFigure(c, { x: vx, y: vy, size, actor: v.actor, activity: { kind: 'visit', working: false, job: null, carry: v.carry }, index: 40 + i,
        moving: v.moving, gone: v.gone, now: time, facing: Math.cos(v.heading) >= 0 ? 1 : -1, still: reduced.matches });
      if (view.scale > 9) { c.textAlign = 'center'; c.textBaseline = 'middle'; c.globalAlpha = 0.85; label(v.name, vx, vy + size * 0.45, 11, true); c.globalAlpha = 1; }
    }
    for (const animal of look.wild.game) drawGame(c, animal, still, toScreen, view.scale, look, walkers);
    drawFish(c, look.wild.fish, still, toScreen, view.scale, sky, wx);
    drawSalmon(c, salmonScene(map, world, actors, still, sky.dark > 0.55), toScreen, view.scale);
    // Ducks on the river by day. At night they roost on the bank, out of sight.
    if (sky.dark < 0.55) {
      const fishing = actors.filter(a => (a.action?.job === 'fish' || a.action?.pastime === 'angle') && a.action.phase === 'working').map(a => drawnAt.get(a.id)).filter(Boolean);
      const ducks = ducksAt(map, still, fishing, reduced.matches ? 0 : Math.min(0.25, Math.max(0, (time - (lastDuckAt || time)) / 1000)));
      lastDuckAt = time;
      for (const duck of ducks) drawDuck(c, duck, toScreen, view.scale, still);
    }
    ambient(still, sky, lit);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    // Buildings that stand close together, such as the oven and the storehouse, would write their names
    // over each other. A later name steps down a line until it is clear of those already written, and is
    // left off if it cannot find room, rather than written across another. Buildings are placed before
    // the fields, pastures and woods around them, whose names cover more ground. Several buildings of
    // one name that would be named close together, such as the granaries, are named once among them.
    const size = Math.max(13, Math.min(20, view.scale * 1.9));
    c.font = 'italic ' + size + 'px ' + face;
    const written = [];
    roomLabels = [];
    if (festival.decoration) {
      const line = festival.decoration, centre = line.point(0.5);
      const [x, y] = toScreen(centre.x, centre.y);
      written.push({ x, y: y - view.scale * 0.52, half: line.width * view.scale * 0.5, size: view.scale * 1.2 });
    }
    // The selected resident's name is drawn over the map afterwards. Its place is kept clear first.
    const picked = actors.find(a => a.id === selectedId), pickedAt = picked && motion.at(picked.id, time);
    if (pickedAt) {
      const home = indoors(picked) && insideAt(picked.action.target), figure = Math.max(11, Math.min(22, view.scale * 1.55));
      const [px, py] = home ? toScreen(home[0], home[1]) : toScreen(pickedAt.x, pickedAt.y);
      const name = picked.name.split(' ')[0] + (indoors(picked) ? ' · indoors' : '');
      written.push({ x: px, y: py - (home ? Math.max(6, view.scale * 0.34) + 9 : indoors(picked) ? 14 : figure + 9), half: name.length * 14 * 0.27, size: 14 });
    }
    // So are the chronicle notes pinned over the map afterwards, each standing up and to the left of its spot.
    for (const m of pinnedMark && !marks.some(k => k.key === pinnedMark.key) ? [...marks, pinnedMark] : marks) {
      const [mx, my] = toScreen(m.x, m.y);
      written.push({ x: mx - 15, y: my - 20, half: 8, size: 17 });
    }
    const AREAS = new Set(['field', 'pasture', 'orchard', 'garden', 'wood', 'green', 'fishing', 'wildPatch', 'willowStand']);
    const names = [];
    for (const p of map.places) {
      if (p.kind === 'cottage' || !p.name || (p.kind === 'well' && view.scale < 11)) continue;
      if ((p.kind === 'wildPatch' || p.kind === 'willowStand') && view.scale < 9 && !actors.some(actor => actor.action.target === p.id)) continue;
      const [cx, y] = toScreen(p.x, p.y);
      // The ash stands just north of the village well.
      const x = p.id === 'well' ? cx - view.scale * 0.83 - c.measureText(p.name).width / 2 - 3 : cx;
      const room = rooms.get(p.id);
      const depth = room ? Math.abs(p.w * Math.sin(p.a)) + Math.abs(p.d * Math.cos(p.a)) : p.d;
      const drop = p.kind === 'field' || p.id === 'well' ? 0 : p.kind === 'well' ? -1.3 * view.scale - 4
        : p.kind === 'green' ? p.ry * view.scale : ((depth || 2.4) / 2 + 0.9) * view.scale + 4;
      const text = room && pinnedMark?.building?.id !== p.id ? room.label
        : p.stage < 2 && p.kind !== 'field' ? p.name + ' (building)' : p.name;
      // Close on screen, so zooming in gives each its own name again.
      const near = names.find(n => n.text === text && Math.hypot(n.x - x, n.y - y - drop) < 110);
      if (near) { near.xs.push(x); near.ys.push(y + drop); continue; }
      names.push({ site: p, text, x, y: y + drop, xs: [x], ys: [y + drop], priority: rooms.has(p.id) ? 0 : AREAS.has(p.kind) ? 2 : 1 });
    }
    names.sort((a, b) => a.priority - b.priority);
    for (const name of names) {
      const x = name.xs.reduce((s, v) => s + v, 0) / name.xs.length, y = name.ys.reduce((s, v) => s + v, 0) / name.ys.length;
      const half = c.measureText(name.text).width / 2 + 2;
      const clash = at => written.some(b => Math.abs(b.x - x) < b.half + half && Math.abs(b.y - at) < (b.size + size) / 2);
      let at = y, steps = 0;
      while (clash(at) && steps < 3) { at += size * 1.05; steps++; }
      if (clash(at)) continue;
      written.push({ x, y: at, half, size });
      if (rooms.has(name.site.id)) roomLabels.push({ site: name.site, x, y: at, half, size });
      label(name.text, x, at, size);
    }
    // Road names come last and give way: one that would touch a name already written is left off. Each is
    // measured as it lies along its road.
    if (view.scale > 6.5) {
      c.font = 'italic 11.5px ' + face;
      for (const way of look.chains) {
        if (!way.name || way.pts.length < 5) continue;
        const i = way.pts.length >> 1, a = way.pts[i - 1], b = way.pts[i + 1];
        let angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
        if (angle > Math.PI / 2 || angle < -Math.PI / 2) angle += Math.PI;
        const [x, sy] = toScreen(way.pts[i][0], way.pts[i][1]), y = sy - 9;
        const long = c.measureText(way.name).width + 4, cos = Math.abs(Math.cos(angle)), sin = Math.abs(Math.sin(angle));
        const half = (long * cos + 11.5 * sin) / 2, tall = long * sin + 11.5 * cos;
        if (written.some(o => Math.abs(o.x - x) < o.half + half && Math.abs(o.y - y) < (o.size + tall) / 2)) continue;
        written.push({ x, y, half, size: tall });
        c.globalAlpha = 0.72; label(way.name, x, y, 11.5, true, angle); c.globalAlpha = 1;
      }
    }
    if (w > 560) rose();
    title();
    for (const site of gatherings.sites) if (!site.lit) drawLandmark(c, site, toScreen, view.scale, still, gatherings.rider);
    drawFestival(c, festival.decoration, toScreen, view.scale, festival.stall);
    overcast(sky);
    nightfall(sky, lit);
    for (const site of gatherings.sites) if (site.lit) drawLandmark(c, site, toScreen, view.scale, still);
    if (!reduced.matches && !(wx?.rain || wx?.snow)) birds(time, sky);
    notes(still);
    hits = [];
    const crowd = new Map(), markers = [];
    // The ring that marks a chosen resident who is indoors, round their window.
    const ringed = Math.max(6, view.scale * 0.34);
    const stepped = reduced.matches ? 10 : Math.min(0.25, Math.max(0, (time - stepAt) / 1000)); stepAt = time;
    const position = id => motion.at(id, time);
    anglers.begin(map, actors, position);
    play.begin(map, actors, id => id === gatherings.rider ? null : position(id), still);
    const s = Math.max(11, Math.min(22, view.scale * 1.55));
    for (const [index, actor] of actors.entries()) {
      const at = motion.at(actor.id, time);
      if (!at) continue;
      const base = atCobblerBench(play.place(actor.id, anglers.place(actor.id, at, stepped), stepped), actor, look.parish.bench);
      const p = festival.place(actor.id, gatherings.place(actor.id, base, stepped, still, position), stepped, still);
      drawnAt.set(actor.id, p);
      if (look.snow >= 0.25 && !indoors(actor)) tracks.step(actor.id, p, clock);
      const home = indoors(actor) && insideAt(actor.action.target);
      if (home) {
        const [hx, hy] = toScreen(home[0], home[1]);
        markers.push({ actor, index, x: hx, y: hy, p, home: true, rise: ringed + 4 });
        continue;
      }
      const key = Math.round(p.x * 2) + ',' + Math.round(p.y * 2);
      const count = crowd.get(key) || 0;
      crowd.set(key, count + 1);
      const a = count * 2.4, spread = count && !p.seated && !p.peer ? 11 * Math.sqrt(count) : 0;
      const [sx, sy] = toScreen(p.x, p.y);
      const offset = p.seated ? p.slot * Math.max(0, s * 0.69 - view.scale * 0.53) :
        p.peer ? (p.heading ? 1 : -1) * Math.max(0, s * 0.38 - view.scale * 0.19) : 0;
      markers.push({ actor, index, x: sx + offset + Math.cos(a) * spread, y: sy + Math.sin(a) * spread * 0.7, p });
    }
    // Nearer figures overlap those behind them. The selected resident is drawn last of all.
    markers.sort((a, b) => Number(a.actor.id === selectedId) - Number(b.actor.id === selectedId) || a.y - b.y);
    const alehouse = place(map, world?.alehouseTrial?.site);
    if (servingAle(alehouse, world)) drawAlehouseLantern(c, alehouse, toScreen, view.scale);
    // After dark everyone out of doors carries a lantern, and it lights the ground about them.
    const lamp = smooth(0.35, 0.6, sky.dark);
    if (lamp > 0.01) {
      c.save(); c.globalCompositeOperation = 'lighter';
      for (const { actor, x, y, home } of markers) {
        if (home || indoors(actor)) continue;
        const r = Math.max(16, view.scale * 2.4), ly = y - s * 0.3, g = c.createRadialGradient(x, ly, 0, x, ly, r);
        g.addColorStop(0, 'rgba(255,190,100,' + (0.34 * lamp).toFixed(3) + ')'); g.addColorStop(0.4, 'rgba(255,160,70,' + (0.11 * lamp).toFixed(3) + ')'); g.addColorStop(1, 'rgba(255,150,60,0)');
        c.fillStyle = g; c.fillRect(x - r, ly - r, r * 2, r * 2);
      }
      c.restore();
    }
    const ash = look.green?.ash;
    const ashAt = ash && toScreen(ash.x, ash.y);
    for (const { actor, index, x, y, p, home } of markers) {
      const chosen = actor.id === selectedId, inside = indoors(actor);
      if (chosen && home) {
        c.strokeStyle = '#9a4a2e'; c.fillStyle = 'rgba(246,231,180,.35)'; c.lineWidth = 1.8;
        c.beginPath(); c.arc(x, y, ringed, 0, TAU); c.fill(); c.stroke();
      } else if (chosen) {
        c.strokeStyle = '#9a4a2e'; c.fillStyle = 'rgba(246,231,180,.6)'; c.lineWidth = 1.6;
        c.beginPath(); c.ellipse(x, y + s * 0.02, s * 0.52, s * 0.2, 0, 0, TAU); c.fill(); c.stroke();
      }
      // Someone at home is out of sight. Their lit window stands in for them.
      if (!inside) {
        const activity = residentActivity(actor, p.moving, p);
        const heading = activity.job === 'fish' || activity.kind === 'salmonWatch' ? p.heading : workHeading(p, activity, look.parish.common);
        const facing = Math.cos(heading) >= 0 ? 1 : -1;
        drawByAsh(ashAt, x, y, s, layer => {
          drawMapFigure(layer, { x, y, size: s * residentScale(actor), actor, activity, index, moving: p.moving, gone: p.gone, now: time,
            facing, still: reduced.matches });
          // The lantern itself, held out at the side, with a flame that flickers.
          if (lamp > 0.01) {
            const flicker = reduced.matches ? 1 : 0.85 + 0.15 * Math.sin(time * 0.019 + index * 2.3) * Math.sin(time * 0.007 + index);
            disc(layer, x + facing * s * 0.34, y - s * 0.38, Math.max(1.7, s * 0.085), 'rgba(255,228,150,' + (lamp * flicker).toFixed(3) + ')', 'rgba(70,50,30,' + (0.6 * lamp).toFixed(3) + ')', 0.7);
          }
        });
        if (actor.action?.kind === 'waiting') {
          const bx = x + s * 0.42, by = y - s * 1.06;
          disc(c, bx, by, Math.max(5.2, s * 0.3), '#fffdf2', '#5d5341', 0.9);
          c.font = '700 ' + Math.max(8, s * 0.42) + 'px Georgia, serif'; c.fillStyle = '#5d5341'; c.textAlign = 'center'; c.fillText('?', bx, by + 0.5);
        }
        hits.push({ id: actor.id, name: actor.name, x, y: y - s * 0.45 });
      }
      if (chosen) { c.textAlign = 'center'; label(actor.name.split(' ')[0] + (inside ? ' · indoors' : ''), x, y - (home ? ringed + 9 : inside ? 14 : s + 9), 14, false); }
    }
    falling(still);
    if (mootButton) positionMoot();
    placeCard(markers, s);
    if (mootButton && !mootButton.hidden) {
      const expanded = String(Boolean(shown?.note?.moot));
      if (mootButton.getAttribute('aria-expanded') !== expanded) mootButton.setAttribute('aria-expanded', expanded);
    }
    if (hover) {
      c.textAlign = 'left';
      const width = c.measureText(hover.text).width;
      label(hover.text, Math.min(w - width - 8, hover.x + 12), Math.max(12, hover.y - 12), 14, false);
    }
    if (!reduced.matches || motion.busy) schedule();
  }
  // Someone indoors is marked at the window of the building they are in, which is lit after dark.
  function insideAt(id) {
    const p = map.places.find(q => q.id === id);
    return p?.w && p.at ? windowAt(p) : null;
  }

  function positionMoot() {
    if (!mootMark) { mootButton.hidden = true; return; }
    const [hallX, hallY] = toScreen(mootMark.x, mootMark.y);
    mootButton.hidden = hallX < 0 || hallX > w || hallY < 0 || hallY > h;
    if (!mootButton.hidden) {
      const x = clamp(hallX + 17, 19, w - 19), y = clamp(hallY - 22, 19, h - 19);
      mootButton.style.left = `${Math.round(x + canvas.offsetLeft)}px`;
      mootButton.style.top = `${Math.round(y + canvas.offsetTop)}px`;
    }
  }

  // The card rides above whoever it describes, and turns below them when there is no room overhead.
  function placeCard(markers, s) {
    if (!card) return;
    // Pointer previews and pins take precedence over the director's current resident.
    const manual = pointed ?? (pointedMark ? null : pinned);
    const watched = watchCards && !pointedMark && !pinnedMark ? watching?.id : null;
    const id = manual ?? watched;
    const m = id && markers.find(k => k.actor.id === id && (manual || (k.x >= 0 && k.x <= w && k.y >= 0 && k.y <= h)));
    const note = m ? null : pointedMark ?? pinnedMark;
    if ((!m && !note) || (note?.moot && mootButton.hidden)) { card.hidden = true; shown = null; return; }
    const automatic = Boolean(m && !manual), needsRoom = automatic || Boolean(note?.moot || note?.building);
    const room = rooms.has(note?.building?.id) && note.building;
    const compact = Boolean(room) || (Boolean(m || needsRoom) && (compactWatch.matches || h < 520));
    const changedLayout = compact !== card.classList.contains('compact-watch-card');
    if (changedLayout) card.classList.toggle('compact-watch-card', compact);
    // On phones, leave clear space for the controls and the caption even when the card needs to scroll.
    const toolsBottom = (needsRoom || compact) && tools ? tools.offsetTop + tools.offsetHeight : 0;
    const firstRow = compact ? toolsBottom + 8 : 8;
    const lastRow = compact && caption && !caption.hidden ? caption.offsetTop - 12 : h - 8;
    if (compact) card.style.setProperty('--watch-card-height', Math.max(0, lastRow - firstRow) + 'px');
    const key = m ? 'r:' + id : 'n:' + note.key, kept = m ? id === pinned : note.key === pinnedMark?.key;
    const refresh = shown?.key !== key || cardStale;
    if (refresh) {
      const scrollTop = compact && shown?.key === key ? cardBody.scrollTop : 0;
      const active = document.activeElement;
      const stores = shown?.key === key ? [...cardBody.querySelectorAll('details')].map(d =>
        ({ name: d.className, expanded: d.open, focused: d.contains(active) })) : [];
      const focusedLink = shown?.key === key && cardBody.contains(active) ? active.getAttribute('href') : null;
      const roof = m && indoors(m.actor) ? m.actor.action.target : null;
      cardBody.replaceChildren(m ? cards.resident(m.actor, roof ? actors.filter(a => a !== m.actor && indoors(a) && a.action.target === roof) : [])
        : note.moot ? cards.moot(note.moot)
        : note.building ? cards.building(note.building, actors.filter(a => a.action.phase === 'working' &&
          a.action.remaining > 0 && a.action.target === (note.building.home ?? note.building.id)), rooms.get(note.building.id))
        : cards.event?.(note.events, note) ?? '');
      for (const details of cardBody.querySelectorAll('details')) {
        const prior = stores.find(d => d.name === details.className);
        if (prior?.expanded) details.open = true;
        if (prior?.focused) details.querySelector('summary')?.focus({ preventScroll: true });
      }
      cardBody.scrollTop = scrollTop;
      if (focusedLink) [...cardBody.querySelectorAll('a')].find(a => a.getAttribute('href') === focusedLink)?.focus({ preventScroll: true });
      card.setAttribute('aria-label', m ? 'Resident on the map' : note.moot ? 'Moot at the village hall'
        : note.building ? 'Building on the map' : 'Chronicle note on the map');
      shown = { key, resident: m ? id : null, note }; cardStale = false; card.hidden = false;
    }
    if (refresh || changedLayout) {
      card.classList.remove('watch-summary');
      const overflow = compact ? Math.max(0, cardBody.scrollHeight - cardBody.clientHeight) : 0;
      cardSize = [card.offsetWidth, card.offsetHeight + overflow];
    }
    if (pin.getAttribute('aria-pressed') !== String(kept)) {
      pin.setAttribute('aria-pressed', String(kept));
      pin.title = kept ? 'Unpin card' : 'Pin card';
    }
    const [ax, ay] = m ? [m.x, m.y] : toScreen(note.x, note.y), rise = m ? m.rise ?? s : 30;
    const [cw, measuredHeight] = cardSize, gap = 14;
    // If the full card would cover the resident, the Watching caption already
    // carries the activity and reason. Pinning restores the scrollable details.
    const available = Math.max(ay - rise - gap - firstRow, lastRow - ay - gap);
    card.classList.toggle('watch-summary', compact && automatic && !m.actor.child &&
      caption && !caption.hidden && measuredHeight > available);
    const ch = compact ? card.offsetHeight : measuredHeight;
    let left = Math.max(8, Math.min(w - cw - 8, ax - cw / 2));
    const above = ay - rise - gap - ch, under = ay + gap;
    const clearsTools = !compact && toolsBottom && left + cw > tools.offsetLeft && above < toolsBottom
      && under >= toolsBottom && under + ch <= lastRow;
    const below = above < firstRow || clearsTools;
    const preferred = below ? Math.min(lastRow - ch, under) : above;
    let top = compact ? Math.max(firstRow, Math.min(lastRow - ch, preferred)) : preferred;
    // Keep the door or the resident in view when the card fits beside them.
    const space = room ? Math.hypot(room.w, room.d) * view.scale / 2 + gap :
      compact && m && ch > available ? 18 : 0;
    const inView = space && ax >= 0 && ax <= w;
    const right = inView && ax + space + cw <= w - 60;
    const clear = compact && dial ? dial.offsetTop + dial.offsetHeight + 10 : firstRow;
    const side = right || (inView && ax - space - cw >= 8 && (room || clear + ch <= lastRow));
    if (side) {
      left = right ? ax + space : ax - space - cw;
      top = Math.max(firstRow, Math.min(lastRow - ch, Math.max(right ? firstRow : clear, ay - ch / 2)));
    } else if (compact && m && dial && top < clear) {
      const besideDial = dial.offsetLeft + dial.offsetWidth + 10;
      if (besideDial + cw <= w - 60 && ax >= besideDial) left = Math.max(left, besideDial);
    }
    card.classList.toggle('beside-right', Boolean(right));
    card.classList.toggle('beside-left', Boolean(side && !right));
    card.classList.toggle('below', below && !side);
    card.style.transform = 'translate(' + Math.round(left + canvas.offsetLeft) + 'px,' + Math.round(top + canvas.offsetTop) + 'px)';
    card.style.setProperty('--notch', Math.max(18, Math.min((side ? ch : cw) - 18, side ? ay - top : ax - left)) + 'px');
  }
  // A note is pinned beside the spot where something lately happened, or where the reader asked to look.
  function notes(time) {
    const all = pinnedMark && !pinnedMark.moot && !pinnedMark.building && !marks.some(m => m.key === pinnedMark.key) ? [...marks, pinnedMark] : marks;
    noteHits = [];
    for (const m of all) {
      const [x, y] = toScreen(m.x, m.y), held = pinnedMark?.key === m.key, nx = x - 15, ny = y - 20;
      if (x < -24 || y < -24 || x > w + 24 || y > h + 24) continue;
      const faded = held ? 1 : Math.max(0.5, 1 - m.age / 120);
      c.globalAlpha = faded; c.strokeStyle = '#7a3b25'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(x, y); c.lineTo(nx + 3, ny + 6); c.stroke();
      disc(c, x, y, 2.2, '#9a4a2e');
      // News less than a quarter of an hour old, and the note being read, send out a ripple.
      if (held || m.age < 15) {
        const beat = time ? (time / 1700) % 1 : 0.5;
        c.globalAlpha = faded * (1 - beat); c.beginPath(); c.arc(x, y, 3 + beat * 12, 0, TAU); c.stroke(); c.globalAlpha = faded;
      }
      c.fillStyle = '#fbf6e6'; c.strokeStyle = held ? '#9a4a2e' : '#7a6c4a'; c.lineWidth = held ? 1.7 : 1;
      c.beginPath(); c.rect(nx - 6.5, ny - 7.5, 13, 15); c.fill(); c.stroke();
      c.strokeStyle = '#9a4a2e'; c.lineWidth = 1; c.beginPath();
      for (const dy of [-3.5, 0, 3.5]) { c.moveTo(nx - 3.5, ny + dy); c.lineTo(nx + (dy > 3 ? 1 : 3.5), ny + dy); }
      c.stroke(); c.globalAlpha = 1;
      noteHits.push({ mark: m, x: nx, y: ny });
    }
  }
  const noteAt = (sx, sy) => noteHits.find(n => Math.abs(sx - n.x) < 10 && Math.abs(sy - n.y) < 11)?.mark ?? null;
  // Turns the sheet to a spot from the chronicle and holds its note open.
  function focus(event) {
    if (!event?.place) return;
    if (!w || !map) { awaiting = event; return; }
    const { x, y, id } = event.place;
    pinned = pointed = pointedMark = null; watching = null;
    pinnedMark = event.landmark || event.room ? buildingMark(event.landmark || event.room) :
      { key: Math.round(x) + ',' + Math.round(y), x, y, id, age: clock - event.minute, events: [event] };
    view.x = x; view.y = y; view.scale = event.landmark || event.room ? 34 : Math.min(34, Math.max(view.scale, (whole || view.scale) * 2.2));
    moved = true; cardStale = true; clampView(); redraw();
  }
  function schedule() { if (!frame) frame = requestAnimationFrame(paint); }
  function redraw() { stale = true; schedule(); }
  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const first = !w, ratio = Math.min(2, window.devicePixelRatio || 1);
    if (w === rect.width && h === rect.height && ratio === dpr && !awaiting) return;
    w = rect.width; h = rect.height; dpr = ratio;
    canvas.width = paper.width = canopy.width = Math.max(1, Math.round(w * dpr));
    canvas.height = paper.height = canopy.height = Math.max(1, Math.round(h * dpr));
    if (look) look.crowns = null;
    if (first || !moved) fit(); else clampView();
    if (awaiting && map) { const event = awaiting; awaiting = null; focus(event); }
    cardStale = true;
    redraw();
  }
  function local(e) { const rect = canvas.getBoundingClientRect(); return [e.clientX - rect.left, e.clientY - rect.top]; }
  function nearest(sx, sy, reach) {
    let best = null, min = reach;
    for (const hit of hits) {
      const d = Math.hypot(sx - hit.x, sy - hit.y);
      if (d <= min) { best = hit; min = d; }
    }
    return best;
  }
  function zoom(factor, sx = w / 2, sy = h / 2) {
    steered();
    const [wx, wy] = toWorld(sx, sy);
    view.scale = Math.min(34, Math.max(least(), view.scale * factor));
    view.x = wx - (sx - w / 2) / view.scale; view.y = wy - (sy - h / 2) / view.scale;
    moved = true; clampView(); redraw();
  }
  function down(e) {
    salmon.hide();
    engaged = true;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, local(e));
    drag = { x: view.x, y: view.y, from: local(e), far: false, pinch: pointers.size === 2 ? pinchSpan() : 0, scale: view.scale };
  }
  const pinchSpan = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  function move(e) {
    const [sx, sy] = local(e);
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, [sx, sy]);
    if (drag && pointers.size === 2 && drag.pinch) {
      steered();
      view.scale = drag.scale * pinchSpan() / drag.pinch;
      drag.far = moved = true; clampView(); redraw(); return;
    }
    if (drag && pointers.size === 1) {
      const dx = sx - drag.from[0], dy = sy - drag.from[1];
      if (!drag.far && Math.hypot(dx, dy) < 5) return;
      if (!drag.far) { steered(); drag.x = view.x; drag.y = view.y; drag.from = [sx, sy]; drag.far = moved = true; return; }
      view.x = drag.x - dx / view.scale; view.y = drag.y - dy / view.scale;
      clampView(); canvas.style.cursor = 'grabbing'; redraw(); return;
    }
    const p = placeAt(sx, sy), building = cards?.canOpenBuilding?.(p);
    const onBench = p?.kind === 'cobblerBench';
    const hit = onBench ? null : nearest(sx, sy, building ? 8 : 15);
    const note = hit || !card || onBench ? null : noteAt(sx, sy);
    const who = card ? hit?.id ?? (!building ? lodger(p, false) : null) : null;
    if (!who && !hit && !note && !p && atRun(map, world, ...toWorld(sx, sy))) salmon.show(e, world);
    else salmon.hide();
    let text = who ? null : hit?.name;
    if (!text && !who && !note && p && pinnedMark?.building?.id !== p.id) {
      text = (rooms.get(p.id)?.label || locations[p.id]?.name || p.name || '') + (p.stage < 2 ? ' (being built)' : '');
    }
    canvas.style.cursor = hit || who || note || building ? 'pointer' : 'grab';
    const next = text ? { text, x: sx, y: sy } : null;
    if (who || note) {
      cancelPointerExit();
      if (who !== pointed || note?.key !== pointedMark?.key) { pointed = who; pointedMark = note; schedule(); }
    } else queuePointerExit();
    if (next?.text !== hover?.text || next) { hover = next; schedule(); }
  }
  function placeAt(sx, sy) {
    if (!map) return null;
    // A name makes a much larger target than a roof on a phone.
    const label = roomLabels.find(r => Math.abs(sx - r.x) <= r.half && Math.abs(sy - r.y) <= r.size / 2);
    if (label && cards?.canOpenBuilding?.(label.site)) return label.site;
    const made = gatherings.sites.find(f => landmarkHit(f, sx, sy, toScreen, view.scale));
    if (made) return made;
    const [wx, wy] = toWorld(sx, sy);
    const bench = look.parish.bench;
    if (bench && cards?.canOpenBuilding?.(bench) && inPoly([wx, wy], rectPoly(bench))) return bench;
    return map.places.find(q => q.w ? Math.abs((wx - q.x) * Math.cos(q.a) + (wy - q.y) * Math.sin(q.a)) < q.w / 2 && Math.abs(-(wx - q.x) * Math.sin(q.a) + (wy - q.y) * Math.cos(q.a)) < q.d / 2 : q.kind === 'well' && Math.hypot(wx - q.x, wy - q.y) < 0.8) || null;
  }
  const buildingMark = site => ({ key: 'building:' + site.id, x: site.x, y: site.y, building: site });
  // Someone indoors is out of sight, so their house answers for them. A second click on the same
  // house moves on to the next person under its roof.
  function lodger(p, onward) {
    const inside = p ? actors.filter(a => indoors(a) && a.action.target === p.id) : [];
    if (!inside.length) return null;
    const i = inside.findIndex(a => a.id === pinned);
    return inside[i < 0 ? 0 : onward ? (i + 1) % inside.length : i].id;
  }
  function up(e) {
    const tapped = e.type !== 'pointercancel' && drag && !drag.far && pointers.size === 1;
    pointers.delete(e.pointerId);
    if (tapped) {
      const [sx, sy] = local(e), site = placeAt(sx, sy), publicBuilding = cards?.canOpenBuilding?.(site);
      const onBench = site?.kind === 'cobblerBench';
      const hit = onBench ? null : nearest(sx, sy, publicBuilding ? 8 : e.pointerType === 'touch' ? 22 : 15);
      const note = hit || !card || onBench ? null : noteAt(sx, sy);
      const building = !hit && !note && publicBuilding ? buildingMark(site) : null;
      const id = hit?.id ?? (card && !note && !building ? lodger(site, true) : null);
      if (!id && !note && !site && atRun(map, world, ...toWorld(sx, sy))) salmon.show(e, world);
      if (id) onSelect?.(id);
      if (building) { hover = null; steered(); }
      // Choose first so a render for the previous selection cannot clear the new pin.
      if (card) keepCard(id, note ?? (pinnedMark?.key === building?.key ? null : building));
    }
    if (!pointers.size) drag = null;
    canvas.style.cursor = 'grab';
  }
  // The wheel belongs to the page until the map has been pressed, so scrolling past it is never trapped.
  function wheel(e) {
    if (!engaged && !e.ctrlKey) return;
    e.preventDefault();
    const [sx, sy] = local(e);
    zoom(Math.exp(-e.deltaY * 0.0016), sx, sy);
  }
  function cancelPointerExit() { clearTimeout(pointerExit); pointerExit = 0; }
  function clearPointed() {
    cancelPointerExit();
    if (pointed || pointedMark) { pointed = pointedMark = null; schedule(); }
  }
  // Leave time to cross the space between a marker and its card control.
  function queuePointerExit() {
    if (!pointerExit && (pointed || pointedMark)) pointerExit = setTimeout(clearPointed, 260);
  }
  function keepCard(id, note) {
    clearPointed();
    pinned = id; pinnedMark = note; cardStale = true;
    schedule();
  }
  function dismissCard() {
    keepCard(null, null);
    if (card.contains(document.activeElement)) {
      const trigger = shown?.note?.moot && mootMark && !mootButton.hidden ? mootButton : canvas;
      trigger.focus({ preventScroll: true });
    }
  }
  function togglePin() {
    if (!shown) return;
    if (pin.getAttribute('aria-pressed') === 'true') { dismissCard(); return; }
    const { resident, note } = shown;
    if (resident) onSelect?.(resident);
    else steered();
    keepCard(resident, note);
  }
  function leave(e) {
    if (e.pointerType !== 'touch') salmon.hide();
    engaged = false;
    if (!card?.contains(e.relatedTarget)) queuePointerExit();
    if (hover) { hover = null; schedule(); }
  }
  function key(e) { if (e.key === 'Escape' && shown) dismissCard(); }
  function home() { steered(); moved = false; fit(); redraw(); }

  canvas.style.width = '100%'; canvas.style.height = '100%'; canvas.style.display = 'block'; canvas.style.touchAction = 'none'; canvas.style.cursor = 'grab';
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', leave);
  canvas.addEventListener('wheel', wheel, { passive: false });
  canvas.addEventListener('dblclick', home);
  if (card) { canvas.tabIndex = -1; document.addEventListener('keydown', key); }
  // Start the Walk module graph on intent. No renderer or scene is built
  // until the view is actually opened. The click handler reports failures.
  const walkButton = canvas.parentElement?.querySelector('[data-view="walk"]');
  const preload = () => { import('./view3d.js').catch(() => {}); };
  walkButton?.addEventListener('pointerenter', preload, { once: true });
  walkButton?.addEventListener('focus', preload, { once: true });
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  // Labels are set in a face that may still be loading when the map is first drawn.
  document.fonts?.ready.then(schedule);
  return {
    takeBuilding() {
      if (!['landmark', 'hall', 'alehouse'].includes(pinnedMark?.building?.kind)) return null;
      const site = pinnedMark.building;
      keepCard(null, null);
      return site;
    },
    setMap(next, names = {}) {
      const grew = !map || next.places.length !== map.places.length;
      const ground = terrainKey(next);
      if (ground !== look?.ground) look = liveSurvey(next, ground);
      map = next; locations = names;
      look.parish = parishLayout(map);
      gatherings.update(map, world, actors);
      festival.update(map, world, actors);
      if (pinnedMark?.building) {
        const site = pinnedMark.building.kind === 'cobblerBench' ? look.parish.bench :
          gatherings.sites.find(p => p.id === pinnedMark.building.id) ?? map.places.find(p => p.id === pinnedMark.building.id);
        if (site) pinnedMark = buildingMark(site);
        else dismissCard();
      }
      surveyWays(look, map);
      look.bridges = bridgeDecks(map);
      // Game and fish keep their places until the map itself changes under them.
      const wildKey = [map.seed, map.places.length, map.edges.length, map.trees.length].join(':');
      if (wildKey !== look.wildKey) { look.wildKey = wildKey; look.wild = wildlife(map); }
      cattle = strayCattle(map, world);
      // Trees are drawn north to south, so each crown overlaps the ones behind it.
      look.woods = [...map.trees, ...look.parish.appleTrees].sort((a, b) => a[1] - b[1]);
      look.maxRadius = look.woods.reduce((max, tree) => Math.max(max, tree[2]), 0);
      look.crowns = null;
      look.orchardTrees = new Set(look.parish.appleTrees);
      look.puddles = puddles(map);
      seasonal();
      if (grew && !moved) fit();
      redraw();
    },
    // extras.coldHearths lists the houses with no fire today, which show no smoke and no lit window.
    update(rows, id, names, motionMs, minute, extras) {
      if (Number.isFinite(minute)) clock = minute;
      cold = extras?.coldHearths || [];
      world = extras?.world;
      salmon.refresh(world);
      watchCards = extras?.watchCards ?? false;
      if (mootButton) {
        const moot = world?.moot, hall = moot?.agenda && map?.places.find(p => p.id === 'hall');
        mootMark = hall ? { key: 'moot:' + moot.at, x: hall.x, y: hall.y, moot } : null;
        if (!mootMark) mootButton.hidden = true;
        if (pinnedMark?.moot) {
          if (pinnedMark.key === mootMark?.key) pinnedMark = mootMark;
          else dismissCard();
        }
      }
      cattle = map ? strayCattle(map, world) : [];
      seasonal();
      actors = (rows || []).filter(a => Number.isFinite(a.position?.x));
      rooms = extras?.rooms ?? roomReadings(map, world, actors);
      gatherings.update(map, world, actors);
      festival.update(map, world, actors);
      if (pinnedMark?.building?.kind === 'landmark') {
        const site = gatherings.sites.find(p => p.id === pinnedMark.building.id);
        if (site) pinnedMark = buildingMark(site);
        else dismissCard();
      }
      if (names) locations = names;
      const lodgers = actors.some(a => a.home === 'hall');
      if (look && look.lodgers !== lodgers) { look.lodgers = lodgers; stale = true; }
      motion.update(actors, performance.now(), motionMs, extras?.liveTick);
      tick = extras?.liveTick ?? null;
      // extras.events are the latest chronicle entries that have a place, newest first. Those that
      // happened on the same spot share one note.
      marks = [];
      for (const e of extras?.events || []) {
        if (!e.place) continue;
        const key = Math.round(e.place.x) + ',' + Math.round(e.place.y);
        let m = marks.find(k => k.key === key);
        if (!m) marks.push(m = { key, x: e.place.x, y: e.place.y, id: e.place.id, age: clock - e.minute, events: [] });
        if (m.events.length < 3) m.events.push(e);
      }
      // The card follows the map's own clicks. Choosing someone elsewhere on the page puts it away.
      if (pinned && pinned !== id) pinned = null;
      cardStale = true;
      selectedId = id; schedule();
    },
    zoom, home, redraw, focus,
    soundScene(now) {
      if (!map || !wx || !w || !h) return null;
      const radius = Math.max(8, Math.min(47, Math.min(w, h) / view.scale * 0.47));
      return { map, weather: wx, actors, cattle, sheep: visibleSheep(look.parish, world),
        listener: { x: view.x, y: view.y, rightX: 1, rightY: 0, radius }, moving: id => motion.at(id, now)?.moving };
    },
    // Keeps a resident ({ id }), a spot ({ x, y }) or the whole village ({ whole: true }) in view until
    // told otherwise with watch(null), or until the reader moves the sheet, which calls cards.steered.
    // A card held open from before is put away when a watch begins.
    watch(target) { watching = target ? { ...target } : null; if (target) pinned = pinnedMark = null; schedule(); },
    destroy() {
      salmon.dispose();
      walkButton?.removeEventListener('pointerenter', preload);
      walkButton?.removeEventListener('focus', preload);
      observer.disconnect(); cancelAnimationFrame(frame); cancelPointerExit();
      card?.remove(); mootButton?.remove(); document.removeEventListener('keydown', key);
      for (const [type, fn] of [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['pointerleave', leave], ['wheel', wheel], ['dblclick', home]]) canvas.removeEventListener(type, fn);
    },
  };
}
