// The city bus: an open shell with a lit saloon inside, so you look through the windows at seats and passengers.
// Front is +z; the doors are on the right (-x), towards the kerb.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { wheelGeometry } from './cars';

export const BUS = { len: 10.5, w: 2.5, h: 3.05 };
const L = BUS.len / 2, W = BUS.w / 2, R = 0.48, FRONT = 2.75, REAR = -2.6, SILL = 1.12, HEAD = 2.52;
const LIVERY = [0x1466b8, 0x1f9a5a, 0xc8202c]; // the band along the skirt
const ROUTES = ['20路  外滩', '37路  北京东路', '65路  外白渡桥', '71路  延安东路外滩', '33路  十六铺', '隧道六线  陆家嘴', '陆家嘴金融城1路', '81路  东方明珠'];

const paint = (g: THREE.BufferGeometry, c: number) => {
  const o = g.index ? g.toNonIndexed() : g, col = new THREE.Color(c), a = new Float32Array(o.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) col.toArray(a, i);
  o.deleteAttribute('uv');
  return o.setAttribute('color', new THREE.BufferAttribute(a, 3));
};
const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: number) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
const round = (w: number, h: number, d: number, r: number, x: number, y: number, z: number, c: number) => paint(new RoundedBoxGeometry(w, h, d, 3, r).translate(x, y, z), c);

const DOORS = [[3.45, 4.75], [-0.75, 0.65]]; // z ranges
function shell(band: number) {
  const g: THREE.BufferGeometry[] = [], white = 0xe8ebee, black = 0x0b0c0f;
  g.push(round(BUS.w, 0.5, BUS.len, 0.2, 0, HEAD + 0.28, 0, white)); // roof
  g.push(round(1.9, 0.2, 2.6, 0.08, 0, 3.12, -1.6, 0xc9ced4), round(1.5, 0.16, 1.4, 0.07, 0, 3.1, 2.4, 0xc9ced4)); // air conditioning, batteries
  for (const s of [-1, 1]) {
    // skirt between the wheel arches, then the coloured band above it; the doors break both
    const cuts = [[-L + 0.12, REAR - 0.62], [REAR + 0.62, FRONT - 0.62], [FRONT + 0.62, L - 0.12]];
    const open = (a: number, b: number) => { let list = [[a, b]]; if (s < 0) for (const [p, q] of DOORS) list = list.flatMap(([u, v]) => (q <= u || p >= v ? [[u, v]] : [[u, p], [q, v]].filter(([m, n]) => n - m > 0.02))); return list; };
    for (const [a, b] of cuts) for (const [u, v] of open(a, b)) g.push(box(0.07, 0.52, v - u, s * (W - 0.035), 0.55, (u + v) / 2, band));
    for (const [u, v] of open(-L + 0.12, L - 0.12)) g.push(box(0.07, SILL - 1.0, v - u, s * (W - 0.035), (SILL + 1.0) / 2, (u + v) / 2, white));
    for (const [a, b] of [[-L + 0.12, REAR - 0.5], [REAR + 0.5, FRONT - 0.5], [FRONT + 0.5, L - 0.12]]) for (const [u, v] of open(a, b)) g.push(box(0.07, 0.19, v - u, s * (W - 0.035), 0.905, (u + v) / 2, band));
    for (const z of [FRONT, REAR]) { // arch trims and dark wells
      g.push(paint(new THREE.RingGeometry(R + 0.04, R + 0.17, 28, 1, 0, Math.PI).rotateY((s * Math.PI) / 2).translate(s * (W + 0.004), R, z), black));
      g.push(paint(new THREE.CylinderGeometry(R + 0.1, R + 0.1, 0.5, 24, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).translate(s * (W - 0.27), R, z), 0x040404), paint(new THREE.CircleGeometry(R + 0.12, 24, 0, Math.PI).rotateY((s * Math.PI) / 2).translate(s * (W - 0.5), R, z), 0x040404));
      for (const e of [-1, 1]) g.push(box(0.07, 0.5, 0.1, s * (W - 0.035), 0.77, z + e * 0.61, band));
    }
    for (const z of [-L + 0.16, -3.8, -2.4, -0.85, 0.72, 2.05, 3.38, L - 0.1]) g.push(box(0.08, HEAD - SILL + 0.1, 0.1, s * (W - 0.05), (HEAD + SILL) / 2, z, black)); // window posts
    g.push(box(0.05, 0.07, BUS.len - 0.4, s * (W - 0.02), HEAD + 0.02, 0, black));
    g.push(round(0.13, 0.42, 0.2, 0.05, s * (W + 0.2), 2.05, L + 0.12, black), box(0.28, 0.04, 0.05, s * (W + 0.06), 2.3, L + 0.06, black)); // mirrors
  }
  for (const [a, b] of DOORS) { // two leaves with a rubber edge
    for (const z of [a + 0.03, (a + b) / 2, b - 0.03]) g.push(box(0.06, HEAD - 0.34, 0.06, -W + 0.04, (HEAD + 0.34) / 2, z, black));
    g.push(box(0.06, 0.1, b - a, -W + 0.04, 0.38, (a + b) / 2, black), box(0.06, 0.05, b - a, -W + 0.04, 1.1, (a + b) / 2, black));
  }
  // front: bumper, band, dash panel; rear: engine cover
  g.push(round(BUS.w, 0.62, 0.3, 0.1, 0, 0.56, L - 0.13, band), round(BUS.w - 0.02, 0.3, 0.24, 0.08, 0, 0.98, L - 0.12, white), box(1.5, 0.16, 0.02, 0, 0.44, L + 0.025, black));
  g.push(round(BUS.w, 1.05, 0.28, 0.1, 0, 0.78, -L + 0.13, band), box(1.7, 0.42, 0.02, 0, 0.72, -L - 0.015, 0x15171b), round(BUS.w - 0.02, 0.3, 0.24, 0.08, 0, 1.4, -L + 0.12, white));
  for (const s of [-1, 1]) g.push(box(0.12, 1.5, 0.12, s * (W - 0.07), 1.85, L - 0.1, black), box(0.12, 1.2, 0.12, s * (W - 0.07), 2.0, -L + 0.1, black));
  g.push(box(BUS.w - 0.2, 0.04, BUS.len - 0.5, 0, 0.26, 0, 0x050505));
  return mergeGeometries(g);
}

/** Everything lit by the saloon's own lamps; drawn unshaded, darker towards the floor. */
function saloon() {
  const g: THREE.BufferGeometry[] = [], dark = [0x2a3140, 0x4a2c2c, 0x33402f, 0x5a5146, 0x1d1f26, 0x6a6f78];
  g.push(box(2.34, 0.04, 9.9, 0, 0.4, 0, 0x4a4d52), box(2.3, 0.03, 9.9, 0, HEAD + 0.02, 0, 0xb9b6ac), box(2.3, 1.5, 0.04, 0, 1.2, -L + 0.32, 0x77756e));
  for (const s of [-1, 1]) for (let z = -4.3, k = 0; z < 2.6; z += 0.86, k++) {
    if (s < 0 && z > -1.3 && z < 1.1) continue; // standing room by the door
    const y = z < -1.2 ? 0.62 : 0.42, x = s * 0.78;
    g.push(box(0.78, 0.07, 0.42, x, y + 0.42, z, 0x2f62a8), box(0.78, 0.62, 0.06, x, y + 0.74, z - 0.22, 0x2f62a8), box(0.5, 0.4, 0.06, x, y + 0.2, z, 0x3a3d42));
    if ((k * 7 + (s > 0 ? 3 : 0)) % 5 < 3) { // a passenger
      const c = dark[(k * 5 + (s > 0 ? 2 : 0)) % dark.length], px = x + s * 0.17;
      g.push(round(0.4, 0.56, 0.24, 0.1, px, y + 0.74, z - 0.04, c), paint(new THREE.SphereGeometry(0.105, 12, 10).scale(0.9, 1.15, 1).translate(px, y + 1.17, z), 0xa87f62), paint(new THREE.SphereGeometry(0.115, 12, 8, 0, 6.3, 0, 1.5).scale(0.92, 1.15, 1.02).translate(px, y + 1.19, z - 0.015), 0x14110f));
    }
  }
  for (const [x, z] of [[-0.35, -0.9], [-0.35, 0.8], [0.35, -0.1], [-0.35, 3.3], [0.35, 2.7]]) g.push(paint(new THREE.CylinderGeometry(0.018, 0.018, HEAD - 0.4, 8).translate(x, (HEAD + 0.4) / 2, z), 0xe0a020));
  for (const s of [-1, 1]) g.push(paint(new THREE.CylinderGeometry(0.015, 0.015, 7, 6).rotateX(Math.PI / 2).translate(s * 0.4, 2.2, -0.6), 0xe0a020));
  g.push(box(0.9, 0.5, 0.4, 0.65, 0.95, 4.7, 0x26282c), box(0.06, 1.1, 0.9, 0.2, 0.95, 4.0, 0x3a3d42)); // driver's cab
  g.push(round(0.46, 0.6, 0.26, 0.1, 0.72, 1.22, 4.05, 0x2c4a78), paint(new THREE.SphereGeometry(0.11, 12, 10).scale(0.9, 1.15, 1).translate(0.72, 1.68, 4.1), 0xa87f62));
  const all = mergeGeometries(g), p = all.attributes.position, c = all.attributes.color;
  for (let i = 0; i < p.count; i++) { const k = 0.2 + 0.62 * THREE.MathUtils.smoothstep(p.getY(i), 0.4, 2.5); c.setXYZ(i, c.getX(i) * k, c.getY(i) * k * 0.98, c.getZ(i) * k * 0.92); }
  return all;
}

function signs() {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = 512; c.height = 64 * ROUTES.length;
  g.fillStyle = '#050403'; g.fillRect(0, 0, c.width, c.height);
  g.font = '600 44px "PingFang SC", "Microsoft YaHei", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffb020';
  ROUTES.forEach((t, i) => g.fillText(t, 256, i * 64 + 34, 490));
  g.fillStyle = '#050403'; // LED dots
  for (let x = 0; x < 512; x += 4) g.fillRect(x, 0, 1, c.height);
  for (let y = 0; y < c.height; y += 4) g.fillRect(0, y, 512, 1);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1.9, 1.9, 1.9) });
}

let kit: { shells: THREE.BufferGeometry[]; saloon: THREE.BufferGeometry; glass: THREE.BufferGeometry; lamps: THREE.BufferGeometry; brake: THREE.BufferGeometry; wheel: THREE.BufferGeometry; signs: THREE.BufferGeometry[]; sign: THREE.Material } | null = null;
const coat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.15, side: THREE.DoubleSide });
const lit = new THREE.MeshBasicMaterial({ vertexColors: true });
const pane = new THREE.MeshStandardMaterial({ color: 0x0b1016, roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide });
const lamp = new THREE.MeshBasicMaterial({ vertexColors: true }), red = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 0.14, 0.07) });
let next = 0;
export function buildBus() {
  if (!kit) {
    const h = HEAD - SILL, y = (HEAD + SILL) / 2, hot = (g: THREE.BufferGeometry, r: number, gr: number, b: number) => { const o = paint(g, 0xffffff), a = o.attributes.color; for (let i = 0; i < a.count; i++) a.setXYZ(i, r, gr, b); return o; };
    kit = {
      shells: LIVERY.map(shell), saloon: saloon(), wheel: wheelGeometry(R, 0.28, 'steel'), sign: signs(),
      glass: mergeGeometries([
        ...[-1, 1].map((s) => new THREE.PlaneGeometry(BUS.len - 0.3, h).rotateY((s * Math.PI) / 2).translate(s * (W - 0.012), y, 0)),
        ...DOORS.map(([a, b]) => new THREE.PlaneGeometry(b - a, SILL - 0.4).rotateY(-Math.PI / 2).translate(-W + 0.012, (SILL + 0.4) / 2, (a + b) / 2)),
        new THREE.PlaneGeometry(BUS.w - 0.16, 1.45).translate(0, 1.83, L - 0.03), new THREE.PlaneGeometry(BUS.w - 0.2, 0.95).rotateY(Math.PI).translate(0, 2.03, -L + 0.03)]),
      lamps: mergeGeometries([
        ...[-0.55, 0.55].map((x) => hot(new THREE.BoxGeometry(0.1, 0.03, 8.6).translate(x, HEAD - 0.01, -0.3), 2.1, 2.05, 1.85)),
        ...[-1, 1].flatMap((s) => [hot(new RoundedBoxGeometry(0.42, 0.15, 0.06, 2, 0.03).translate(s * 0.93, 0.72, L + 0.02), 3.4, 3.3, 3), hot(new THREE.BoxGeometry(0.4, 0.025, 0.05).translate(s * 0.93, 0.85, L + 0.02), 2, 2.1, 2.3),
          hot(new RoundedBoxGeometry(0.13, 0.42, 0.05, 2, 0.02).translate(s * 1.1, 1.06, -L - 0.015), 1.0, 0.03, 0.02)])]),
      brake: mergeGeometries([...[-1, 1].map((s) => new THREE.BoxGeometry(0.17, 0.46, 0.05).translate(s * 1.1, 1.06, -L - 0.025)), new THREE.BoxGeometry(0.9, 0.05, 0.04).translate(0, 2.6, -L - 0.01)]),
      signs: ROUTES.map((_, i) => {
        const g = mergeGeometries([new THREE.PlaneGeometry(1.75, 0.24).translate(0, 2.68, L + 0.012), new THREE.PlaneGeometry(1.3, 0.2).rotateY(-Math.PI / 2).translate(-W - 0.012, 2.72, 2.1), new THREE.PlaneGeometry(1.2, 0.18).rotateY(Math.PI).translate(0, 2.76, -L - 0.012)]);
        const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - (i + 1 - uv.getY(k)) / ROUTES.length);
        return g;
      }),
    };
  }
  const k = kit, group = new THREE.Group(), n = next++, wheels: THREE.Object3D[] = [];
  const glass = new THREE.Mesh(k.glass, pane), brake = new THREE.Mesh(k.brake, red);
  glass.renderOrder = 3; brake.visible = false;
  group.add(new THREE.Mesh(k.shells[n % k.shells.length], coat), new THREE.Mesh(k.saloon, lit), new THREE.Mesh(k.lamps, lamp), new THREE.Mesh(k.signs[n % ROUTES.length], k.sign), glass, brake);
  for (const z of [FRONT, REAR]) for (const x of [-1, 1]) {
    const pivot = new THREE.Group(), w = new THREE.Mesh(k.wheel, coat);
    if (x > 0) w.scale.x = -1;
    pivot.position.set(x * (W - 0.17), R, z); pivot.add(w); group.add(pivot); wheels.push(pivot);
  }
  return { group, wheels, brake };
}
