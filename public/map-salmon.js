// Plan-view details. The bridge deck and weather are painted over the river.
export function drawSalmon(c, scene, toScreen, scale) {
  if (!scene) return;
  const { fish, gulls, splashes, rack, poles, baskets, basket, drying, t } = scene;
  const tau = 2 * Math.PI;
  // Like the figures, stop growing at close zoom. A salmon stays under
  // half the height of an adult (22 px), even while breaking the surface.
  const unit = Math.min(11, scale * 0.5);
  function stroke(points, color, width) {
    c.strokeStyle = color; c.lineWidth = width; c.beginPath();
    points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
    c.stroke();
  }
  function oval(x, y, rx, ry, color) {
    c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, tau); c.fillStyle = color; c.fill();
  }
  function salmon(red, wag, jumping) {
    const tail = wag * 0.1;
    c.fillStyle = red ? '#a85439' : '#365d69';
    c.beginPath(); c.moveTo(-0.28, 0); c.lineTo(-0.62, -0.17 + tail);
    c.lineTo(-0.55, tail); c.lineTo(-0.62, 0.17 + tail); c.closePath(); c.fill();
    oval(0, 0, 0.46, 0.145, '#294954');
    oval(0.015, 0, 0.414, 0.117, red ? '#d47758' : jumping ? '#f2eee3' : '#9ac2bf');
    stroke([[-0.29, 0.04], [0.1, 0.082], [0.32, 0.036]], '#fff9df', 0.043);
    oval(0.295, -0.024, 0.031, 0.031, '#173738');
  }
  c.save(); c.lineCap = 'round';
  for (const f of fish) {
    const [x, y] = toScreen(f.x, f.y), s = Math.max(3, unit * 0.86);
    c.save(); c.translate(x, y); c.globalAlpha = (f.fade ?? 1) * (f.height ? 1 : 0.8);
    if (f.height) oval(0, 0, 0.21 * s, 0.34 * s, '#143f5355');
    c.translate(f.height * scale * 0.45, -f.height * scale * 0.75);
    c.rotate(f.angle + f.wag * 0.06 + (f.pitch ?? 0) * 0.35);
    c.scale(s, s);
    if (!f.height) for (const sign of [-1, 1]) {
      stroke([[-0.32, 0.1 * sign], [-0.86, 0.23 * sign], [-1.24, 0.28 * sign]], '#f2fffa96', 0.047);
    }
    salmon(f.red, f.wag, f.height);
    c.restore();
  }
  for (const { x, y, age } of splashes) {
    c.save(); c.translate(...toScreen(x, y)); c.globalAlpha = 1 - age;
    const s = Math.max(4, unit);
    for (const k of [0.58, 1]) {
      const r = (0.14 + age) * s * k;
      c.beginPath(); c.ellipse(0, 0, r, r * 0.73, 0, 0, tau);
      c.strokeStyle = '#f1ffff'; c.lineWidth = 0.8; c.stroke();
    }
    for (let i = 0; i < 7 && age < 0.5; i++) {
      const a = i * tau / 7, r = (0.12 + age * 1.4) * s;
      oval(Math.cos(a) * r, Math.sin(a) * r - s * 5 * age * (0.5 - age), 0.065 * s, 0.1 * s, '#fff');
    }
    c.restore();
  }
  function frame(x, y, net, count) {
    c.save(); c.translate(...toScreen(x, y)); c.scale(unit, unit);
    oval(0, 0.08, 1.34, 0.18, '#34271140');
    for (const i of [-1, 1]) stroke([[i, 0], [i, -1.47]], '#67462f', 0.13);
    stroke([[-1.14, -1.32], [1.14, -1.32]], '#936239', 0.12);
    if (net) {
      for (let i = 0; i <= 8; i++) {
        const dx = i * 0.21 - 0.84;
        stroke([[dx, -1.25], [dx, -0.46 + dx * dx * 0.29]], '#523f30', 0.045);
      }
      for (let i = 0; i <= 4; i++) {
        c.beginPath(); c.moveTo(-0.85, -1.25 + i * 0.15);
        c.quadraticCurveTo(0, -1.24 + i * 0.25, 0.85, -1.25 + i * 0.15);
        c.strokeStyle = '#e9d7aa'; c.lineWidth = 0.052; c.stroke();
      }
    }
    for (let i = 0; i < count; i++) {
      c.save(); c.translate((i - (count - 1) / 2) * 0.31, -0.8);
      c.rotate(Math.PI / 2 + Math.sin(t * 1.8 + i) * 0.08); c.scale(0.77, 0.77);
      salmon(i % 2, 0, true); c.restore();
    }
    c.restore();
  }
  if (drying) frame(poles.x, poles.y, true, 0);
  if (rack?.count) {
    frame(rack.x, rack.y, false, rack.count);
    for (let i = 0; i < 6; i++) {
      const u = (t * 0.32 + i / 6) % 1;
      const [x, y] = toScreen(rack.x, rack.y);
      c.save(); c.globalAlpha = (1 - u) * 0.45;
      oval(x + unit * (u * 0.7 + Math.sin(u * 9) * 0.13), y - unit * (0.4 + 2.7 * u),
        unit * (0.11 + u * 0.23), unit * 0.22, '#faf5e6'); c.restore();
    }
  }
  for (let i = 0; i < 2; i++) {
    c.save(); c.translate(...toScreen(baskets.x, baskets.y)); c.scale(unit, unit);
    c.translate(0, (i - 0.5) * 0.96);
    oval(0, 0, 0.46, 0.32, '#795032'); oval(0, -0.12, 0.46, 0.29, '#d4a160');
    oval(0, -0.16, 0.38, 0.21, '#674832');
    for (let j = 0; j < 4 && i * 4 + j < basket; j++) {
      c.save(); c.translate(0, -0.07 - j * 0.12); c.rotate(j % 2 ? -0.4 : 0.4);
      c.scale(0.77, 0.77); salmon(j % 2, 0, true); c.restore();
    }
    c.restore();
  }
  for (const g of gulls) {
    c.save(); c.translate(...toScreen(g.x, g.y - g.height * 0.6)); c.rotate(g.angle);
    const s = Math.max(3.5, unit); c.scale(s, s);
    const wings = [[-0.17, -0.67], [0.1, -0.35], [0, 0], [0.1, 0.35], [-0.17, 0.67]];
    c.scale(1, 0.82 + 0.17 * g.flap);
    stroke(wings, '#435363', 0.16); stroke(wings, '#fffdf2', 0.09);
    oval(0, 0, 0.22, 0.085, '#fffdf2'); c.restore();
  }
  c.restore();
}
