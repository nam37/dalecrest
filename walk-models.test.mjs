import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { Box3, Color, Matrix4, MeshLambertMaterial, Raycaster, Scene, Vector3 } from 'three';
import { createAppearance } from './engine/appearance.mjs';
import { WATER_LEVEL } from './engine/terrain.mjs';
import { sunDay } from './engine/seasons.mjs';
import { HALF } from './engine/roads.mjs';
import { inPoly, rectPoly, segDist } from './engine/geom.mjs';
import { CARTING, REAPING } from './public/touches.js';
import { portraitFeatures } from './public/portrait.js';
import { aprons } from './public/resident-pose.js';
import { petCoats } from './public/pets.js';

// Resolve the same URLs as the Walk entry point without a running village.
const root = new URL('./', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(spec, context, next) {
    if (spec === '/vendor/three.module.min.js') return next('three', context);
    if (spec.startsWith('/engine/')) return next(${JSON.stringify(root)} + spec.slice(1), context);
    if (spec.startsWith('/') && context.parentURL?.startsWith(${JSON.stringify(root)})) return next(${JSON.stringify(root)} + 'public' + spec, context);
    return next(spec, context);
  }`));
const { figureKey, makeFigure, poseFigure } = await import('./public/figure.js');
const { makeDog, poseDog } = await import('./public/walk-dog.js');
const { makeCat, poseCat } = await import('./public/walk-cat.js');
const { makeLivestock, poseLivestock } = await import('./public/walk-livestock.js');
const { riverModels } = await import('./public/walk-salmon.js');
const { woodland } = await import('./public/walk-woods.js');
const { buildWayside, detailBatch } = await import('./public/walk-wayside.js');
const { buildCountryside } = await import('./public/walk-countryside.js');
const { buildBarley } = await import('./public/walk-barley.js');

test('Walk barley follows sloping fields, keeps the track clear and is cut in strips before carting', () => {
  const field = { kind: 'field', id: 'fields', x: 12, y: 10, a: -2.1, w: 13, d: 7.4, stage: 2 };
  const map = { seed: 13, places: [field, { ...field, id: 'new', stage: 1 }], nodes: [[6, 13.5], [10.2, 11]],
    edges: [[0, 1, 'track']] };
  const ground = (x, z) => 0.05 * x - 0.014 * z;
  const crop = buildBarley(map, ground);
  assert.equal(crop.object.children.length, 2);
  const [rows, bundles] = crop.object.children, m = new Matrix4();
  function season(day, snow = 0) {
    let minute = 720;
    while (minute < 800 * 1440 && (sunDay(minute) - 1) % 365 + 1 !== day) minute += 1440;
    assert.ok(minute < 800 * 1440);
    crop.season(minute, snow);
    return minute;
  }
  const heights = () => Array.from({ length: rows.count }, (_, i) => {
    rows.getMatrixAt(i, m);
    return new Vector3().setFromMatrixScale(m).y;
  });
  season(125);
  const sprouts = heights();
  assert.ok(rows.visible && rows.count && !bundles.visible);
  season(REAPING[0]);
  const ripe = heights(), outline = rectPoly(field);
  assert.ok(ripe.every((h, i) => h > sprouts[i]));
  for (let i = 0; i < rows.count; i++) {
    rows.getMatrixAt(i, m);
    const { x, y, z } = new Vector3().setFromMatrixPosition(m);
    assert.ok(inPoly([x, z], outline));
    assert.ok(Math.abs(ground(x, z) - y) < 0.01);
    assert.ok(segDist([x, z], ...map.nodes).d > HALF.track + 0.14);
  }
  season((REAPING[0] + REAPING[1]) / 2);
  const half = heights();
  assert.ok(half.some(h => h > 0.25) && half.some(h => h < 0.1));
  assert.ok(bundles.visible && bundles.count);
  const first = bundles.count;
  season(REAPING[1]);
  assert.ok(heights().every(h => h < 0.1) && bundles.count > first);
  season(CARTING[1]);
  assert.ok(rows.visible && !bundles.visible);
  season(350);
  assert.ok(!rows.visible && !bundles.visible);
  season(150, 0.5);
  assert.ok(!rows.visible && !bundles.visible);
  season(REAPING[0]);
  assert.deepEqual(heights(), ripe);
  const wind = { toward: [1, 0], strength: 0.4 };
  crop.focus({ position: new Vector3(100, 2, 100) }, wind, 1000);
  assert.ok(!rows.visible);
  crop.focus({ position: new Vector3(12, 2, 10) }, wind, 0);
  assert.ok(rows.visible);
});

test('Walk roots follow sloping earth and reed heads stay above water through snow and thaw', () => {
  const landscape = {
    roots: [{ x: 1, y: 2, u: 1.4, v: 1.7, width: 0.09 }],
    rocks: [{ x: 2, y: 2, r: 0.2, angle: 0.6, tint: 0.3 }],
    rushes: [{ x: 1, y: 5, h: 0.52, tint: 0.68, angle: 0.46 }],
  };
  const ground = (x, y) => 0.55 + x * 0.11 - y * 0.22;
  const batch = detailBatch(() => new MeshLambertMaterial());
  const season = buildCountryside(landscape, ground, batch);
  const [roots, stones, blades, stems, heads] = batch.object.children;
  const at = (mesh, x = 0, y = 0) => {
    const m = new Matrix4();
    mesh.getMatrixAt(0, m);
    return new Vector3(x, y, 0).applyMatrix4(m);
  };
  for (const snow of [0, 1, 0]) {
    season({ lush: 1 - snow }, c => c, snow);
    assert.equal(roots.visible, !snow);
    assert.ok(at(roots).distanceTo(new Vector3(1, ground(1, 2), 2)) < 1e-6);
    assert.ok(at(roots, 1).distanceTo(new Vector3(1.4, ground(1.4, 1.7), 1.7)) < 1e-6);
    assert.ok(Math.abs(at(stones).y - ground(2, 2)) < 0.02);
    assert.ok(at(blades).y < WATER_LEVEL && at(heads).y > WATER_LEVEL);
    assert.ok(at(stems, 0, 0.5).distanceTo(at(heads)) < 1e-6);
  }
});

test('wayside plants sit on sloping ground and lose their flowers and mushrooms under snow', () => {
  const patch = {
    stones: [{ x: 1, y: 2, angle: 0.2, w: 0.1, h: 0.13, tint: 0.34 }],
    tufts: [{ x: 2, y: 4, h: 0.21, tint: 0.8, bloom: true }],
    briars: [{ x: 3, y: 1, r: 0.3, tint: 0.5 }],
    sticks: [{ a: [3, 1], b: [3.4, 1.2], radius: 0.032 }],
    fungi: [{ x: 1, y: 3, r: 0.08, tint: 0.2 }],
  };
  const ground = (x, y) => 2 + 0.1 * x - 0.25 * y;
  const plants = buildWayside(patch, null, ground, () => new MeshLambertMaterial());
  const meshes = plants.object.children;
  const summer = { leaf: 1, turn: 0, lush: 1 };
  plants.season(summer, c => c, 0);
  for (const mesh of meshes) {
    const matrix = new Matrix4();
    mesh.getMatrixAt(0, matrix);
    const { x, y, z } = new Vector3().setFromMatrixPosition(matrix);
    assert.ok(mesh.isInstancedMesh && mesh.visible && Math.abs(y - ground(x, z)) < 0.24);
  }
  plants.season({ leaf: 0, turn: 0, lush: 0.25 }, c => c, 1);
  assert.ok(meshes.filter(mesh => !mesh.visible).length >= 4);
  plants.season(summer, c => c, 0);
  assert.ok(meshes.every(mesh => mesh.visible));
});

// Only the painted material needs a canvas. Geometry and joint transforms are real Three objects.
function withCanvas(t) {
  const context = { fillRect() {}, beginPath() {}, moveTo() {}, quadraticCurveTo() {}, stroke() {}, ellipse() {}, arc() {}, fill() {} };
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  t.after(() => { delete globalThis.document; });
}

function bounds(model) {
  const box = new Box3(), point = new Vector3();
  model.updateMatrixWorld();
  model.traverseVisible(m => {
    if (!m.isMesh) return;
    for (let i = 0; i < m.geometry.attributes.position.count; i++) {
      box.expandByPoint(m.getVertexPosition(i, point).applyMatrix4(m.matrixWorld));
    }
  });
  return box;
}

test('Walk follows the saved portrait profile even when the roster or actor id changes', t => {
  withCanvas(t);
  const appearance = createAppearance({ id: 'agnes' });
  const actor = { id: 'agnes', appearance };
  const other = { ...actor, appearance: { ...appearance, seed: 'mabel' } };
  const face = (a, index) => makeFigure(a, index).userData.rig.head.children.find(m => m.material.map);
  const agnes = face(actor, 0), mabel = face(other, 1);
  assert.deepEqual(agnes.geometry.attributes.position.array, face({ id: 'new-id', appearance }, 7).geometry.attributes.position.array);
  assert.equal(agnes.material.color.getHexString(), appearance.skin[0].slice(1));
  assert.ok(portraitFeatures(other).chin > portraitFeatures(actor).chin);
  assert.ok(bounds(mabel).min.y < bounds(agnes).min.y, 'the longer chin survives identical colours and headwear');
  assert.notEqual(agnes.material.map, mabel.material.map, 'only one of these faces has freckles');
  assert.equal(portraitFeatures({ id: 'thomas', sex: 'm' }).stubble, true);
  assert.equal(portraitFeatures({ id: 'thomas', sex: 'm', child: true }).stubble, false);
  for (const change of [{ child: true }, { trade: 'mill' }, { sex: 'm' }, { appearance: other.appearance }]) {
    assert.notEqual(figureKey(actor), figureKey({ ...actor, ...change }));
  }
  assert.notEqual(figureKey({ id: 'agnes' }), figureKey({ id: 'agnes', arrived: 900 }));
});

test('saved hair, fabric, headwear and trade apron appear on the meshes', t => {
  withCanvas(t);
  const appearance = { ...createAppearance({ id: 'hugh' }), headwear: 'bare' };
  const actor = { id: 'visitor', appearance, trade: 'bake' };
  const { head, body, tunic } = makeFigure(actor, 3).userData.rig;
  function uses(mesh, hex) {
    const colors = mesh.geometry.attributes.color, color = new Color();
    for (let i = 0; i < colors.count; i++) {
      if (color.fromBufferAttribute(colors, i).getHexString() === hex.slice(1)) return true;
    }
    return false;
  }
  assert.ok(uses(body, appearance.cloth[0]));
  assert.ok(uses(tunic, aprons.bake));
  assert.ok(head.children.some(m => m.geometry.attributes.color && uses(m, appearance.hair[0])));
  const hat = makeFigure({ ...actor, appearance: { ...appearance, headwear: 'straw' } }, 3).userData.rig.head;
  assert.ok(bounds(hat).max.z > bounds(head).max.z, 'the brim extends past the hair');
});

test('a villager can sit, swing, walk and return to work with the same rig', t => {
  withCanvas(t);
  const figure = makeFigure({ id: 'mabel', trade: 'bake' }, 1), rig = figure.userData.rig;
  const pose = state => poseFigure(figure, { now: 1000, dt: 1, moving: false, gone: 0, ...state });
  pose({});
  const standing = bounds(figure);
  assert.ok(Math.abs(standing.min.y) < 0.001);
  for (const seated of ['bench', 'swing', 'wellseat']) {
    pose({ seated });
    const sitting = bounds(figure);
    assert.ok(sitting.max.y < standing.max.y - 0.05);
    assert.ok(Math.abs(sitting.min.y) < 0.005);
    assert.ok(rig.lap.visible && !rig.tunic.visible);
  }
  for (let i = 0; i < 16; i++) {
    pose({ moving: true, gone: i * Math.PI / 72 });
    assert.ok(Math.abs(bounds(figure).min.y) < 0.001, 'one boot touches the ground through each step');
  }
  pose({ moving: true, gone: 0.1, carry: 'basket' });
  assert.ok(!rig.lap.visible && rig.tunic.visible);
  assert.ok(rig.tunic.morphTargetInfluences[0] > 0);
  pose({ working: true, job: 'bake' });
  assert.equal(rig.held, 'peel');
  assert.equal(rig.tools.get('peel').parent, rig.arms[0].elbow);
  assert.equal(rig.tools.get('basket').visible, false);
  pose({});
  assert.deepEqual(bounds(figure), standing);
});

test('dogs keep their paws on the ground at rest and trot in diagonal pairs', () => {
  for (const coat of petCoats.dog) {
    const dog = makeDog(coat);
    poseDog(dog, { lying: false }, 1200, true);
    const standing = bounds(dog.animal);
    assert.ok(Math.abs(standing.min.y) < 0.001);
    poseDog(dog, { lying: true }, 2400, false);
    const resting = bounds(dog.animal);
    assert.ok(Math.abs(resting.min.y) < 0.002 && resting.max.y < standing.max.y);
    assert.ok(dog.paws.visible && resting.max.x > 0.15);
    poseDog(dog, { moving: true, gone: 0.05 }, 3200, false);
    assert.equal(dog.paws.visible, false);
    const angles = dog.legs.map(leg => leg.rotation.z);
    assert.ok(angles[0] > 0 && angles[0] === angles[3] && angles[1] === -angles[0] && angles[2] === angles[1]);
    poseDog(dog, { moving: true, gone: 0.07 }, 4100, true);
    assert.deepEqual(bounds(dog.animal), standing);
  }
});

test('cats tuck their feet and tail on the doorstep and use a four-beat walk at night', () => {
  for (const coat of petCoats.cat) {
    const cat = makeCat(coat);
    poseCat(cat, { lying: true }, 0, true);
    const resting = bounds(cat.animal);
    assert.ok(Math.abs(resting.min.y) < 0.001);
    assert.ok(cat.paws.visible && !cat.tail.visible && cat.legs.every(l => !l.visible));
    poseCat(cat, { moving: false }, 0, true);
    const standing = bounds(cat.animal);
    assert.ok(standing.max.y > resting.max.y && standing.min.x < resting.min.x);
    assert.ok(!cat.paws.visible && cat.tail.visible && cat.legs.every(l => l.visible));
    for (let i = 0; i < 16; i++) {
      poseCat(cat, { moving: true, gone: i * Math.PI / 192 }, i * 100, false);
      assert.ok(Math.abs(bounds(cat.animal).min.y) < 0.001, 'a paw stays grounded');
    }
    assert.equal(new Set(cat.legs.map(l => l.rotation.z)).size, 4);
    poseCat(cat, { moving: true, gone: 0.2 }, 3100, true);
    assert.deepEqual(bounds(cat.animal), standing);
    poseCat(cat, { lying: true }, 4300, true);
    assert.deepEqual(bounds(cat.animal), resting);
  }
});

test('grazers reach the grass and keep their supporting hooves planted through every step', t => {
  withCanvas(t);
  for (const kind of ['sheep', 'ram', 'lamb', 'cattle', 'ox', 'pony']) {
    const model = makeLivestock(kind);
    model.animal.traverse(m => {
      if (m.isMesh) for (const attr of Object.values(m.geometry.attributes)) assert.ok(attr.array.every(Number.isFinite), kind);
    });
    poseLivestock(model, {}, 0, true);
    const standing = bounds(model.animal);
    assert.ok(bounds(model.head).min.y > 0.1, kind);
    poseLivestock(model, { graze: 1 }, 1700, false);
    model.animal.updateMatrixWorld();
    const reach = bounds(model.head).min.y;
    assert.ok(reach > 0 && reach < 0.012, kind + ' muzzle at ' + reach);
    for (let i = 0; i < 16; i++) {
      poseLivestock(model, { moving: true, gone: i * Math.PI / 128 }, i * 80, false);
      assert.ok(Math.abs(bounds(model.animal).min.y) < 0.001, kind);
    }
    poseLivestock(model, { moving: true, gone: 0.1 }, 2200, true);
    assert.deepEqual(bounds(model.animal), standing, 'reduced motion resets the whole rig');
  }
});

test('the pack comes off when the pony stops to graze', () => {
  const pony = makeLivestock('pony', 1);
  poseLivestock(pony, { laden: true }, 0, true);
  const packed = bounds(pony.animal);
  poseLivestock(pony, { graze: 1, laden: false }, 0, true);
  assert.equal(pony.load.visible, false);
  assert.ok(bounds(pony.animal).max.z < packed.max.z);
  poseLivestock(pony, { laden: true }, 0, true);
  assert.deepEqual(bounds(pony.animal), packed);
});

test('Walk trunks meet the ground and reach the centre of the canopy at both viewing distances', () => {
  const ground = 1.25;
  // The broadleaf by the sheep pasture, an orchard tree and a fir.
  for (const tree of [[81.2, 38.2, 1.1, 0], [90, 60, 0.66, 0], [32, 18, 1.2, 1]]) {
    const [x, z] = tree;
    const woods = woodland([tree], 26133, () => ground);
    const [trunk, crown] = woods.object.children;
    const stem = new Box3().setFromObject(trunk);
    assert.ok(Math.abs(stem.min.y - ground) < 1e-5);
    // A low lobe off to one side can overlap the trunk's bounding box and still leave a gap.
    const ray = new Raycaster(new Vector3(x, ground, z), new Vector3(0, 1, 0));
    for (const distance of [3, 60, 3]) {
      woods.focus({ position: new Vector3(x, ground, z + distance) });
      const [underside] = ray.intersectObject(crown);
      assert.ok(underside && underside.point.y < stem.max.y, `gap at ${x}, ${z} from distance ${distance}`);
    }
  }
});

test('seasonal river meshes fit the peak run, the catch and the gulls, and clear between frames', () => {
  const scene = new Scene(), render = riverModels(scene, () => 0);
  const root = scene.children[0], bank = { x: 2, y: 3 };
  const run = { poles: bank, baskets: bank, rack: { ...bank, count: 6 }, basket: 8, t: 1, drying: true,
    fish: Array.from({ length: 26 }, (_, i) => ({ ...bank, angle: i, pitch: 0.6, wag: 0.9, height: i ? 0 : 0.2 })),
    splashes: [{ ...bank, age: 0.2 }], gulls: [0, 1, 2].map(angle => ({ ...bank, angle, height: 4, flap: 1 })) };
  render(run);
  for (const mesh of root.children) {
    assert.ok(mesh.count <= mesh.instanceMatrix.count);
    assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
    assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
  }
  const [bodies, tails] = root.children.filter(mesh => mesh.count === 40);
  const body = new Matrix4(), tail = new Matrix4();
  bodies.getMatrixAt(14, body); tails.getMatrixAt(14, tail);
  const wrist = new Vector3(-0.062, 0, 0).applyMatrix4(body);
  assert.ok(wrist.distanceTo(new Vector3().setFromMatrixPosition(tail)) < 1e-6, 'the fork stays attached during a leap');
  render({ ...run, fish: [], gulls: [], rack: null, basket: 0 });
  assert.equal(bodies.count + tails.count, 0);
  render(null);
  assert.equal(root.visible, false);
});
