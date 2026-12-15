// A resident in the walking view: a small jointed figure in a belted tunic, with a face, hands and
// shoes, a hat, hood or coif, an apron for the trades that wear one, and the tool of whatever work
// they are doing. poseFigure moves it: a stride, a movement for each trade, and a thoughtful stance
// while deciding. The figure faces +x and stands on y = 0, about half a map unit tall.
import * as THREE from '/vendor/three.module.min.js';
import { appearanceVariation } from '../engine/appearance.mjs';
import { portraitFeatures } from './portrait.js';
import { aprons, residentPose, toolFor } from './resident-pose.js';
import { painted, wash } from './walk-art.js';
import { ModelPart } from './walk-model.js';
import { makeHead } from './walk-head.js';

const hose = ['#5b4d3c', '#4f5546', '#6b5a43', '#4d4c56'];

const materials = new Map();
function soft(color, extra) {
  const key = color + (extra ? JSON.stringify(extra) : '');
  if (!materials.has(key)) materials.set(key, wash({ color, ...extra }));
  return materials.get(key);
}
const bundleShape = new THREE.SphereGeometry(0.019, 8, 6);

function mesh(geometry, material, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z); m.castShadow = shadow;
  return m;
}

// The tool of each kind of work, held in the right hand and pointing forward from it.
function tool(kind) {
  const g = new THREE.Group(), wood = soft('#8a6a45'), iron = soft('#9aa0a2');
  const shaft = (length, radius = 0.006) => { const m = mesh(new THREE.CylinderGeometry(radius, radius, length, 6), wood, length / 2, 0, 0); m.rotation.z = Math.PI / 2; return m; };
  if (kind === 'axe') g.add(shaft(0.17), mesh(new THREE.BoxGeometry(0.03, 0.045, 0.009), iron, 0.155, -0.012, 0));
  else if (kind === 'mallet') g.add(shaft(0.11), mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.044, 8), soft('#6f5a3e'), 0.11, 0, 0));
  else if (kind === 'sickle') {
    const blade = mesh(new THREE.TorusGeometry(0.034, 0.0042, 4, 10, 2.5), iron, 0.075, 0, 0);
    blade.rotation.set(Math.PI / 2, 0, 0.5);
    g.add(shaft(0.05), blade);
  } else if (kind === 'peel') g.add(shaft(0.27), mesh(new THREE.BoxGeometry(0.075, 0.006, 0.064), soft('#b89366'), 0.3, 0, 0));
  else if (kind === 'pail') {
    const pail = mesh(new THREE.CylinderGeometry(0.031, 0.025, 0.046, 10, 1, true), soft('#8a6a45', { side: THREE.DoubleSide }), 0.01, -0.045, 0);
    const water = mesh(new THREE.CircleGeometry(0.0275, 10), soft('#6f8f96'), 0.01, -0.034, 0, false);
    water.rotation.x = -Math.PI / 2;
    const handle = mesh(new THREE.TorusGeometry(0.03, 0.003, 4, 12, Math.PI), iron, 0.01, -0.026, 0);
    g.add(pail, water, handle);
  } else if (kind === 'net') {
    g.add(shaft(0.21));
    const frame = [[0.2, 0, 0], [0.48, 0, -0.14], [0.48, 0, 0.14]].map(p => new THREE.Vector3(...p));
    const pocket = new THREE.Vector3(0.36, -0.16, 0);
    const thread = soft('#d9c89f');
    for (let i = 0; i < frame.length; i++) {
      const a = frame[i], b = frame[(i + 1) % frame.length];
      const edge = new THREE.LineCurve3(a, b);
      g.add(mesh(new THREE.TubeGeometry(edge, 1, 0.007, 5), wood));
      for (let j = 0; j < 5; j++) {
        const cord = new THREE.LineCurve3(edge.getPoint(j / 5), pocket);
        g.add(mesh(new THREE.TubeGeometry(cord, 1, 0.002, 3), thread));
      }
    }
  } else if (kind === 'rod') {
    const rod = shaft(0.6, 0.007);
    const line = mesh(new THREE.CylinderGeometry(0.001, 0.001, 0.25, 4), soft('#c4b994'), 0.59, -0.125, 0);
    g.add(rod, line);
  } else if (kind === 'sack') { const sack = mesh(bundleShape, soft('#d9cba3'), 0.03, 0.01, -0.06); sack.scale.set(2.6, 3.4, 2.4); g.add(sack); }
  else if (kind === 'shuttle') { const wool = mesh(bundleShape, soft('#e9e3d0'), 0.15, 0, 0); wool.scale.set(1.5, 1.1, 1.1); g.add(shaft(0.17, 0.0045), wool); }
  else if (kind === 'hoe') g.add(shaft(0.23), mesh(new THREE.BoxGeometry(0.032, 0.009, 0.06), iron, 0.22, -0.02, 0));
  else if (kind === 'parcel') {
    const cord = soft('#ffe3a5');
    g.add(mesh(new THREE.BoxGeometry(0.086, 0.067, 0.074), soft('#bc5140'), 0.034, 0.023),
      mesh(new THREE.BoxGeometry(0.012, 0.069, 0.076), cord, 0.034, 0.023),
      mesh(new THREE.BoxGeometry(0.088, 0.07, 0.01), cord, 0.034, 0.023));
  } else if (kind === 'sprig') {
    for (const i of [-1, 0, 1]) {
      const leaf = mesh(bundleShape, soft(i ? '#719245' : '#abb751'), 0.079, i * 0.025);
      leaf.scale.set(2.5, 0.86, 0.9); leaf.rotation.z = i * 0.43;
      g.add(shaft(0.07, 0.004), leaf);
    }
  } else if (kind === 'pipe') {
    const pipe = shaft(0.19, 0.011);
    pipe.position.x = -0.024;
    g.add(pipe, mesh(new THREE.BoxGeometry(0.015, 0.026, 0.026), soft('#e0bc78'), 0.064, 0));
  } else if (kind === 'offcut') g.add(mesh(new THREE.BoxGeometry(0.105, 0.032, 0.037), soft('#d19352'), 0.02, 0));
  else if (kind === 'bowl') g.add(mesh(new THREE.SphereGeometry(0.034, 10, 8), wood, 0.018, -0.02));
  else if (kind === 'board') g.add(mesh(new THREE.BoxGeometry(0.085, 0.012, 0.064), wood, 0.04, 0, 0),
    mesh(new THREE.BoxGeometry(0.075, 0.003, 0.052), soft('#ede2be'), 0.04, 0.008, 0));
  else if (kind === 'bundle') {
    for (let i = 0; i < 3; i++) g.add(mesh(new THREE.BoxGeometry(0.105, 0.025, 0.024), wood, 0.03, 0, (i - 1) * 0.024));
  } else if (kind === 'basket') {
    // A wicker basket on the arm, with loaves in it.
    g.add(mesh(new THREE.CylinderGeometry(0.036, 0.028, 0.034, 10, 1, true), soft('#a8814f', { side: THREE.DoubleSide }), 0.01, -0.05, 0));
    g.add(mesh(new THREE.CircleGeometry(0.031, 10), soft('#7d5c36'), 0.01, -0.06, 0, false));
    g.children[1].rotation.x = -Math.PI / 2;
    for (const [x, z, color] of [[-0.004, 0.008, '#d9b072'], [0.022, -0.01, '#c98f55']]) { const loaf = mesh(bundleShape, soft(color), x, -0.033, z); loaf.scale.set(1.2, 0.8, 1); g.add(loaf); }
    const handle = mesh(new THREE.TorusGeometry(0.03, 0.0035, 4, 12, Math.PI), soft('#7d5c36'), 0.01, -0.033, 0);
    g.add(handle);
  } else if (kind === 'bolt') {
    const roll = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.13, 10), soft('#e3d8b8'), 0.03, -0.012, 0);
    roll.rotation.z = Math.PI / 2; g.add(roll);
  }
  return g;
}

const brass = '#dfb465', leather = '#59392a', linen = '#e6d9b8';

function bodice({ appearance, man }) {
  const { cloth: [cloth, shade, light], skin: [skin, skinShade], headwear } = appearance;
  const part = new ModelPart();
  part.profile(skinShade, [[151, 22, 24], [174, 20, 22, 0, 0, skin], [204, 22]], 10);
  part.profile(cloth, [[18, 37, 48], [45, 42, 55], [62, 45, 56], [73, 44, 55], [104, 48, 61, 2],
    [133, 50, 70, 1], [143, 46, 71], [153, 36, 58], [159, 24, 35], [161, 0]], 16);

  // Carry the two shoulder straps or the linen neckline down from the portrait.
  if (man) {
    const front = [[50, 45, 57, 0], [74, 46, 57, 0], [104, 50, 63, 2], [133, 52, 72, 1],
      [144, 48, 73, 0], [155, 37, 60, 0], [159, 24, 54, 0]];
    const back = front.map(([y, r, w]) => [y, -r, w, 0]).reverse();
    for (const s of [-1, 1]) {
      part.surface([...front, [161, 0, 54, 0], ...back], 4, ([y, r, w, x], u) => {
        const a = s * 0.64 + (u - 0.5) * 0.29;
        return [x + Math.cos(a) * r, y, Math.sin(a) * w, u === 0 || u === 1 ? '#ac936e' : linen];
      }, false);
    }
  }
  const collar = man
    ? [[154, 46, 40, 8, shade], [156, 44, 39, 8, shade], [162, 32, 35, 4, cloth], [165, 19, 21, 3, shade]]
    : [[153, 51, 50, 21, shade], [156, 53, 51, 20, shade], [158, 52, 49, 19, linen],
      [164, 43, 40, 11, linen], [165, 41, 39, 10, '#ac936e'], [166, 39, 37, 9, linen],
      [168, 24, 28, 4, linen], [167, 19, 21, 5, '#ab9575']];
  part.surface(collar, 20, ([y, r, w, dip, color], a) => {
    const front = Math.cos(a);
    return [front * r, y - dip * Math.max(0, front) ** 3, Math.sin(a) * w, color];
  });
  part.oval(brass, [52, 133, 0], [4, 7, 7]);
  part.oval(shade, [50, 114, 0], [2.5, 17, 3]);
  for (const y of [108, 119]) part.oval(light, [52, y, 0], [1.8, 1.8, 7]);
  if (headwear === 'hood') {
    part.profile(cloth, [[128, 32, 80, -22, 0, shade], [131, 39, 88, -22, 0, light],
      [136, 39, 88, -22], [155, 39, 77, -16], [169, 34, 61, -15],
      [177, 27, 50, -15, 0, shade], [180, 14, 20, -9, 0, shade]], 18);
  }
  return part.mesh();
}

function belt(apron) {
  const part = new ModelPart();
  part.profile(leather, [[34, 43, 55], [36, 47, 59], [54, 46, 58], [57, 42, 54]], 16);
  part.oval(brass, [46, 45, 0], [5, 11, 14]);
  part.oval('#462f21', [50, 45, 0], [2, 6, 8]);
  if (!apron) {
    // A little purse at the hip.
    part.profile('#865036', [[-1, 0, 0, 31, -53], [3, 18, 12, 31, -53],
      [18, 21, 14, 31, -53], [34, 17, 11, 29, -50], [41, 10, 9, 27, -47]], 10);
    part.oval(leather, [41, 26, -57], [14, 10, 11]);
    part.oval(brass, [54, 24, -58], [3, 3, 3]);
  }
  return part.mesh();
}

// Below the belt, the same rows describe both the folds and the apron laid over them.
// A seated hem spreads across the knees and meets the bench 0.025 below the hips.
function skirt({ cloth: [cloth, shade, light] }, apron, hem, seated) {
  const part = new ModelPart(), uv = [];
  const rows = seated
    ? [[-24, 86, 77, 34], [-21, 90, 80, 34], [-15, 90, 80, 34], [-12, 90, 80, 34],
      [4, 86, 78, 31], [17, 69, 70, 23], [28, 56, 64, 13], [41, 45, 56, 0]]
    : [[hem, 64, 83, 0], [hem + 3, 68, 86, 0], [hem + 9, 68, 86, 0], [hem + 11, 68, 86, 0],
      [-22, 58, 71, 0], [11, 52, 65, 0], [31, 48, 60, 0], [48, 43, 55, 0]];
  const dyes = [shade, shade, light, cloth, cloth, cloth, cloth, shade];
  function drape([y, r, w, x], a, i, bib) {
    const fold = 1 + 0.035 * Math.cos(a * 8) * (1 - i / rows.length);
    uv.push(0.5 + 0.5 * Math.sin(a), i / (rows.length - 1));
    return [x + r * fold * Math.cos(a) + (bib ? 4 : 0), y, w * fold * Math.sin(a), bib ? apron : dyes[i]];
  }
  const bands = rows.map((_, i) => i);
  part.surface(bands, 24, (i, a) => drape(rows[i], a, i, false));
  if (apron) part.surface(bands.slice(1), 10, (i, u) => drape(rows[i], (u - 0.5) * 1.44, i, true), false);
  const clothMesh = part.mesh(painted('linen', '#ffffff'));
  clothMesh.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (!seated) {
    // One reusable stride shape opens the folds around the knees, including the apron.
    const g = clothMesh.geometry, p = g.attributes.position;
    const stride = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), drop = Math.max(0, 0.025 - p.getY(i));
      stride.setX(i, x * drop * (x > 0 ? 6.2 : 3.5));
    }
    g.morphTargetsRelative = true;
    g.morphAttributes.position = [stride];
    clothMesh.updateMorphTargets();
  }
  return clothMesh;
}

function arm({ cloth: [cloth, shade, light], skin: [skin] }, side) {
  const sleeve = new ModelPart(), forearm = new ModelPart();
  sleeve.profile(cloth, [[-86, 0], [-79, 16], [-70, 21], [-54, 22], [-22, 26],
    [-4, 29, 27], [10, 24], [19, 14], [22, 0]], 10);
  forearm.profile(cloth, [[-59, 13], [-55, 19, 19, 0, 0, shade], [-46, 20, 20, 0, 0, shade],
    [-44, 20, 20, 0, 0, light], [-42, 18], [-32, 19], [-11, 22], [3, 21], [14, 14], [18, 0]], 10);
  forearm.oval(skin, [0, -70, 0], [16, 21, 15]);
  forearm.oval(skin, [12, -66, -side * 7], [7, 11, 8], 0.36);
  const shoulder = sleeve.mesh(), elbow = forearm.mesh();
  shoulder.position.set(0, 0.135, side * 0.066);
  elbow.position.y = -0.071;
  shoulder.add(elbow);
  return { shoulder, elbow, side };
}

function makeLegs(color) {
  const thigh = new ModelPart(), calf = new ModelPart();
  thigh.profile(color, [[-103, 0], [-99, 16], [-88, 21], [-51, 24], [-12, 27], [9, 22], [15, 0]], 10);
  calf.profile(color, [[-76, 15], [-58, 17], [-30, 21], [-15, 20], [0, 20], [14, 14], [17, 0]], 10);
  // The shoe widens towards the sole and turns up a little at the toe.
  calf.profile('#513628', [[-114, 0, 0, 12], [-114, 35, 23, 12, 0, '#30211c'],
    [-108, 38, 24, 14, 0, '#30211c'], [-104, 38, 24, 14], [-96, 34, 23, 12],
    [-90, 26, 21, 5], [-82, 21, 20], [-65, 21, 20], [-63, 23, 23, 0, 0, '#85583a'],
    [-53, 23, 22, 0, 0, '#85583a'], [-51, 18]], 12);
  const upper = thigh.mesh(), lower = calf.mesh();
  return [1, -1].map(side => {
    const hip = side === 1 ? upper : upper.clone(false), knee = side === 1 ? lower : lower.clone();
    hip.position.set(0, 0.2, side * 0.032);
    knee.position.y = -0.086;
    hip.add(knee);
    return { hip, knee, side };
  });
}

// An id can be reused by a new arrival. Older snapshots have no saved appearance yet.
export const figureKey = actor => JSON.stringify([actor.appearance ?? actor.arrived, actor.sex, Boolean(actor.child), actor.trade]);

export function makeFigure(actor, index) {
  const g = new THREE.Group(), features = portraitFeatures(actor), { appearance } = features;
  const hoseColor = hose[Math.floor(appearanceVariation(appearance, 'hose') * hose.length)];
  const legs = makeLegs(hoseColor);
  const apron = aprons[actor.trade];
  const hem = appearanceVariation(appearance, 'hem') < 0.5 ? -103 : -67;
  const waist = belt(apron), body = bodice(features), tunic = skirt(appearance, apron, hem, false);
  const arms = [arm(appearance, 1), arm(appearance, -1)], head = makeHead(features);
  head.position.y = 0.23;
  waist.position.y = 0.2;
  body.add(head, ...arms.map(a => a.shoulder));
  waist.add(body, tunic);
  g.add(waist, ...legs.map(l => l.hip));
  g.userData.appearanceKey = figureKey(actor);
  g.userData.rig = { legs, arms, waist, body, head, tunic, appearance, apron, tools: new Map(), held: null, index };
  return g;
}

const ease = (current, target, k) => current + (target - current) * k;

// How some tools sit in the hand, as an angle above level ground, whatever the arm and the body are
// doing: a rod held up over the water, a peel and a bundle carried level, a pail hanging, a board
// tipped to the eye. Tools not named here swing with the arm.
const AIM = { rod: 0.6, peel: 0, pail: 0, bundle: 0, shuttle: 0.1, board: 0.35, basket: 0, bolt: 0, parcel: 0, sprig: 0.5, pipe: -0.22, offcut: 0.3 };
// A long-handled tool is carried over the shoulder on the way to work.
const SHOULDERED = new Set(['axe', 'hoe', 'sickle', 'mallet', 'rod', 'net', 'peel']);

// Poses a figure for this frame. state: { moving, gone, now, dt, kind, job, working }.
export function poseFigure(figure, state) {
  const { moving, dt } = state;
  const rig = figure.userData.rig, [right] = rig.arms, k = Math.min(1, dt * 9);
  // The tool for the job in hand, made the first time it is needed.
  const want = toolFor(state);
  if (rig.held !== want) {
    if (rig.held) rig.tools.get(rig.held).visible = false;
    if (want && !rig.tools.has(want)) {
      const made = tool(want);
      made.position.set(0, -0.07, 0);
      (want === 'sack' ? rig.body : right.elbow).add(made);
      if (want === 'sack') made.position.set(0.02, 0.1, 0);
      rig.tools.set(want, made);
    }
    if (want) rig.tools.get(want).visible = true;
    rig.held = want;
  }
  const { legSwing, armR, armL, spreadR, lean, sway, nod, lift } = residentPose({ ...state, index: rig.index });
  const seated = Boolean(state.seated), swing = state.seated === 'swing', resting = seated && !swing;
  if (seated && !rig.lap) {
    rig.lap = skirt(rig.appearance, rig.apron, 0, true);
    rig.waist.add(rig.lap);
  }
  rig.tunic.visible = !seated;
  if (rig.lap) rig.lap.visible = seated;

  // Bend only the recovering knee during a stride. Keep the supporting boot on the ground.
  const step = moving && !state.still ? Math.cos(state.gone * 9) : 0;
  rig.tunic.morphTargetInfluences[0] = Math.min(1, Math.abs(legSwing) * 1.5 + Math.abs(step) * 0.42);
  let height = seated ? 0.135 : moving ? 0 : 0.2;
  for (const { hip, knee, side } of rig.legs) {
    const bend = Math.max(0, -side * step) * 0.82;
    hip.rotation.z = seated ? 1.34 : -side * legSwing * 0.83 + bend * 0.57;
    knee.rotation.z = seated ? -1.34 + side * 0.065 : -bend;
    if (moving && !seated) {
      // Project the two leg segments and the lower of the heel and toe onto the vertical.
      const angle = hip.rotation.z + knee.rotation.z;
      const sole = 0.114 * Math.cos(angle) - Math.sin(angle) * (angle < 0 ? 0.047 : -0.023);
      height = Math.max(height, 0.086 * Math.cos(hip.rotation.z) + sole);
    }
  }
  for (const { hip } of rig.legs) hip.position.y = height;
  // Rest the forearms across the lap between gestures. Otherwise split the action's
  // arm angle around the elbow so the hand still reaches the same place.
  const bend = resting ? 1.1 : swing ? 0 : moving ? 0.3 : 0.23;
  const q = moving ? 1 : k;
  for (const { shoulder, elbow, side } of rig.arms) {
    const raise = side === 1 ? -armR : -armL;
    const spread = side === 1 ? spreadR : swing || state.job === 'dance' ? -spreadR : 0.13;
    shoulder.rotation.z = ease(shoulder.rotation.z, resting ? 0.2 + raise * 0.64 : raise - bend / 2, q);
    shoulder.rotation.x = ease(shoulder.rotation.x, resting ? -side * 0.05 : spread, k);
    elbow.rotation.z = ease(elbow.rotation.z, bend, q);
    elbow.rotation.y = ease(elbow.rotation.y, resting ? side * 0.54 : 0, q);
  }
  rig.body.rotation.z = ease(rig.body.rotation.z, resting ? lean - 0.055 : lean, k);
  rig.body.rotation.x = ease(rig.body.rotation.x, sway, k);
  // Bend about the belt, leaving the hem aligned with the legs.
  rig.waist.position.y = height + lift;
  rig.body.position.x = 0.045 * Math.sin(rig.body.rotation.z);
  rig.body.position.y = 0.045 * (1 - Math.cos(rig.body.rotation.z));
  const aim = state.carry && SHOULDERED.has(rig.held) ? 1.9 : rig.held === 'net' ? -0.42 - armR * 0.25 : AIM[rig.held];
  if (rig.held) rig.tools.get(rig.held).rotation.z = aim === undefined ? 0 : aim - right.shoulder.rotation.z - right.elbow.rotation.z - rig.body.rotation.z;
  rig.head.rotation.z = ease(rig.head.rotation.z, -nod, k);
}
