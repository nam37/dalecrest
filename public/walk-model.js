// One indexed mesh per moving part, including the little details in other colours.
// Model coordinates are thousandths of a map unit. Up is +y and forward is +x.
import * as THREE from '/vendor/three.module.min.js';
import { wash } from './walk-art.js';

const paint = wash({ vertexColors: true });
const tint = new THREE.Color();

export class ModelPart {
  positions = [];
  colors = [];
  indices = [];

  // Join successive rings, or leave the ends open for a strip of cloth.
  surface(rows, sides, point, closed = true) {
    const count = closed ? sides : sides + 1;
    let previous, lastColor;
    for (const row of rows) {
      const ring = [];
      let first;
      for (let i = 0; i < count; i++) {
        const vertex = point(row, closed ? i * Math.PI * 2 / sides : i / sides);
        const [x, y, z, color] = vertex;
        // At a pole every segment shares a single vertex and normal.
        if (i === 0) first = vertex;
        else if (i === 1 && x === first[0] && y === first[1] && z === first[2]) {
          ring.length = count;
          ring.fill(ring[0]);
          break;
        }
        ring.push(this.positions.length / 3);
        this.positions.push(x * 0.001, y * 0.001, z * 0.001);
        if (color !== lastColor) { tint.set(color); lastColor = color; }
        this.colors.push(tint.r, tint.g, tint.b);
      }
      if (previous) for (let i = 0; i < sides; i++) {
        const j = (i + 1) % count;
        if (previous[i] !== previous[j]) this.indices.push(previous[i], ring[i], previous[j]);
        if (ring[i] !== ring[j]) this.indices.push(previous[j], ring[i], ring[j]);
      }
      previous = ring;
    }
  }

  // Elliptical cross-sections, bottom to top (or tail to nose for a horizontal profile).
  profile(color, rows, sides = 12, horizontal = false) {
    this.surface(rows, sides, ([at, radius, width = radius, offset = 0, z = 0, shade = color], a) => {
      const r = radius * Math.cos(a), side = z + width * Math.sin(a);
      return horizontal ? [at, offset - r, side, shade] : [offset + r, at, side, shade];
    });
  }

  oval(color, [x, y, z], [w, h, d], roll = 0, tilt = 0) {
    const c = Math.cos(roll), s = Math.sin(roll), ct = Math.cos(tilt), st = Math.sin(tilt);
    this.surface([-1, -0.72, 0, 0.72, 1], 8, (t, a) => {
      const r = Math.sqrt(1 - t * t), dx = w * r * Math.cos(a), dz = d * r * Math.sin(a);
      const dy = h * t * ct - dz * st;
      return [x + dx * c - dy * s, y + dx * s + dy * c, z + dz * ct + h * t * st, color];
    });
  }

  // Tubes for curved horns, tails and ropes. Keep each ring square to the path.
  sweep(path, steps, section, sides = 8) {
    const curve = new THREE.CatmullRomCurve3(path.map(p => new THREE.Vector3(...p)));
    const points = curve.getSpacedPoints(steps);
    const { normals, binormals } = curve.computeFrenetFrames(steps, false);
    const v = new THREE.Vector3(), rings = points.map((_, i) => section(i, i / steps));
    this.surface(points.keys(), sides, (i, a) => {
      const [r, color] = rings[i];
      v.copy(points[i]).addScaledVector(normals[i], r * Math.cos(a)).addScaledVector(binormals[i], -r * Math.sin(a));
      return [v.x, v.y, v.z, color];
    });
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    g.setIndex(this.indices);
    g.computeVertexNormals();
    return g;
  }

  mesh(material = paint) {
    const m = new THREE.Mesh(this.geometry(), material);
    m.castShadow = true;
    return m;
  }
}
