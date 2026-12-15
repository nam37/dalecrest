// A cottage cat, alert on the doorstep by day and walking the walls at night.
import * as THREE from '/vendor/three.module.min.js';
import { blend } from './ambient.js';
import { petCoats } from './pets.js';
import { ModelPart } from './walk-model.js';

// Sweep a tapering, ringed tail along either the upright curve or the curl around the paws.
function tail(part, path, coat, stripe) {
  part.sweep(path, 24, i => [i === 24 ? 0 : i === 23 ? 5 : 9.5 - i * 0.15, i >= 20 || i % 5 < 2 ? stripe : coat]);
}

function catHead(coat, stripe, ivory) {
  const face = new ModelPart(), eyes = new ModelPart();
  const iris = coat === petCoats.cat[2] || coat === petCoats.cat[0] ? '#e6be60' : '#98bc78';
  const ink = '#201a1a';
  const rows = [[-30, 0, 0, 9], [-26, 16, 18, 9], [-18, 26, 30, 5], [-9, 31, 36, 2],
    [3, 32, 37, 0], [13, 30, 35, 0], [19, 27, 32, -1], [25, 20, 26, -3], [29, 14, 18, -5], [32, 0, 0, -5]];
  face.surface(rows, 24, ([y, r, w, x], a) => {
    const f = Math.cos(a);
    // Three tapering stripes from the crown onto the forehead.
    const mark = y >= 13 && (f > 0.99 || (y > 13 && f > 0.8 && f < 0.9));
    return [x + r * f, y, w * Math.sin(a), y <= -26 ? ivory : mark ? stripe : coat];
  });
  for (const s of [-1, 1]) {
    // The ears lean outwards, with a darker rim around the warm inner triangle.
    face.surface([[11, 10, 15, 1, 20], [20, 12, 14, 0, 23], [26, 10, 12, -1, 26],
      [40, 5, 6, -3, 31], [48, 2, 2, -5, 33], [50, 0, 0, -6, 33]], 12, ([y, r, w, x, z], a) =>
      [x + Math.cos(a) * r, y, s * z + Math.sin(a) * w, y > 42 ? stripe : Math.cos(a) > 0.55 ? '#d68b78' : coat]);
    // Almond-shaped eyes wrap around the cheeks. Both lids can close together.
    const bands = [[8.6, 9, -0.7, ink], [8, 8.7, 1, ink], [6.8, 7.6, 1.6, iris],
      [6.2, 5, 2.3, iris], [5.9, 4.1, 2.6, ink], [0, 0, 3.2, ink]];
    eyes.surface(bands, 12, ([h, w, relief, color], a) => {
      const dz = w * Math.sin(a), z = 14 * s + dz, y = -h * Math.cos(a) + s * dz * 0.11;
      return [32 * Math.sqrt(1 - (z / 37) ** 2) - y * 0.1 + relief, y, z, color];
    });
    eyes.oval('#fff7dd', [32.7, 2.5, 14 * s - 1], [1.4, 1.95, 1.8]);
    face.oval(ivory, [29, -12, s * 6.5], [7, 7, 9]);
    for (const slope of [-0.25, 0.04]) {
      face.surface([0, 0.44, 1], 5, (t, a) => [34 - t * 9 + (1 - t) * Math.cos(a),
        -12 + 30 * t * slope - s * (1 - t) * Math.sin(a), s * (10 + 33 * t), '#f2e2ba']);
    }
  }
  face.oval(ivory, [24, -20, 0], [8, 5, 10]);
  face.profile('#9f5044', [[-12, 0, 0, 36], [-10, 2, 3, 36], [-6, 2.8, 5.5, 36], [-5, 0, 0, 35]], 8);
  const head = face.mesh(), gaze = eyes.mesh();
  gaze.position.y = 0.003;
  head.add(gaze);
  return { head, gaze };
}

export function makeCat(coat) {
  const animal = new THREE.Group(), trunk = new ModelPart();
  const stripe = coat === petCoats.cat[3] ? blend(coat, '#815d40', 0.38) : blend(coat, '#251b19', 0.45);
  const ivory = blend(coat, '#fff1d8', 0.87);
  const { head, gaze } = catHead(coat, stripe, ivory);
  const spine = [[-75, 0, 0, 5], [-68, 22, 21, 7], [-57, 32, 29, 8], [-49, 35, 31, 7],
    [-44, 35, 31, 6, true], [-38, 34, 30, 6, true], [-34, 33, 29, 6], [-19, 29, 26, 4],
    [-14, 29, 26, 4, true], [-9, 29, 26, 4, true], [-5, 29, 26, 4], [10, 31, 28, 3],
    [15, 32, 29, 2, true], [21, 33, 29, 2, true], [25, 33, 29, 2],
    [42, 34, 29, 0], [56, 29, 24, 1], [66, 0, 0, 8]];
  trunk.surface(spine, 14, ([x, h, w, y, band], a) => {
    const t = -Math.cos(a);
    const slant = t * h * (0.12 - x * 0.002);
    return [x + slant, y + h * t, w * Math.sin(a), t < -0.8 ? ivory : band && t > -0.3 ? stripe : coat];
  });
  trunk.surface([[-30, 0, 0, 42], [-26, 14, 20, 43], [-9, 23, 26, 46], [12, 22, 24, 52], [29, 20, 20, 60]], 12,
    ([y, r, w, x], a) => [x + r * Math.cos(a), y, w * Math.sin(a), Math.cos(a) > 0.45 ? ivory : coat]);
  const body = trunk.mesh(), brush = new ModelPart(), tucked = new ModelPart();
  tail(brush, [[0, 0, 0], [-21, 14, 0], [-32, 46, 0], [-37, 79, 0], [-28, 98, 0], [-12, 99, 0], [-4, 90, 0]], coat, stripe);
  tail(tucked, [[-48, 41, 0], [-65, 27, 24], [-40, 17, 40], [10, 11, 34], [56, 10, 27], [72, 9, 7], [64, 9, -14]], coat, stripe);
  tucked.oval(blend(coat, ivory, 0.42), [0, 18, 0], [46, 17, 31]);
  const plume = brush.mesh(), legs = [];
  plume.position.set(-0.06, 0.084, 0);
  for (const front of [false, true]) {
    const part = new ModelPart();
    part.profile(coat, [[-63, 7, 7, 0, 0, ivory], [-52, 8, 8, -1, 0, ivory],
      [-49, 8, 8, -1], [-37, 9, 9, front ? -2 : -10], [-23, 11, 11, front ? -2 : 1],
      [-10, front ? 13 : 19, 14, 0], [6, front ? 14 : 22, 13, 1], [17, 10], [22, 0]], 9);
    part.oval(ivory, [4, -62, 0], [12, 7, 9]);
    const limb = part.mesh();
    for (const s of [-1, 1]) {
      const leg = s < 0 ? limb : limb.clone();
      leg.position.set(front ? 0.042 : -0.044, 0.069, s * 0.019);
      animal.add(leg);
      legs.push(leg);
      if (front) tucked.oval(ivory, [51, 9, s * 15], [17, 9, 11]);
      else tucked.oval(coat, [-35, 28, s * 19], [31, 26, 19], -0.4);
    }
  }
  const paws = tucked.mesh();
  animal.add(body, head, plume, paws);
  return { animal, body, head, gaze, legs, tail: plume, paws };
}

export function poseCat({ body, head, gaze, legs, tail, paws }, pet, now, still) {
  const resting = Boolean(pet.lying), walking = !still && pet.moving && !resting;
  const time = still ? 0 : now / 1000, phase = walking ? pet.gone * 24 : 0;
  body.position.y = resting ? 0.034 : 0.069;
  body.scale.set(resting ? 0.84 : 1, 1, resting ? 1.15 : 1);
  paws.visible = resting;
  tail.visible = !resting;
  tail.rotation.y = Math.sin(time * 2.2) * 0.47;
  tail.rotation.z = walking ? 0.38 + Math.sin(phase) * 0.07 : 0;
  head.position.set(resting ? 0.044 : 0.068, resting ? 0.068 : 0.105, 0);
  head.rotation.y = (resting ? 0.24 : 0) + Math.sin(time * 1.4) * (walking ? 0.05 : 0.19);
  head.rotation.z = resting ? 0.055 : walking ? -0.14 + Math.sin(phase * 2) * 0.05 : 0.04;
  gaze.scale.y = (resting ? 0.78 : 1) * THREE.MathUtils.clamp(Math.abs(time % 4.6 - 3.1) * 9, 0.12, 1);
  // Stagger the front and back pairs for a four-beat walk.
  legs.forEach((leg, i) => {
    const step = phase + (i % 2 ? Math.PI : 0) + (i >= 2 ? 2.5 : 0);
    const angle = walking ? Math.sin(step) * 0.46 : 0;
    leg.visible = !resting;
    leg.rotation.z = angle;
    // Account for the oval paw as it rolls from heel to toe.
    const c = Math.cos(angle), s = Math.sin(angle);
    const reach = 0.062 * c - 0.004 * s + Math.hypot(0.007 * c, 0.012 * s);
    leg.position.y = reach + (walking ? Math.max(0, Math.cos(step)) * 0.012 : 0);
  });
}
