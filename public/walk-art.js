// Small repeatable brush marks, drawn once. Each surface keeps its own colour
// and still takes the light from windows, weather, and the moving sun.
import * as THREE from '/vendor/three.module.min.js';
import { rng, TAU } from '../engine/geom.mjs';
import { groundPainter, PAPER_BORDER } from './map.js';

export function paintedGround(map, limit) {
  // Leave a border outside the playable map so details don't smear off the
  // edges. Both the water and the hills sample the same sheet in world space.
  const border = PAPER_BORDER, w = map.w + 2 * border, h = map.h + 2 * border;
  const scale = Math.min(14, Math.min(2464, limit) / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * scale); canvas.height = Math.ceil(h * scale);
  // A CPU canvas avoids thousands of tiny GPU draws and a GPU readback
  // when Three uploads the finished map.
  const c = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  c.scale(canvas.width / w, canvas.height / h);
  c.translate(border, border);
  const prepare = groundPainter(map);
  const texture = new THREE.CanvasTexture(canvas);
  // Keep the large sheet in ordinary RGBA storage so each seasonal paint
  // can use the fast mipmap path. Decode its sRGB paint when sampled.
  texture.anisotropy = 2;

  // One small, world-aligned close-up for both meshes. The full sheet has
  // only 14 samples across a road. Here we can afford 96 per world unit.
  const span = 12, pixels = Math.min(limit, span * 96);
  const patch = document.createElement('canvas');
  patch.width = patch.height = pixels;
  const detail = new THREE.CanvasTexture(patch);
  detail.anisotropy = 4;
  const transform = new THREE.Vector4(w / span, h / span, 0, 0);
  const focus = new THREE.Vector3();
  const closeMap = { value: texture };
  let cx, cz, paint;
  function groundInk(shader) {
    ink(shader);
    shader.uniforms.closeMap = closeMap;
    shader.uniforms.patchUV = { value: transform };
    shader.uniforms.focusUV = { value: focus };
    shader.fragmentShader = `
      uniform sampler2D closeMap;
      uniform vec4 patchUV;
      uniform vec3 focusUV;
    ` + shader.fragmentShader.replace('#include <map_fragment>', `
      vec4 sheet = texture2D(map, vMapUv);
      if (focusUV.z > 0.) {
        vec2 uv = vMapUv * patchUV.xy + patchUV.zw;
        float fade = 1. - smoothstep(.20, .33, length(uv - focusUV.xy));
        sheet = mix(sheet, texture2D(closeMap, uv), fade * focusUV.z);
      }
      diffuseColor *= sRGBTransferEOTF(sheet);
    `);
  }
  return {
    cover(geometry) {
      const position = geometry.attributes.position;
      const uv = new THREE.BufferAttribute(new Float32Array(position.count * 2), 2);
      for (let i = 0; i < position.count; i++) {
        uv.setXY(i, (position.getX(i) + border) / w, 1 - (position.getZ(i) + border) / h);
      }
      geometry.setAttribute('uv', uv);
      const surface = wash({ map: texture, side: THREE.DoubleSide, flatShading: true });
      surface.onBeforeCompile = groundInk;
      return new THREE.Mesh(geometry, surface);
    },
    redraw(current, parish, world, clock, snow, wet) {
      paint = prepare(current, parish, world, clock, snow, wet);
      c.save();
      paint(c, scale);
      c.restore();
      texture.needsUpdate = true;
      cx = cz = undefined;
    },
    focus({ x, z }, reach) {
      focus.z = 1 - THREE.MathUtils.smoothstep(reach, 8, 16);
      if (!focus.z) return;
      // The blend ends four units out, leaving two units to travel before
      // the sheet needs recentering. Whole units keep the sampling grid fixed.
      if (cx === undefined || Math.abs(x - cx) > 2 || Math.abs(z - cz) > 2) {
        cx = Math.round(x); cz = Math.round(z);
        const p = patch.getContext('2d', { alpha: false, willReadFrequently: true });
        const k = pixels / span;
        p.save();
        p.setTransform(k, 0, 0, k, pixels / 2 - cx * k, pixels / 2 - cz * k);
        paint(p, k);
        p.restore();
        transform.z = 0.5 - (cx + border) / span;
        transform.w = 0.5 - (h - cz - border) / span;
        detail.needsUpdate = true;
        closeMap.value = detail;
      }
      focus.x = 0.5 + (x - cx) / span;
      focus.y = 0.5 - (z - cz) / span;
    },
    dispose() { texture.dispose(); detail.dispose(); },
  };
}

// Fade a little ink into curved silhouettes before fog, then add the tooth
// of the paper. This stays in the existing lighting pass, including on phones.
function ink(shader) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
    #ifndef FLAT_SHADED
      float edge = 1.0 - smoothstep(0.09, 0.43, abs(dot(normal, normalize(vViewPosition))));
      outgoingLight *= mix(vec3(1.), vec3(.41, .36, .32), edge);
    #endif
    #include <opaque_fragment>
  `).replace('#include <dithering_fragment>', `
    #include <dithering_fragment>
    float paper = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5;
    gl_FragColor.rgb += paper * .032;
  `);
}

export function wash(options) {
  const material = new THREE.MeshLambertMaterial(options);
  material.onBeforeCompile = ink;
  return material;
}

const sheets = new Map();
function sheet(kind) {
  if (sheets.has(kind)) return sheets.get(kind);
  const canvas = document.createElement('canvas');
  const w = canvas.width = 384, h = canvas.height = 256;
  const c = canvas.getContext('2d'), random = rng(843 + kind.length);
  c.fillStyle = '#fffdf7'; c.fillRect(0, 0, w, h);
  c.lineCap = 'round';
  function stroke(x, y, dx, dy, width, alpha, bow = 0) {
    c.lineWidth = width; c.strokeStyle = 'rgba(70,47,31,' + alpha + ')';
    c.beginPath(); c.moveTo(x, y);
    c.quadraticCurveTo(x + dx / 2 + (dy ? bow : 0), y + dy / 2 + (dx ? bow : 0), x + dx, y + dy);
    c.stroke();
  }
  if (kind === 'thatch') {
    for (let i = 0; i < 1700; i++) {
      stroke(random() * w, random() * (h + 40), 6 * random() - 3, -10 - random() * 55, 0.6 + random() * 2, 0.04 + random() * 0.17);
    }
    for (let i = 0; i < 6; i++) {
      const x = (i + random() * 0.4) * w / 6;
      stroke(x, 0, 0, h, 3.5, 0.29, random() * 6 - 3);
      stroke(x + 3, 0, 0, h, 1.4, 0.23);
    }
    for (const y of [67, 155, 217]) stroke(0, y, w, 0, 2.2, 0.36, random() * 10 - 5);
    for (const y of [0, h]) stroke(0, y, w, 0, 15, 0.65);
  } else if (kind === 'wood') {
    for (let i = 0; i < 270; i++) stroke(random() * w, random() * h, 0, random() * 130 - 65, 2 + 6 * random(), 0.16, 11 * random());
    for (let i = 0; i < 6; i++) stroke(i * 64, 0, 0, h, 4, 0.68, 5);
    for (const y of [0, h]) stroke(0, y, w, 0, 12, 0.6);
  } else if (kind === 'stone') {
    for (let row = 0; row < 6; row++) {
      const y = row * h / 6;
      for (let j = -1; j < 6; j++) {
        const x = 64 * j + (row % 2) * 32;
        c.fillStyle = 'rgba(77,62,52,' + random() * 0.35 + ')';
        c.fillRect(x, y, 64, h / 6);
        stroke(x, y, 0, h / 6, 3, 0.58, 8 * random() - 4);
      }
      stroke(0, y, w, 0, 3, 0.65, 3);
    }
  } else if (kind === 'plaster') {
    for (let i = 0; i < 950; i++) {
      const x = random() * w, y = random() * h;
      c.fillStyle = 'rgba(116,89,52,' + random() * 0.105 + ')';
      c.beginPath(); c.ellipse(x, y, random() * 25, random() * 8, random(), 0, TAU); c.fill();
    }
    for (let i = 0; i < 14; i++) stroke(i * 28, h, 3, -30 * random(), 1.4, 0.34);
  } else if (kind === 'face' || kind === 'freckles' || kind === 'stubble') {
    // walk-head.js maps the brows, eyes and mouth to these rows on the turned profile.
    if (kind === 'stubble') {
      c.fillStyle = '#51352989';
      for (let x = -72; x <= 72; x += 8) {
        const y = 197 - Math.abs(x) * 0.4 + 9 * random();
        c.beginPath(); c.arc(w / 2 + x, y, 1.7, 0, TAU); c.fill();
      }
    }
    for (const sign of [-1, 1]) {
      stroke(w / 2 + sign * 12, 109, sign * 24, 0, 5.5, 0.92, -6);
      stroke(w / 2 + sign * 16, 125, sign * 16, 0, 3.1, 0.84, -4);
      c.fillStyle = '#e75e4931';
      c.beginPath(); c.ellipse(w / 2 + sign * 34, 145, 15, 9, 0, 0, TAU); c.fill();
      if (kind === 'freckles') {
        c.fillStyle = '#663722ac';
        for (const [x, y] of [[20, 146], [27, 141], [35, 148], [42, 143]]) {
          c.beginPath(); c.arc(w / 2 + sign * x, y, 1.8, 0, TAU); c.fill();
        }
      }
    }
    stroke(w / 2 - 15, 168, 30, 0, 4.5, 0.93, 2.5);
    stroke(w / 2 - 8, 179, 16, 0, 2.6, 0.32, 2);
  } else if (kind === 'linen') {
    // The lower bands of each tunic follow the turned hem, even on a lap.
    for (const y of [h - 41, h - 73]) stroke(0, y, w, 0, 6, 0.46);
    for (let i = 0; i < 19; i++) stroke(i * 21, h, 0, -106 - 120 * random(), 4, 0.13, random() * 12);
    for (let i = 0; i < 24; i++) stroke(i * 16, h - 57, 7, -3, 3, 0.56);
  } else if (kind === 'fleece') {
    for (let i = 0; i < 360; i++) {
      const x = random() * w, y = random() * h, radius = 5 + random() * 8;
      c.strokeStyle = '#71543529'; c.lineWidth = 2.5;
      c.beginPath(); c.arc(x, y, radius, 0.3, 2.6); c.stroke();
      c.strokeStyle = '#ffffffb0'; c.lineWidth = 3;
      c.beginPath(); c.arc(x, y - 3, radius, 0.5, 2.2); c.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  sheets.set(kind, texture);
  return texture;
}

const paints = new Map();
export function painted(kind, color) {
  const key = kind + color;
  if (!paints.has(key)) paints.set(key, wash({ color, map: sheet(kind), vertexColors: kind === 'linen' || kind === 'fleece',
    side: kind === 'thatch' || kind === 'stone' ? THREE.DoubleSide : THREE.FrontSide }));
  return paints.get(key);
}

// One draw per timber frame, including joints, braces and window bars.
// The grain runs along the long axis of each beam. Keep moving pieces and
// lit panes separate, as they change with the simulation.
let timber;
export function joinTimber(group, pieces) {
  if (!pieces.length) return;
  const pos = [], colors = [], uv = [], indices = [];
  group.updateWorldMatrix(true, true);
  const inverse = group.matrixWorld.clone().invert(), v = new THREE.Vector3();
  for (const piece of pieces) {
    const matrix = inverse.clone().multiply(piece.matrixWorld);
    const { position, uv: coords } = piece.geometry.attributes;
    const { width, height, depth } = piece.geometry.parameters;
    const horizontal = Math.max(width, depth) > height;
    const offset = pos.length / 3;
    for (const index of piece.geometry.index.array) indices.push(index + offset);
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(matrix);
      pos.push(v.x, v.y, v.z);
      colors.push(...piece.material.color.toArray());
      const u = coords.getX(i), t = coords.getY(i);
      if (horizontal) uv.push(t * 0.26, u * Math.max(width, depth));
      else uv.push(u * Math.min(1, width * 2.5), t);
    }
    piece.removeFromParent();
    piece.geometry.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  timber ??= wash({ vertexColors: true, map: sheet('wood'), flatShading: true });
  const frame = new THREE.Mesh(g, timber);
  frame.castShadow = frame.receiveShadow = true;
  group.add(frame);
}

// A different run of straw on each roof. Keep the batten spacing close to
// half a unit, varying the slope of the courses a little from house to house.
export function thatch(mesh, seed) {
  const p = mesh.geometry.attributes.position;
  const uv = new THREE.BufferAttribute(new Float32Array(p.count * 2), 2);
  const offset = (seed % 97) / 97;
  for (let i = 0; i < p.count; i++) {
    const slope = i < 12;
    const x = slope ? p.getX(i) : p.getZ(i);
    const skew = (offset - 0.5) * 0.08 * p.getY(i);
    uv.setXY(i, offset + skew + x / (slope ? 3.05 + 0.5 * offset : 2.65), p.getY(i) ? 1 : 0);
  }
  mesh.geometry.setAttribute('uv', uv);
  const outline = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 12),
    new THREE.LineBasicMaterial({ color: '#524330', transparent: true, opacity: 0.85 }));
  mesh.add(outline);
}
