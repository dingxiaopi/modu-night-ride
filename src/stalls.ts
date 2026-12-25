// Night-market food stalls for the old streets of Puxi: striped awning, lit signboard, a hot counter with steam, stools.
// Local axes: +x along the street, +z towards the road, where the customers stand.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { time } from './city';
import { crowd, type Seat } from './figures';
import { fullCast } from './models';

export interface Stall { x: number; z: number; r: number; k?: number }
type Place = (items: Stall[], geo: THREE.BufferGeometry, mat: THREE.Material, o?: { far?: THREE.BufferGeometry; d0?: number; d1?: number; dry?: boolean; ground?: number }) => void;
const MENU: [string, string, string][] = [['炭烤生蚝', '#b3151b', '#fff1c8'], ['铁板鱿鱼', '#f2b41c', '#5a1206'], ['葱油拌面', '#0e5a3c', '#ffe9b0'], ['长沙臭豆腐', '#1a1a1e', '#ffb028'], ['砂锅馄饨', '#c8341a', '#ffffff'], ['现炒年糕', '#143c7a', '#ffe27a'], ['羊肉串', '#8a1010', '#ffd45a'], ['桂花酒酿', '#e9dcc0', '#8a2a12']];
/** What stall number `k` sells. */
export const dish = (k: number) => MENU[(k * 3) % MENU.length][0];
const CLOTH = [[0xc02a22, 0xe8e0d0], [0x1f5fa8, 0xe8e0d0], [0x1f7a4c, 0xe8e0d0], [0xd08a18, 0xe8e0d0]];

const paint = (g: THREE.BufferGeometry, c: number) => {
  const o = g.index ? g.toNonIndexed() : g, col = new THREE.Color(c), a = new Float32Array(o.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) col.toArray(a, i);
  o.deleteAttribute('uv');
  return o.setAttribute('color', new THREE.BufferAttribute(a, 3));
};
const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: number) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
const can = (r0: number, r1: number, h: number, x: number, y: number, z: number, c: number, n = 14) => paint(new THREE.CylinderGeometry(r0, r1, h, n).translate(x, y, z), c);

function frame([a, b]: number[]) {
  const g: THREE.BufferGeometry[] = [], steel = 0x9aa0a6, wood = 0x6a4326, dark = 0x17181b;
  for (const x of [-1.25, 1.25]) for (const z of [-0.8, 0.75]) g.push(can(0.022, 0.022, z > 0 ? 2.3 : 2.55, x, z > 0 ? 1.15 : 1.275, z, steel, 8));
  const N = 12; // awning strips, with a hanging valance
  for (let i = 0; i < N; i++) {
    const w = 2.8 / N, x = -1.4 + w * (i + 0.5), c = i % 2 ? b : a;
    g.push(paint(new THREE.BoxGeometry(w, 0.015, 2.2).rotateX(0.16).translate(x, 2.44, 0.1), c), box(w, 0.17, 0.012, x, 2.18, 1.19, c), paint(new THREE.CylinderGeometry(w / 2, w / 2, 0.012, 10, 1, false, 0, Math.PI).rotateX(-Math.PI / 2).rotateZ(-Math.PI / 2).translate(x, 2.095, 1.19), c));
  }
  g.push(paint(new RoundedBoxGeometry(2.3, 0.72, 0.72, 2, 0.02).translate(0, 0.5, 0.3), 0x8d9298), box(2.36, 0.04, 0.8, 0, 0.88, 0.3, 0xa9adb1), box(2.2, 0.5, 0.02, 0, 0.5, 0.668, a)); // counter
  for (const x of [-0.95, 0.95]) g.push(paint(new THREE.TorusGeometry(0.17, 0.04, 8, 18).rotateY(Math.PI / 2).translate(x, 0.21, 0.3), dark));
  g.push(can(0.33, 0.2, 0.12, -0.7, 0.97, 0.3, 0x24262a, 20), can(0.3, 0.3, 0.02, -0.7, 1.015, 0.3, 0xb4672a, 20)); // wok
  for (let i = 0; i < 9; i++) g.push(paint(new THREE.SphereGeometry(0.05, 7, 5).scale(1.2, 0.6, 1).translate(-0.7 + Math.cos(i * 2.4) * 0.028 * i, 1.03, 0.3 + Math.sin(i * 2.4) * 0.028 * i), [0xc97a30, 0x5f8a30, 0xd9a050][i % 3]));
  g.push(box(0.8, 0.07, 0.42, 0.25, 0.94, 0.3, dark)); // grill, skewers across it
  for (let i = 0; i < 11; i++) g.push(box(0.012, 0.012, 0.56, -0.1 + i * 0.07, 0.99, 0.32, 0xc9a56a), paint(new THREE.CapsuleGeometry(0.019, 0.25, 3, 8).rotateX(Math.PI / 2).translate(-0.1 + i * 0.07, 0.998, 0.28), i % 3 ? 0x8a4522 : 0xa85f2c));
  for (let i = 0; i < 3; i++) g.push(can(0.1, 0.1, 0.1 + i * 0.05, 0.86, 0.95 + i * 0.025, 0.1 + i * 0.2, 0xe8e4da));
  for (const [x, z, c] of [[-1.05, 0.55, 0xb02018], [-0.97, 0.57, 0xd8a020], [1.08, 0.58, 0x3a1a10]]) g.push(can(0.03, 0.035, 0.17, x, 0.98, z, c, 8));
  // folding tables and plastic stools beside it
  for (const [x, z] of [[2.35, 0.1], [3.75, 0.25]]) {
    g.push(box(0.75, 0.03, 0.75, x, 0.62, z, 0xc9c2b2), can(0.02, 0.02, 0.6, x - 0.28, 0.3, z - 0.28, steel, 6), can(0.02, 0.02, 0.6, x + 0.28, 0.3, z - 0.28, steel, 6), can(0.02, 0.02, 0.6, x - 0.28, 0.3, z + 0.28, steel, 6), can(0.02, 0.02, 0.6, x + 0.28, 0.3, z + 0.28, steel, 6));
    g.push(can(0.09, 0.055, 0.06, x - 0.15, 0.665, z, 0xece8e0), can(0.035, 0.035, 0.2, x + 0.18, 0.73, z - 0.12, 0x1f5a30, 10), can(0.013, 0.03, 0.08, x + 0.18, 0.87, z - 0.12, 0x1f5a30, 8));
    for (const e of [-1, 1]) { // moulded plastic stools: dished seat, four splayed legs, a brace
      const c = e > 0 ? 0xb0261f : 0x1d56a0, sz = z + e * 0.62;
      g.push(paint(new RoundedBoxGeometry(0.29, 0.035, 0.29, 3, 0.016).translate(x, 0.415, sz), c), box(0.27, 0.05, 0.27, x, 0.385, sz, c), can(0.03, 0.03, 0.004, x, 0.434, sz, 0x2a1210, 10));
      for (const a of [-1, 1]) for (const b of [-1, 1]) g.push(paint(new THREE.CylinderGeometry(0.02, 0.026, 0.4, 5).rotateZ(a * 0.09).rotateX(-b * 0.09).translate(x + a * 0.13, 0.195, sz + b * 0.13), c));
      for (const a of [-1, 1]) g.push(box(0.26, 0.025, 0.012, x, 0.17, sz + a * 0.145, c), box(0.012, 0.025, 0.26, x + a * 0.145, 0.17, sz, c));
    }
    g.push(can(0.075, 0.05, 0.05, x + 0.1, 0.66, z + 0.2, 0xb8c4c8), box(0.006, 0.006, 0.22, x - 0.02, 0.665, z + 0.16, 0xc9a56a), box(0.006, 0.006, 0.22, x - 0.035, 0.665, z + 0.17, 0xc9a56a), box(0.1, 0.07, 0.1, x + 0.27, 0.67, z + 0.12, 0xd9d4c4)); // bowl, chopsticks, tissues
  }
  g.push(can(0.16, 0.13, 0.42, -1.6, 0.21, 0.2, 0x2a5a3a), can(0.15, 0.15, 0.55, -1.62, 0.28, -0.4, 0x8a8f94), box(0.5, 0.3, 0.36, 0.7, 0.16, -0.62, wood)); // bin, gas bottle, crate
  return mergeGeometries(g);
}

function boards() {
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 512; c.height = 96 * MENU.length;
  MENU.forEach(([t, back, ink], i) => {
    g.fillStyle = back; g.fillRect(0, i * 96, 512, 96); g.strokeStyle = ink; g.lineWidth = 3; g.strokeRect(7, i * 96 + 7, 498, 82);
    g.fillStyle = ink; g.font = '800 62px "PingFang SC", "Microsoft YaHei", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 256, i * 96 + 51, 440);
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(0.8, 0.77, 0.7) });
}

/** Printed vinyl on the front of the cart: the dish, a price list, pictures of the food and a payment code. */
function fronts() {
  const W = 1024, H = 232, c = document.createElement('canvas'), g = c.getContext('2d')!, font = '"PingFang SC", "Microsoft YaHei", sans-serif'; c.width = W; c.height = H * MENU.length;
  const rnd = (k: number) => { const v = Math.sin(k * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
  MENU.forEach(([name, back, ink], i) => {
    g.save(); g.translate(0, i * H); g.beginPath(); g.rect(0, 0, W, H); g.clip();
    g.fillStyle = back; g.fillRect(0, 0, W, H);
    g.globalAlpha = 0.09; g.fillStyle = ink; for (let k = 0; k < 24; k++) { const a = (k / 24) * 6.283; g.beginPath(); g.moveTo(265, 116); g.arc(265, 116, 900, a, a + 0.13); g.fill(); } g.globalAlpha = 1; // sun rays
    g.strokeStyle = ink; g.lineWidth = 4; g.strokeRect(10, 10, W - 20, H - 20);
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 78px ${font}`; g.fillText(name, 195, 92, 330); g.font = `600 27px ${font}`; g.fillText('现点现做 · 祖传配方', 195, 165, 330);
    for (let d = 0; d < 2; d++) { // two plates of food
      const x = 450 + d * 158, y = 116, hue = 18 + rnd(i * 7 + d) * 28;
      g.fillStyle = '#0004'; g.beginPath(); g.ellipse(x + 4, y + 8, 74, 74, 0, 0, 7); g.fill(); g.fillStyle = '#efe9dc'; g.beginPath(); g.arc(x, y, 72, 0, 7); g.fill(); g.fillStyle = '#cfc7b6'; g.beginPath(); g.arc(x, y, 56, 0, 7); g.fill(); g.fillStyle = `hsl(${hue} 62% 24%)`; g.beginPath(); g.arc(x, y, 53, 0, 7); g.fill();
      for (let k = 0; k < 46; k++) { const a = rnd(k + i * 50 + d * 400) * 6.283, q = Math.sqrt(rnd(k + 900 + i)) * 44; g.save(); g.translate(x + Math.cos(a) * q, y + Math.sin(a) * q); g.rotate(a * 3); g.fillStyle = k % 6 === 0 ? '#5f9a35' : k % 9 === 0 ? '#c22a1a' : `hsl(${hue + rnd(k) * 14} ${58 + rnd(k + 3) * 20}% ${34 + rnd(k + 5) * 26}%)`; g.beginPath(); g.ellipse(0, 0, k % 6 ? 11 : 6, k % 6 ? 6.5 : 3, 0, 0, 7); g.fill(); g.fillStyle = '#fff3'; g.beginPath(); g.ellipse(-2, -2, 4, 1.6, 0, 0, 7); g.fill(); g.restore(); }
    }
    g.fillStyle = ink; g.font = `700 28px ${font}`; ['小份', '大份', '加料'].forEach((t, k) => { const y = 62 + k * 54; g.textAlign = 'left'; g.fillText(t, 706, y); g.textAlign = 'right'; g.fillText(`¥${[10, 16, 5][k] + ((i * 3 + k) % 4)}`, 846, y); g.fillRect(706, y + 21, 140, 2); });
    g.fillStyle = '#f4f4f0'; g.fillRect(872, 40, 126, 152); g.fillStyle = '#15171a'; // payment code
    for (let u = 0; u < 21; u++) for (let v = 0; v < 21; v++) { const cu = Math.min(u, 20 - u), cv = Math.min(v, 20 - v), eye = cu < 7 && cv < 7 && !(u > 13 && v > 13), m = Math.max(Math.abs(cu - 3), Math.abs(cv - 3)); if (eye ? m === 3 || m < 2 : rnd(u * 31 + v * 7 + i) > 0.5) g.fillRect(882 + u * 5, 48 + v * 5, 5.4, 5.4); }
    g.textAlign = 'center'; g.font = `700 20px ${font}`; g.fillText('扫码付款', 935, 174); g.restore();
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.45, emissive: 0xffc890, emissiveMap: t, emissiveIntensity: 0.14 });
}

/** People eating at the folding tables. */
const DINERS: Seat[] = ([[2.35, 0.7, Math.PI, 0], [2.35, -0.5, 0, 1], [3.75, 0.85, Math.PI, 2], [3.75, -0.35, 0, 3]] as const).map(([x, z, h, k]) => ({ x, y: 0, z, h, pose: { clip: 'm_sit', at: k * 0.7, R: [-0.08, k % 2 ? 0.78 : 1.0, 0.36], L: [0.12, 0.72, 0.34] } }));
export function buildStalls(at: Stall[], place: Place) {
  fullCast.then(async () => {
    const light = (y: number, up: number) => (0.2 + 0.12 * Math.min(1, y)) * (0.75 + 0.45 * up);
    for (const [i, seats] of [DINERS.slice(0, 3), [DINERS[1], DINERS[2], DINERS[3]], DINERS.slice(0, 2)].entries()) {
      const c = crowd(['m07', 'f03', 'm01', 'f05', 'm08', 'f07'], seats, light, 0.62);
      const own = at.filter((_, k) => k % 4 === i), half = own.filter((_, k) => k % 2), others = own.filter((_, k) => !(k % 2));
      for (const [k, l] of [half, others].entries()) place(l, await c.get(i + k * 3, true), c.mat, { far: await c.get(i + k * 3, false), d0: 14, d1: 110 });
    }
  });
  const wares = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide, emissive: 0xffa860, emissiveIntensity: 0.0 });
  wares.onBeforeCompile = (sh) => { // the bulbs under the awning, without a real light: strongest on the counter, gone a few metres out
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;').replace('#include <emissivemap_fragment>',
      '{ vec3 q = vL - vec3(0., 1.95, .3); q.x = max(abs(q.x) - .8, 0.); totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .72, .42) * (vL.y > 2.05 ? .22 : .42) / (.7 + dot(q, q)); }');
  };
  CLOTH.forEach((c, i) => place(at.filter((_, k) => k % CLOTH.length === i), frame(c), wares, { d1: 170 }));
  const sign = boards(), vinyl = fronts();
  MENU.forEach((_, i) => {
    const g = new THREE.PlaneGeometry(2.1, 0.4).rotateX(0.06).translate(0, 2.52, 1.2), uv = g.attributes.uv;
    for (let k = 0; k < 4; k++) uv.setY(k, 1 - (i + 1 - uv.getY(k)) / MENU.length);
    const f = new THREE.PlaneGeometry(2.2, 0.5).translate(0, 0.5, 0.681), fu = f.attributes.uv;
    for (let k = 0; k < 4; k++) fu.setY(k, 1 - (i + 1 - fu.getY(k)) / MENU.length);
    place(at.filter((_, k) => (k * 3) % MENU.length === i), f, vinyl, { d1: 120 });
    place(at.filter((_, k) => (k * 3) % MENU.length === i), mergeGeometries([g, g.clone().rotateY(Math.PI).translate(0, 0, 2.39)]), sign, { d1: 260 });
  });
  const bulbs = [-0.9, -0.3, 0.3, 0.9].map((x) => new THREE.SphereGeometry(0.045, 10, 8).translate(x, 2.02, 0.45));
  place(at, mergeGeometries(bulbs), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.6, 2.4, 1.2) }), { d1: 260 });
  place(at, mergeGeometries([new THREE.PlaneGeometry(0.72, 0.34).rotateX(-Math.PI / 2).translate(0.25, 0.981, 0.3)]), new THREE.ShaderMaterial({ uniforms: { time }, vertexShader: 'varying vec2 u; varying float s; void main(){ u = uv; s = instanceMatrix[3].x; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform float time; varying vec2 u; varying float s; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); } void main(){ float k = h(floor(u * vec2(18., 8.)) + s); gl_FragColor = vec4(vec3(2.6, .55, .08) * k * k * (.7 + .3 * sin(time * 3. + k * 40.)), 1.); }' }), { d1: 60 }); // embers
  // steam: a few soft cards that always face the camera
  const n = 7, p: number[] = [], q: number[] = [];
  for (let i = 0; i < n; i++) for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { p.push(i % 3 ? -0.7 : 0.25, 1, 0.3); q.push(u, v, i / n); }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)).setAttribute('q', new THREE.Float32BufferAttribute(q, 3)); g.computeBoundingSphere(); g.boundingSphere!.radius = 2;
  place(at, g, new THREE.ShaderMaterial({ uniforms: { time }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 q; uniform float time; varying vec2 u; varying float k, s; void main(){ float o = instanceMatrix[3].x * 3.7 + instanceMatrix[3].z, t = fract(time * .22 + q.z + fract(o)); u = q.xy; s = q.z * 9. + o; k = smoothstep(0., .15, t) * (1. - t) * (1. - t);
      vec4 w = instanceMatrix * vec4(position, 1.); w.xyz += vec3(sin(time * .5 + s) * .25 + .25, 1.7 * t, .15) * t * vec3(1., 1. / max(t, .01), 1.); vec4 e = viewMatrix * w; e.xy += q.xy * (.12 + .5 * t); gl_Position = projectionMatrix * e; }`,
    fragmentShader: 'varying vec2 u; varying float k, s; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + 1.), f.x), f.y); } void main(){ float a = max(0., 1. - length(u)); a *= .35 + .9 * n(u * 2.6 + s) * n(u * 5. - s); gl_FragColor = vec4(vec3(1., .82, .6) * a * k * .55, 1.); }' }), { d1: 90, dry: true });
}
