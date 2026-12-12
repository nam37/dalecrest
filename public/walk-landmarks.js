import * as THREE from '/vendor/three.module.min.js';
import { swingAt } from './landmarks.js';

const oak = '#9b6638', edge = '#cb9452', bark = '#644631', rope = '#d6b979';

// Build only when a piece is added or the ground changes. Occupants, light and movement change in place.
export function makeLandmarks({ scene, box, mat, ground, dispose }) {
  const root = new THREE.Group();
  scene.add(root);
  let terrain, signature, swing, glass, lamp, bridge;

  function build(f) {
    const g = new THREE.Group();
    g.name = f.id; g.position.set(f.x, ground(f.x, f.y), f.y); g.rotation.y = -f.a; root.add(g);
    const block = (...args) => { const b = box(...args); g.add(b); return b; };
    const round = (x, y, z, w, h, d, colour) => {
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(1), mat(colour));
      m.scale.set(w, h, d); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m);
    };
    function beam(a, b, size, colour) {
      const mid = a.map((v, i) => (v + b[i]) / 2);
      const length = Math.hypot(...a.map((v, i) => b[i] - v));
      const m = block(size, size, length, colour, ...mid);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...b).sub(new THREE.Vector3(...a)).normalize());
    }
    switch (f.key) {
      case 'bench':
        for (const x of [-0.65, 0.65]) {
          block(0.09, 0.2, 0.225, bark, x, -0.04);
          block(0.054, 0.32, 0.044, oak, x, 0.18, -0.13).rotation.x = -0.1;
        }
        for (const z of [-0.065, 0.065]) block(1.63, 0.044, 0.126, edge, 0, 0.09, z);
        block(1.61, 0.093, 0.04, oak, 0, 0.277, -0.125);
        for (const x of [-0.65, 0.65]) round(x, 0.277, -0.1, 0.012, 0.012, 0.006, bark);
        break;
      case 'wellseat':
        for (const x of [-0.43, 0.43]) round(x, 0.005, 0, 0.151, 0.109, 0.158, '#817c70');
        for (const x of [-0.289, 0.289]) block(0.57, 0.065, 0.295, x < 0 ? '#ada895' : '#b6b29f', x, 0.079).rotation.y = x * 0.08;
        break;
      case 'swing':
        block(0.175, 1.82, 0.17, bark, -0.57, 0.73).rotation.z = 0.042;
        beam([-0.58, 0.84, 0], [-0.25, 1.01, 0], 0.071, bark);
        beam([-0.59, 0.97, 0], [0.47, 1.075, 0], 0.092, bark);
        beam([-0.55, 0.98, 0], [0.18, 1.66, -0.25], 0.076, bark);
        round(-0.69, 1.53, 0.02, 0.65, 0.57, 0.59, '#678043');
        round(-0.24, 1.93, 0.05, 0.69, 0.49, 0.57, '#879c4c');
        round(0.26, 1.56, -0.21, 0.55, 0.39, 0.5, '#758d40');
        swing = new THREE.Group(); swing.position.y = 1.045; g.add(swing);
        for (const x of [-0.093, 0.093]) {
          swing.add(box(0.012, 0.944, 0.012, rope, x, -0.441));
          swing.add(box(0.021, 0.032, 0.021, oak, x, -0.858));
        }
        swing.add(box(0.267, 0.031, 0.094, edge, 0, -0.89));
        break;
      case 'scarecrow':
        block(0.045, 1.06, 0.045, oak, 0, 0.4);
        block(0.83, 0.036, 0.041, edge, 0, 0.67).rotation.z = 0.09;
        block(0.6, 0.101, 0.118, '#944b39', 0, 0.67).rotation.z = 0.09;
        block(0.24, 0.37, 0.16, '#a85840', 0, 0.52).rotation.z = 0.05;
        block(0.09, 0.09, 0.17, '#b48d55', -0.035, 0.46).rotation.z = -0.19;
        round(0, 0.827, 0, 0.115, 0.137, 0.11, '#d9b77a');
        block(0.34, 0.025, 0.31, '#69462c', 0, 0.903).rotation.z = -0.14;
        round(0, 0.94, 0, 0.105, 0.093, 0.11, '#86603a');
        break;
      case 'fingerpost':
        block(0.093, 1.14, 0.088, bark, 0, 0.43);
        for (const side of [-1, 1]) {
          const y = 0.795 + side * 0.095;
          block(0.495, 0.134, 0.045, edge, side * 0.135, y, 0.067);
          block(0.095, 0.095, 0.044, edge, side * 0.382, y, 0.067).rotation.z = Math.PI / 4;
          for (const z of [-1, 1]) block(0.1, 0.015, 0.008, bark, side * 0.26, y + z * 0.023, 0.092).rotation.z = -z * side * 0.5;
        }
        break;
      case 'lantern':
        block(0.069, 0.95, 0.07, bark, 0, 0.35);
        glass = block(0.144, 0.197, 0.144, '#b69661', 0, 0.909);
        for (const x of [-0.075, 0.075]) for (const z of [-0.075, 0.075]) block(0.016, 0.2, 0.016, bark, x, 0.91, z);
        for (const y of [0.81, 1.012]) block(0.202, 0.033, 0.201, '#503927', 0, y);
        round(0, 1.045, 0, 0.093, 0.08, 0.093, '#775130');
        lamp = new THREE.PointLight(0xffba60, 0.95, 3.45, 1.45);
        lamp.position.y = 0.92; g.add(lamp);
        break;
      case 'footbridge':
        bridge = f;
        block(0.72, 0.025, 1.69, '#506e62', 0, 0.009);
        for (const z of [-0.118, 0.118]) block(1.42, 0.059, 0.227, edge, 0, 0.054, z);
        for (const x of [-0.57, 0.57]) block(0.054, 0.53, 0.054, bark, x, 0.134, -0.211);
        block(1.32, 0.047, 0.043, oak, 0, 0.363, -0.211);
        break;
      case 'handrail': {
        const height = x => ground(f.x + x * Math.cos(f.a), f.y + x * Math.sin(f.a)) - g.position.y;
        for (const x of [-0.8, 0, 0.8]) block(0.052, 0.49, 0.054, oak, x, 0.11 + height(x));
        for (const x of [-0.8, 0]) {
          const a = height(x), b = height(x + 0.8);
          const point = t => [x + 0.8 * t, 0.31 + a * (1 - t) + b * t - 0.37 * t * (1 - t), 0];
          for (let i = 0; i < 6; i++) beam(point(i / 6), point((i + 1) / 6), 0.017, rope);
        }
        break;
      }
    }
  }
  return {
    update(map, sites) {
      const key = sites.map(f => f.id + '/' + f.site).join(',');
      if (terrain !== map || signature !== key) {
        dispose(root); swing = glass = lamp = bridge = null;
        terrain = map; signature = key;
        for (const f of sites) build(f);
      }
      if (lamp) {
        lamp.visible = Boolean(sites.find(f => f.key === 'lantern')?.lit);
        glass.material = lamp.visible ? mat('#ffdc80', { emissive: '#ffbb58' }) : mat('#b69661');
      }
    },
    move(now, rider) { if (swing) swing.rotation.x = rider ? -swingAt(now).angle : 0; },
    deck(x, z) {
      if (!bridge) return null;
      const dx = x - bridge.x, dz = z - bridge.y, c = Math.cos(bridge.a), s = Math.sin(bridge.a);
      if (Math.abs(dx * c + dz * s) <= 0.71 && Math.abs(dz * c - dx * s) <= 0.24)
        return ground(bridge.x, bridge.y) + 0.084;
      return null;
    },
    hit(ray) {
      let obj = ray.intersectObjects(root.children, true)[0]?.object;
      while (obj && obj.parent !== root) obj = obj.parent;
      return obj?.name;
    },
  };
}
