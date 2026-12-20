import * as THREE from '/vendor/three.module.min.js';
import { salmonOutline } from './festival-green.js';

// Poles, plaited reeds and wooden fish. Rebuild only when a new piece
// arrives, keeping the whole line to three draw calls.
export function makeFestivalLine({ scene, mat, ground, dispose }) {
  const root = new THREE.Group();
  scene.add(root);
  let previous, previousStall;
  return (decor,stall) => {
    if (previous === decor && previousStall===stall) return;
    previous = decor;
    previousStall = stall;
    dispose(root);
    if (!decor&&!stall) return;
    const { bays, point, width, fish, reeds } = decor??{bays:-1,fish:0,reeds:0,width:0};
    const blocks = [], tufts = [], carvings = [];
    const add = (rows, colour, x, y, z, w, h, d, angle = 0) => rows.push({ colour, x, y, z, w, h, d, angle });
    if (stall) {
      const {x,y:z}=stall, h=ground(x,z);
      for(const s of [-1,1]){
        add(blocks,'#6f4328',x+s*1.15,h+.52,z,.075,1.14,.075);
        add(blocks,'#84512e',x+s*1.05,h+.16,z,.12,.36,.43);
      }
      add(blocks,'#b77741',x,h+.34,z,2.56,.09,.52);
      add(blocks,'#844627',x,h+.22,z+.21,2.46,.22,.04);
      for(let i=0;i<9;i++){
        const colour=i%2?'#eed9a6':'#a24a30',u=x-1.2+i*.3;
        add(blocks,colour,u,h+1.04,z,.30,.045,1.03);
        add(blocks,colour,u,h+.96,z+.5,.298,.13,.035);
      }
      add(carvings,'#d18339',x,h+.55,z,.64,.64,.06);
      add(tufts,'#542b19',x+.21,h+.58,z+.04,.022,.022,.017);
    }
    const level = t => {
      const { x, y: z, h } = point(t);
      return { x, y: ground(x, z) + h, z };
    };
    for (let i = 0; i <= bays; i++) {
      const { x, y, z } = level(i / bays);
      add(blocks, '#84512e', x, y - 0.49, z, 0.058, 1.15, 0.058);
      add(blocks, '#daa955', x, y + 0.07, z, 0.074, 0.038, 0.074);
      add(blocks, '#d4ad6b', x, y, z, 0.068, 0.041, 0.068);
    }
    for (let i = 0; i < 10 * bays; i++) {
      const a = level(i / (10 * bays)), b = level((i + 1) / (10 * bays));
      add(blocks, '#886237', (a.x + b.x) / 2, (a.y + b.y) / 2, a.z,
        Math.hypot(b.x - a.x, b.y - a.y) + 0.008, 0.018, 0.018, Math.atan2(b.y - a.y, b.x - a.x));
    }
    for (let i = 0; i < reeds; i++) {
      const leaves = Math.max(3, Math.ceil(width * 10 / reeds));
      for (let j = 0; j < leaves; j++) {
        const { x, y, z } = level((i + (j + 0.5) / leaves) / reeds);
        add(tufts, j % 3 ? '#727e38' : '#c69a45', x, y + 0.026, z, 0.1, 0.024, 0.03, 0.55);
        add(tufts, j % 2 ? '#42552a' : '#657536', x, y - 0.021, z + 0.006, 0.09, 0.026, 0.036, -0.61);
      }
    }
    const size = Math.min(0.39, width / fish * 0.88);
    for (let i = 0; i < fish; i++) {
      const { x, y, z } = level((i + 0.5) / fish), drop = i % 2 ? 0.23 : 0.32;
      add(blocks, '#e1c18b', x, y - drop / 2, z, 0.009, drop, 0.009);
      const face = i % 2 ? -1 : 1;
      add(carvings, i % 3 ? '#c15435' : '#d89241', x, y - drop, z, size, size, 0.033, 0);
      carvings.at(-1).yaw = face < 0 ? Math.PI : 0;
      for (const side of [-1, 1]) {
        add(tufts, '#512f1c', x + face * 0.32 * size, y - drop + size * 0.043, z + side * 0.017, 0.014, 0.014, 0.004);
        add(tufts, '#ffcb78', x, y - drop - 0.048 * size, z + side * 0.017, 0.23 * size, 0.008, 0.004);
      }
    }
    const batch = (geometry, pieces) => {
      const group = new THREE.InstancedMesh(geometry, mat('#ffffff'), pieces.length);
      const item = new THREE.Object3D(), tint = new THREE.Color();
      pieces.forEach((p, index) => {
        item.position.set(p.x, p.y, p.z);
        item.rotation.set(0, p.yaw || 0, p.angle);
        item.scale.set(p.w, p.h, p.d);
        item.updateMatrix();
        group.setMatrixAt(index, item.matrix);
        group.setColorAt(index, tint.set(p.colour));
      });
      group.castShadow = group.receiveShadow = true;
      root.add(group);
    };
    batch(new THREE.BoxGeometry(), blocks);
    batch(new THREE.IcosahedronGeometry(1, 1), tufts);
    if (carvings.length) {
      const shape = new THREE.Shape(salmonOutline.map(([x, y]) => new THREE.Vector2(x, y)));
      const geometry = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
      batch(geometry.translate(0, 0, -0.5), carvings);
    }
  };
}
