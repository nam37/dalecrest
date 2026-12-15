import * as THREE from '/vendor/three.module.min.js';
import { WATER_LEVEL } from '../engine/terrain.mjs';
import { blend } from './ambient.js';

// A flared foot at the trunk, a low ridge breaking the soil and a buried tip.
// The same profile stretches along the slope between the two ground samples.
function rootShape() {
  const points = [];
  const section = (x, z, w, h) => [[x, -0.5, z - w], [x, h, z - w * 0.23],
    [x, h * 0.84, z + w * 0.28], [x, -0.5, z + w]];
  let last = section(0, 0, 1.45, 2.15);
  for (const next of [section(0.32, -0.28, 0.94, 0.87), section(0.63, 0.39, 0.62, 0.42), section(1, 0, 0.18, -0.2)]) {
    for (let i = 0; i < 3; i++) {
      points.push(...last[i], ...last[i + 1], ...next[i], ...next[i], ...last[i + 1], ...next[i + 1]);
    }
    last = next;
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  shape.computeVertexNormals();
  return shape;
}

// A spray of folded leaves and a central stalk. The stalk carries a separate
// brown seed head on the taller rushes, including after the leaves dry out.
function reedShape() {
  const points = [];
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4, x = Math.cos(a), z = Math.sin(a);
    const h = 0.48 + (i % 4) * 0.117, reach = 0.95 - h * 0.74;
    const point = (d, y, w) => [x * d - w * z, y, z * d + w * x];
    const left = point(0.09, 0, -0.038), right = point(0.09, 0, 0.038);
    const mid = point(reach * 0.44, h * 0.72, -0.034), lip = point(reach * 0.44, h * 0.72, 0.034);
    points.push(...left, ...right, ...lip, ...left, ...lip, ...mid, ...mid, ...lip, ...point(reach, h, 0));
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  shape.computeVertexNormals();
  return shape;
}

export function buildCountryside(landscape, ground, batch) {
  const { pose, put, instances } = batch;
  const { roots, rocks, rushes } = landscape;
  const wood = instances(rootShape(), roots.length);
  roots.forEach(({ x, y, u, v, width }, i) => {
    const start = ground(x, y), rise = ground(u, v) - start, run = Math.hypot(u - x, v - y);
    pose.position.set(x, start, y);
    pose.rotation.set(0, -Math.atan2(v - y, u - x), Math.atan2(rise, run));
    pose.scale.set(Math.hypot(run, rise), width, width);
    put(wood, i, i % 3 ? '#684b33' : '#76583e');
  });

  const stones = instances(new THREE.IcosahedronGeometry(1), rocks.length);
  const blades = instances(reedShape(), rushes.length, { side: THREE.DoubleSide });
  const heads = rushes.filter(t => t.tint > 0.48);
  const stems = instances(new THREE.CylinderGeometry(0.006, 0.009, 1, 4, 1, true), heads.length);
  const seeds = instances(new THREE.CylinderGeometry(0.015, 0.018, 0.108, 5), heads.length);
  const length = (t, base, snow) => t.h * (1 - snow * 0.42) + Math.max(0, WATER_LEVEL - base);
  return (year, snowed, snow) => {
    wood.visible = snow < 0.75;
    rocks.forEach(({ x, y, r, angle, tint }, i) => {
      pose.position.set(x, ground(x, y) + r * 0.045, y);
      pose.rotation.set(tint * 0.35, -angle, tint * 0.48);
      pose.scale.set(r, r * (0.46 + tint * 0.31), r * 0.74);
      put(stones, i, snowed(blend('#817461', '#cbbf9f', tint)));
    });
    rushes.forEach((t, i) => {
      const base = ground(t.x, t.y);
      pose.position.set(t.x, base - 0.024, t.y);
      pose.rotation.set(0, t.angle, 0);
      pose.scale.set(t.h, length(t, base, snow), t.h);
      put(blades, i, snowed(blend('#b58c49', t.tint > 0.45 ? '#667b35' : '#859049', year.lush), 0.38));
    });
    heads.forEach((t, i) => {
      const base = ground(t.x, t.y), h = length(t, base, snow);
      pose.position.set(t.x, base + h * 0.5, t.y);
      pose.rotation.set(0, 0, 0); pose.scale.set(1, h, 1);
      put(stems, i, '#8a783d');
      pose.position.y = base + h;
      pose.scale.setScalar(1);
      put(seeds, i, snowed('#783e22', 0.29));
    });
    for (const mesh of [stones, blades, stems, seeds]) {
      if (!mesh.count) continue;
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  };
}
