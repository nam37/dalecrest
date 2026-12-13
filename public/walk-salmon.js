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
  const basket = pool(new THREE.CylinderGeometry(0.39, 0.29, 0.31, 12), 2);
  const tail = pool(new THREE.ConeGeometry(1, 1, 4), 44);
  const obj = new THREE.Object3D(), colour = new THREE.Color();
  function put(group, tint, x, y, z, w, h, d, yaw = 0, pitch = 0, roll = 0) {
    obj.position.set(x, y, z);
    obj.rotation.set(roll, -yaw, pitch, 'YZX');
    obj.scale.set(w, h, d); obj.updateMatrix();
    group.setMatrixAt(group.count, obj.matrix);
    group.setColorAt(group.count++, colour.set(tint));
  }
  const water = WATER_LEVEL + 0.025;
  const wood = '#855a37', silver = '#c9dedb', white = '#fffef0';
  function frame(x, z, net, count, t) {
    const y = ground(x, z);
    for (const sign of [-1, 1]) {
      const px = net ? x : x + sign * 0.91, pz = net ? z + sign * 0.91 : z;
      const base = ground(px, pz), height = y + 1.15 - base;
      put(beam, wood, px, base + height / 2, pz, 0.07, height, 0.07);
    }
    put(beam, wood, x, y + 1.07, z, net ? 0.07 : 2.02, 0.07, net ? 2.02 : 0.07);
    if (net) {
      for (let i = -4; i <= 4; i++) {
        const dz = Math.sin(t * 1.6 + i * 0.3) * 0.025;
        put(beam, '#ae8a57', x + dz, y + 0.69, z + i * 0.19, 0.019, 0.77, 0.018);
      }
      for (let i = 0; i < 5; i++) put(beam, '#d7c290', x, y + 0.31 + i * 0.15, z, 0.02, 0.017, 1.55);
    }
    for (let i = 0; i < count; i++) {
      const fx = x + (i - (count - 1) / 2) * 0.28;
      put(oval, i % 2 ? '#c77c62' : silver, fx, y + 0.61, z, 0.084, 0.3, 0.064, 0, 0.07 * Math.sin(t + i));
      put(tail, '#52696a', fx, y + 0.95, z, 0.1, 0.16, 0.05, 0, Math.PI);
    }
    if (count) {
      put(oval, '#553f35', x, y + 0.04, z, 0.45, 0.07, 0.2);
      for (let i = 0; i < 7; i++) {
        const u = (i / 7 + t * 0.24) % 1;
        const size = 0.065 + 0.18 * Math.sin(Math.PI * u);
        put(haze, '#eadfd1', x + u * u + 0.07 * Math.sin(u * 11), y + u * 2.8, z, size, size * 1.4, size);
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
      const x = baskets.x, z = baskets.y + (i - 0.5) * 0.85, y = ground(x, z);
      put(basket, '#bc8d4c', x, y + 0.15, z, 1, 1, 1);
      put(oval, '#61432d', x, y + 0.31, z, 0.35, 0.012, 0.35);
      for (let j = 0; j < 4 && i * 4 + j < run.basket; j++) {
        put(oval, j % 2 ? '#d48063' : silver, x, y + 0.35 + j * 0.058, z, 0.34, 0.07, 0.09, j * 1.4);
      }
    }
    for (const f of run.fish) {
      const pitch = f.pitch ?? 0, a = f.angle, y = water + f.height;
      const size = 0.32 * (f.fade ?? 1), dx = Math.cos(a), dz = Math.sin(a);
      const tint = f.red ? '#bd674c' : f.height ? silver : '#45737b';
      put(oval, tint, f.x, y, f.y, size, size * 0.27, size * 0.2, a, pitch);
      const reach = size * 1.14 * Math.cos(pitch), wag = size * f.wag * 0.19;
      put(tail, '#395962', f.x - dx * reach - dz * wag, y - size * 1.14 * Math.sin(pitch), f.y - dz * reach + dx * wag,
        size * 0.34, size * 0.68, size * 0.09, a - f.wag * 0.35, pitch - Math.PI / 2);
      if (!f.height) for (const sign of [-1, 1]) {
        put(oval, '#cce7e3', f.x - dx * 0.5 - dz * sign * 0.12, water, f.y - dz * 0.5 + dx * sign * 0.12,
          size * 0.93, 0.006, 0.012, a - sign * 0.23);
      }
    }
    for (const { x, y, age } of run.splashes) {
      const r = 0.15 + age * 0.84;
      put(ring, white, x, water - age * 0.025, y, r, r, 1, 0, 0, -Math.PI / 2);
      if (age < 0.5) for (let j = 0; j < 7; j++) {
        put(oval, white, x + Math.sin(j * 0.9) * r, water + 6 * age * (0.5 - age),
          y + Math.cos(j * 0.9) * r, 0.03, 0.052, 0.03);
      }
    }
    for (const g of run.gulls) {
      put(oval, white, g.x, g.height, g.y, 0.19, 0.065, 0.06, g.angle);
      for (const sign of [-1, 1]) {
        const a = g.angle + sign * Math.PI / 2, rise = g.flap * 0.52;
        const x = Math.cos(a), z = Math.sin(a);
        put(oval, white, g.x + x * 0.15, g.height + rise * 0.15, g.y + z * 0.15, 0.19, 0.028, 0.076, a, rise);
        put(oval, '#495667', g.x + x * 0.37, g.height + rise * 0.37 - 0.045, g.y + z * 0.37, 0.13, 0.022, 0.044, a, rise - 0.4);
      }
    }
    for (const mesh of shapes) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  };
}
