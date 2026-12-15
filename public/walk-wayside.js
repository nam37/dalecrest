import * as THREE from '/vendor/three.module.min.js';
import { blend } from './ambient.js';
import { buildCountryside } from './walk-countryside.js';

// One draw per material/shape, even for the small details close to the path.
export function detailBatch(mat) {
  const object = new THREE.Group();
  const pose = new THREE.Object3D(), color = new THREE.Color();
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

  return { object, pose, instances, put };
}

export function buildWayside(details, green, ground, mat) {
  const batch = detailBatch(mat);
  const { object, pose, instances, put } = batch;
  const { fungi, sticks, landscape } = details;
  const briars = details.briars.concat(landscape?.hedges ?? []);
  const countryside = landscape && buildCountryside(landscape, ground, batch);
  const stones = details.stones.concat(green?.stones ?? []);
  const tufts = details.tufts.concat(green?.tufts ?? []);
  const bloom = tufts.filter(t => t.bloom);
  const slabs = instances(new THREE.CylinderGeometry(0.94, 1, 1, 7), stones.length);
  const brush = instances(new THREE.IcosahedronGeometry(1), briars.length);
  const limbs = instances(new THREE.CylinderGeometry(0.52, 1, 1, 5), sticks.length);
  const up = new THREE.Vector3(0, 1, 0), axis = new THREE.Vector3();
  sticks.forEach(({ a: [x, z], b: [u, v], radius }, i) => {
    const y = ground(x, z), h = ground(u, v);
    axis.set(u - x, h - y, v - z);
    pose.position.set((x + u) / 2, (y + h) / 2 + 0.023, (z + v) / 2);
    pose.scale.set(radius, axis.length() + radius, radius);
    pose.quaternion.setFromUnitVectors(up, axis.normalize());
    put(limbs, i, radius > 0.03 ? '#745138' : '#805d3d');
  });
  const stems = instances(new THREE.CylinderGeometry(0.19, 0.3, 1.15, 5), fungi.length);
  const caps = instances(new THREE.SphereGeometry(1, 7, 3, 0, Math.PI * 2, 0, Math.PI * 0.57), fungi.length);
  fungi.forEach(({ x, y, r, tint }, i) => {
    const base = ground(x, y);
    pose.position.set(x, base + 0.5 * r, y);
    pose.rotation.set(0, tint * 5, 0);
    pose.scale.setScalar(r);
    put(stems, i, '#ebd9a8');
    pose.position.y = base + r;
    pose.rotation.z = (tint - 0.5) * 0.48;
    pose.scale.y *= 0.76;
    put(caps, i, tint < 0.5 ? '#ac5528' : '#ce8031');
  });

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
      countryside?.(year, snowed, snow);
      briars.forEach(({ x, y, r, tint }, i) => {
        const size = r * (0.61 + 0.39 * year.leaf);
        pose.position.set(x, ground(x, y) + size * 0.44, y);
        pose.rotation.set(tint, tint * 9, i * 0.25);
        pose.scale.set(size, size * 0.86, size);
        const green = blend('#435e32', '#849948', tint);
        put(brush, i, snowed(blend('#876b44', blend(green, '#a96026', year.turn * 0.8), year.leaf), 0.68));
      });
      stems.visible = caps.visible = snow < 0.25 && year.leaf > 0.1;
      limbs.visible = snow < 0.75;
      stones.forEach((s, i) => {
        pose.position.set(s.x, ground(s.x, s.y) + 0.006, s.y);
        pose.rotation.set(0, -s.angle, 0);
        pose.scale.set(s.w, 0.035, s.h);
        put(slabs, i, snowed(blend('#948873', '#d6c7a2', s.tint)));
      });
      flowers.visible = hearts.visible = year.leaf > 0.35 && year.turn < 0.6 && snow < 0.25;
      tufts.forEach(({ x, y, h, tint }, i) => {
        pose.position.set(x, ground(x, y) - 0.01, y);
        pose.rotation.set(0, i * 1.7, 0);
        pose.scale.set(h, h * (flowers.visible ? 1 : (0.76 + year.leaf * 0.24) * (1 - snow * 0.67)), h);
        put(grasses, i, snowed(blend('#b79256', blend('#657939', '#acb355', tint), year.lush), 0.6));
      });
      for (const mesh of [brush, grasses, slabs]) {
        if (!mesh.count) continue;
        mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    },
  };
}
