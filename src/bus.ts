// The city bus: an open shell with a lit saloon inside, so you look through the windows at seats and passengers.
// Front is +z; the doors are on the right (-x), towards the kerb.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { wheelGeometry } from './cars';
import { crowd, type Seat } from './figures';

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
  // panel joints, filler flaps, side markers and the gutter along the roof
  const deep = new THREE.Color(band).multiplyScalar(0.45).getHex();
  for (const s of [-1, 1]) {
    for (const z of [-4.55, -3.75, -1.75, -0.85, 0.75, 1.6, 3.42, 4.6]) if (s > 0 || !DOORS.some(([p, q]) => z > p - 0.06 && z < q + 0.06)) g.push(box(0.004, 0.72, 0.008, s * (W + 0.001), 0.66, z, deep));
    for (const z of [-4.2, -1.3, 1.2, 3.3]) if (s > 0 || !DOORS.some(([p, q]) => z > p - 0.1 && z < q + 0.1)) g.push(round(0.02, 0.035, 0.09, 0.008, s * (W + 0.004), 0.4, z, 0xff8a10));
    g.push(box(0.03, 0.025, BUS.len - 0.5, s * (W - 0.005), HEAD + 0.09, 0, 0xb9bec4));
    g.push(round(0.36, 0.24, 0.05, 0.03, s * 0.94, 0.75, L + 0.0, 0x101216), round(0.17, 0.72, 0.05, 0.03, s * 1.1, 1.06, -L + 0.0, 0x101216)); // lamp surrounds
    g.push(paint(new THREE.CylinderGeometry(0.007, 0.007, 0.95, 6).rotateZ(s * 1.12).translate(s * 0.48, 1.36, L + 0.03), 0x0a0b0d), paint(new THREE.CylinderGeometry(0.01, 0.01, 0.42, 6).rotateZ(s * 0.75).translate(s * 0.2, 1.26, L + 0.04), 0x15171a)); // wipers
  }
  for (let i = 0; i < 4; i++) g.push(box(1.44, 0.018, 0.02, 0, 0.385 + i * 0.037, L + 0.034, 0x3a3d42));
  for (let i = 0; i < 8; i++) g.push(box(1.62, 0.02, 0.02, 0, 0.545 + i * 0.05, -L - 0.024, 0x3a3d42));
  g.push(box(BUS.w - 0.24, 0.03, 0.03, 0, 1.12, L + 0.0, black), round(BUS.w - 0.1, 0.34, 0.1, 0.04, 0, 2.67, L - 0.035, 0x0d0e11), box(0.46, 0.15, 0.012, 0, 0.62, L + 0.026, 0x0b3fb4), box(0.46, 0.15, 0.012, 0, 0.42, -L - 0.024, 0x0b3fb4)); // sign visor, plates
  g.push(box(BUS.w - 0.2, 0.04, BUS.len - 0.5, 0, 0.26, 0, 0x050505));
  return mergeGeometries(g);
}

/** Double seats: side (+1 is the driver's side), z, floor height. */
const SEATS: [number, number, number][] = [];
for (const s of [-1, 1]) for (let z = -4.3; z < 2.6; z += 0.86) if (s > 0 || z < -1.3 || z > 1.1) SEATS.push([s, z, z < -1.2 ? 0.62 : 0.42]);
const CAST = ['m01', 'f03', 'm05', 'f07', 'm08', 'f02', 'm04', 'f04'];
/** Who is aboard, and what they are doing. */
function passengers(): Seat[] {
  const out: Seat[] = [{ x: 0.72, y: 0.46, z: 3.9, h: 0, pose: { clip: 'm_sit', at: 0.5, L: [0.17, 0.86, 0.5], R: [-0.17, 0.86, 0.5] } }]; // the driver
  SEATS.forEach(([s, z, y], k) => [-0.2, 0.2].forEach((o, i) => {
    const n = (k * 7 + i * 5 + (s > 0 ? 3 : 0)) % 10;
    if (n < 6) out.push({ x: s * 0.76 + o, y, z: z - 0.02, h: o * s > 0 ? -s * 0.16 : (n % 3 - 1) * 0.1, pose: n % 3 ? { clip: 'm_sit', at: n * 0.5 } : { clip: 'm_sit', at: n * 0.5, R: [-0.08, 0.86, 0.34] } }); // some look at a phone
  }));
  out.push({ x: -0.62, y: 0.42, z: 0.35, h: 1.3, pose: { clip: '*_idle', at: 1, R: [-0.3, 1.32, 0.12] } }, { x: -0.72, y: 0.42, z: -0.55, h: 1.75, pose: { clip: '*_text', at: 2 } },
    { x: 0.1, y: 0.42, z: 1.6, h: -0.2, pose: { clip: '*_idle', at: 2, L: [0.3, 1.56, 0.1] } }, { x: -0.1, y: 0.62, z: -2.3, h: 0.25, pose: { clip: '*_look', at: 3, R: [-0.3, 1.38, 0.1] } });
  return out;
}
let aboard: ReturnType<typeof crowd> | null = null;

/** Everything lit by the saloon's own lamps; drawn unshaded, darker towards the floor. */
function saloon() {
  const g: THREE.BufferGeometry[] = [], blue = 0x2f62a8, shade = 0x24508c, grey = 0x3a3d42, rail = 0xe0a020;
  g.push(box(2.34, 0.04, 9.9, 0, 0.4, 0, 0x4a4d52), box(2.3, 0.03, 9.9, 0, HEAD + 0.02, 0, 0xb9b6ac), box(2.3, 0.95, 0.04, 0, 0.95, -L + 0.32, 0x77756e));
  g.push(box(2.34, 0.2, 3.7, 0, 0.51, -3.05, 0x54575c), box(2.3, 0.03, 0.05, 0, 0.62, -1.2, rail)); // raised floor at the back, its edge marked
  for (const [side, z, y] of SEATS) for (const o of [-0.2, 0.2]) { // moulded shells: cushion, back with a rolled top, grab handle
    const x = side * 0.76 + o;
    g.push(round(0.38, 0.06, 0.4, 0.028, x, y + 0.4, z + 0.02, blue), paint(new RoundedBoxGeometry(0.38, 0.56, 0.05, 3, 0.024).rotateX(-0.16).translate(x, y + 0.72, z - 0.22), blue), paint(new RoundedBoxGeometry(0.3, 0.4, 0.02, 2, 0.01).rotateX(-0.16).translate(x, y + 0.7, z - 0.185), shade));
    g.push(paint(new THREE.TorusGeometry(0.075, 0.011, 6, 14, Math.PI).scale(1.4, 0.8, 1).translate(x, y + 0.98, z - 0.27), rail));
    if (o > 0) g.push(box(0.5, 0.05, 0.3, side * 0.76, y + 0.34, z, grey), box(0.07, 0.34, 0.26, side * 0.76, y + 0.17, z, grey));
  }
  for (const [x, z] of [[-0.35, -0.9], [-0.35, 0.8], [0.35, -0.1], [-0.35, 3.3], [0.35, 2.7]]) g.push(paint(new THREE.CylinderGeometry(0.018, 0.018, HEAD - 0.4, 8).translate(x, (HEAD + 0.4) / 2, z), rail));
  for (const s of [-1, 1]) {
    g.push(paint(new THREE.CylinderGeometry(0.015, 0.015, 7, 6).rotateX(Math.PI / 2).translate(s * 0.4, 2.2, -0.6), rail));
    for (let z = -3.8; z < 2.8; z += 0.55) g.push(box(0.022, 0.13, 0.03, s * 0.4, 2.13, z, 0xc9c4b4), paint(new THREE.TorusGeometry(0.052, 0.009, 6, 14).rotateY(Math.PI / 2).translate(s * 0.4, 2.02, z), 0xd8d4c8)); // hanging straps
  }
  g.push(box(0.9, 0.5, 0.4, 0.65, 0.95, 4.7, 0x26282c), box(0.06, 1.1, 0.9, 0.2, 0.95, 4.0, 0x3a3d42)); // driver's cab
  g.push(round(0.44, 0.09, 0.44, 0.04, 0.72, 0.86, 3.96, 0x26282c), paint(new RoundedBoxGeometry(0.44, 0.78, 0.09, 3, 0.04).rotateX(-0.12).translate(0.72, 1.26, 3.7), 0x26282c), paint(new THREE.TorusGeometry(0.21, 0.015, 8, 28).rotateX(-1.0).translate(0.72, 1.27, 4.44), 0x0c0d0f), paint(new THREE.CylinderGeometry(0.03, 0.04, 0.4, 10).rotateX(0.55).translate(0.72, 1.1, 4.54), 0x15171a));
  const all = mergeGeometries(g), p = all.attributes.position, c = all.attributes.color;
  for (let i = 0; i < p.count; i++) { const k = 0.2 + 0.62 * THREE.MathUtils.smoothstep(p.getY(i), 0.4, 2.5); c.setXYZ(i, c.getX(i) * k, c.getY(i) * k * 0.98, c.getZ(i) * k * 0.92); }
  return all;
}

function signs() {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = 1024; c.height = 64 * ROUTES.length;
  g.fillStyle = '#050403'; g.fillRect(0, 0, c.width, c.height);
  g.font = '600 44px "PingFang SC", "Microsoft YaHei", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffb020';
  ROUTES.forEach((t, i) => g.fillText(t, 256, i * 64 + 34, 490));
  g.fillStyle = '#050403'; // LED dots
  for (let x = 0; x < 512; x += 4) g.fillRect(x, 0, 1, c.height);
  for (let y = 0; y < c.height; y += 4) g.fillRect(0, y, 512, 1);
  // right half: advertisements for the driver's side, 4 x 0.62 m
  ([['鲜肉月饼 现烤现卖', '老字号 · 趁热吃', '#e8b020', '#a8201a', '#fff4d8'], ['浦江夜游', '每晚七点 十六铺码头', '#1a2f80', '#6a3aa0', '#ffffff'], ['周末 去江边走走', '全程亲水步道 免费开放', '#0f6a58', '#6ab87a', '#ffffff'], ['点外卖 上魔都外卖', '热食速递 准时送到', '#f2b400', '#ffd860', '#17140a']] as const).forEach(([a, b, c0, c1, ink], i) => {
    const y = i * 128, q = g.createLinearGradient(512, y, 1024, y + 80); q.addColorStop(0, c0); q.addColorStop(1, c1); g.fillStyle = q; g.fillRect(512, y, 512, 80);
    g.fillStyle = 'rgba(255,255,255,.14)'; for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(860 + k * 38, y + 60 - k * 9, 44, 0, 7); g.fill(); }
    g.fillStyle = ink; g.textAlign = 'left'; g.font = '800 42px "PingFang SC", "Microsoft YaHei", sans-serif'; g.fillText(a, 528, y + 31, 350); g.font = '500 19px "PingFang SC", "Microsoft YaHei", sans-serif'; g.fillText(b, 530, y + 65, 300);
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return new THREE.MeshBasicMaterial({ map: t, vertexColors: true });
}

let kit: { shells: THREE.BufferGeometry[]; saloon: THREE.BufferGeometry; glass: THREE.BufferGeometry; lamps: THREE.BufferGeometry; brake: THREE.BufferGeometry; wheel: THREE.BufferGeometry; signs: THREE.BufferGeometry[]; sign: THREE.Material } | null = null;
const coat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.15, side: THREE.DoubleSide });
const lit = new THREE.MeshBasicMaterial({ vertexColors: true });
const pane = new THREE.MeshStandardMaterial({ color: 0x0b1016, roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide });
const lamp = new THREE.MeshBasicMaterial({ vertexColors: true }), red = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 0.14, 0.07) });
let next = 0;
/** The passengers get on once `cast` is here. */
export function buildBus(cast: Promise<void>) {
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
        const g = mergeGeometries([new THREE.PlaneGeometry(1.9, 0.26).translate(0, 2.67, L + 0.018), new THREE.PlaneGeometry(1.3, 0.2).rotateY(-Math.PI / 2).translate(-W - 0.012, 2.72, 2.1), new THREE.PlaneGeometry(1.2, 0.18).rotateY(Math.PI).translate(0, 2.76, -L - 0.012)]);
        const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) / 2, 1 - (i + 1 - uv.getY(k)) / ROUTES.length);
        const ad = new THREE.PlaneGeometry(4, 0.625).rotateY(Math.PI / 2).translate(W + 0.006, 0.69, 0.08), av = ad.attributes.uv;
        for (let k = 0; k < av.count; k++) av.setXY(k, 0.5 + av.getX(k) / 2, 1 - ((i % 4) * 128 + (1 - av.getY(k)) * 80) / (64 * ROUTES.length));
        const tone = (q: THREE.BufferGeometry, v: number) => q.setAttribute('color', new THREE.BufferAttribute(new Float32Array(q.attributes.position.count * 3).fill(v), 3));
        return mergeGeometries([tone(g, 1.9), tone(ad, 0.42)]); // lit letters; a printed panel under street lamps
      }),
    };
  }
  const k = kit, group = new THREE.Group(), n = next++, wheels: THREE.Object3D[] = [];
  const glass = new THREE.Mesh(k.glass, pane), brake = new THREE.Mesh(k.brake, red);
  glass.renderOrder = 3; brake.visible = false;
  group.add(new THREE.Mesh(k.shells[n % k.shells.length], coat), new THREE.Mesh(k.saloon, lit), new THREE.Mesh(k.lamps, lamp), new THREE.Mesh(k.signs[n % ROUTES.length], k.sign), glass, brake);
  cast.then(async () => {
    aboard ??= crowd(CAST, passengers(), (y, up) => (0.3 + 0.55 * THREE.MathUtils.smoothstep(y, 0.5, 2.3)) * (0.72 + 0.4 * up));
    group.add(await aboard.lod(n % 3));
  });
  for (const z of [FRONT, REAR]) for (const x of [-1, 1]) {
    const pivot = new THREE.Group(), w = new THREE.Mesh(k.wheel, coat);
    if (x > 0) w.scale.x = -1;
    pivot.position.set(x * (W - 0.17), R, z); pivot.add(w); group.add(pivot); wheels.push(pivot);
  }
  return { group, wheels, brake };
}
