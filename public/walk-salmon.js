import * as THREE from '/vendor/three.module.min.js';
import { WATER_LEVEL } from '../engine/terrain.mjs';

// Instance the small details by shape. The same buffers cover the whole season.
export function riverModels(scene, ground) {
  const root = new THREE.Group();
  scene.add(root);
  const shapes = [];
  function pool(geometry, count, opacity = 1) {
    const surface = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, flatShading: true,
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
  const tail = pool(new THREE.ConeGeometry(1, 1, 4), 44);
  const obj = new THREE.Object3D(), colour = new THREE.Color();
  function put(group, tint, x, y, z, w, h, d, yaw = 0, pitch = 0, roll = 0) {
    obj.position.set(x, y, z);
    obj.rotation.set(roll, -yaw, pitch, 'YZX');
    obj.scale.set(w, h, d); obj.updateMatrix();
    group.setMatrixAt(group.count, obj.matrix);
    group.setColorAt(group.count++, colour.set(tint));
  }
  const water = WATER_LEVEL + 0.005;
  const wood = '#855a37', silver = '#c9dedb', white = '#fffef0';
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
      put(oval, i % 2 ? '#c77c62' : silver, fx, y + 0.23, z, 0.022, 0.08, 0.016, 0, 0.07 * Math.sin(t + i));
      put(tail, '#52696a', fx, y + 0.327, z, 0.026, 0.045, 0.013, 0, Math.PI);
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
        put(oval, j % 2 ? '#d48063' : silver, x, y + 0.1 + j * 0.015, z, 0.085, 0.018, 0.023, j * 1.4);
      }
    }
    for (const f of run.fish) {
      const pitch = f.pitch ?? 0, a = f.angle, y = water + f.height;
      const size = 0.08 * (f.fade ?? 1), dx = Math.cos(a), dz = Math.sin(a);
      const tint = f.red ? '#bd674c' : f.height ? silver : '#45737b';
      put(oval, tint, f.x, y, f.y, size, size * 0.27, size * 0.2, a, pitch);
      const reach = size * 1.14 * Math.cos(pitch), wag = size * f.wag * 0.19;
      put(tail, '#395962', f.x - dx * reach - dz * wag, y - size * 1.14 * Math.sin(pitch), f.y - dz * reach + dx * wag,
        size * 0.34, size * 0.68, size * 0.09, a - f.wag * 0.35, pitch - Math.PI / 2);
      if (!f.height) for (const sign of [-1, 1]) {
        put(oval, '#cce7e3', f.x - dx * 0.125 - dz * sign * 0.03, water, f.y - dz * 0.125 + dx * sign * 0.03,
          size * 0.93, 0.002, 0.004, a - sign * 0.23);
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
      put(oval, white, g.x, g.height, g.y, 0.057, 0.02, 0.018, g.angle);
      for (const sign of [-1, 1]) {
        const a = g.angle + sign * Math.PI / 2, rise = g.flap * 0.52;
        const x = Math.cos(a), z = Math.sin(a);
        put(oval, white, g.x + x * 0.045, g.height + rise * 0.045, g.y + z * 0.045, 0.057, 0.009, 0.023, a, rise);
        put(oval, '#495667', g.x + x * 0.111, g.height + rise * 0.111 - 0.014, g.y + z * 0.111, 0.039, 0.007, 0.013, a, rise - 0.4);
      }
    }
    for (const mesh of shapes) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  };
}
