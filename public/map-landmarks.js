import { swingAt } from './landmarks.js';

const ink = '#493622', oak = '#ad7541', light = '#dbac69', rope = '#d9bd81';

// The plan exaggerates small objects just as it does the people. Use the same footprint for picking.
export function landmarkHit(f, sx, sy, toScreen, scale) {
  const [x, y] = toScreen(f.x, f.y), s = Math.max(10, scale);
  const u = (sx - x) * Math.cos(f.a) + (sy - y) * Math.sin(f.a);
  const v = (sy - y) * Math.cos(f.a) - (sx - x) * Math.sin(f.a);
  const tall = ['swing', 'lantern', 'scarecrow', 'fingerpost'].includes(f.key);
  return Math.abs(u) < f.w * s / 2 + 3 && v < f.d * s / 2 + 3 && v > -(tall ? 1.08 : f.d / 2 + 0.18) * s - 3;
}

export function drawLandmark(c, f, toScreen, scale, now, ridden) {
  const [x, y] = toScreen(f.x, f.y), s = Math.max(10, scale);
  c.save(); c.translate(x, y); c.rotate(f.a); c.scale(s, s);
  c.lineCap = c.lineJoin = 'round'; c.strokeStyle = ink; c.lineWidth = Math.max(0.027, 0.8 / s);
  function plank(x, y, w, h, colour) {
    c.fillStyle = colour; c.fillRect(x, y, w, h); c.strokeRect(x, y, w, h);
  }
  function oval(x, y, w, h, colour, edge = true) {
    c.beginPath(); c.ellipse(x, y, w, h, 0, 0, Math.PI * 2); c.fillStyle = colour; c.fill();
    if (edge) c.stroke();
  }
  function cord(x, y, u, v, sag = 0) {
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo((x + u) / 2, (y + v) / 2 + sag, u, v);
    c.save(); c.lineWidth = 0.069; c.stroke(); c.strokeStyle = rope; c.lineWidth = 0.032; c.stroke(); c.restore();
  }
  oval(0.035, 0.105, f.w * 0.57, f.d * 0.54, '#382a194f', false);
  switch (f.key) {
    case 'bench':
      for (const dx of [-0.67, 0.56]) plank(dx, -0.39, 0.11, 0.59, '#805331');
      plank(-0.81, -0.15, 1.62, 0.22, oak); plank(-0.81, -0.4, 1.62, 0.16, light);
      for (const dx of [-0.6, 0.6]) oval(dx, -0.32, 0.028, 0.025, ink, false);
      break;
    case 'wellseat':
      for (const dx of [-0.52, 0.26]) plank(dx, -0.04, 0.26, 0.21, '#8d8974');
      plank(-0.58, -0.22, 0.59, 0.27, '#cac5ae'); plank(0.01, -0.22, 0.57, 0.27, '#b8b59d');
      break;
    case 'swing': {
      const shift = ridden ? swingAt(now).y * scale / s : 0;
      plank(-0.59, -1.12, 0.17, 1.17, '#755336'); plank(-0.5, -1.02, 0.98, 0.1, oak);
      for (const dx of [-0.21, 0.21]) cord(dx, -0.94, dx, shift - 0.07);
      plank(-0.27, shift - 0.12, 0.54, 0.15, light);
      oval(-0.57, -1.04, 0.44, 0.38, '#627744'); oval(-0.26, -1.29, 0.46, 0.29, '#8c9b56');
      oval(0.12, -1.19, 0.32, 0.23, '#778c4c');
      break;
    }
    case 'scarecrow':
      plank(-0.044, -0.85, 0.088, 0.95, oak); plank(-0.42, -0.73, 0.84, 0.08, light);
      plank(-0.22, -0.73, 0.44, 0.43, '#9d5038'); plank(-0.12, -0.53, 0.13, 0.13, light);
      oval(0, -0.87, 0.16, 0.17, '#dfc682'); plank(-0.24, -1.01, 0.48, 0.086, '#805737');
      break;
    case 'fingerpost':
      plank(-0.054, -1, 0.108, 1.04, oak);
      for (const side of [1, -1]) {
        c.save(); c.scale(side, 1); c.translate(0, side === 1 ? -0.91 : -0.66);
        c.beginPath(); c.moveTo(-0.13, 0); c.lineTo(0.36, 0); c.lineTo(0.49, 0.09); c.lineTo(0.36, 0.18);
        c.lineTo(-0.13, 0.18); c.closePath(); c.fillStyle = light; c.fill(); c.stroke(); c.restore();
      }
      break;
    case 'lantern':
      if (f.lit) {
        const glow = c.createRadialGradient(0, -0.58, 0, 0, -0.58, 1.92);
        glow.addColorStop(0, '#ffde80e8'); glow.addColorStop(1, '#ffb44800');
        oval(0, -0.58, 1.92, 1.92, glow, false);
      }
      plank(-0.06, -0.79, 0.12, 0.81, oak); plank(-0.16, -0.94, 0.32, 0.35, f.lit ? '#fff7ac' : '#cba86d');
      plank(-0.22, -1.02, 0.44, 0.1, ink);
      break;
    case 'footbridge':
      plank(-0.32, -0.57, 0.64, 1.14, '#68877b');
      for (const dy of [-0.23, 0.01]) plank(-0.71, dy, 1.42, 0.22, light);
      for (const dx of [-0.59, 0.5]) plank(dx, -0.44, 0.09, 0.32, oak);
      plank(-0.69, -0.44, 1.38, 0.075, oak);
      break;
    case 'handrail':
      for (const dx of [-0.8, 0, 0.8]) plank(dx - 0.05, -0.34, 0.1, 0.44, oak);
      for (const dx of [-0.8, 0]) cord(dx, -0.27, dx + 0.8, -0.27, 0.23);
      break;
  }
  c.restore();
}
