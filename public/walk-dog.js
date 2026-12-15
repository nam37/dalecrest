// The village hound. Placement and the decision to lie down belong to pets.js.
import * as THREE from '/vendor/three.module.min.js';
import { blend } from './ambient.js';
import { ModelPart } from './walk-model.js';

export function makeDog(coat) {
  const animal = new THREE.Group();
  const shade = blend(coat, '#251812', 0.52), ear = blend(coat, '#261b19', 0.68);
  const tan = blend(coat, '#df9b57', 0.57), cream = blend(coat, '#fff1cc', 0.83);
  const ink = '#21191a', leather = '#9d392a';
  const trunk = new ModelPart();
  // A full chest, tucked flank and a darker saddle along the spine.
  const back = [[-110, 0, 0, 4], [-101, 31, 28, 3], [-90, 42, 38, 3], [-73, 47, 43, 3],
    [-40, 40, 36, 7], [-12, 43, 39, 3], [34, 52, 46, 0],
    [67, 53, 45, 1], [90, 42, 35, 3], [105, 0, 0, 9]];
  trunk.surface(back, 14, ([x, h, w, y], a) => {
    const t = -Math.cos(a);
    const color = t < -0.8 ? cream : t > 0.46 + ((x + 30) / 120) ** 2 ? shade : coat;
    return [x, y + h * t, w * Math.sin(a), color];
  });
  const neck = [[-38, 25, 29, 69], [-13, 38, 40, 73], [20, 38, 40, 81],
    [48, 29, 33, 96], [64, 27, 31, 107]];
  trunk.surface(neck, 14, ([y, r, w, x], a) =>
    [x + r * Math.cos(a), y, w * Math.sin(a), Math.cos(a) > 0.56 ? cream : coat]);
  trunk.profile(leather, [[26, 37, 40, 85], [29, 38, 40, 86], [39, 35, 38, 91], [41, 33, 36, 92]]);
  trunk.oval('#edb755', [124, 24, 0], [4, 10, 9]);
  const body = trunk.mesh();
  animal.add(body);

  const face = new ModelPart();
  face.profile(coat, [[-35, 0, 0, 6], [-28, 26, 27, 7], [-11, 38, 40, 8],
    [13, 42, 43, 7], [31, 35, 36, 5], [44, 23, 26, 0], [51, 0, 0, -6]], 14, true);
  // Pale blaze and lower jaw, with the black nose standing clear of the muzzle.
  face.oval(cream, [38, 15, 0], [9, 23, 8], 0.45);
  face.oval(shade, [54, -17, 0], [21, 10, 18]);
  face.profile(cream, [[25, 14, 22, -10], [45, 19, 26, -9], [67, 15, 20, -10],
    [75, 11, 16, -9], [78, 0, 0, -8]], 12, true);
  face.oval(ink, [76, -2, 0], [10, 10, 14]);
  for (const s of [-1, 1]) {
    face.oval(tan, [35, 23, s * 22], [7, 5, 9], -0.25);
    face.oval('#171316', [41, 12, s * 23], [6, 7.5, 6]);
    face.oval('#fff8de', [46, 15, s * 25], [2, 2, 2]);
    // Folded ears are broad at the crown and turn in under the cheek.
    face.profile(ear, [[-36, 0, 0, -8, 43 * s], [-31, 13, 7, -8, 46 * s],
      [-12, 21, 10, -4, 49 * s], [13, 22, 13, 1, 46 * s],
      [32, 17, 13, 5, 34 * s], [38, 7, 8, 6, 26 * s], [40, 0, 0, 6, 22 * s]], 10);
  }
  const head = face.mesh();
  head.position.set(0.105, 0.058, 0);
  const brush = new ModelPart();
  brush.profile(coat, [[-6, 11, 11, 3], [9, 15, 14, -10], [26, 16, 15, -27],
    [43, 14, 13, -39], [56, 11, 10, -43], [59, 11, 10, -44, 0, cream],
    [73, 7, 7, -45, 0, cream], [85, 0, 0, -41, 0, cream]], 9);
  const tail = brush.mesh();
  tail.position.set(-0.091, 0.019, 0);
  body.add(head, tail);

  const legs = [], folded = new ModelPart();
  for (const front of [false, true]) {
    const limb = new ModelPart();
    // The rear leg has a pronounced hock. Both pairs narrow into white socks.
    limb.profile(coat, [[-96, 10, 10, 0, 0, cream], [-79, 11, 11, -2, 0, cream],
      [-74, 11, 11, -3, 0, tan], [-56, 12, 12, front ? -3 : -13],
      [-37, 17, 16, front ? -2 : 3], [-16, front ? 20 : 28, 21, 0],
      [6, front ? 21 : 30, 20, 0], [25, 15, 13, 0], [32, 0]], 10);
    limb.oval(cream, [7, -94, 0], [19, 10, 14]);
    const leg = limb.mesh();
    for (const s of [-1, 1]) {
      const foot = s < 0 ? leg : leg.clone();
      foot.position.set(front ? 0.068 : -0.069, 0, 0.027 * s);
      body.add(foot);
      legs.push(foot);
      if (front) {
        folded.oval(coat, [102, -34, s * 31], [48, 16, 15], -0.18);
        folded.oval(cream, [148, -41, s * 32], [22, 11, 15]);
      } else {
        folded.oval(coat, [-66, -16, s * 34], [38, 33, 22], -0.41);
        folded.oval(tan, [-35, -40, s * 39], [32, 12, 14]);
      }
    }
  }
  const paws = folded.mesh();
  body.add(paws);
  return { animal, body, head, legs, paws, tail };
}

export function poseDog({ body, head, legs, paws, tail }, pet, now, still) {
  const trot = pet.moving && !still, phase = trot ? pet.gone * 18 : 0;
  const stride = Math.sin(phase) * 0.54;
  const lift = trot ? Math.cos(phase) * 0.017 : 0;
  const lying = Boolean(pet.lying);
  body.position.y = lying ? 0.052 : 0.104 - 0.024 * stride * stride;
  paws.visible = lying;
  legs.forEach((leg, i) => {
    const side = i === 0 || i === 3 ? 1 : -1;
    leg.visible = !lying;
    leg.rotation.z = side * stride;
    leg.position.y = Math.max(0, side * lift);
  });
  head.rotation.y = lying && !still ? Math.sin(now * 0.0014) * 0.15 : 0;
  head.rotation.z = lying ? -0.38 : trot ? -0.08 + 0.07 * Math.cos(phase * 2) : 0.06;
  tail.rotation.z = lying ? 1.52 : 0.26;
  tail.rotation.y = lying ? 0.95 : still ? 0 : Math.sin(now * 0.014) * 0.64;
}
