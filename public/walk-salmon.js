import * as THREE from '/vendor/three.module.min.js';
import { WATER_LEVEL } from '../engine/terrain.mjs';

import { ModelPart } from './walk-model.js';

const silver = '#dce8e4', white = '#fffef0', slate = '#3b4a58';
const tailBase = -62;

function fishBody() {
  const fish = new ModelPart();
  const rows = [[-67, 0, 0], [tailBase, 7, 5], [-44, 10, 7], [-25, 16, 11], [0, 21, 15],
    [23, 22, 16], [42, 19, 14], [53, 17, 13], [70, 11, 9], [84, 5, 4], [86, 0, 0]];
  fish.surface(rows, 16, ([x, h, w], a) => {
    const t = -Math.cos(a);
    const tint = x <= tailBase ? '#63878a' : t > 0.65 ? '#53767c' : t > 0.25 ? '#95aca8' : t < -0.35 ? white : silver;
    return [x, t * h, w * Math.sin(a), tint];
  });
  fish.profile('#587679', [[14, 13, 2, 0], [22, 12, 2, -4], [34, 3, 1, -16], [36, 0, 0, -20]], 6);
  fish.profile('#607c81', [[-20, 0, 0, -46], [-15, 6, 1, -36], [-9, 10, 2, -28]], 6);
  for (const s of [-1, 1]) {
    fish.oval('#d5a470', [62, 4, s * 10.5], [5, 5, 2]);
    fish.oval('#191f26', [62, 4, s * 12], [3.4, 3.4, 1.5]);
    fish.oval('#6f898a', [29, -8, s * 15], [15, 4.7, 2.1], 0.41);
    for (const [x, y, z] of [[-23, 6, 10.6], [-13, 10, 11], [0, 5, 14.4], [9, 13, 12], [21, 6, 15.5], [35, 10, 12.8]]) {
      fish.oval('#2f4b52', [x, y, s * z], [1.75, 1.5, 0.85]);
    }
  }
  return fish;
}

// A forked tail with a narrow wrist, pivoted at the end of the body.
function fishTail(part, x = 0) {
  part.surface([[-24, -43, 0], [-19, -38, 7], [-12, -28, 12], [-6, -16, 18],
    [0, -11, 16], [6, -16, 18], [12, -28, 12], [19, -38, 7], [24, -43, 0]], 8,
    ([y, centre, r], a) => [x + centre + r * Math.cos(a), y, r * Math.sin(a) * 0.21,
      Math.cos(a) < -0.6 ? '#384c55' : '#63878a']);
  return part;
}

// The salted catch on the peddler's cloth needs no separate tail joint.
export function saltFish() {
  return fishTail(fishBody(), tailBase).mesh();
}

function gullBody() {
  const bird = new ModelPart();
  bird.profile(white, [[-72, 0, 0, 7], [-66, 4, 22, 6], [-50, 5, 18, 4], [-32, 11, 13],
    [-11, 18, 18, -2], [11, 20, 19, -2], [29, 16, 14, 2], [38, 11, 12, 6], [41, 0, 0, 7]], 12, true);
  bird.oval(white, [38, 13, 0], [18, 16, 15]);
  bird.profile('#eeaa3d', [[49, 6, 7, 11], [55, 5, 5, 11], [69, 4, 3, 11], [73, 0, 0, 8]], 8, true);
  for (const s of [-1, 1]) {
    bird.oval('#20252d', [46, 17, 12 * s], [3, 3, 2.5]);
    bird.oval('#ce8041', [-31, -11, 6 * s], [11, 2.5, 3.5], -0.18);
  }
  return bird.geometry();
}

function wing(s) {
  const part = new ModelPart();
  // A bowed leading edge bends back into dark, pointed flight feathers.
  const span = [[5, 0, 8, 23], [28, 1, 15, 25], [53, 7, 20, 24], [76, 13, 22, 22],
    [88, 12, 21, 20], [105, 4, 15, 17], [116, -2, 11, 14], [136, -20, 4, 8], [154, -40, -4, 0]];
  part.surface(span, 10, ([z, x, y, w], a) => {
    const front = Math.cos(a), up = -s * Math.sin(a);
    const grey = up > 0 && front > -0.65 ? '#b9c9d2' : white;
    return [x + front * w, y + w * (0.21 * up - 0.15 * front ** 2), s * z, z > 111 ? slate : grey];
  });
  for (let i = 0; i < 3; i++) {
    const z = 103 + i * 9, x = -5 - i * 4, y = 13 - i * 3;
    part.surface([[0, 8], [9, 6], [20, 3], [24, 0]], 6, ([d, w], a) =>
      [x - d + w * Math.cos(a), y - 0.44 * d - s * w * 0.29 * Math.sin(a), s * (z + d), d > 19 ? white : slate]);
  }
  return part.geometry();
}

// Instance the small details by shape. The same buffers cover the whole season.
export function riverModels(scene, ground) {
  const root = new THREE.Group();
  scene.add(root);
  const shapes = [];
  function pool(geometry, count, opacity = 1) {
    const vertexColors = geometry.hasAttribute('color');
    const surface = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, flatShading: !vertexColors, vertexColors,
      transparent: opacity < 1, depthWrite: opacity === 1, opacity });
    const mesh = new THREE.InstancedMesh(geometry, surface, count);
    mesh.frustumCulled = false;
    root.add(mesh); shapes.push(mesh);
    return mesh;
  }
  const oval = pool(new THREE.SphereGeometry(1, 9, 6), 144);
  const beam = pool(new THREE.BoxGeometry(), 48);
  const ring = pool(new THREE.RingGeometry(0.91, 1, 22), 6, 0.68);
  const haze = pool(new THREE.IcosahedronGeometry(1, 1), 7, 0.22);
  // Four metres per world unit. An adult in figure.js is 0.47 units tall.
  const basket = pool(new THREE.CylinderGeometry(0.1, 0.075, 0.09, 12), 2);
  // 25 schooling, one jumping, six on the rack and eight in the baskets.
  const fish = pool(fishBody().geometry(), 40), tails = pool(fishTail(new ModelPart()).geometry(), 40);
  const gulls = pool(gullBody(), 3), left = pool(wing(-1), 3), right = pool(wing(1), 3);
  const obj = new THREE.Object3D(), colour = new THREE.Color();
  function put(group, tint, x, y, z, w, h, d, yaw = 0, pitch = 0, roll = 0) {
    obj.position.set(x, y, z);
    obj.rotation.set(roll, -yaw, pitch, 'YZX');
    obj.scale.set(w, h, d); obj.updateMatrix();
    group.setMatrixAt(group.count, obj.matrix);
    group.setColorAt(group.count++, colour.set(tint));
  }
  const water = WATER_LEVEL + 0.005;
  const wood = '#855a37', joint = new THREE.Matrix4();
  function salmon(x, y, z, tint, size, yaw, pitch, wag = 0, roll = 0) {
    put(fish, tint, x, y, z, size, size, size, yaw, pitch, roll);
    // Offset in the fish's local frame, even at the steepest part of a jump.
    joint.makeRotationY(wag * 0.46).setPosition(tailBase / 1000, 0, 0);
    tails.setMatrixAt(tails.count, obj.matrix.multiply(joint));
    tails.setColorAt(tails.count++, colour);
  }
  function frame(x, z, net, count, t) {
    const y = ground(x, z);
    for (const sign of [-1, 1]) {
      const px = net ? x : x + sign * 0.3, pz = net ? z + sign * 0.3 : z;
      const base = ground(px, pz), height = y + 0.39 - base;
      put(beam, wood, px, base + height / 2, pz, 0.023, height, 0.023);
    }
    put(beam, wood, x, y + 0.36, z, net ? 0.023 : 0.66, 0.023, net ? 0.66 : 0.023);
    if (net) {
      for (let i = -4; i <= 4; i++) {
        const sway = Math.sin(t * 1.6 + i * 0.3) * 0.008;
        put(beam, '#ae8a57', x + sway, y + 0.23, z + i * 0.064, 0.006, 0.26, 0.006);
      }
      for (let i = 0; i < 5; i++) put(beam, '#d7c290', x, y + 0.1 + i * 0.05, z, 0.006, 0.006, 0.52);
    }
    for (let i = 0; i < count; i++) {
      const fx = x + (i - (count - 1) / 2) * 0.085;
      salmon(fx, y + 0.256, z, i % 2 ? '#df906f' : '#eae2c6', 0.94, 0, -Math.PI / 2 + 0.07 * Math.sin(t + i));
    }
    if (count) {
      put(oval, '#553f35', x, y + 0.014, z, 0.15, 0.022, 0.067);
      for (let i = 0; i < 7; i++) {
        const u = (i / 7 + t * 0.24) % 1;
        const size = 0.022 + 0.06 * Math.sin(Math.PI * u);
        put(haze, '#eadfd1', x + u * u * 0.33 + 0.02 * Math.sin(u * 11), y + u * 0.94, z, size, size * 1.4, size);
      }
    }
  }
  return function update(run) {
    root.visible = Boolean(run);
    if (!run) return;
    for (const mesh of shapes) mesh.count = 0;
    const { poles, baskets, rack, t } = run;
    if (run.drying) frame(poles.x, poles.y, true, 0, t);
    if (rack?.count) frame(rack.x, rack.y, false, rack.count, t);
    for (let i = 0; i < 2; i++) {
      const x = baskets.x, z = baskets.y + (i - 0.5) * 0.25, y = ground(x, z);
      put(basket, '#bc8d4c', x, y + 0.043, z, 1, 1, 1);
      put(oval, '#61432d', x, y + 0.09, z, 0.088, 0.004, 0.088);
      for (let j = 0; j < 4 && i * 4 + j < run.basket; j++) {
        salmon(x, y + 0.1 + j * 0.015, z, j % 2 ? '#ec9474' : white, 0.84, j * 1.4, 0, 0, Math.PI / 2);
      }
    }
    for (const f of run.fish) {
      const pitch = f.pitch ?? 0, a = f.angle, y = water + f.height;
      const size = f.fade ?? 1, dx = Math.cos(a), dz = Math.sin(a);
      const tint = f.red ? '#ff9675' : f.height ? white : '#90c1c7';
      salmon(f.x, y, f.y, tint, size, a, pitch, f.wag);
      if (!f.height) for (const sign of [-1, 1]) {
        put(oval, '#cce7e3', f.x - dx * 0.125 - dz * sign * 0.03, water, f.y - dz * 0.125 + dx * sign * 0.03,
          size * 0.074, 0.002, 0.004, a - sign * 0.23);
      }
    }
    for (const { x, y, age } of run.splashes) {
      const r = 0.05 + age * 0.28;
      put(ring, white, x, water - age * 0.005, y, r, r, 1, 0, 0, -Math.PI / 2);
      if (age < 0.5) for (let j = 0; j < 7; j++) {
        put(oval, white, x + Math.sin(j * 0.9) * r, water + 2 * age * (0.5 - age),
          y + Math.cos(j * 0.9) * r, 0.01, 0.017, 0.01);
      }
    }
    for (const g of run.gulls) {
      const rise = g.flap * 0.57;
      put(gulls, white, g.x, g.height, g.y, 1, 1, 1, g.angle);
      put(left, white, g.x, g.height, g.y, 1, 1, 1, g.angle, 0, rise);
      put(right, white, g.x, g.height, g.y, 1, 1, 1, g.angle, 0, -rise);
    }
    for (const mesh of shapes) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  };
}
