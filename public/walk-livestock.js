// The flock, the neighbour's cattle and the animals that come in on the road.
// Neck and head pitch independently so a grazing muzzle can reach the ground.
import * as THREE from '/vendor/three.module.min.js';
import { animalCoats } from './parish.js';
import { OX } from './carts.js';
import { blend } from './ambient.js';
import { painted } from './walk-art.js';
import { ModelPart } from './walk-model.js';

const ink = '#241c1a', ivory = '#fff1d6', hoof = '#3d322d';

function eyes(face, x, y, z, size) {
  for (const s of [-1, 1]) {
    face.oval(ink, [x, y, s * z], [size, size * 1.1, size * 0.78]);
    face.oval('#fffde9', [x + size * 0.54, y + size * 0.4, s * (z + size * 0.54)], [size * 0.29, size * 0.29, size * 0.26]);
  }
}

// A cupped ear with a warm lining, narrowing to a point out to either side.
function ears(face, hide, x, y, z, length, drop) {
  const rim = blend(hide, ink, 0.38), lining = blend(hide, '#ec9b86', 0.63);
  for (const s of [-1, 1]) {
    face.surface([[0, 0.12], [0.28, 0.26], [0.55, 0.32], [0.81, 0.23], [0.97, 0.11], [1, 0]], 10, ([t, r], a) => {
      const front = Math.cos(a), inside = front > 0.6 && t > 0 && t < 0.93;
      return [x + length * (r * (front * 0.58 - (inside ? 0.25 : 0)) - 0.23 * t),
        y + 0.11 * length * Math.sin(t * Math.PI) - t * drop - s * r * length * Math.sin(a), s * (z + t * length),
        inside ? lining : t > 0.9 ? rim : hide];
    });
  }
}

function sheep(kind, coat) {
  const lamb = kind === 'lamb', ram = kind === 'ram';
  const fleece = lamb ? blend(coat, '#fffbea', 0.45) : coat, cream = blend(fleece, '#fff9e3', 0.45);
  const faceColor = lamb ? '#8c7258' : '#665746', nose = blend(faceColor, '#b49577', 0.5);
  const body = new ModelPart(), neck = new ModelPart(), face = new ModelPart(), tail = new ModelPart();
  // Broad locks break the silhouette. The finer curls are painted on the fleece.
  const rings = Array.from({ length: 25 }, (_, i) => i / 24);
  body.surface(rings, 28, (t, a) => {
    const u = -Math.cos(Math.PI * t), x = 174 * u, top = -Math.cos(a);
    const r = Math.sqrt(1 - u ** 4) * (1 + 0.048 * Math.sin(t * 44 + Math.cos(a * 5))
      + 0.035 * Math.sin(a * 8 + Math.cos(t * 32)) + 0.015 * Math.sin(a * 4 + t * 17));
    return [x, 208 + 104 * r * top - 5 * u, 102 * r * Math.sin(a), top > 0.35 ? cream : fleece];
  });
  const wool = body.mesh(painted('fleece', '#ffffff'));
  const uv = [];
  for (let i = 0; i < body.positions.length; i += 3) {
    const u = body.positions[i] / (174 * 0.001), y = body.positions[i + 1] - 0.208 + u * 0.005;
    const angle = Math.atan2(Math.abs(body.positions[i + 2]), -y);
    uv.push(0.5 + Math.asin(u) / Math.PI, Math.abs(u) === 1 ? 0.5 : angle / Math.PI);
  }
  wool.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  tail.profile(cream, [[-61, 0, 0, -19], [-55, 17, 16, -23], [-34, 24, 25, -27],
    [-10, 26, 28, -17], [10, 20, 23, -6], [20, 0]], 10);
  neck.profile(fleece, [[-20, 0], [8, 76, 77], [55, 68, 66], [92, 55, 57], [128, 38, 40]], 14, true);
  face.profile(faceColor, [[-47, 0], [-38, 34, 36], [-12, 53, 53], [17, 55, 55],
    [37, 48, 47, -4], [55, 35, 38, -12], [73, 25, 29, -21], [80, 0, 0, -24]], 16, true);
  face.oval(nose, [69, -24, 0], [24, 23, 33]);
  face.oval(ink, [90, -17, 0], [6, 6, 12]);
  eyes(face, 44, 9, 42, lamb ? 10 : 8);
  ears(face, faceColor, ram ? 24 : -4, 19, 37, ram ? 52 : 67, lamb ? -7 : 14);
  face.oval(fleece, [-5, 39, 0], [53, 29, 57]);
  for (const s of [-1, 1]) {
    face.oval(cream, [22, 38, 29 * s], [32, 23, 24], -0.28);
    face.sweep([[94, -20, 0], [93, -28, 0], [90, -32, 9 * s], [88, -30, 17 * s]], 5, () => [1.4, ink], 5);
    if (ram) {
      face.sweep([[0, 42, 33 * s], [-14, 58, 62 * s], [-47, 33, 71 * s], [-46, -10, 75 * s],
        [-12, -29, 79 * s], [10, -12, 81 * s], [3, 7, 81 * s]], 23, (i, t) =>
        [21 * (1 - t * t), i % 3 ? '#cba677' : '#a57950']);
    }
  }
  face.oval(cream, [32, 47, -2], [30, 21, 29], -0.29);
  return { body: wool, neck, face, tail, hide: fleece, sock: faceColor, root: [84, 200], reach: 130,
    up: 0.54, down: lamb ? -0.73 : -0.88, gaze: -0.15, bite: -1.04, dock: [-153, 237] };
}

function cattle(hide, ox, coat) {
  const body = new ModelPart(), neck = new ModelPart(), face = new ModelPart(), tail = new ModelPart();
  const shade = blend(hide, '#39251d', 0.4), light = blend(hide, ivory, ox ? 0.18 : 0.8);
  const cheek = blend(hide, '#674630', 0.26), muzzle = ox ? '#ac836e' : '#d59c86';
  // Each cross-section carries the edge of the white belly up the flank.
  const barrel = [[-287, 0, 0, 342, 0.4], [-277, 66, 75, 342, 0.48], [-245, 119, 119, 335, 0.55],
    [-201, 140, 141, 331, 0.72], [-154, 142, 141, 326, 0.51], [-125, 141, 136, 323, 0.59],
    [-94, 143, 139, 319, 1.12], [-68, 145, 141, 316, 1.19], [-39, 146, 143, 314, 1.05],
    [-8, 146, 144, 314, 1.22], [18, 145, 142, 316, 1.64], [50, 141, 138, 320, 1.72],
    [81, 139, 133, 324, 1.44], [103, 140, 131, 328, 0.78], [142, 145, 132, 332, 0.62],
    [184, 141, 128, 332, 0.71], [221, 118, 108, 328, 0.62], [251, 76, 78, 325, 0.5], [263, 0, 0, 328, 0.45]];
  body.surface(barrel, 28, ([x, h, w, y, edge], a) => {
    const i = Math.round(a * 14 / Math.PI), side = i > 14 ? -1 : 1, j = Math.min(i, 28 - i);
    const border = edge * (ox ? 0.45 : 1 + 0.14 * Math.sin(coat * 4 + x / 54 + side));
    const b = j < 5 ? j * border / 4 : border + 0.024 + (j - 5) * (Math.PI - border - 0.024) / 9;
    const patch = ((x + 161) / 91) ** 2 + ((b - 2.5) / 0.93) ** 2 < 1;
    return [x, y - h * Math.cos(b), side * w * Math.sin(b), x > -277 && j <= 4 ? light : patch ? shade : hide];
  });
  tail.profile(hide, [[-250, 7, 7, -46], [-183, 10, 9, -35], [-95, 12, 11, -36],
    [-35, 18, 15, -31], [1, 21, 17, -8], [15, 0]], 9);
  tail.profile(shade, [[-318, 0, 0, -66], [-300, 14, 13, -60], [-272, 21, 18, -53],
    [-248, 16, 14, -46], [-228, 7, 6, -42]], 9);
  neck.profile(hide, [[-44, 0], [9, 128, 114], [82, 116, 98, -8], [136, 95, 82, -7],
    [181, 75, 74, -1], [213, 61, 61, 0]], 16, true);
  // The blaze runs down a broad brow and narrows just above the nose.
  const skull = [[-73, 0], [-57, 57, 65], [-29, 85, 85], [9, 91, 90], [48, 84, 84],
    [75, 71, 71], [103, 57, 61], [131, 46, 56], [147, 0]];
  face.surface(skull, 24, ([x, h, w = 0], a) => {
    const blaze = !ox && -Math.cos(a) > (x < 60 ? 0.85 : 0.94);
    return [x, -h * Math.cos(a) - x * 0.26, w * Math.sin(a), blaze ? light : cheek];
  });
  face.oval(cheek, [113, -73, 0], [52, 24, 49]);
  face.profile(muzzle, [[101, 0, 0, -40], [113, 40, 58, -41], [133, 47, 71, -42],
    [155, 43, 69, -43], [169, 34, 61, -42], [177, 21, 43, -42], [180, 0, 0, -42]], 16, true);
  eyes(face, 65, 4, 72, 12);
  ears(face, shade, -6, 26, 67, ox ? 92 : 99, 12);
  for (const s of [-1, 1]) {
    face.oval('#583531', [174, -30, 32 * s], [6, 10, 13], 0.15, -s * 0.47);
    face.oval(shade, [56, 29, 65 * s], [17, 8, 12], -0.12);
    const span = ox ? 170 : 136;
    face.sweep([[-12, 55, 52 * s], [-18, 76, 92 * s], [-14, 98, (span - 14) * s],
      [12, ox ? 156 : 132, span * s]], 11, (i, t) =>
      [24 * (1 - t ** 1.6), i > 8 ? '#765437' : i < 3 ? '#c3a278' : '#f7dfae'], 10);
  }
  face.sweep([[156, -66, -53], [172, -67, -26], [175, -68, 0], [172, -67, 26], [156, -66, 53]],
    10, () => [2.2, '#653a31'], 5);
  return { body: body.mesh(), neck, face, tail, hide, sock: ox ? shade : light, root: [144, 328], reach: 206,
    up: 0.4, down: -0.72, gaze: -0.18, bite: -1.08, dock: [-259, 405] };
}

function panniers() {
  const bags = new ModelPart(), leather = '#875334', edge = '#593827', rope = '#e3bf80';
  // A folded blanket with a pair of rounded leather bags and brass fasteners.
  bags.profile('#98473b', [[409, 106, 155, -16], [434, 119, 150, -16], [486, 112, 119, -16], [498, 0, 0, -16]]);
  for (const s of [-1, 1]) {
    const z = 128 * s;
    bags.profile(leather, [[270, 0, 0, -16, z], [279, 92, 40, -16, z, edge], [296, 115, 51, -16, z],
      [397, 113, 49, -16, z], [435, 102, 41, -16, z], [453, 0, 0, -16, z]]);
    bags.profile('#ac7040', [[356, 0, 0, -16, z], [360, 104, 53, -16, z, edge], [369, 115, 54, -16, z],
      [421, 115, 52, -16, z], [447, 99, 40, -16, z], [451, 0, 0, -16, z]]);
    bags.oval(edge, [-16, 392, 180 * s], [17, 51, 6]);
    bags.oval('#e4ad55', [-16, 368, 186 * s], [10, 10, 4]);
  }
  bags.profile('#cab685', [[-146, 0, 0, 528], [-139, 49, 69, 528], [-116, 62, 91, 528],
    [85, 62, 91, 528], [107, 50, 72, 528], [113, 0, 0, 528]], 14, true);
  for (const x of [-82, 51]) {
    bags.sweep([[x, 430, -137], [x, 505, -99], [x, 569, -73], [x, 590, 0],
      [x, 569, 73], [x, 505, 99], [x, 430, 137]], 18, () => [6, rope], 6);
  }
  return bags.mesh();
}

function pony(hide) {
  const body = new ModelPart(), neck = new ModelPart(), face = new ModelPart(), tail = new ModelPart();
  const mane = blend(hide, '#160f0e', 0.72), strand = blend(hide, mane, 0.5), sock = blend(hide, ivory, 0.81);
  const nose = blend(mane, '#ac8275', 0.34);
  body.profile(hide, [[-260, 0, 0, 368], [-245, 69, 67, 368], [-215, 104, 94, 365],
    [-172, 120, 112, 364], [-121, 115, 105, 360], [-71, 108, 101, 353], [-24, 117, 110, 350],
    [39, 123, 112, 350], [121, 126, 105, 359], [170, 118, 104, 361],
    [212, 97, 93, 360], [238, 67, 69, 360], [251, 0, 0, 360]], 16, true);
  neck.profile(hide, [[-30, 0], [0, 117, 92], [64, 113, 83, 3], [144, 88, 67, 14],
    [193, 67, 57, 13], [224, 49, 46, 12], [246, 0, 0, 12]], 16, true);
  // A crest and overlapping locks on the near side, all following the neck.
  neck.profile(mane, [[-19, 0, 0, 93], [12, 30, 25, 97], [75, 35, 35, 109], [148, 31, 34, 96],
    [196, 27, 31, 75], [242, 19, 28, 54], [271, 0, 0, 35]], 10, true);
  for (let i = 0; i < 6; i++) {
    const x = 28 + i * 33, y = 106 - (i - 1) ** 2 * 2.9, z = 78 - i * 4;
    neck.sweep([[x + 22, y, 3], [x, y - 12, 44], [x - 20, y - 42, z], [x - 19, y - 73, z + 4]],
      7, (_, t) => [25 * (1 - t ** 2.8), i % 3 ? mane : strand]);
  }
  const skull = [[-66, 0], [-54, 48, 44], [-25, 71, 62], [7, 76, 67], [39, 67, 62],
    [65, 59, 56], [93, 46, 46], [127, 39, 41], [153, 35, 40], [165, 0]];
  face.surface(skull, 24, ([x, h, w = 0], a) => {
    const star = x > 15 && x < 130 && -Math.cos(a) > (x < 65 ? 0.87 : 0.98);
    return [x, -h * Math.cos(a) - x * 0.13, w * Math.sin(a), star ? sock : hide];
  });
  face.oval(nose, [148, -20, 0], [46, 40, 47]);
  face.oval(mane, [146, -48, 0], [35, 16, 37]);
  eyes(face, 53, 4, 58, 11);
  for (const s of [-1, 1]) {
    face.oval(ink, [177, -12, s * 31], [9, 8, 7]);
    face.surface([[42, 18, 18, -23, 29], [65, 19, 17, -27, 34], [83, 16, 13, -30, 39],
      [112, 8, 8, -43, 52], [125, 0, 0, -52, 55]], 10, ([y, r, w, x, z], a) =>
      [x + r * Math.cos(a), y, s * z + w * Math.sin(a), y > 106 ? mane : Math.cos(a) > 0.55 ? '#b47762' : hide]);
  }
  face.sweep([[-44, 48, 0], [-11, 72, 0], [29, 68, 9], [55, 48, 36], [68, 29, 44]],
    11, (_, t) => [27 * (1 - t * t), mane]);
  tail.profile(mane, [[-332, 0, 0, -103], [-304, 27, 30, -96], [-248, 43, 44, -86],
    [-145, 47, 46, -65], [-66, 36, 38, -52], [-26, 34, 31, -37], [5, 26, 22, -13], [22, 0]], 12);
  for (const s of [-1, 1]) {
    tail.sweep([[-45, -36, 10 * s], [-43, -128, 33 * s], [-80, -222, 30 * s], [-73, -312, 15 * s]],
      10, (_, t) => [18 * (1 - t ** 4), strand]);
  }
  return { body: body.mesh(), neck, face, tail, hide, sock, load: panniers(), root: [135, 362], reach: 231,
    up: 0.83, down: -0.84, gaze: -0.43, bite: -1.18, dock: [-229, 427] };
}

// The fetlock sits behind the toe. Rear legs turn first forwards at the stifle,
// then back at the hock. Both halves overlap at the bend throughout a step.
function makeLegs(animal, hide, sock, wool, horse) {
  const legs = [];
  const hip = wool ? 192 : horse ? 348 : 317, r = wool ? 16 : horse ? 24 : 27;
  const half = hip / 2, lowerColor = wool ? sock : blend(hide, hoof, 0.32);
  for (const front of [false, true]) {
    const top = new ModelPart(), bottom = new ModelPart();
    const joint = (front ? -0.12 : -0.71) * r, muscle = (front ? 1.96 : 2.62) * r;
    top.profile(hide, [[-half - 1.1 * r, 0, 0, joint, 0, lowerColor],
      [-half - 0.48 * r, 0.97 * r, 0.93 * r, joint, 0, lowerColor], [-half, 1.09 * r, r, joint, 0, lowerColor],
      [-half * 0.72, 1.12 * r, 1.13 * r, 0, 0, lowerColor], [-half * 0.5, 1.53 * r, 1.41 * r, front ? 0 : r * 0.69],
      [-half * 0.23, muscle, 1.83 * r, front ? 0 : r * 0.41], [0, muscle * 1.12, 1.91 * r],
      [half * 0.32, muscle, 1.62 * r], [half * 0.6, 0]], 10);
    bottom.profile(lowerColor, [[-half + r * 0.55, 0.84 * r, 0.77 * r, 0, 0, sock],
      [-half + r * 1.39, 0.85 * r, 0.86 * r, -0.28 * r, 0, sock],
      [-half * 0.61, 0.81 * r, 0.77 * r, -0.22 * r, 0, sock],
      [-half * 0.56, 0.79 * r, 0.76 * r, -0.21 * r], [-half * 0.31, 0.73 * r, 0.71 * r, -0.12 * r],
      [-0.45 * r, 0.96 * r, 0.9 * r], [0, r, r], [0.87 * r, 0]], 9);
    const toe = (horse ? 1.52 : 1.38) * r, heel = 0.9 * r;
    bottom.surface([[0, 0], [0, 1], [0.25, 1], [1.04, 0.76], [1.11, 0]], 12, ([h, scale], a) => {
      const c = Math.cos(a), cleft = !horse && c > 0.99;
      return [r * (0.33 - 0.23 * h) + scale * c * (cleft ? 0.77 : 1.21) * r,
        -half + h * r, scale * r * Math.sin(a), cleft ? ink : h > 0.8 ? '#544438' : hoof];
    });
    const upper = top.mesh(), lower = bottom.mesh();
    const x = wool ? 104 : horse ? 167 : 174, z = wool ? 54 : horse ? 61 : 82;
    for (const s of [-1, 1]) {
      const thigh = s < 0 ? upper : upper.clone(false), shin = s < 0 ? lower : lower.clone(false);
      thigh.position.set((front ? x : -x) / 1000, hip / 1000, s * z / 1000);
      shin.position.set(joint / 1000, -half / 1000, 0);
      thigh.add(shin); animal.add(thigh);
      legs.push({ thigh, shin, side: front ? -s : s, front, toe: toe / 1000, heel: heel / 1000 });
    }
  }
  return legs;
}

export function makeLivestock(kind, coat = 0) {
  const animal = new THREE.Group(), horse = kind === 'pony', ox = kind === 'ox';
  const wool = !horse && !ox && kind !== 'cattle';
  const shape = wool ? sheep(kind, animalCoats.sheep[coat]) : horse ? pony(animalCoats.pony[coat])
    : cattle(ox ? OX : animalCoats.cattle[coat], ox, coat);
  const { body, load, up, down, gaze, bite } = shape;
  const neck = shape.neck.mesh(), head = shape.face.mesh(), tail = shape.tail.mesh();
  neck.position.set(shape.root[0] / 1000, shape.root[1] / 1000, 0);
  head.position.x = shape.reach / 1000;
  tail.position.set(shape.dock[0] / 1000, shape.dock[1] / 1000, 0);
  neck.add(head);
  animal.add(body, neck, tail);
  if (load) animal.add(load);
  if (kind === 'lamb') { animal.scale.setScalar(0.55); head.scale.setScalar(1.14); }
  if (ox) animal.scale.setScalar(1.08);
  const legs = makeLegs(animal, shape.hide, shape.sock, wool, horse);
  return { animal, kind, coat, body, neck, head, tail, legs, load, up, down, gaze, bite, wool };
}

export function poseLivestock(model, pose, now, still) {
  const { neck, head, legs, load, tail, up, down, gaze, bite, wool } = model;
  const graze = pose.graze || 0;
  const step = pose.moving ? pose.gone * 16 : 0;
  const stride = still ? 0 : pose.stride ?? Math.sin(step);
  const lift = still ? 0 : pose.lift ?? (pose.moving ? Math.cos(step) : 0);
  const t = now * 0.001 + (model.spec?.phase ?? model.coat * 3);
  const nod = still ? 0 : 0.035 * Math.sin(2 * t) + 0.055 * stride ** 2;
  const nibble = still ? 0 : 0.018 * (1 - Math.cos(t * 4.7)) * graze;
  neck.rotation.z = up + (down - up) * graze + nod * (1 - graze) + nibble;
  head.rotation.z = gaze + (bite - gaze) * graze - neck.rotation.z;
  head.rotation.y = still ? 0 : Math.sin(1.39 * t) * (0.12 - 0.07 * Math.abs(stride));
  tail.rotation.x = still ? 0 : 0.13 * Math.sin(2.4 * t) + 0.37 * Math.sin(t) ** 12 * Math.sin(8 * t);
  if (load) load.visible = Boolean(pose.laden);
  for (const { thigh, shin, side, front, toe, heel } of legs) {
    const swing = Math.max(0, side * lift), bend = swing * (front ? 0.62 : -0.48);
    const a = thigh.rotation.z = side * stride * (wool ? 0.36 : 0.29) + bend * 0.51;
    shin.rotation.z = -bend;
    // Keep the supporting hoof planted and lift only the recovering pair.
    const b = a - bend;
    thigh.position.y = -shin.position.y * (Math.cos(a) + Math.cos(b)) - shin.position.x * Math.sin(a)
      + Math.sin(b) * (b < 0 ? -toe : heel) + swing * (wool ? 0.024 : 0.039);
  }
}
