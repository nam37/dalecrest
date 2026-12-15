import * as THREE from '/vendor/three.module.min.js';
import { blend } from './ambient.js';
import { crownRadius, swingHeight } from './village-green.js';

// One draw per material/shape, even for the small details close to the path.
export function buildGreen(green, ground, mat) {
  const object = new THREE.Group();
  const { ash, stones, tufts } = green;
  const bloom = tufts.filter(t => t.bloom);
  const pose = new THREE.Object3D(), color = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0), direction = new THREE.Vector3();
  function instances(shape, count, extra, shadow = false) {
    const mesh = new THREE.InstancedMesh(shape, mat('#ffffff', extra), count);
    mesh.castShadow = shadow; mesh.receiveShadow = true;
    object.add(mesh);
    return mesh;
  }
  function put(mesh, i, tone) {
    pose.updateMatrix();
    mesh.setMatrixAt(i, pose.matrix);
    mesh.setColorAt(i, color.set(tone));
  }

  const slabs = instances(new THREE.CylinderGeometry(0.94, 1, 1, 7), stones.length);
  stones.forEach((s, i) => {
    pose.position.set(s.x, ground(s.x, s.y) + 0.006, s.y);
    pose.rotation.set(0, -s.angle, 0);
    pose.scale.set(s.w, 0.035, s.h);
    put(slabs, i, blend('#9f947f', '#dccfab', s.tint));
  });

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

  // Blades and petals are real silhouettes at foot level. All are anchored
  // on the terrain mesh rather than at one height across the clearing.
  const blades = [-0.04, 0, 0, 0.04, 0, 0, 0, 1, 0, 0, 0, -0.04, 0, 0, 0.04, 0, 1, 0], petals = [];
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4, x = Math.cos(a), z = Math.sin(a), h = 0.68 + (i % 3) * 0.16;
    blades.push(x * 0.14 - z * 0.08, 0, z * 0.14 + x * 0.08, x * 0.14 + z * 0.08, 0, z * 0.14 - x * 0.08,
      x * (1.25 - h), h, z * (1.25 - h));
    const b = i * Math.PI * 2 / 7, u = Math.cos(b), v = Math.sin(b);
    petals.push(0, 0, 0, u - v * 0.38, 0.17, v + u * 0.38, u + v * 0.38, 0.17, v - u * 0.38);
  }
  const spray = (positions, n) => {
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    shape.computeVertexNormals();
    return instances(shape, n, { side: THREE.DoubleSide });
  };
  const grasses = spray(blades, tufts.length);
  const flowers = spray(petals, bloom.length);
  const hearts = instances(new THREE.IcosahedronGeometry(1), bloom.length);
  bloom.forEach(({ x, y, h, tint }, i) => {
    pose.position.set(x, ground(x, y) + h - 0.01, y);
    pose.rotation.set((tint - 0.5) * 1.8, tint * 7, Math.sin(i) * 0.45);
    pose.scale.setScalar(0.032 + tint * 0.017);
    put(flowers, i, tint < 0.28 ? '#ffd052' : '#fff7d7');
    pose.scale.setScalar(0.014);
    put(hearts, i, '#d99527');
  });

  return {
    object,
    season(year, snowed, snow) {
      ash.leaves.forEach(({ at: [x, h, z], r, tint }, i) => {
        pose.position.set(ash.x + x, base + h, ash.y + z);
        pose.rotation.set(tint, i * 1.7, 0.2 * Math.sin(i * 2));
        const size = crownRadius(r, tint, year.leaf);
        pose.scale.set(size, size * 0.81, size * 0.95);
        const leaf = blend(blend('#5a783d', '#9baa53', tint), blend('#aa5724', '#e9b247', tint), year.turn);
        put(crown, i, snowed(leaf, 0.56));
      });
      crown.visible = year.leaf > 0;
      flowers.visible = hearts.visible = year.leaf > 0.35 && year.turn < 0.6 && snow < 0.25;
      tufts.forEach(({ x, y, h, tint }, i) => {
        pose.position.set(x, ground(x, y) - 0.01, y);
        pose.rotation.set(0, i * 1.7, 0);
        pose.scale.set(h, h * (flowers.visible ? 1 : (0.76 + year.leaf * 0.24) * (1 - snow * 0.67)), h);
        put(grasses, i, snowed(blend('#b79256', blend('#657939', '#acb355', tint), year.lush), 0.6));
      });
      for (const mesh of [crown, grasses]) {
        mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    },
  };
}
