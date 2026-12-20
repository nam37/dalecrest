import { salmonOutline } from './festival-green.js';

export function drawFestival(c, decor, toScreen, scale, stall) {
  if (stall) {
    c.save();
    c.translate(...toScreen(stall.x,stall.y));
    const unit=Math.max(9,scale);
    c.scale(unit,unit);
    c.fillStyle='#46321844';
    c.fillRect(-1.15,-.25,2.65,.72);
    c.fillStyle='#704328';
    c.fillRect(-1.25,-.44,2.5,.60);
    for (const side of [-1,1]) c.fillRect(side*1.16-.04,-1.19,.08,1.36);
    c.fillStyle='#cd9753';
    c.fillRect(-1.28,-.52,2.56,.45);
    for(let i=0;i<9;i++){
      c.fillStyle=i%2?'#eed9a6':'#a24a30';
      c.fillRect(-1.35+i*.3,-1.33,.31,.48);
      c.beginPath();c.arc(-1.2+i*.3,-.85,.15,0,Math.PI);c.fill();
    }
    c.fillStyle='#733321';
    c.beginPath();
    for(const [u,v] of salmonOutline)c.lineTo(u*.81,-.29-v*.88);
    c.closePath();c.fill();
    c.restore();
  }
  if (!decor) return;
  const { point, bays, fish, reeds, width } = decor;
  const start = point(0), [x, y] = toScreen(start.x, start.y);
  if (x > c.canvas.clientWidth + 24 || x + width * scale < -24) return;
  c.save();
  c.translate(x, y);
  const w = width * scale, h = Math.max(10, scale);
  c.lineCap = c.lineJoin = 'round';
  function line(x, y, u, v, ink, size) {
    c.beginPath(); c.moveTo(x, y); c.lineTo(u, v);
    c.strokeStyle = ink; c.lineWidth = size; c.stroke();
  }
  for (let i = 0; i <= bays; i++) {
    const x = i / bays * w;
    line(x, 0, x + h * 0.37, h * 0.15, '#46321855', h * 0.1);
    line(x, 0, x, -h * 1.06, '#62472d', h * 0.106);
    line(x, -2, x, -h * 1.06, '#c08240', h * 0.046);
    line(x - 1, -h, x + 1, -h, '#f5db94', h * 0.063);
  }
  c.beginPath();
  for (let i = 0; i <= bays * 12; i++) {
    const t = i / (bays * 12);
    c.lineTo(t * w, -point(t).h * h);
  }
  c.strokeStyle = '#684729'; c.lineWidth = Math.max(1, h * 0.043); c.stroke();
  for (let i = 0; i < reeds; i++) {
    const leaves = Math.max(3, Math.ceil(width * 7 / reeds));
    for (let j = 0; j < leaves; j++) {
      const t = (i + (j + 0.5) / leaves) / reeds;
      const x = w * t, y = -point(t).h * h;
      const a = j % 2 ? 0.78 : -0.78;
      for (const dir of [-1, 1]) {
        c.beginPath();
        c.ellipse(x, y + dir * h * 0.037, h * 0.113, h * 0.044, dir * a, 0, 2 * Math.PI);
        c.fillStyle = dir === 1 ? '#455c34' : (j % 3 ? '#788241' : '#cf9b46'); c.fill();
      }
    }
  }
  const size = Math.min(h * 0.54, w / fish * 0.9);
  for (let i = 0; i < fish; i++) {
    const t = (i + 0.5) / fish, x = t * w, y = -point(t).h * h;
    const drop = (i % 2 ? 0.28 : 0.37) * h;
    line(x, y, x, y + drop, '#544331', Math.max(0.8, h * 0.025));
    c.save(); c.translate(x, y + drop); c.scale(i % 2 ? -size : size, -size);
    c.beginPath();
    for (const [u, v] of salmonOutline) c.lineTo(u, v);
    c.closePath(); c.fillStyle = i % 3 ? '#c15e37' : '#d79341'; c.fill();
    c.strokeStyle = '#633523'; c.lineWidth = 0.058; c.stroke();
    line(-0.19, -0.03, 0.17, -0.056, '#f6ce85', 0.06);
    c.fillStyle = '#382918'; c.beginPath(); c.arc(0.32, 0.035, 0.05, 0, Math.PI * 2); c.fill();
    c.restore();
  }
  c.restore();
}
