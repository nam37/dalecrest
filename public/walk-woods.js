import * as THREE from '/vendor/three.module.min.js';
import { hash2, TAU } from '../engine/geom.mjs';
import { blend } from './ambient.js';
import { wash } from './walk-art.js';

// One mesh for all the lobes of a crown, or all the tiers of a fir.
// The same irregular outline turns a different way on each trunk.
function crown(pine) {
  const positions = [], colors = [];
  function add(shape, x, y, z, tint) {
    const p = (shape.index ? shape.toNonIndexed() : shape).attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = x + p.getX(i), v = z + p.getZ(i);
      positions.push(u, y + p.getY(i) + 0.05 * Math.sin(17 * u + 12 * v), v);
      colors.push(tint, tint, tint);
    }
  }
  if (pine) {
    for (let i = 0; i < 4; i++) {
      add(new THREE.ConeGeometry(0.62 - i * 0.1, 0.86 - i * 0.04, 9), 0, -0.51 + i * 0.37, 0, 0.73 + i * 0.09);
    }
  } else {
    add(new THREE.IcosahedronGeometry(0.79), 0, 0.15, 0, 1);
    for (let i = 0; i < 7; i++) {
      const a = i * TAU / 7;
      add(new THREE.IcosahedronGeometry(0.48 + 0.05 * Math.sin(8 * i)),
        0.54 * Math.cos(a), 0.17 * Math.sin(1.75 * i) - 0.08, 0.54 * Math.sin(a), 0.78 + (i % 3) * 0.1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

function bareBranches(detail) {
  const points = [];
  const point = (a, r, y) => new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  function branch(from, to, radius) {
    const axis = to.clone().sub(from);
    const twig = new THREE.CylinderGeometry(radius * 0.35, radius, axis.length(), detail ? 4 : 3, 1, true);
    twig.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize()));
    twig.translate(...from.lerp(to, 0.5).toArray());
    points.push(...twig.toNonIndexed().attributes.position.array);
  }
  branch(point(0, 0, -1.1), point(0, 0.1, 0.92), 0.11);
  for (let i = 0; i < 7; i += detail ? 1 : 2) {
    const a = 2.4 * i, y = -0.67 + i * 0.15, r = 0.85 - i * 0.055;
    branch(point(0, 0, y), point(a, r, y + 0.51), 0.061);
    if (detail) branch(point(a, r * 0.55, y + 0.28), point(a + 0.4, r, y + 0.73), 0.034);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.computeVertexNormals();
  return g;
}

// Tile the instances so camera and shadow frusta can reject whole stands.
// Keep a simple silhouette beyond the near woods, with a little hysteresis
// so a swaying camera doesn't change meshes on every step.
export function woodland(trees, seed, ground) {
  const object = new THREE.Group(), tiles = new Map(), stands = [];
  // Scale each trunk from its base so the roots stay on the terrain.
  const trunks = new THREE.CylinderGeometry(0.06, 0.09, 1, 5, 1, true).translate(0, 0.5, 0);
  const near = [crown(false), crown(true)], far = [new THREE.IcosahedronGeometry(1), new THREE.ConeGeometry(0.62, 1.9, 6)];
  const bare = bareBranches(true), twigs = bareBranches(false);
  // Bark and nearby foliage use one shader. Crowns tint individual lobes,
  // while the trunks take their whole colour from the instance.
  const bark = new THREE.Color('#705840');
  trunks.setAttribute('color', new THREE.Uint8BufferAttribute(new Uint8Array(trunks.attributes.position.count * 3).fill(255), 3, true));
  const shaded = wash({ vertexColors: true }), distant = wash({ flatShading: true });
  const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const position = new THREE.Vector3(), scale = new THREE.Vector3(), tint = new THREE.Color();
  for (const tree of trees) {
    const key = Math.floor(tree[0] / 24) + ',' + Math.floor(tree[1] / 24);
    if (!tiles.has(key)) tiles.set(key, []);
    tiles.get(key).push(tree);
  }
  for (const tile of tiles.values()) {
    const stems = new THREE.InstancedMesh(trunks, shaded, tile.length);
    stems.castShadow = true;
    object.add(stems);
    let stem = 0;
    for (const pine of [0, 1]) {
      const rows = tile.filter(t => Number(Boolean(t[3])) === pine);
      if (!rows.length) continue;
      const mesh = new THREE.InstancedMesh(near[pine], shaded, rows.length);
      mesh.castShadow = mesh.receiveShadow = true;
      object.add(mesh);
      const tones = rows.map(([x, z, r], i) => {
        const y = ground(x, z), k = hash2(seed, x * 10, z * 10);
        turn.setFromAxisAngle(up, k * TAU);
        stems.setColorAt(stem, bark);
        // The centre of a broadleaf crown sits higher than the lowest tier of a fir.
        const height = (pine ? 0.6 : 0.9) * r;
        stems.setMatrixAt(stem++, matrix.compose(position.set(x, y, z), turn, scale.set(r, height, r)));
        if (pine) scale.set(r, r * (0.9 + k * 0.4), r);
        else scale.set(r * 0.82, r * (0.72 + k * 0.25), r * 0.82);
        mesh.setMatrixAt(i, matrix.compose(position.set(x, y + (pine ? 1.4 : 1.17) * r, z), turn, scale));
        const green = pine ? ['#507460', '#466551', '#53775d'][Math.floor(k * 3)]
          : ['#789054', '#8b9c63', '#94a869', '#758a57'][Math.floor(k * 4)];
        return { green, russet: ['#b98a4e', '#c39c57', '#a9743f', '#b9a45c'][Math.floor(k * 4)],
          when: hash2(seed + 6, x * 10, z * 10) };
      });
      mesh.computeBoundingSphere();
      stands.push({ mesh, pine, tones, close: true });
    }
  }
  let winter = false;
  return {
    object, materials: [shaded, distant], geometries: [trunks, bare, twigs, ...near, ...far],
    season(year, snowed) {
      winter = year.leaf <= 0.3;
      for (const { mesh, tones, pine } of stands) {
        tones.forEach(({ green, russet, when }, i) => {
          const turned = Math.min(1, Math.max(0, year.turn * 1.5 - when * 0.5));
          const color = pine ? green : blend('#796852', blend(green, russet, turned), Math.min(1, year.leaf * 1.6));
          mesh.setColorAt(i, tint.set(snowed(color, pine ? 0.55 : 0.5)));
        });
        mesh.instanceColor.needsUpdate = true;
      }
    },
    focus(camera) {
      for (const stand of stands) {
        const { mesh, pine } = stand;
        const distance = mesh.boundingSphere.distanceToPoint(camera.position);
        stand.close = distance < (stand.close ? 31 : 26);
        const leafless = winter && !pine;
        mesh.geometry = leafless ? (stand.close ? bare : twigs) : (stand.close ? near[pine] : far[pine]);
        mesh.material = !leafless && stand.close ? shaded : distant;
      }
    },
  };
}
