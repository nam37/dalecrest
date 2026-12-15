import * as THREE from '/vendor/three.module.min.js';
import { blend } from './ambient.js';
import { crownRadius, swingHeight } from './village-green.js';
import { detailBatch } from './walk-wayside.js';

export function buildGreen({ ash }, ground, mat) {
  const { object, pose, instances, put } = detailBatch(mat);
  const up = new THREE.Vector3(0, 1, 0), direction = new THREE.Vector3();
  // Bring the long low limb to the height of the ropes, allowing for the slope.
  const base = ground(ash.x, ash.y), [sx, sy] = ash.swing;
  const seat = ground(sx, sy) + swingHeight;
  const height = p => p[1] === swingHeight ? seat : base + p[1];
  const branches = instances(new THREE.CylinderGeometry(0.54, 1, 1, 7), ash.wood.length, undefined, true);
  ash.wood.forEach(({ a, b, r, tip }, i) => {
    direction.set(b[0] - a[0], height(b) - height(a), b[2] - a[2]);
    pose.position.set(ash.x + (a[0] + b[0]) / 2, (height(a) + height(b)) / 2, ash.y + (a[2] + b[2]) / 2);
    pose.scale.set(r, direction.length() + tip, r);
    pose.quaternion.setFromUnitVectors(up, direction.normalize());
    put(branches, i, i % 3 === 0 ? '#69503a' : '#594331');
  });
  const crown = instances(new THREE.IcosahedronGeometry(1, 1), ash.leaves.length, undefined, true);

  return {
    object,
    season(year, snowed) {
      ash.leaves.forEach(({ at: [x, h, z], r, tint }, i) => {
        pose.position.set(ash.x + x, base + h, ash.y + z);
        pose.rotation.set(tint, i * 1.7, 0.2 * Math.sin(i * 2));
        const size = crownRadius(r, tint, year.leaf);
        pose.scale.set(size, size * 0.81, size * 0.95);
        const leaf = blend(blend('#5a783d', '#9baa53', tint), blend('#aa5724', '#e9b247', tint), year.turn);
        put(crown, i, snowed(leaf, 0.56));
      });
      crown.visible = year.leaf > 0;
      crown.instanceMatrix.needsUpdate = crown.instanceColor.needsUpdate = true;
      crown.computeBoundingSphere();
    },
  };
}
