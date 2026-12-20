// The same dressing and places on the green for the survey and the walk.
// The village still records everyone at its path node, just as for play.
const turn = 2 * Math.PI;
export const salmonOutline = [
  [-0.51, 0.16], [-0.29, 0.055], [-0.11, 0.14], [-0.06, 0.22], [0.04, 0.15],
  [0.27, 0.14], [0.45, 0.07], [0.52, 0], [0.4, -0.07], [0.18, -0.14], [0.08, -0.2],
  [0.05, -0.14], [-0.13, -0.11], [-0.29, -0.04], [-0.51, -0.15], [-0.44, 0],
];

// Each carving gets a cord. Each garland fills one stretch of the line.
// Rehearsals leave no object behind.
export function festivalDressing(green, festival) {
  if (!green || !festival) return;
  const fish = festival.contributions.filter(c => c.task === 'carve').length;
  const reeds = festival.contributions.filter(c => c.task === 'garland').length;
  if (!fish && !reeds) return;
  // Leave the north-west ash and the children's approach clear all year.
  const half = Math.min(green.rx * 0.42, 1.05 + (fish + reeds) * 0.19);
  const x = green.x + green.rx * 0.38, y = green.y - green.ry * 0.57;
  const bays = Math.max(1, Math.ceil(half / 1.25));
  const point = t => ({
    x: x + (2 * t - 1) * half, y,
    h: 0.98 - 0.14 * Math.sin(Math.PI * (bays * t % 1)),
  });
  return { fish, reeds, bays, point, width: half * 2 };
}

export function stallAt(green) {
  return {x:green.x-green.rx*.5,y:green.y+green.ry*.23};
}

export function createFestivalGreen() {
  let green, decoration, key, stall;
  const places = new Map(), stepping = new Map();
  return {
    update(map, world, actors) {
      const festival = world?.happenings ? world.festival : null;
      const lawn = festival && map?.places.find(p => p.id === 'green');
      const next = lawn && festival.contributions.length;
      const trading = lawn && festival.phase==='party' && festival.fair?.approved && !festival.fair.paused;
      if (!trading) stall=undefined;
      else if (!stall || green!==lawn) stall=stallAt(lawn);
      if (green !== lawn || key !== next) {
        green = lawn;
        key = next;
        decoration = festivalDressing(green, festival);
      }
      places.clear();
      for (const id of stepping.keys()) if (!actors.some(a => a.id === id)) stepping.delete(id);
      if (!green) return;
      const working = actors.filter(a => a.action?.kind === 'festival' && a.action.target === 'green' &&
        a.action.phase === 'working' && a.action.remaining > 0);
      for (const role of ['dance', 'music', 'visit', 'carve', 'garland','fair-trade','fair-make','fair-keep']) {
        const group = working.filter(a => a.action.festivalTask === role);
        group.forEach((a, i) => {
          const across = (i + 0.5) / group.length - 0.5;
          places.set(a.id, { role, across, count: group.length });
        });
      }
    },
    get decoration() { return decoration; },
    get stall() { return stall; },
    place(id, at, dt, now) {
      const spot = !at.moving && places.get(id), was = stepping.get(id);
      if (!spot && !was) return at;
      let x = at.x, y = at.y, heading = at.heading;
      if (spot) {
        const { role, across, count } = spot;
        const dx = green.x + 0.52, dy = green.y + 0.12;
        const span = Math.min(count * 0.86, green.rx * 1.03);
        if (role==='fair-trade' && stall) {
          x=stall.x+across*Math.min(2.5,span);
          y=stall.y+.57;
          heading=-Math.PI/2;
        } else if (role==='fair-make'||role==='fair-keep') {
          x=green.x+across*span;
          y=green.y+(role==='fair-make' ? 0.7 : 1.38);
          heading=-Math.PI/2;
        } else if (role === 'dance') {
          const angle = turn * across + now * 0.00056;
          const radius = Math.min(1.45, 0.46 + count * 0.13);
          x = dx + Math.cos(angle) * radius;
          y = dy + Math.sin(angle) * radius * 0.88;
          heading = angle + Math.PI * 0.63;
        } else {
          x = role === 'garland' && decoration ? decoration.point(0.5 + across).x : dx + across * span;
          y = dy + (role === 'visit' ? 1.9 : role === 'music' ? -1.53 : role === 'garland' ? -2.1 : -0.75);
          heading = role === 'garland' ? -Math.PI / 2 : Math.atan2(dy - y, dx - x);
        }
      }
      // Ease out of the crowd when joining and walk back to the path on leaving.
      const p = was ?? { x: at.x, y: at.y, gone: at.gone ?? 0 };
      const gap = Math.hypot(x - p.x, y - p.y), step = Math.min(gap, dt * 2.6);
      if (gap) { p.x += (x - p.x) * step / gap; p.y += (y - p.y) * step / gap; p.gone += step; }
      const moving = gap - step > 0.03;
      if (!spot && !moving) { stepping.delete(id); return at; }
      stepping.set(id, p);
      return { ...at, ...p, moving, heading: moving ? Math.atan2(y - p.y, x - p.x) : heading,
        ...(!moving && spot.role === 'visit' && { seated: 'grass', slot: 0, site: { x, y } }) };
    },
  };
}
