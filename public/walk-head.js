import * as THREE from '/vendor/three.module.min.js';
import { painted } from './walk-art.js';
import { ModelPart } from './walk-model.js';
import { blend } from './ambient.js';

// At each height on the printed profile, turn the outline into an ellipse from
// the back of the head to the face. The last column locates the ink on the sheet.
const unit = 3.1, front = x => (x - 37) * unit, up = y => (37.3 - y) * unit;
function faceShape({ jaw, chin, chinX, lip, mouth, corner, noseY, brow, temple }) {
  const breadth = 33 - jaw;
  const rings = [
    [chin, chinX - 4, chinX - 4, 0, 256], [chin - 0.7, jaw, chinX - 1, 6 + breadth * 0.65, 230],
    [chin - 2.5, jaw - 4, chinX + 0.55, 10 + breadth * 0.74, 203],
    [mouth + 2.2, 24, lip - 0.65, 13.4 + breadth * 0.52, 180],
    [mouth + 0.7, 22, lip, 14.2 + breadth * 0.42, 168],
    [noseY + 2.5, 21, lip, 15.4 + breadth * 0.38, 151],
    [noseY, 20.5, 52, 16 + breadth * 0.35, 141],
    [brow + 3.3, 20, 52, 16.2 + breadth * 0.33, 128],
    [brow - 1, 20, 52, 16.4 + breadth * 0.3, 108],
    [28, 21, 51, 15.4, 79], [23, temple - 2, 47, 12, 51], [20, 36, 36, 0, 0],
  ];
  const path = rings.map(([y, back, nose]) => new THREE.Vector2((nose - back) * unit / 2, up(y)));
  const g = new THREE.LatheGeometry(path, 24, -Math.PI / 2);
  const { position, uv } = g.attributes;
  for (let i = 0; i < position.count; i++) {
    const [, back, nose, width, ink] = rings[i % rings.length];
    const side = Math.sin((0.5 - uv.getX(i)) * Math.PI * 2);
    const smile = ink === 168 ? (0.3 - corner) * unit * Math.min(0.8, Math.abs(side) * 3) : 0;
    position.setXYZ(i, (position.getX(i) + front((back + nose) / 2)) * 0.001,
      (position.getY(i) + smile) * 0.001, side * width * unit * 0.001);
    uv.setY(i, 1 - ink / 256);
  }
  g.computeVertexNormals();
  return g;
}

// A coif hangs behind the jaw. The deeper hood continues down onto the shoulders.
function covering(part, appearance) {
  const hood = appearance.headwear === 'hood';
  const [cloth, shade, light] = hood ? appearance.cloth : ['#e6d9b8', '#a99a76', '#fff1cc'];
  // Begin inside the lining so the underside stays visible beside the neck.
  const folds = [[0.42, 0.8, shade], [0.7, 0.84, shade], [0.88, 0.84, shade], [1, 0.86, shade],
    [1, 0.97, shade], [0.98, 1.02, light], [0.92, 1.02, cloth], [0.9, 1, shade],
    [0.85, 1, cloth], [0.68, 1, cloth], [0.44, 1, cloth], [0.23, 1, cloth], [0, 1, cloth]];
  part.surface(folds, 28, ([t, size, color], a) => {
    const f = Math.cos(a), phi = t * (1.67 - 0.73 * Math.max(0, f));
    const fall = t ** 4 * THREE.MathUtils.smoothstep(0.38 - f, 0, 0.61);
    const r = Math.sin(phi) * size * (1 - fall * (hood ? 0.1 : 0.15));
    return [-5 + f * r * (hood ? 68 : 62), 2 + Math.cos(phi) * size * 66 - fall * (hood ? 76 : 47),
      Math.sin(a) * r * (hood ? 65 : 63), color];
  });
}

export function makeHead(features) {
  const { appearance, freckles, stubble, child, tip, noseY, brow, jaw } = features;
  const { cloth: [cloth, shade, light], hair: [hair, hairLight], skin: [skin, skinShade], headwear } = appearance;
  const head = new THREE.Group(), detail = new ModelPart();
  const skinMesh = new THREE.Mesh(faceShape(features), painted(freckles ? 'freckles' : stubble ? 'stubble' : 'face', skin));
  skinMesh.castShadow = true;
  head.add(skinMesh);
  if (child) head.scale.set(1.09, 1.03, 1.1);
  const eyeY = up(brow + 3.3), eyeZ = (16.2 + (33 - jaw) * 0.33) * unit * 0.38;
  for (const side of [-1, 1]) {
    if (headwear !== 'coif' && headwear !== 'hood') {
      detail.oval(skin, [2, -8, side * 51], [11, 14, 10.5]);
      detail.oval(skinShade, [5, -8, side * 59], [6, 7, 3]);
    }
    detail.oval('#251b18', [42, eyeY, side * eyeZ], [4.5, 6.1, 5]);
    detail.oval('#fff5da', [45.9, eyeY + 1.7, side * eyeZ + 1], [1.6, 1.6, 1.6]);
  }
  detail.profile(skin, [[up(noseY + 2.6), 3, 4, 45, 0, skinShade],
    [up(noseY + 1.7), 6, 6.4, front(tip) - 8], [up(noseY), 8, 6, front(tip) - 8],
    [up(noseY - 1.4), 7, 5, front(tip) - 8], [up(brow), 4, 4, 43], [up(brow - 1), 0, 0, 42]], 10);

  if (headwear === 'coif' || headwear === 'hood') covering(detail, appearance);
  else {
    const parting = features.facing, highlight = blend(hair, hairLight, 0.4);
    detail.surface([[1, 0.81], [1, 1], [0.84, 1], [0.62, 1], [0.4, 1], [0.18, 1], [0, 1]], 24, ([t, size], a) => {
      const f = Math.cos(a), angle = t * (2.04 - 1.1 * f + 0.38 * Math.min(0, f) + 0.1 * Math.sin(a * 5 + parting));
      const wave = Math.sin(a * 7 + parting * t * 4);
      const r = Math.sin(angle) * size * (1 + wave * 0.035);
      return [-5 + f * r * 60, 2 + Math.cos(angle) * 64 * size, Math.sin(a) * r * 59,
        t < 0.9 && wave > 0.52 ? highlight : hair];
    });
    if (headwear === 'bare' || headwear === 'cap') {
      detail.oval(hair, [35, 31, parting * 14], [12, 13, 28], -0.21, parting * 0.29);
      detail.oval(hair, [32, 30, -parting * 24], [10, 13, 19], -0.3, -parting * 0.42);
    }
  }
  if (headwear === 'coif') {
    detail.oval(hair, [-53, -25, 0], [24, 24, 29]);
    for (const side of [-1, 1]) detail.oval('#ebdfc1', [-45, -38, 17 * side], [10, 26, 10], -0.35, -side * 0.34);
  } else if (headwear !== 'hood') {
    for (const side of [-1, 1]) {
      detail.oval(hair, [19, 9, side * 46], [12, 19, 8], -0.31);
      detail.oval(hair, [-30, -15, side * 37], [18, 29, 13], 0.32);
    }
    if (headwear === 'straw') {
      detail.surface([[0, 39], [59, 39], [94, 35], [96, 38], [93, 42], [57, 46]], 24,
        ([r, y], a) => [r * Math.cos(a) - 4, y + r * (0.06 * Math.cos(a) - 0.035 * Math.cos(2 * a)),
          r * Math.sin(a), y < 39 ? '#b88b50' : '#e5bd78']);
      detail.profile('#d6ab62', [[42, 60, 58, -4, 0, '#70452d'], [55, 54, 53, -4, 0, '#79472b'],
        [57, 53, 52, -4], [76, 44, 43, -7], [81, 37, 36, -7], [82, 0, 0, -7]], 18);
    } else if (headwear === 'cap') {
      detail.profile(shade, [[25, 49, 53, -5, 0, shade], [27, 57, 59, -5, 0, cloth],
        [38, 57, 58, -5, 0, cloth], [41, 57, 58, -5, 0, light], [44, 57, 58, -5],
        [52, 59, 57, -10, 3], [67, 48, 45, -18, 7], [74, 32, 31, -20, 9], [78, 0, 0, -24, 11]], 18);
    }
  }
  head.add(detail.mesh());
  return head;
}
