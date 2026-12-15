import test from 'node:test';
import assert from 'node:assert/strict';
import { createVillage } from './sim.mjs';
import { inPoly, rectPoly, segDist } from './engine/geom.mjs';
import { HALF, touch } from './engine/roads.mjs';
import { isWater } from './engine/terrain.mjs';
import { doorOf, parishLayout } from './public/parish.js';
import { waysideLayout } from './public/wayside.js';

test('each finished yard runs from the door around the wall to the path on the stored map', () => {
  const { map } = createVillage(26111);
  const before = JSON.stringify(map), parish = parishLayout(map);
  const details = waysideLayout(map, parish);
  assert.equal(JSON.stringify(map), before);
  assert.equal(waysideLayout(map, parish), details);
  const copy = JSON.parse(before);
  assert.deepEqual(waysideLayout(copy, parishLayout(copy)), details);
  const homes = map.places.filter(p => p.kind === 'cottage' && p.stage === 2);
  assert.equal(details.yards.length, homes.length);
  assert.ok(details.yards.some(y => y.path.length > 3), 'include a gable facing a lane');
  for (const p of homes) {
    const { path, pile } = details.yards.find(y => y.id === p.id);
    const { along, side } = doorOf(p);
    const c = Math.cos(p.a), s = Math.sin(p.a);
    assert.deepEqual(path[0], [p.x + along * c - side * p.d / 2 * s, p.y + along * s + side * p.d / 2 * c]);
    assert.ok(path.includes(p.at));
    const track = map.edges.find(([a, b, kind]) => kind === 'track' && (a === p.node || b === p.node));
    if (track) {
      assert.equal(details.yardTracks.get(map.nodes[track[0]]), map.nodes[track[1]]);
      assert.equal(path.at(-1), map.nodes[track[0] === p.node ? track[1] : track[0]]);
    }
    assert.equal(pile, parish.piles.find(q => q.id === p.id));
    const walls = rectPoly(p, -0.01);
    for (let i = 1; i < path.length; i++) for (let k = 1; k <= 10; k++) {
      const at = path[i].map((u, j) => u * k / 10 + path[i - 1][j] * (1 - k / 10));
      assert.ok(!inPoly(at, walls));
    }
  }
  homes[0].stage = 1;
  touch(map);
  const building = waysideLayout(map, parishLayout(map));
  assert.ok(!building.yards.some(y => y.id === homes[0].id));
  assert.deepEqual(building.yards, details.yards.slice(1));
});

test('the fringe follows stands of trees and keeps planting out of water, gardens and ways', () => {
  for (const seed of [7, 26111]) {
    const { map } = createVillage(seed), parish = parishLayout(map);
    const { tufts, briars, verges, margins, sticks, fungi } = waysideLayout(map, parish);
    assert.ok(tufts.some(t => t.bloom) && briars.length && verges.length && margins.length && sticks.length && fungi.length);
    const plots = [...parish.gardens, ...parish.piles, parish.bench].filter(Boolean).map(p => rectPoly(p));
    for (const { x, y, r } of [...tufts, ...briars, ...fungi, ...verges]) {
      const pt = [x, y];
      assert.ok(!isWater(map, x, y, 0.65));
      assert.ok(!plots.some(plot => inPoly(pt, plot)));
      assert.ok(map.edges.every(([a, b, kind]) => segDist(pt, map.nodes[a], map.nodes[b]).d >= HALF[kind] + (r ?? 0)));
    }
    map.trees = map.trees.slice(0, 1);
    touch(map);
    const open = waysideLayout(map, parishLayout(map));
    assert.ok(!open.margins.length && !open.briars.length && !open.sticks.length && !open.fungi.length);
  }
});
