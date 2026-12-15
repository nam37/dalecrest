import test from 'node:test';
import assert from 'node:assert/strict';
import { createVillage } from './sim.mjs';
import { segDist } from './engine/geom.mjs';
import { festivalDressing } from './public/festival-green.js';
import { createGatherings, landmarkSite } from './public/landmarks.js';
import { playRing } from './public/parish.js';
import { crownRadius, swingHeight, villageGreen } from './public/village-green.js';

test('the Green follows saved routes without changing the village or inventing landmarks', () => {
  const { map, world } = createVillage(26111);
  const saved = JSON.stringify(map);
  const green = villageGreen(map);
  assert.equal(JSON.stringify(map), saved);
  assert.deepEqual(green, villageGreen(JSON.parse(saved)));
  const { lawn, well, entries, stones } = green;
  assert.ok(entries.has(map.nodes[lawn.node]) && entries.has(map.nodes[well.node]));
  assert.ok(stones.length && stones.every(s => Math.hypot(s.x - well.x, s.y - well.y) < 1.4));
  const gatherings = createGatherings();
  gatherings.update(map, world, []);
  assert.deepEqual(gatherings.sites, []);
  assert.equal(festivalDressing(lawn, { contributions: [] }), undefined);
});

test('the rough stays off paths and out of the gathering space, with the ash outside the play ring', () => {
  for (const seed of [26111, 7, 4242]) {
    const { map } = createVillage(seed);
    const { ash, tufts, lawn, bench } = villageGreen(map);
    const ring = playRing(map);
    assert.ok(Math.hypot(ash.x - ring.x, ash.y - ring.y) > Math.max(ring.rx, ring.ry) + 0.5);
    const seat = landmarkSite(map, { key: 'bench', site: lawn.id });
    assert.deepEqual(bench, [seat.x, seat.y]);
    assert.ok(tufts.some(t => t.bloom));
    for (const { x, y } of tufts) {
      assert.ok(Math.hypot(x - seat.x, y - seat.y) > 1);
      assert.ok(Math.hypot(x - lawn.x - 0.52, y - lawn.y - 0.12) > 1.6);
      assert.ok(map.edges.every(([a, b]) => segDist([x, y], map.nodes[a], map.nodes[b]).d >= 0.38));
    }
  }
});

test('the permanent ash supports a future swing and leaves the festival line clear in all seasons', () => {
  const { map } = createVillage(26111);
  const { ash, lawn } = villageGreen(map);
  const swing = landmarkSite(map, { key: 'swing', site: lawn.id });
  assert.deepEqual(ash.swing, [swing.x, swing.y]);
  assert.ok(ash.wood.some(({ a, b }) => a[1] === swingHeight && b[1] === swingHeight &&
    ash.x + a[0] < swing.x - 0.1 && ash.x + b[0] > swing.x + 0.1 &&
    ash.y + a[2] === swing.y && ash.y + b[2] === swing.y));
  const line = festivalDressing(lawn, { contributions: Array(20).fill({ task: 'garland' }) });
  const west = line.point(0).x;
  assert.ok(west > swing.x + swing.w / 2);
  for (const { at, r, tint } of ash.leaves) {
    assert.equal(crownRadius(r, tint, 0), 0);
    assert.ok(ash.x + at[0] + crownRadius(r, tint, 1) < west);
  }
});
