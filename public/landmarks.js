import { WORKS, usersOf } from '../engine/landmarks.mjs';
import { place } from '../engine/roads.mjs';
import { exchange, outdoorExchanges } from '../engine/visits.mjs';
import { fishingStands } from './parish.js';
import { dayLink } from './record-links.js';
import { benchPoint, swingPoint } from './village-green.js';

export const makingLink = f => dayLink(f.minute) + (f.eventId ? '#event-' + f.eventId : '');
export const credit = f => 'Made by ' + f.byName + (f.helpers?.length ? ' with help from ' + f.helpers.join(', ') : '') + '.';
export function useNote(f) {
  if (f.lit) return f.lit.name + ' lit the lantern tonight.';
  if (!f.firstUse) return '';
  const names = f.firstUse.names.join(', ');
  return f.key === 'swing' ? 'First turn on the swing · ' + names :
    f.key === 'lantern' ? 'First lit by ' + names : 'First to sit here · ' + names;
}

// Small pieces of scenery, anchored to the actual site without adding road nodes or moving a door.
// Keep the peddler's pitch and the children's running ring clear on the green.
export function landmarkSite(map, f) {
  const p = map && place(map, f.site), work = WORKS.find(w => w.key === f.key);
  if (!p || !work) return null;
  const at = (dx, dy, w, d, a = 0) => ({ ...f, id: 'landmark-' + f.key, kind: 'landmark',
    name: work.title, stage: 2, x: p.x + dx, y: p.y + dy, w, d, a });
  switch (f.key) {
    case 'bench': {
      const [x, y] = benchPoint(p);
      return at(x - p.x, y - p.y, 1.65, 0.42);
    }
    case 'swing': {
      const [x, y] = swingPoint(p);
      return at(x - p.x, y - p.y, 1.36, 0.85);
    }
    case 'fingerpost': return at(-1.26, p.ry * 0.4, 0.88, 0.5);
    case 'wellseat': return at(-0.89, 0.95, 1.22, 0.42);
    case 'lantern': return at(0.92, -0.54, 0.55, 0.46);
    case 'scarecrow': return at(1.46 * Math.cos(p.a), 1.46 * Math.sin(p.a), 0.88, 0.44, p.a);
    case 'footbridge': {
      const a = Math.atan2(p.y - p.at[1], p.x - p.at[0]);
      return at(p.at[0] - p.x - 0.48 * Math.cos(a), p.at[1] - p.y - 0.48 * Math.sin(a), 1.43, 0.58, a);
    }
    case 'handrail': {
      const [x, y, a] = fishingStands(map, 1, p)[0];
      return at(x - p.x - 0.34 * Math.sin(a) - Math.cos(a), y - p.y + 0.34 * Math.cos(a) - Math.sin(a), 1.7, 0.35, a);
    }
  }
}

export function swingAt(now) {
  const angle = Math.sin(now * 0.0026) * 0.42;
  return { angle, y: 0.89 * Math.sin(angle), rise: 0.89 * (1 - Math.cos(angle)) };
}

// Both views use the same seats, exchange partners and swing clock. Only presentation moves.
// Keep the short walk from the ordinary arrival point separate from the simulated route.
export function createGatherings() {
  let sites = [], rider = null;
  const spots = new Map(), steps = new Map();
  return {
    get sites() { return sites; },
    get rider() { return rider; },
    update(map, world, people) {
      sites = (world?.landmarks || []).map(f => landmarkSite(map, f)).filter(Boolean);
      spots.clear(); rider = null;
      const pairs = outdoorExchanges(people);
      for (const a of people) {
        const pair = pairs.get(a.id);
        if (!pair?.initiator) {
          if (!pair && exchange(a.action)) spots.set(a.id, { gesture: 'watch' });
          continue;
        }
        const { kind: gesture, peer: b } = pair;
        const x = (a.position.x + b.position.x) / 2, y = (a.position.y + b.position.y) / 2;
        // Leave the arrival point open for a third visitor.
        const side = people.some(c => c !== a && c !== b && Math.hypot(c.position.x - x, c.position.y - y) < 0.45) ? 0.68 : 0;
        spots.set(a.id, { x: x - 0.19, y: y - side, heading: 0, gesture, peer: b.id });
        spots.set(b.id, { x: x + 0.19, y: y - side, heading: Math.PI, gesture: gesture === 'gift' ? 'receive' : 'listen', peer: a.id });
      }
      for (const site of sites) {
        if (!['bench', 'wellseat', 'swing'].includes(site.key)) continue;
        const users = usersOf(site, map, people, world.minute, pairs);
        users.forEach(({ id }, i) => {
          if (site.key === 'swing') rider = id;
          const slot = i - (users.length - 1) / 2;
          spots.set(id, { x: site.x + slot * 0.53, y: site.y + (site.key === 'swing' ? 0 : 0.078), heading: Math.PI / 2 + slot * 0.38,
            seated: site.key, slot, site });
        });
      }
      for (const id of steps.keys()) if (!people.some(a => a.id === id)) steps.delete(id);
    },
    place(id, p, dt, now, at) {
      const spot = spots.get(id), was = steps.get(id);
      if (spot?.gesture && (!spot.peer || at(spot.peer)?.moving)) return { ...p, gesture: 'watch' };
      if ((!spot || p.moving) && !was) return p;
      const target = !p.moving && spot || p, cur = was || { x: p.x, y: p.y, gone: p.gone || 0 };
      const dx = target.x - cur.x, dy = target.y - cur.y, gap = Math.hypot(dx, dy);
      const step = Math.min(gap, dt * (target === p ? 3 : 1.65));
      if (gap && gap < 7) { cur.x += dx * step / gap; cur.y += dy * step / gap; cur.gone += step; }
      else { cur.x = target.x; cur.y = target.y; }
      steps.set(id, cur);
      if (gap < 7 && gap - step > 0.015) return { ...p, ...cur, heading: Math.atan2(dy, dx), moving: true };
      if (target === p) { steps.delete(id); return p; }
      if (id !== rider) return { ...p, ...spot };
      const swing = swingAt(now);
      return { ...p, ...spot, y: spot.y + swing.y, rise: swing.rise, angle: swing.angle };
    },
  };
}
