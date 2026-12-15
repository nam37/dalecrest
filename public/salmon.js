import { salmonSeason, salmonStory } from '../engine/salmon.mjs';
import { riverEast, isWater, heightAt, WATER_LEVEL } from '../engine/terrain.mjs';
import { FRESH_LIFE } from '../engine/commodities.mjs';
import { hash2 } from '../engine/geom.mjs';

// Set the poles along the bank and leave a clear approach to the landing.
// Keep the same patch as people come and go, including while the net is out.
const equipment = new WeakMap();
export function bankLayout(map, bank) {
  if (equipment.has(map)) return equipment.get(map);
  const trees = map.trees.filter(([x, y]) => Math.hypot(x - bank.x, y - bank.y) < 9);
  const spots = [];
  for (const side of [-1, 1]) for (let step = 0; step <= 8; step++) {
    const y = bank.y + side * (1.7 + step * 0.4);
    for (const back of [1.3, 1.8, 2.3]) {
      const x = riverEast(map.terrain, y) - map.terrain.riverWidth / 2 - back;
      if ([-1, 0, 1].some(d => heightAt(map, x, y + d) < WATER_LEVEL + 0.12)) continue;
      const clear = Math.min(1, ...trees.map(([tx, ty, r]) =>
        Math.hypot(tx - x, Math.max(0, Math.abs(ty - y) - 0.9)) - r * 0.85));
      spots.push({ x, y, side, score: clear - step * 0.09 - back * 0.06 });
    }
  }
  spots.sort((a, b) => b.score - a.score);
  const poles = spots[0] ?? { x: bank.x, y: bank.y - 2, side: -1 };
  const baskets = spots.find(p => p.side !== poles.side) ?? { x: bank.x, y: bank.y - poles.side * 2 };
  const layout = { poles, baskets };
  equipment.set(map, layout);
  return layout;
}

// Sample the same river in both views. Distances are in village units and
// animation time is local to the viewer. Nothing here advances the village.
export function salmonScene(map, world, actors, time, night = false) {
  const phase = world && salmonSeason(world.minute);
  if (!phase || !map?.terrain?.river?.length) return;
  const bank = map.places.find(p => p.id === 'fishing-bank');
  if (!bank) return;
  const hall = map.places.find(p => p.id === 'hall');
  const { river, riverWidth } = map.terrain, t = time / 1000;
  const at = (y, offset) => {
    const x = riverEast(map.terrain, y);
    const dx = riverEast(map.terrain, y - 0.4) - x;
    return { x: x + offset, y, angle: Math.atan2(-0.4, dx) };
  };
  const fish = [], splashes = [], gulls = [];
  const start = river[0][1], length = river.at(-1)[1] - start;
  // Loose, staggered schools, from the downstream end towards the headwaters.
  for (let i = 0; i < phase.schools; i++) {
    const y = start + length - ((i + 0.58) * length / phase.schools + t * 0.72) % length;
    for (let j = 0; j < phase.size; j++) {
      const seed = hash2(map.seed, i, j);
      const side = (seed - 0.5) * riverWidth * 0.35 + Math.sin(t * 1.7 + j) * 0.09;
      fish.push({ ...at(y + j * 0.46, side), red: seed < 0.27, wag: Math.sin(9 * t + seed * 62), height: 0 });
    }
  }
  // A surfacing fish follows a short arc. The ring stays where it landed.
  const age = t % phase.interval, turn = Math.floor(t / phase.interval);
  const pool = bank.y + (hash2(map.seed, turn, 13) - 0.5) * 8;
  const side = (hash2(map.seed, turn, 19) - 0.5) * 1.8;
  if (time && age < 1.9) {
    // A jump clears about 0.9 m and travels 2.6 m upstream.
    const u = age / 0.72, travel = 0.65;
    fish.push({ ...at(pool - u * travel, side), red: turn % 3 === 0, wag: Math.sin(14 * age),
      height: u < 1 ? 0.9 * u * (1 - u) : 0, pitch: u < 1 ? Math.atan(0.9 / travel * (1 - 2 * u)) : 0,
      fade: Math.min(1, age * 5, (1.9 - age) * 2) });
    if (u >= 1) splashes.push({ ...at(pool - travel, side), age: (age - 0.72) / 1.18 });
  }
  const netter = actors.find(a => a.action?.salmonNet);
  if (netter?.action.phase === 'working' && time) {
    // In step with the figure raising the handle.
    const lift = ((t + actors.indexOf(netter) * 1.7) * 1.45 + Math.PI * 0.5) % (Math.PI * 2);
    if (lift < 1.6) splashes.push({ ...at(bank.y, -riverWidth * 0.37), age: lift / 1.6 });
  }
  if (!night) for (let i = 0; i < (phase.size >= 3 ? 3 : 2); i++) {
    const a = t * (0.36 + 0.06 * i) + i * 2.4;
    gulls.push({ x: bank.x + 2 + Math.cos(a) * (3 + i), y: bank.y + Math.sin(a) * 4,
      height: 3.3 + i * 0.6 + Math.sin(2 * a) * 0.38, angle: a + Math.PI / 2, flap: Math.sin(6 * t + i) });
  }
  const latest = world.salmonRun?.latest;
  const fresh = latest && world.freshFood?.fish?.find(b => b.expires === latest.minute + FRESH_LIFE);
  const basket = Math.min(fresh?.quantity ?? 0, latest?.portions ?? 0);
  const curers = actors.filter(a => a.action?.job === 'cureFish' && a.action.target === 'hall' &&
    a.action.phase === 'working' && !a.action.carrying && !a.action.queued);
  const curing = curers.reduce((n, a) => n + (a.action.largeCure ? 4 : 2), 0);
  const rack = hall && { x: hall.x + Math.sin(hall.a) * (hall.d / 2 + 2.1),
    y: hall.y - Math.cos(hall.a) * (hall.d / 2 + 2.1), count: Math.min(6, curing, world.supplies.fish) };
  return { fish, splashes, gulls, ...bankLayout(map, bank), basket, rack, drying: !netter, t };
}

export function atRun(map, world, x, y) {
  if (!world || !map || !salmonSeason(world.minute)) return false;
  const bank = map.places.find(p => p.id === 'fishing-bank');
  if (!bank) return false;
  const { poles, baskets } = bankLayout(map, bank);
  return isWater(map, x, y) || [bank, poles, baskets].some(p => Math.hypot(x - p.x, y - p.y) < 1.3);
}

// A small read-only card shared by the plan and walking views.
export function riverCard(canvas) {
  let card, timer, last, pointer;
  function hide() {
    clearTimeout(timer);
    timer = null;
    pointer = null;
    if (card) card.hidden = true;
  }
  function show(e, world) {
    pointer = e;
    const story = world && salmonStory(world);
    if (!story) return hide();
    if (!card) {
      card = document.createElement('aside');
      card.className = 'river-card';
      card.setAttribute('role', 'tooltip');
      canvas.parentElement.append(card);
    }
    const text = [story.phase, story.total, story.detail].join('|');
    if (text !== last) {
      last = text;
      card.replaceChildren();
      for (const [tag, words] of [['small', 'Salmon run · ' + story.phase], ['strong', story.total],
        ['span', story.description], ['span', story.detail]]) {
        const node = document.createElement(tag);
        node.textContent = words;
        card.append(node);
      }
    }
    card.hidden = false;
    const box = canvas.parentElement.getBoundingClientRect();
    const x = e.clientX - box.left, y = e.clientY - box.top;
    card.style.left = Math.max(6, Math.min(box.width - card.offsetWidth - 6, x + 14)) + 'px';
    card.style.top = Math.max(6, Math.min(box.height - card.offsetHeight - 6,
      y > card.offsetHeight + 20 ? y - card.offsetHeight - 14 : y + 18)) + 'px';
    if (e.pointerType === 'touch' && !timer) timer = setTimeout(() => { timer = null; hide(); }, 5500);
  }
  return { show, hide, refresh(world) { if (pointer) show(pointer, world); }, dispose() { hide(); card?.remove(); } };
}
