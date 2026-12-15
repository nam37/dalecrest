import * as THREE from '/vendor/three.module.min.js';
import { hash2, rng, segDist, smooth, TAU } from '../engine/geom.mjs';
import { HALF } from '../engine/roads.mjs';
import { sunDay } from '../engine/seasons.mjs';
import { blend } from './ambient.js';
import { furrowBow, harvestGrid, REAPING, stooksOf } from './touches.js';
import { wash } from './walk-art.js';

// A stool of barley. The outer leaves bend out low, with two taller stems
// and narrow, pale ears. Darker leaf bases give depth between the rows.
function barleyShape() {
  const positions = [], colors = [];
  function triangle(...points) {
    for (const [x, y, z, tint] of points) {
      positions.push(x, y, z);
      colors.push(tint, tint, tint);
    }
  }
  for (let i = 7; i >= 0; i--) {
    const x = Math.cos(i * 2.4), z = Math.sin(i * 2.4);
    const point = (r, y, w, tone) => [r * x - w * z, y, r * z + w * x, tone];
    const ear = i < 2, h = ear ? 0.74 - i * 0.1 : 0.4 + i % 4 * 0.1;
    const spread = ear ? 0.045 : 0.23 - h * 0.15;
    const w = ear ? 0.007 : 0.017;
    const a = point(0.026, 0, -w, 0.32), b = point(0.026, 0, w, 0.36);
    const l = point(spread * 0.53, h * 0.72, -w, 0.78), r = point(spread * 0.53, h * 0.72, w, 0.83);
    const tip = point(spread, h, 0, 1.08);
    triangle(a, b, r); triangle(a, r, l); triangle(l, r, tip);
    if (!ear) continue;
    const top = point(spread + 0.05, h + 0.27, 0, 1.34);
    const left = point(spread + 0.018, h + 0.12, -0.018, 1.11);
    const right = point(spread + 0.018, h + 0.12, 0.018, 1.24);
    const ridge = point(spread + 0.036, h + 0.12, 0, 1.38);
    triangle(tip, left, ridge); triangle(tip, ridge, right);
    triangle(top, ridge, left); triangle(top, right, ridge);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  shape.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  shape.computeVertexNormals();
  return shape;
}

// A bundle flares at either end of its binding. Four lean together to dry.
function sheafShape() {
  const profile = [[0.104, 0], [0.065, 0.23], [0.066, 0.256], [0.099, 0.36], [0, 0.42]];
  const shape = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 7).toNonIndexed();
  const colors = [];
  for (let i = 0; i < shape.attributes.position.count; i++) {
    const band = Math.floor(i / 6) % (profile.length - 1);
    const tone = [0.78, 0.25, 1, 1.24][band];
    colors.push(tone, tone, tone);
  }
  shape.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return shape;
}

function sow(map, f, ground) {
  const c = Math.cos(f.a), s = Math.sin(f.a), bow = furrowBow(f), { across } = harvestGrid(f);
  const rand = rng(hash2(map.seed, f.x * 100, f.y * 100) * 4294967296);
  const radius = Math.hypot(f.w, f.d) / 2;
  const ways = map.edges.map(([a, b, kind]) => [map.nodes[a], map.nodes[b], HALF[kind]])
    .filter(([a, b, w]) => segDist([f.x, f.y], a, b).d <= radius + w);
  const plants = [];
  for (let row = -f.d / 2 - 0.4; row < f.d / 2 + 0.6; row += 0.5) {
    for (let u = -f.w / 2 + 0.17; u < f.w / 2 - 0.17; u += 0.1 + rand() * 0.07) {
      // Follow the quadratic curve in the ground paint. Leave the corners rounded.
      const t = u / f.w + 0.5;
      const v = row + 2 * bow * t * (1 - t) + 0.29 + (rand() - 0.5) * 0.145;
      const dx = Math.max(0, Math.abs(u) - f.w / 2 + 1.1), dz = Math.max(0, Math.abs(v) - f.d / 2 + 1.1);
      if (dx * dx + dz * dz > 0.93 ** 2) continue;
      const x = f.x + u * c - v * s, z = f.y + u * s + v * c;
      const angle = rand() * TAU, size = 0.76 + rand() * 0.41, tint = 0.78 + rand() * 0.39;
      if (ways.some(([a, b, w]) => segDist([x, z], a, b).d < w + 0.15)) continue;
      plants.push({ x, z, y: ground(x, z), angle, size, tint, strip: (Math.floor(t * across) + 0.5) / across });
    }
  }
  return { plants, ways };
}

export function buildBarley(map, ground) {
  const object = new THREE.Group(), plots = [], shape = barleyShape();
  const material = wash({ side: THREE.DoubleSide, flatShading: true, vertexColors: true });
  const breeze = new THREE.Vector4(), ink = material.onBeforeCompile;
  // Move the tips in world wind direction without rewriting thousands of
  // instance matrices every frame. The roots stay planted on their triangle.
  material.onBeforeCompile = shader => {
    ink(shader);
    shader.uniforms.barleyWind = { value: breeze };
    shader.vertexShader = 'uniform vec4 barleyWind;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vec2 root = instanceMatrix[3].xz;
      float wave = sin(dot(root, barleyWind.xy) * 1.85 - barleyWind.z);
      vec2 lean = barleyWind.xy * barleyWind.w * (.55 + .45 * wave);
      mat2 axes = mat2(instanceMatrix[0].xz, instanceMatrix[2].xz);
      transformed.xz += (lean * axes) * position.y * position.y * instanceMatrix[1].y;
      transformed *= 1. - smoothstep(30., 49., distance(cameraPosition.xz, root));
    `);
  };
  let capacity = 0;
  for (const field of map.places) {
    if (field.kind !== 'field' || field.stage !== 2) continue;
    const { plants, ways } = sow(map, field, ground);
    if (!plants.length) continue;
    const { across, down } = harvestGrid(field);
    capacity += across * down;
    const mesh = new THREE.InstancedMesh(shape, material, plants.length);
    mesh.receiveShadow = true;
    object.add(mesh);
    plots.push({ field, mesh, plants, ways });
  }
  const straw = wash({ color: '#dbb667', vertexColors: true, flatShading: true });
  const sheaves = new THREE.InstancedMesh(sheafShape(), straw, 4 * capacity);
  sheaves.castShadow = sheaves.receiveShadow = true;
  object.add(sheaves);
  const pose = new THREE.Object3D(), color = new THREE.Color();
  return {
    object, materials: [material, straw],
    season(minute, snow) {
      const day = (sunDay(minute) - 1) % 365 + 1;
      const growth = smooth(87, 172, day), ripe = smooth(172, REAPING[0], day);
      const cut = smooth(...REAPING, day), stubble = 1 - smooth(275, 320, day);
      const standing = new THREE.Color(blend('#8fa651', '#d9bc70', ripe));
      const stalks = new THREE.Color('#c8ac74');
      // Only the six leaves are needed before heading and after the last cut.
      shape.setDrawRange(0, day < 155 || cut === 1 ? 6 * 9 : Infinity);
      sheaves.count = 0;
      for (const plot of plots) {
        const { field, mesh, plants, ways } = plot;
        const age = field.built != null && field.built <= minute ? (minute - field.built) / 1440 : Infinity;
        const grown = Math.min(growth, smooth(0, 15, age));
        plot.active = grown > 0.02 && stubble > 0.1 && snow < 0.25;
        mesh.visible = plot.active;
        if (!plot.active) continue;
        plants.forEach(({ x, y, z, angle, size, tint, strip }, i) => {
          const reaped = strip <= cut;
          const height = reaped ? 0.082 * stubble : 0.39 * grown;
          const width = size * (reaped ? 0.48 : 0.48 + 0.52 * grown);
          pose.position.set(x, y - 0.008, z);
          pose.rotation.set(0, angle, 0);
          pose.scale.set(width, height * size, width);
          pose.updateMatrix();
          mesh.setMatrixAt(i, pose.matrix);
          mesh.setColorAt(i, color.copy(reaped ? stalks : standing).multiplyScalar(tint));
        });
        mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere();
        if (!cut || age < 15) continue;
        for (const [x, z, angle] of stooksOf({ seed: map.seed, places: [field] }, minute)) {
          if (ways.some(([a, b, w]) => segDist([x, z], a, b).d < w + 0.28)) continue;
          for (let i = 0; i < 4; i++) {
            const a = angle + i * TAU / 4, u = x + 0.16 * Math.cos(a), v = z + 0.16 * Math.sin(a);
            pose.position.set(u, ground(u, v) - 0.012, v);
            pose.rotation.set(0, -a, 0.29);
            pose.scale.set(1, 0.93 + 0.09 * (i % 2), 1);
            pose.updateMatrix();
            sheaves.setMatrixAt(sheaves.count++, pose.matrix);
          }
        }
      }
      sheaves.visible = sheaves.count > 0;
      if (sheaves.visible) {
        sheaves.instanceMatrix.needsUpdate = true;
        sheaves.computeBoundingSphere();
      }
    },
    focus(camera, wind, time) {
      breeze.set(...wind.toward, time * 0.001 * (1.2 + 3.2 * wind.strength), time ? 0.34 * wind.strength : 0);
      for (const { mesh, active } of plots) mesh.visible = active && mesh.boundingSphere.distanceToPoint(camera.position) < 50;
    },
  };
}
