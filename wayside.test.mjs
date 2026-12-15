import test from 'node:test';
import assert from 'node:assert/strict';
import { createVillage } from './sim.mjs';
import { inPoly, rectPoly, segDist } from './engine/geom.mjs';
import { bridgeDecks, HALF, touch } from './engine/roads.mjs';
import { isWater, riverDistance } from './engine/terrain.mjs';
import { doorOf, fishingStands, parishLayout } from './public/parish.js';
import { bankLayout } from './public/salmon.js';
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

test('field margins appear with cultivation and leave the furrows and approach tracks clear', () => {
  const { map } = createVillage(26111);
  const fields = map.places.filter(p => p.kind === 'field');
  function survey(stage) {
    for (const field of fields) field.stage = stage;
    touch(map);
    return waysideLayout(map, parishLayout(map)).landscape;
  }
  const staked = survey(0), ploughed = survey(1), established = survey(2);
  assert.ok(!staked.strips.length && !staked.hedges.length);
  assert.ok(ploughed.strips.length && !ploughed.hedges.length);
  assert.ok(established.strips.length && established.hedges.length);
  for (const { x, y, r = 0 } of [...established.strips, ...established.hedges]) {
    const p = [x, y];
    assert.ok(fields.some(f => inPoly(p, rectPoly(f, 0.8))));
    assert.ok(fields.every(f => !inPoly(p, rectPoly(f, r))));
    assert.ok(map.edges.every(([a, b, kind]) => segDist(p, map.nodes[a], map.nodes[b]).d >= HALF[kind] + r));
  }
});

test('only mature trees have roots and removing a tree clears its entire base', () => {
  const { map } = createVillage(7), parish = parishLayout(map);
  const { bases, roots } = waysideLayout(map, parish).landscape;
  assert.equal(bases.length, map.trees.length + parish.appleTrees.length);
  const mature = new Set(bases.filter(b => b.r >= 0.85).map(b => [b.x, b.y].join()));
  assert.ok(roots.length && roots.every(({ x, y }) => mature.has([x, y].join())));
  const { x, y } = roots[0];
  map.trees = map.trees.filter(([u, v]) => u !== x || v !== y);
  touch(map);
  const next = waysideLayout(map, parishLayout(map)).landscape;
  assert.ok([...next.bases, ...next.roots].every(t => t.x !== x || t.y !== y));
});

test('river planting follows both banks and leaves the bridge, mill and fishing landings open', () => {
  for (const seed of [7, 26111]) {
    const { map } = createVillage(seed);
    const { bars, rushes, rocks, landings } = waysideLayout(map, parishLayout(map)).landscape;
    const banks = map.places.filter(p => p.kind === 'fishing');
    assert.deepEqual(landings, banks.map(p => ({ from: p.at, spots: fishingStands(map, 5, p) })));
    for (const side of [-1, 1]) {
      assert.ok(bars.some(b => b.side === side && b.gravel) && bars.some(b => b.side === side && !b.gravel));
    }
    const mill = map.places.find(p => p.kind === 'mill');
    const gear = bankLayout(map, banks.find(p => p.id === 'fishing-bank'));
    const decks = bridgeDecks(map).map(({ A, ux, uy, from, to }) =>
      [from, to].map(d => [A[0] + ux * d, A[1] + uy * d]));
    const offset = t => riverDistance(map, t.x, t.y) - map.terrain.riverWidth / 2;
    assert.ok(rocks.some(t => offset(t) < 1));
    assert.ok(rushes.length && rushes.every(t => offset(t) > 0 && offset(t) < 1.25));
    for (const { x, y, r = 0 } of [...rocks, ...rushes]) {
      assert.ok(decks.every(([a, b]) => segDist([x, y], a, b).d >= 0.93 + r));
      assert.ok(Math.hypot(x - mill.x, y - mill.y) >= mill.d / 2 + 1.18 + r);
      assert.ok([gear.poles, gear.baskets].every(p => Math.hypot(x - p.x, y - p.y) >= 0.69 + r));
      for (const { from, spots } of landings) {
        assert.ok(spots.every(p => segDist([x, y], from, p).d >= 0.55 + r));
        assert.ok(segDist([x, y], spots[0], spots.at(-1)).d >= 0.68 + r);
      }
    }
  }
});
