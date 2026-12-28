import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { crowd, type Seat } from './figures';
import { fullCast } from './models';
import { GROUND_LAYER } from './layers';
import type { P2, Walls } from './nav';

const shops = [
  ['春江茶室', '桂花乌龙', '现泡鲜茶', '#164a43', '#ffdc99'],
  ['丰裕食品', '鲜肉月饼', '趁热吃', '#912729', '#ffe2aa'],
  ['永宁百货', '秋冬新品', '二楼女装', '#353050', '#ebceff'],
  ['大光明照相', '街头留影', '立等可取', '#103350', '#81edff'],
  ['红房子西餐', '奶油蛋糕', '手作甜点', '#8a374b', '#fff4dc'],
  ['沪上咖啡', '生椰拿铁', '晚间特调', '#453122', '#f3b271'],
];

/** Where the stalls stand, so that no shop sign is painted behind one. */
export const stalls = { value: Array.from({ length: 24 }, () => new THREE.Vector2(1e5, 1e5)) };

/** A single atlas for the fascia, lit counter and pavement board of each business. */
function storefrontSheet() {
  const canvas = document.createElement('canvas'),
    c = canvas.getContext('2d')!;
  canvas.width = 1024;
  canvas.height = 512 * shops.length;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  shops.forEach(([name, dish, line, bg, ink], i) => {
    c.save();
    c.translate(0, i * 512);
    c.fillStyle = bg;
    c.fillRect(0, 0, 1024, 512);
    c.strokeStyle = ink;
    c.lineWidth = 3;
    c.strokeRect(10, 10, 1004, 134);
    c.font = '900 98px "Songti SC",serif';
    c.fillStyle = ink;
    c.letterSpacing = '24px';
    c.fillText(name, 522, 79);
    c.letterSpacing = '0px';
    c.fillStyle = '#201a1c';
    c.fillRect(0, 158, 700, 354);
    for (let k = 0; k < 3; k++) {
      const y = 170 + k * 113;
      const light = c.createLinearGradient(0, y, 0, y + 98);
      light.addColorStop(0, '#ffdf98');
      light.addColorStop(0.13, '#b37c56');
      light.addColorStop(1, '#352322');
      c.fillStyle = light;
      c.fillRect(12, y, 676, 97);
      for (let j = 0; j < 10; j++) {
        const x = 22 + j * 66,
          h = 36 + ((j * 19 + k * 7 + i * 11) % 38);
        c.fillStyle = [ink, bg, '#faf1d5', '#702e28', '#c87d45'][(j + k * 2 + i) % 5];
        c.fillRect(x, y + 96 - h, 52, h);
        c.fillStyle = '#24141599';
        c.fillRect(x + 36, y + 96 - h, 16, h);
        c.fillStyle = '#fff4ccaa';
        c.fillRect(x + 4, y + 103 - h, 26, 12);
      }
      c.fillStyle = '#ffefc8';
      c.fillRect(8, y, 684, 5);
    }
    c.strokeRect(714, 170, 296, 328);
    c.fillStyle = ink;
    c.font = 'bold 58px "PingFang SC",sans-serif';
    c.fillText(dish, 862, 266, 266);
    c.font = 'bold 39px "PingFang SC",sans-serif';
    c.fillText(line, 862, 352, 260);
    c.fillRect(815, 427, 94, 4);
    c.restore();
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

type Face = { d: number; n: P2; x: number; z: number; /** Metres to the middle of the main door. */ door: number };
export function shoppingStreet(scene: THREE.Scene, walls: Walls, length: number, wallAt: (i: number, side: number) => Face | null) {
  const prints: THREE.BufferGeometry[] = [],
    trim: THREE.BufferGeometry[] = [],
    queues: THREE.Matrix4[] = [];
  const spots: [string, number, number, number][] = []; // where each stands, for tests
  let shop = 0;
  for (const side of [-1, 1]) {
    shop = side === 1 ? 2 : 0; // 春江茶室 and 永宁百货 can be entered: src/visits.ts has them first in their rows
    for (let i = side === 1 ? 32 : 46; i < length - 6; i += 23) {
      const slot = i; // a few metres either way, clear of doors
      const i_ = [0, 4, -4, 7, -7].map((d) => slot + d).find((q) => q < length - 6 && (wallAt(q, side)?.door ?? 0) > 5.5) ?? slot;
      const f = wallAt(i_, side),
        a = wallAt(i_ - 4, side),
        b = wallAt(i_ + 4, side);
      if (!f || !a || !b || f.d < 10 || Math.abs(a.d - b.d) > 1.9 || Math.abs(f.d - a.d) > 1.2) continue;
      const k = shop++ % shops.length,
        [nx, nz] = f.n;
      spots.push([shops[k][0], +f.x.toFixed(1), +f.z.toFixed(1), i_ - slot]);
      const world = new THREE.Matrix4().makeRotationY(Math.atan2(nx, nz)).setPosition(f.x, 0, f.z);
      const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: string) => {
        const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z).applyMatrix4(world);
        const colors = new Float32Array(g.attributes.position.count * 3),
          c = new THREE.Color(color);
        for (let n = 0; n < colors.length; n += 3) c.toArray(colors, n);
        trim.push(g.setAttribute('color', new THREE.BufferAttribute(colors, 3)));
      };
      const print = (x: number, y: number, z: number, w: number, h: number, u: number, v: number, du: number, dv: number, turn = 0) => {
        const g = new THREE.PlaneGeometry(w, h).rotateY(turn).translate(x, y, z).applyMatrix4(world),
          uv = g.attributes.uv;
        for (let n = 0; n < 4; n++) uv.setXY(n, (u + uv.getX(n) * du) / 1024, 1 - (k + (v + (1 - uv.getY(n)) * dv) / 512) / shops.length);
        prints.push(g);
      };
      const bg = shops[k][3];
      box(0, 1.85, 0.4, 5.4, 3.7, 0.82, bg);
      print(0, 3.22, 0.83, 5.3, 0.85, 1, 1, 1022, 151);
      for (let j = 0; j < 14; j++) box((j - 6.5) * 0.4, 2.77, 1.07, 0.4, 0.17, 1.15, j % 2 ? '#ffe2b2' : bg);
      for (const s of [-1, 1]) {
        box(s * 2.52, 1.4, 0.86, 0.15, 2.8, 0.2, '#bd965c');
        print(s * 1.19, 1.74, 0.84, 2.28, 1.65, 0, 160, 699, 350);
      }
      box(0, 0.49, 1.06, 4.84, 0.98, 0.54, bg);
      box(0, 1, 1.1, 4.98, 0.085, 0.67, '#e9c28e');
      for (let j = 0; j < 9; j++) box(-1.98 + j * 0.48, 0.48, 1.35, 0.023, 0.91, 0.04, '#d59b60');
      // A two-sided board faces walkers coming from either direction.
      box(2.96, 0.69, 1.92, 0.12, 1.38, 0.96, bg);
      for (const s of [-1, 1]) print(2.96 + s * 0.067, 0.75, 1.92, 0.89, 1.14, 703, 160, 320, 348, (s * Math.PI) / 2);
      const point = (x: number, z: number): P2 => [f.x + nz * x + nx * z, f.z - nx * x + nz * z];
      walls.add(point(-2.66, 1.29), point(2.66, 1.29), true);
      walls.add(point(2.96, 1.44), point(2.96, 2.4), true);
      if (f.d > 11.5) queues.push(world);
    }
  }
  spots.slice(0, 24).forEach(([, x, z], i) => stalls.value[i].set(x, z));
  if (!prints.length) return;
  const group = new THREE.Group();
  group.name = '南京路沿街店铺';
  group.userData.at = spots;
  scene.add(group);
  group.add(new THREE.Mesh(mergeGeometries(prints), new THREE.MeshBasicMaterial({ map: storefrontSheet(), color: new THREE.Color(1.5, 1.35, 1.18) })));
  const frame = new THREE.Mesh(mergeGeometries(trim), new THREE.MeshStandardMaterial({ vertexColors: true }));
  frame.layers.set(GROUND_LAYER);
  group.add(frame);
  fullCast.then(async () => {
    const seats: Seat[] = [
      [-0.6, 1.94, 3.0],
      [0.12, 2.62, 3.6],
      [-0.35, 3.73, 2.96],
      [1.32, 2.04, 3.8],
    ].map(([x, z, h], i) => ({ x, y: 0, z, h, pose: { clip: i % 2 ? '*_look' : '*_idle', at: 1.37 * i } }));
    const people = crowd(['f05', 'm05', 'f02', 'm08', 'f07', 'm04', 'f03', 'm07'], seats, (y, up) => (0.54 + 0.28 * Math.min(1, y)) * (0.76 + 0.35 * up), 0.81);
    for (const [i, world] of queues.entries()) {
      const line = await people.lod(i % 3);
      line.addLevel(new THREE.Object3D(), 125);
      line.applyMatrix4(world);
      group.add(line);
    }
  });
}
