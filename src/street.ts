// Everything at street level: plane trees, lamps, signals, crossings, shelters, bikes, bridges.
import { buildStalls, type Stall } from './stalls';
import { WAIBAIDU } from './waibaidu';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { glowMaterial, GROUND_LAYER, time } from './city';
import { tex } from './load';
import { parkedCar } from './cars';
import { LIGHT_PARS, LIGHT_UNIFORMS } from './light';
import { segDist, type CityMap, type P2, type Walls, type Way } from './nav';

export interface Signal { x: number; z: number; ux: number; uz: number; half: number; phase: number }
const CYCLE = 26;
/** 0 green, 1 amber, 2 red */
export const signalState = (s: Signal) => { const u = (time.value / CYCLE + s.phase) % 1; return u < 0.4 ? 0 : u < 0.47 ? 1 : 2; };

/** Zebra across one arm of a junction: centre, unit vector along the road, half the road width. */
export interface Crossing { x: number; z: number; ux: number; uz: number; half: number; phase: number }
/** Seconds of red left for the traffic on this arm, 0 while it may drive: the time people have to cross. */
export const walkLeft = (c: Crossing) => { const u = (time.value / CYCLE + c.phase) % 1; return u < 0.47 ? 0 : (1 - u) * CYCLE; };

export interface Street {
  lamps: P2[]; busStops: P2[]; stalls: Stall[]; lots: { x: number; z: number }[]; trunks: P2[]; signals: Signal[]; crossings: Crossing[];
  /** Spots along the balustrade where people stop to look at the river; `h` faces the water. */
  views: { x: number; z: number; h: number }[]; zebra: THREE.BufferGeometry; stops: THREE.BufferGeometry;
  /** Per-frame detail switching and toppling props. */
  update(x: number, z: number, dt: number): void;
  /** Knocks over light props under a moving vehicle; returns how many were hit. */
  knock(x: number, z: number, h: number, v: number, r: number): number;
  /** True when no bike, bin or bollard stands within `r`. */
  clear(x: number, z: number, r: number): boolean;
  /** Pushes a circle out of tree trunks and poles. */
  posts(p: { x: number; z: number }, r: number): boolean;
}

const rnd = (k: number) => { const v = Math.sin(k * 91.17 + 3.1) * 43758.5453; return v - Math.floor(v); };
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const paint = (g: THREE.BufferGeometry, c: number) => {
  const o = g.index ? g.toNonIndexed() : g, col = new THREE.Color(c), a = new Float32Array(o.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) col.toArray(a, i);
  o.deleteAttribute('uv');
  o.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return o;
};
const rod = (a: THREE.Vector3, b: THREE.Vector3, r: number, seg = 6, r2 = r) =>
  new THREE.CylinderGeometry(r2, r, a.distanceTo(b), seg).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const canvas = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
};

// ---- plane trees
/** Twig with small lobed leaves. */
const leafTexture = () => canvas(512, 512, (g) => {
  g.strokeStyle = '#34361f'; g.lineWidth = 4;
  for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(256, 256); const a = i * 0.7; g.quadraticCurveTo(256 + Math.cos(a) * 110, 256 + Math.sin(a) * 90, 256 + Math.cos(a + 0.3) * 215, 256 + Math.sin(a + 0.3) * 215); g.stroke(); }
  for (let i = 0; i < 210; i++) {
    const a = rnd(i) * 6.283, d = Math.sqrt(rnd(i + 200)) * 225, s = 15 + rnd(i + 400) * 13, l = 22 + rnd(i + 600) * 24;
    g.save(); g.translate(256 + Math.cos(a) * d, 256 + Math.sin(a) * d); g.rotate(rnd(i + 800) * 7); g.scale(1, 0.62 + rnd(i + 70) * 0.38);
    g.fillStyle = `hsl(${rnd(i + 30) > 0.9 ? 62 : 76 + rnd(i + 900) * 30} ${36 + rnd(i + 950) * 18}% ${l}%)`;
    g.beginPath();
    for (let k = 0; k <= 30; k++) { const t = (k / 30) * 6.283, r = s * (0.5 + 0.5 * Math.abs(Math.cos(t * 2.5)) ** 1.3); g.lineTo(Math.cos(t) * r, Math.sin(t) * r); }
    g.fill();
    g.strokeStyle = `hsl(70 30% ${l + 12}%)`; g.lineWidth = 0.9; g.beginPath(); g.moveTo(-s * 0.8, 0); g.lineTo(s * 0.9, 0); g.stroke();
    g.restore();
  }
});
/** Cast-iron grating round a tree, in a granite frame. */
const pitMaterial = () => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: LIGHT_UNIFORMS,
  vertexShader: 'varying vec2 q; varying vec3 w; void main(){ q = position.xz; vec4 p = instanceMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
  fragmentShader: `varying vec2 q; varying vec3 w; ${LIGHT_PARS}
    void main(){ vec2 a = abs(q); float m = max(a.x, a.y), r = length(q), f = fwidth(r) + .004; vec3 c = vec3(.028, .027, .026);
      float slot = smoothstep(.012 - f, .012 + f, abs(fract(r * 14.) - .5) / 14.) , rib = step(abs(fract(atan(q.y, q.x) * 16. / 6.2832) - .5) * r, .03); c = mix(c, vec3(.006), slot * (1. - rib) * smoothstep(.06, .02, f));
      c = mix(c, vec3(.012, .01, .007), smoothstep(.3 + f, .3 - f, r)); c = mix(c, vec3(.1, .098, .092), step(.455, m));
      gl_FragColor = vec4(c * (vec3(.46, .52, .7) + lampAt(vec3(w.x, 0., w.z), vec3(0., 1., 0.), .1) * 3.5), 1.); }` });
const LIMBS = [[1.9, 6.5, 0.5], [-1.5, 6.8, 1.4], [-0.6, 6.4, -1.9], [1.0, 7.4, -1.1], [0.3, 8.0, 0.8], [-1.9, 7.2, -0.5]].map(([x, y, z]) => V(x, y, z));
function crown(cards: number, size: number) {
  const out: THREE.BufferGeometry[] = [];
  for (let i = 0; i < cards; i++) { // foliage gathers round the end of each limb
    const c = LIMBS[i % LIMBS.length], a = rnd(i + 1) * 6.283, y = rnd(i + 100) * 2 - 1, d = 0.45 + 0.55 * Math.sqrt(rnd(i + 300)), h = Math.sqrt(1 - y * y), R = 1.55 + 0.35 * rnd(i % LIMBS.length);
    const off = V(Math.cos(a) * h, y * 0.72, Math.sin(a) * h).multiplyScalar(d * R), s = size * (0.8 + rnd(i + 500) * 0.5);
    const g = new THREE.PlaneGeometry(s, s).rotateX(rnd(i + 600) * 3).rotateY(rnd(i + 700) * 6.3).translate(c.x + off.x, c.y + off.y, c.z + off.z);
    const p = g.attributes.position, n = g.attributes.normal, col = new Float32Array(p.count * 3);
    for (let k = 0; k < p.count; k++) {
      const v = V(p.getX(k) - c.x * 0.6, p.getY(k) - 6.4, p.getZ(k) - c.z * 0.6).normalize();
      n.setXYZ(k, v.x, v.y, v.z);
      col.fill((0.18 + 0.82 * d * d) * (0.72 + 0.28 * y) * (0.94 + 0.14 * rnd(i + 40)), k * 3, k * 3 + 3); // darker towards the inside
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.push(g);
  }
  return mergeGeometries(out);
}
/** One unbroken limb through `pts`, `r[i]` thick at each of them. */
const limb = (pts: THREE.Vector3[], r: number[], seg: number, n: number) => {
  const c = new THREE.CatmullRomCurve3(pts), g = new THREE.TubeGeometry(c, n, 1, seg), p = g.attributes.position, uv = g.attributes.uv, at = V(0, 0, 0), len = c.getLength();
  for (let i = 0; i <= n; i++) {
    c.getPointAt(i / n, at); const t = c.getUtoTmapping(i / n, 0) * (r.length - 1), k = Math.min(r.length - 2, Math.floor(t)), w = r[k] + (r[k + 1] - r[k]) * (t - k);
    for (let j = 0; j <= seg; j++) { const q = i * (seg + 1) + j; p.setXYZ(q, at.x + (p.getX(q) - at.x) * w, at.y + (p.getY(q) - at.y) * w, at.z + (p.getZ(q) - at.z) * w); uv.setXY(q, j / seg, (i / n) * len * 0.55); }
  }
  return g;
};
const trunk = (fine = true) => mergeGeometries([
  limb([V(0, -0.1, 0), V(0.01, 0.35, 0), V(0.05, 1.8, 0.03), V(0.02, 3.1, 0.01), V(0, 3.75, 0)], [0.34, 0.245, 0.195, 0.18, 0.13], fine ? 14 : 6, fine ? 14 : 5),
  ...LIMBS.flatMap((l, i) => {
    const m = V(l.x * 0.45, 4.9, l.z * 0.45), e = V(l.x * 0.78 - l.z * 0.12, l.y - 0.75, l.z * 0.78 + l.x * 0.12), s = i % 2 ? 1 : -1;
    const main = limb([V(l.x * 0.02, 3.05, l.z * 0.02), V(l.x * 0.16, 3.85, l.z * 0.16), m, l], [0.13, 0.115, 0.082, 0.03], fine ? 8 : 4, fine ? 9 : 4);
    return !fine ? [main] : [main, limb([m, V((m.x + e.x) / 2 + 0.12 * s, 5.4, (m.z + e.z) / 2), V(e.x + 0.5 * s, l.y - 0.2, e.z - 0.35 * s)], [0.055, 0.042, 0.018], 5, 4)];
  }),
]);

// ---- props
const GREY = 0x9298a0, DARK = 0x121316;
/** Shared bike facing +z. Pure white parts take the operator's colour; `fine` adds spokes, basket wire and running gear. */
export function bike(fine: boolean) {
  const out: THREE.BufferGeometry[] = [], add = (g: THREE.BufferGeometry, c: number) => out.push(paint(g, c)), W = 0xffffff;
  const R = 0.33, F = 0.55, B = -0.52, seg = fine ? 26 : 12;
  const tube = (pts: number[][], r: number, c: number, n = fine ? 12 : 5) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => V(x, y, z))), n, r, fine ? 8 : 4), c);
  const pair = (f: (x: number) => void) => { f(-1); f(1); };
  /** Curved strip over a wheel, `a0`..`a1` radians from straight ahead, over the top, towards the back. */
  const guard = (z: number, a0: number, a1: number, c: number) => {
    const g = new THREE.CylinderGeometry(R + 0.03, R + 0.03, 0.066, fine ? 14 : 6, 1, true, a0, a1 - a0).rotateZ(Math.PI / 2).translate(0, R, z), k = g.clone();
    const ix = k.index!.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; }
    k.computeVertexNormals(); add(g, c); add(k, c);
  };
  for (const z of [F, B]) {
    add(new THREE.TorusGeometry(R - 0.021, 0.021, fine ? 8 : 4, seg).rotateY(Math.PI / 2).translate(0, R, z), DARK);
    add(new THREE.CylinderGeometry(0.032, 0.032, 0.1, fine ? 12 : 6).rotateZ(Math.PI / 2).translate(0, R, z), GREY);
    if (fine) {
      add(new THREE.TorusGeometry(R - 0.047, 0.009, 5, seg).rotateY(Math.PI / 2).translate(0, R, z), 0xc0c5ca);
      for (let i = 0; i < 16; i++) { const a = (i * Math.PI) / 8, s = i % 2 ? 0.028 : -0.028; add(rod(V(s, R + Math.sin(a + 0.25) * 0.03, z + Math.cos(a + 0.25) * 0.03), V(0, R + Math.sin(a) * 0.28, z + Math.cos(a) * 0.28), 0.0022, 3), 0xb4b9be); }
    } else for (let i = 0; i < 3; i++) add(box(0.006, 0.56, 0.01, 0, 0, 0).rotateX(i * 1.047).translate(0, R, z), GREY);
  }
  // step-through frame: one fat sweeping tube, twin stays, raked fork
  tube([[0, 0.8, 0.36], [0, 0.6, 0.31], [0, 0.4, 0.14], [0, 0.32, -0.06]], 0.036, W, fine ? 18 : 6);
  tube([[0, 0.7, 0.35], [0, 0.55, 0.2], [0, 0.5, -0.02], [0, 0.55, -0.13]], 0.02, W);
  add(rod(V(0, 0.3, -0.06), V(0, 0.7, -0.17), 0.028, fine ? 10 : 5), W);
  add(rod(V(0, 0.68, -0.165), V(0, 0.87, -0.215), 0.016, 6), GREY);
  add(rod(V(0, 0.68, 0.33), V(0, 0.92, 0.27), 0.03, fine ? 12 : 5), W);
  pair((x) => {
    tube([[x * 0.02, 0.32, -0.07], [x * 0.055, 0.31, -0.22], [x * 0.062, R, B]], 0.012, W, 6);
    tube([[x * 0.02, 0.6, -0.15], [x * 0.055, 0.52, -0.28], [x * 0.062, R, B]], 0.01, W, 6);
    tube([[x * 0.045, 0.68, 0.335], [x * 0.056, 0.5, 0.42], [x * 0.056, R, F]], 0.015, W, 6);
  });
  guard(F, 0.5, 2.75, W); guard(B, 0.75, 3.05, W);
  // swept handlebar, grips and brake levers
  add(rod(V(0, 0.9, 0.275), V(0, 1.02, 0.245), 0.016, 6), GREY);
  tube([[-0.29, 1.06, 0.1], [-0.2, 1.06, 0.2], [0, 1.02, 0.25], [0.2, 1.06, 0.2], [0.29, 1.06, 0.1]], 0.012, 0x3a3d42, fine ? 18 : 6);
  pair((x) => add(rod(V(x * 0.225, 1.06, 0.18), V(x * 0.3, 1.06, 0.085), 0.019, fine ? 8 : 4), DARK));
  // saddle: broad tail, narrow nose
  { const g = new THREE.SphereGeometry(1, fine ? 14 : 7, fine ? 8 : 4), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const z = p.getZ(i), y = p.getY(i); p.setXYZ(i, p.getX(i) * (0.088 - 0.055 * Math.max(0, z + 0.15)), 0.895 + y * 0.04 + (z < -0.3 ? 0.012 : 0), -0.2 + z * 0.145); }
    g.computeVertexNormals(); add(g, DARK); }
  if (fine) {
    // open wire basket on the head tube
    const x0 = 0.15, x1 = 0.185, z0 = 0.36, y0 = 0.77, y1 = 0.99;
    for (const [y, k] of [[y0, 0], [0.88, 0.5], [y1, 1]]) { const w = x0 + (x1 - x0) * k, d0 = z0 - 0.01 * k, d1 = 0.6 + 0.05 * k, r = k === 1 ? 0.007 : 0.004;
      for (const [a, b] of [[[-w, d0], [w, d0]], [[w, d0], [w, d1]], [[w, d1], [-w, d1]], [[-w, d1], [-w, d0]]]) add(rod(V(a[0], y, a[1]), V(b[0], y, b[1]), r, 4), 0x2a2d31); }
    for (let i = 0; i <= 8; i++) { const t = i / 4 - 1; add(rod(V(t * x0, y0, 0.6), V(t * x1, y1, 0.65), 0.003, 3), 0x2a2d31); add(rod(V(t * x0, y0, z0), V(t * x0, y0, 0.6), 0.003, 3), 0x2a2d31);
      pair((x) => { if (i < 8) add(rod(V(x * x0, y0, z0 + (i / 8) * 0.24), V(x * x1, y1, z0 - 0.01 + (i / 8) * 0.3), 0.003, 3), 0x2a2d31); }); }
    add(new RoundedBoxGeometry(0.2, 0.1, 0.012, 2, 0.005).rotateX(-0.2).translate(0, 0.88, 0.642), W); // operator's plate
    // drivetrain, stand and the smart lock over the rear wheel
    add(new RoundedBoxGeometry(0.02, 0.085, 0.5, 2, 0.009).rotateX(0.02).translate(-0.075, 0.325, -0.29), 0x2c2f34);
    add(new THREE.CylinderGeometry(0.075, 0.075, 0.012, 18).rotateZ(Math.PI / 2).translate(-0.06, 0.32, -0.06), GREY);
    add(rod(V(-0.09, 0.32, -0.06), V(-0.1, 0.2, 0.06), 0.011, 6), GREY); add(rod(V(0.07, 0.32, -0.06), V(0.09, 0.44, -0.18), 0.011, 6), GREY);
    add(box(0.095, 0.022, 0.07, -0.15, 0.195, 0.065), DARK); add(box(0.095, 0.022, 0.07, 0.14, 0.445, -0.185), DARK);
    add(rod(V(-0.06, 0.3, -0.42), V(-0.17, 0.015, -0.5), 0.011, 6), 0x3a3d42);
    add(new THREE.TorusGeometry(0.075, 0.017, 6, 14, 4.4).rotateZ(-0.63).rotateX(-0.75).translate(0, 0.6, -0.33), 0x25282c);
    add(new RoundedBoxGeometry(0.1, 0.075, 0.05, 2, 0.014).translate(0.075, 0.615, -0.345), 0x25282c); add(box(0.018, 0.018, 0.004, 0.09, 0.625, -0.318), 0x40ff80);
    add(new RoundedBoxGeometry(0.075, 0.075, 0.008, 2, 0.003).rotateX(-0.9).translate(0, 1.055, 0.225), 0xe8e8e8); // QR code
    add(box(0.045, 0.045, 0.003, 0, 0, 0).rotateX(-0.9).translate(0, 1.0595, 0.2215), 0x202020);
    add(new THREE.SphereGeometry(0.022, 10, 6, 0, 6.3, 0, 1.6).translate(0.15, 1.07, 0.215), 0xc0c5ca);
    add(new THREE.CylinderGeometry(0.026, 0.02, 0.05, 12).rotateX(Math.PI / 2).translate(0, 0.7, 0.4), 0x2c2f34);
  } else add(box(0.34, 0.2, 0.27, 0, 0.88, 0.5), 0x24272b);
  add(new RoundedBoxGeometry(0.075, 0.035, 0.016, 1, 0.005).translate(0, 0.55, B - 0.31), 0xc01810);
  return mergeGeometries(out);
}
const bin = () => mergeGeometries([paint(new RoundedBoxGeometry(0.46, 0.86, 0.42, 2, 0.04).translate(-0.25, 0.53, 0), 0x2c3a44), paint(new RoundedBoxGeometry(0.46, 0.86, 0.42, 2, 0.04).translate(0.25, 0.53, 0), 0x23507e),
  paint(box(1.06, 0.06, 0.5, 0, 1.0, 0), 0x8c9298), paint(box(0.3, 0.12, 0.44, -0.25, 0.78, 0), 0x060606), paint(box(0.3, 0.12, 0.44, 0.25, 0.78, 0), 0x060606), paint(box(1, 0.1, 0.36, 0, 0.05, 0), 0x1a1a1a)]);
const bollard = () => mergeGeometries([paint(new THREE.CylinderGeometry(0.075, 0.085, 0.8, 10).translate(0, 0.4, 0), 0x55595f), paint(new THREE.CylinderGeometry(0.079, 0.079, 0.09, 10).translate(0, 0.66, 0), 0xe8b020), paint(new THREE.SphereGeometry(0.075, 10, 5, 0, 6.3, 0, 1.6).translate(0, 0.8, 0), 0x55595f)]);
/** Clipped hedge in a stone planter, 2.6 m along z. */
function hedge() {
  const out: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 34; i++) {
    const s = 0.5 + rnd(i) * 0.25, g = new THREE.PlaneGeometry(s, s).rotateX(rnd(i + 9) * 3).rotateY(rnd(i + 20) * 6).translate((rnd(i + 31) - 0.5) * 0.5, 0.52 + rnd(i + 44) * 0.36, (rnd(i + 57) - 0.5) * 2.3);
    const n = g.attributes.normal, c = new Float32Array(12).fill(0.5 + rnd(i + 3) * 0.5);
    for (let k = 0; k < 4; k++) n.setXYZ(k, 0, 1, 0);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    out.push(g);
  }
  return mergeGeometries(out);
}
/** Backless granite and timber bench along z, lit from underneath. */
const bench = () => mergeGeometries([...[-0.75, 0.75].map((z) => paint(box(0.42, 0.4, 0.22, 0, 0.2, z), 0x85807a)), ...[-0.18, -0.06, 0.06, 0.18].map((x) => paint(new RoundedBoxGeometry(0.105, 0.05, 2.1, 1, 0.012).translate(x, 0.44, 0), 0x8a5a34))]);
/** Square tree planter: jointed granite panels on a recessed plinth, a slatted timber seat on steel brackets round the rim. */
const planter = () => {
  const out: THREE.BufferGeometry[] = [], stone = [0x716c68, 0x7a7571, 0x68645f, 0x757069], wood = [0x7d5230, 0x8a5a34, 0x734a2a, 0x865a38];
  const soft = (w: number, h: number, d: number, x: number, y: number, z: number, r = 0.012) => new RoundedBoxGeometry(w, h, d, 1, r).translate(x, y, z);
  for (let k = 0; k < 4; k++) {
    const add = (g: THREE.BufferGeometry, c: number) => out.push(paint(g.rotateY((k * Math.PI) / 2), c));
    add(box(2.36, 0.07, 0.2, 0, 0.035, 1.08), 0x1c1b1a);
    for (let i = 0; i < 3; i++) add(soft(0.815, 0.33, 0.2, (i - 1) * 0.823, 0.23, 1.135), stone[(i + k) % 4]);
    add(soft(2.3, 0.05, 0.14, 0, 0.405, 0.87), 0x55514d); // inner kerb
    for (const x of [-0.95, 0, 0.95]) add(box(0.05, 0.035, 0.4, x, 0.41, 1.06), 0x24262a);
    for (let i = 0; i < 4; i++) { const z = 0.925 + i * 0.1; add(soft(z * 2 + 0.085, 0.036, 0.085, 0, 0.446, z), wood[(i * 3 + k) % 4]); }
  }
  out.push(paint(box(1.72, 0.3, 1.72, 0, 0.2, 0), 0x1a140e));
  return mergeGeometries(out);
};
/** Low evergreen planting that fills a planter round the trunk. */
const cover = () => {
  const out: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 46; i++) {
    const a = i * 2.4, d = 0.36 + 0.5 * rnd(i + 5), s = 0.3 + rnd(i) * 0.16, g = new THREE.PlaneGeometry(s, s).rotateX(-0.5 - rnd(i + 9) * 1.1).rotateY(a + rnd(i + 20)).translate(Math.cos(a) * d * 0.95, 0.42 + rnd(i + 44) * 0.13, Math.sin(a) * d * 0.95);
    const n = g.attributes.normal; for (let k = 0; k < 4; k++) n.setXYZ(k, 0, 1, 0);
    out.push(g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(12).fill(0.4 + rnd(i + 3) * 0.45), 3)) as THREE.BufferGeometry);
  }
  return mergeGeometries(out);
};
/** Bus shelter, open towards +x, running along z: steel frame, slim curved-edge roof, slatted bench, advertising case, stop flag. */
const shelter = () => {
  const steel = 0x3a3f46, light = 0x8c949b, dark = 0x1c1f24, out: THREE.BufferGeometry[] = [], add = (g: THREE.BufferGeometry, c: number) => out.push(paint(g, c));
  for (const z of [-2.4, 0.72, 2.4]) { add(new RoundedBoxGeometry(0.1, 2.6, 0.1, 2, 0.02).translate(-0.55, 1.3, z), steel); add(new THREE.CylinderGeometry(0.1, 0.12, 0.05, 14).translate(-0.55, 0.025, z), dark); add(rod(V(-0.52, 2.25, z), V(0.35, 2.58, z), 0.025, 8), steel); }
  add(new RoundedBoxGeometry(1.7, 0.07, 5.4, 2, 0.03).translate(0.05, 2.63, 0), 0x2a2e34); add(new RoundedBoxGeometry(1.8, 0.13, 5.5, 3, 0.06).translate(0.05, 2.72, 0), 0x59626a); add(box(0.012, 0.05, 5.3, 0.956, 2.72, 0), light);
  for (const y of [0.3, 1.25, 2.3]) add(box(0.05, 0.045, 3.1, -0.55, y, -0.84), steel); // rails that hold the glass
  for (let i = 0; i < 5; i++) add(new RoundedBoxGeometry(0.066, 0.035, 2.3, 1, 0.01).translate(-0.4 + i * 0.078, 0.47, -0.8), [0x8a6a48, 0x7c5c3c, 0x94734f][i % 3]);
  for (const z of [-1.7, -0.8, 0.1]) { add(rod(V(-0.25, 0, z), V(-0.25, 0.43, z), 0.03, 10), dark); add(box(0.4, 0.03, 0.05, -0.25, 0.435, z), dark); }
  for (const z of [-1.25, -0.35]) add(new THREE.TorusGeometry(0.11, 0.013, 6, 14, Math.PI).translate(-0.25, 0.49, z), light); // armrests
  add(new RoundedBoxGeometry(0.17, 2.12, 1.52, 2, 0.03).translate(-0.45, 1.27, 1.55), 0x22262c); for (const z of [1.05, 2.05]) add(box(0.1, 0.24, 0.08, -0.45, 0.12, z), dark);
  add(new THREE.CylinderGeometry(0.04, 0.045, 2.95, 12).translate(0.7, 1.475, 3.4), light); add(new THREE.CylinderGeometry(0.11, 0.13, 0.06, 16).translate(0.7, 0.03, 3.4), dark); add(new THREE.SphereGeometry(0.05, 10, 8).translate(0.7, 2.96, 3.4), light);
  add(new RoundedBoxGeometry(0.56, 1.0, 0.035, 2, 0.015).translate(0.4, 2.28, 3.4), 0x2b3036);
  return mergeGeometries(out);
};
/** Cast-iron street lamp: stepped and fluted foot, collars, scrolled bracket, a shade over each globe. */
const lampPost = () => {
  const foot = new THREE.LatheGeometry(([[0.25, 0], [0.25, 0.06], [0.215, 0.1], [0.2, 0.16], [0.17, 0.2], [0.165, 0.62], [0.19, 0.66], [0.19, 0.7], [0.13, 0.76], [0.1, 0.92], [0.12, 0.96], [0.12, 1.0], [0.082, 1.06], [0.066, 2.2], [0.055, 5.4], [0.085, 5.46], [0.085, 5.52], [0.05, 5.6], [0.045, 6.3], [0.07, 6.36], [0.02, 6.7], [0, 6.74]] as const).map(([x, y]) => new THREE.Vector2(x, y)), 16);
  const p = foot.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > 0.18 && y < 0.64 && i % 2) { p.setX(i, p.getX(i) * 0.9); p.setZ(i, p.getZ(i) * 0.9); } } foot.computeVertexNormals();
  return mergeGeometries([foot, ...[-1, 1].flatMap((k) => [
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, 5.7, 0), V(k * 0.2, 5.78, 0), V(k * 0.42, 6.05, 0), V(k * 0.5, 6.4, 0), V(k * 0.62, 6.56, 0), V(k * 0.62, 6.44, 0)]), 16, 0.024, 6),
    new THREE.TorusGeometry(0.1, 0.014, 5, 16, 5).rotateZ(k > 0 ? 0.4 : 1.2).translate(k * 0.2, 5.98, 0),
    new THREE.LatheGeometry([new THREE.Vector2(0.24, 6.36), new THREE.Vector2(0.2, 6.41), new THREE.Vector2(0.08, 6.47), new THREE.Vector2(0.03, 6.52)], 16).translate(k * 0.62, 0, 0)])]);
};
/** Signal pole on the kerb; the arm reaches over the road along +x... heads look down +z. */
const signalPole = () => mergeGeometries([rod(V(0, 0, 0), V(0, 6, 0), 0.11, 8, 0.08), rod(V(0, 5.7, 0), V(4, 5.95, 0), 0.07, 6, 0.045), box(0.42, 1.22, 0.2, 3.6, 5.8, 0), box(0.42, 1.22, 0.2, 0.05, 3.3, 0.14), new THREE.CylinderGeometry(0.2, 0.22, 0.4, 8).translate(0, 0.2, 0)].map((g) => (g.index ? g.toNonIndexed() : g)));

interface Item { x: number; z: number; r: number; k?: number; c?: number | THREE.Color }
interface Prop { x: number; z: number; mesh: THREE.InstancedMesh; i: number; m: THREE.Matrix4; t: number; h: number; v: number }

export function buildStreet(map: CityMap, scene: THREE.Scene, walls: Walls, pointIn: (x: number, z: number, r: P2[]) => boolean): Street {
  // ---- placement tests on a coarse grid
  const CELL = 24, key = (x: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
  const grid = <T,>() => { const g = new Map<string, T[]>(); return { at: (x: number, z: number) => g.get(key(x, z)) ?? [], add(x0: number, z0: number, x1: number, z1: number, v: T) {
    for (let x = Math.floor(x0 / CELL); x <= Math.floor(x1 / CELL); x++) for (let z = Math.floor(z0 / CELL); z <= Math.floor(z1 / CELL); z++) { const k = `${x},${z}`, l = g.get(k); if (l) l.push(v); else g.set(k, [v]); } } }; };
  const segs = grid<{ a: P2; b: P2; r: number }>(), rings = grid<P2[]>();
  for (const w of map.roads) for (let i = 1; i < w.p.length; i++) { const a = w.p[i - 1], b = w.p[i], r = w.w / 2; segs.add(Math.min(a[0], b[0]) - r - 4, Math.min(a[1], b[1]) - r - 4, Math.max(a[0], b[0]) + r + 4, Math.max(a[1], b[1]) + r + 4, { a, b, r }); }
  for (const p of [...map.buildings.filter((b) => b.m < 4).map((b) => b.p), ...map.water, ...Object.values(map.landmarks).map((l) => l.p)]) {
    const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]);
    rings.add(Math.min(...xs) - 1, Math.min(...zs) - 1, Math.max(...xs) + 1, Math.max(...zs) + 1, p);
  }
  const { minX, maxX, minZ, maxZ } = map.bounds;
  const free = (x: number, z: number, pad: number) => x > minX + 3 && x < maxX - 3 && z > minZ + 3 && z < maxZ - 3 &&
    !segs.at(x, z).some((s) => segDist(x, z, s.a, s.b) < s.r + pad) && !rings.at(x, z).some((r) => pointIn(x, z, r) || r.some((a, i) => segDist(x, z, a, r[(i + 1) % r.length]) < pad));

  // ---- batches: one mesh per 120 m block, with a cheap version further away
  const blocks: { x: number; z: number; near: THREE.Object3D | null; far: THREE.Object3D | null; d0: number; d1: number }[] = [], props = grid<Prop>(), falling: Prop[] = [];
  const still = new THREE.Group(); // static furniture at the origin: nothing here ever needs its transform recomputed
  still.matrixWorldAutoUpdate = false;
  scene.add(still);
  const dummy = new THREE.Object3D();
  const place = (items: Item[], geo: THREE.BufferGeometry, mat: THREE.Material, o: { far?: THREE.BufferGeometry; d0?: number; d1?: number; loose?: boolean; ground?: number; dry?: boolean } = {}) => {
    const by = new Map<string, Item[]>();
    for (const q of items) { const k = `${Math.floor(q.x / 120)},${Math.floor(q.z / 120)}`, l = by.get(k); if (l) l.push(q); else by.set(k, [q]); }
    for (const list of by.values()) {
      const make = (g: THREE.BufferGeometry) => {
        const m = new THREE.InstancedMesh(g, mat, list.length);
        list.forEach((q, i) => {
          dummy.position.set(q.x, 0, q.z); dummy.rotation.set(0, q.r, 0); dummy.scale.setScalar(q.k ?? 1); dummy.updateMatrix();
          m.setMatrixAt(i, dummy.matrix);
          if (q.c !== undefined) m.setColorAt(i, new THREE.Color(q.c));
          if (o.loose) props.add(q.x, q.z, q.x, q.z, { x: q.x, z: q.z, mesh: m, i, m: dummy.matrix.clone(), t: 0, h: 0, v: 0 });
        });
        m.computeBoundingSphere();
        if (o.loose) m.boundingSphere!.radius += 4;
        if (o.ground !== undefined) { m.layers.set(GROUND_LAYER); m.renderOrder = o.ground; }
        if (o.dry) m.layers.set(GROUND_LAYER); // small things are left out of the reflections
        m.matrixAutoUpdate = false;
        still.add(m);
        return m;
      };
      const near = make(geo), s = near.boundingSphere!.center;
      if (o.d0 || o.d1) blocks.push({ x: s.x, z: s.z, near, far: o.far ? make(o.far) : null, d0: o.d0 ?? o.d1!, d1: o.d1 ?? 1e9 });
    }
  };

  // ---- junctions, crossings and signals
  type Arm = { to: string; w: number; out: boolean; in: boolean; n?: string };
  const adj = new Map<string, { p: P2; e: Arm[] }>();
  const node = (p: P2) => { const k = String(p); let n = adj.get(k); if (!n) adj.set(k, (n = { p, e: [] })); return n; };
  for (const w of map.roads) if (w.k !== 'service') for (let i = 1; i < w.p.length; i++) {
    const a = node(w.p[i - 1]), b = node(w.p[i]);
    a.e.push({ to: String(w.p[i]), w: w.w, out: true, in: !w.o, n: w.n });
    b.e.push({ to: String(w.p[i - 1]), w: w.w, out: !w.o, in: true, n: w.n });
  }
  const signals: Signal[] = [], crossings: Crossing[] = [], clusters: { x: number; z: number; ux: number; uz: number; ph: number }[] = [], poles: Item[] = [], heads: { x: number; z: number; r: number; ph: number }[] = [];
  const zp: number[] = [], zu: number[] = [], sp: number[] = [], names: { x: number; z: number; r: number; n: string }[] = [];
  const quad = (pos: number[], uv: number[] | null, c: P2, u: P2, half: number, len: number, from = -half) => {
    const n: P2 = [-u[1], u[0]], at = (s: number, l: number): P2 => [c[0] + n[0] * s + u[0] * l, c[1] + n[1] * s + u[1] * l];
    for (const [s, l] of [[from, 0], [half, 0], [half, len], [from, 0], [half, len], [from, len]]) { const p = at(s, l); pos.push(p[0], 0, p[1]); uv?.push(s, l); }
  };
  for (const [k, j] of adj) {
    if (j.e.length < 3 || !j.e.some((e) => e.w >= 9)) continue;
    let cl = clusters.find((c) => Math.hypot(c.x - j.p[0], c.z - j.p[1]) < 38);
    for (const arm of j.e) {
      if (arm.w < 7) continue;
      const back = Math.max(...j.e.filter((e) => e !== arm).map((e) => e.w)) / 2 + 2.5;
      // walk out along the arm; stop at the next junction
      let prev = j, cur = adj.get(arm.to)!, from = k, left = back, u: P2 = [0, 0], at: P2 | null = null, room = 0;
      for (let s = 0; s < 14; s++) {
        const l = Math.hypot(cur.p[0] - prev.p[0], cur.p[1] - prev.p[1]) || 1e-6, d: P2 = [(cur.p[0] - prev.p[0]) / l, (cur.p[1] - prev.p[1]) / l];
        if (!at && left <= l) { at = [prev.p[0] + d[0] * left, prev.p[1] + d[1] * left]; u = d; }
        left -= l; room += l;
        if (cur.e.length !== 2 || room > 60) break;
        const next = cur.e.find((e) => e.to !== from);
        if (!next) break;
        from = String(cur.p); prev = cur; cur = adj.get(next.to)!;
      }
      if (!at || room < back + 24) continue;
      if (!cl) { cl = { x: j.p[0], z: j.p[1], ux: u[0], uz: u[1], ph: rnd(clusters.length + 5) }; clusters.push(cl); }
      const half = arm.w / 2, phase = (cl.ph + (Math.abs(u[0] * cl.ux + u[1] * cl.uz) > 0.707 ? 0 : 0.5)) % 1;
      quad(zp, zu, at, u, half - 0.2, 3.6);
      crossings.push({ x: at[0] + u[0] * 1.8, z: at[1] + u[1] * 1.8, ux: u[0], uz: u[1], half, phase });
      const right: P2 = [u[1], -u[0]]; // right-hand kerb for traffic heading in (-u)
      const kerb: P2 = [at[0] + u[0] * 4.6 + right[0] * (half + 0.95), at[1] + u[1] * 4.6 + right[1] * (half + 0.95)];
      if (arm.in) {
        const line: P2 = [at[0] + u[0] * 4.8, at[1] + u[1] * 4.8];
        quad(sp, null, line, u, arm.out ? 0 : half - 0.2, 0.35, -(half - 0.2));
        signals.push({ x: line[0], z: line[1], ux: -u[0], uz: -u[1], half, phase });
        if (free(kerb[0], kerb[1], 0.3)) { const r = Math.atan2(u[0], u[1]); poles.push({ x: kerb[0], z: kerb[1], r: r + Math.PI }); heads.push({ x: kerb[0], z: kerb[1], r, ph: phase }); }
      }
      if (arm.n) {
        const s: P2 = [at[0] + u[0] * 2 - right[0] * (half + 1.3), at[1] + u[1] * 2 - right[1] * (half + 1.3)];
        if (free(s[0], s[1], 0.4) && !names.some((q) => q.n === arm.n && Math.hypot(q.x - s[0], q.z - s[1]) < 45)) names.push({ x: s[0], z: s[1], r: Math.atan2(u[0], u[1]), n: arm.n });
      }
    }
  }
  const geo = (p: number[], u: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); return g; };
  const nearSignal = (x: number, z: number) => poles.some((p) => Math.hypot(p.x - x, p.z - z) < 4) || names.some((p) => Math.hypot(p.x - x, p.z - z) < 2.5);

  // ---- along the kerbs
  const lamps: P2[] = [], lampItems: Item[] = [], trees: Item[] = [], hedges: Item[] = [], bikes: Item[] = [], bins: Item[] = [], bollards: Item[] = [], shelters: Item[] = [];
  const solid = grid<P2>(), post = (x: number, z: number) => solid.add(x - 1.6, z - 1.6, x + 1.6, z + 1.6, [x, z]);
  let run = 0;
  const FLEET = [0xffc400, 0xffc400, 0x1890e8, 0x1890e8, 0x20c060];
  const used: P2[] = [];
  for (const r of map.roads) {
    if (r.k === 'service' || r.b) continue;
    for (const side of [1, -1]) {
      let left = side > 0 ? 6 : 10, n = side > 0 ? 0 : 2;
      for (let i = 1; i < r.p.length; i++) {
        const [a, b] = [r.p[i - 1], r.p[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, u: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], o: P2 = [-u[1] * side, u[0] * side];
        const at = (t: number, d: number): P2 => [a[0] + u[0] * t + o[0] * (r.w / 2 + d), a[1] + u[1] * t + o[1] * (r.w / 2 + d)], ry = Math.atan2(u[0], u[1]);
        for (; left < l; left += 8, n++, run++) {
          const p = at(left, 1.25), mid = at(left + 4, 1.35);
          if (nearSignal(p[0], p[1]) || used.some((q) => Math.abs(q[0] - p[0]) < 5 && Math.abs(q[1] - p[1]) < 5)) continue;
          if (n % 4 === 0) { if (free(p[0], p[1], 0.7)) { lamps.push(p); lampItems.push({ x: p[0], z: p[1], r: ry }); post(...p); used.push(p); } }
          else if (n % 20 === 6 && r.w >= 9 && [-3, 0, 3].every((t) => free(...at(left + t, 1.9), 0.9))) {
            const s = at(left, 1.75);
            shelters.push({ x: s[0], z: s[1], r: Math.atan2(o[1], -o[0]) });
            used.push(p, at(left + 4, 1.2));
            walls.add(at(left - 2.7, 2.35), at(left + 2.7, 2.35), true);
            continue;
          } else if (free(p[0], p[1], 0.7)) { trees.push({ x: p[0], z: p[1], r: run * 1.7, k: 0.82 + rnd(run) * 0.32 }); post(...p); used.push(p); }
          if (left + 7 > l || !free(mid[0], mid[1], 0.8)) continue;
          const pick = rnd(run + 77);
          if (pick < 0.4) hedges.push({ x: mid[0], z: mid[1], r: ry, k: 1 });
          else if (pick < 0.52) for (let q = 0; q < 7; q++) { const s = at(left + 1.7 + q * 0.62, 1.5); bikes.push({ x: s[0], z: s[1], r: ry + side * (1.35 + rnd(run + q) * 0.25), c: FLEET[Math.floor(rnd(run * 3 + (q >> 2)) * 5)] }); }
          else if (pick < 0.6) bins.push({ x: mid[0], z: mid[1], r: ry + Math.PI / 2 });
          else if (pick < 0.7) for (let q = 0; q < 4; q++) { const s = at(left + 1.6 + q * 1.5, 0.85); bollards.push({ x: s[0], z: s[1], r: 0 }); }
        }
        left -= l;
      }
    }
  }
  for (const p of poles) post(p.x, p.z);
  // ---- night-market stalls along some of the old streets, set back so people can still walk by on the kerb side
  const stalls: Stall[] = [];
  for (const r of map.roads) {
    if (r.k === 'service' || r.b || r.w > 16 || r.p[0][0] > -1105) continue;
    for (const side of [1, -1]) for (let i = 1; i < r.p.length; i++) {
      const [a, b] = [r.p[i - 1], r.p[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, u: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], o: P2 = [-u[1] * side, u[0] * side];
      for (let t = 5; t < l - 5; t += 7.5) {
        const P = (s: number, d: number): P2 => [a[0] + u[0] * (t + s * side) + o[0] * (r.w / 2 + d), a[1] + u[1] * (t + s * side) + o[1] * (r.w / 2 + d)], c = P(0, 4.6);
        if (rnd(Math.floor(c[0] / 90) * 7.7 + Math.floor(c[1] / 90) * 3.1) < 0.72 || stalls.some((q) => Math.hypot(q.x - c[0], q.z - c[1]) < 7.2) || stalls.filter((q) => Math.hypot(q.x - c[0], q.z - c[1]) < 80).length > 5) continue;
        if (![[-1.4, 5.6], [0, 5.6], [1.4, 5.6], [-1.4, 3.8], [1.4, 3.8], [4.2, 5], [4.2, 4]].every(([s, d]) => free(...P(s, d), 0.45)) || nearSignal(...c)) continue;
        stalls.push({ x: c[0], z: c[1], r: Math.atan2(-o[0], -o[1]) });
        const w = [P(-1.3, 3.9), P(1.3, 3.9), P(1.3, 5.4), P(-1.3, 5.4)];
        w.forEach((q, k) => walls.add(q, w[(k + 1) % 4], true));
      }
    }
  }
  for (const s of stalls) lamps.push([s.x, s.z]);

  // ---- riverside promenade: lamps, benches, flower beds, and places to stand
  const UPLIT = new THREE.Color(3.4, 2.5, 1.5); // spotlights in the planters
  const views: Street['views'] = [], benches: Item[] = [], planters: Item[] = [], lampKind: Item[] = [];
  const paths = grid<{ a: P2; b: P2; r: number }>();
  for (const w of map.walks) for (let i = 1; i < w.p.length; i++) { const a = w.p[i - 1], b = w.p[i], r = w.w / 2; paths.add(Math.min(a[0], b[0]) - 4, Math.min(a[1], b[1]) - 4, Math.max(a[0], b[0]) + 4, Math.max(a[1], b[1]) + 4, { a, b, r }); }
  const offPath = (x: number, z: number, pad: number) => !paths.at(x, z).some((s) => segDist(x, z, s.a, s.b) < s.r + pad);
  const roomy = (x: number, z: number, pad: number) => [[0, 0], [pad, 0], [-pad, 0], [0, pad], [0, -pad]].every(([a, b]) => free(x + a, z + b, 0.6));
  const river = map.water.reduce((a, b) => (a.length > b.length ? a : b)), turn = river.reduce((s, p, i) => { const q = river[(i + 1) % river.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) > 0 ? 1 : -1;
  let left = 3, step = 0;
  river.forEach((a, i) => {
    const b = river[(i + 1) % river.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, u: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], o: P2 = [u[1] * turn, -u[0] * turn]; // o points ashore
    const at = (t: number, d: number): P2 => [a[0] + u[0] * t + o[0] * d, a[1] + u[1] * t + o[1] * d], ry = Math.atan2(u[0], u[1]);
    for (; left < l; left += 6, step++) {
      const p = at(left, 1.5), q = at(left, 5.2), v = at(left, 0.75);
      if (free(v[0], v[1], 0.4)) views.push({ x: v[0], z: v[1], h: Math.atan2(-o[0], -o[1]) });
      if (step % 4 === 0 && roomy(p[0], p[1], 0.9)) { lamps.push(p); lampKind.push({ x: p[0], z: p[1], r: ry }); post(...p); }
      else if (step % 4 === 2 && roomy(q[0], q[1], 1.6)) benches.push({ x: q[0], z: q[1], r: ry });
      const s = at(left, 8.4);
      if (step % 2 === 0 && roomy(s[0], s[1], 2.4)) hedges.push({ x: s[0], z: s[1], r: ry, k: 1 });
      const t = at(left, 12.5);
      if (step % 3 === 1 && l > 5 && roomy(t[0], t[1], 3.4) && offPath(t[0], t[1], 0.6)) { trees.push({ x: t[0], z: t[1], r: step * 1.7, k: 0.8 + rnd(step) * 0.3, c: UPLIT }); planters.push({ x: t[0], z: t[1], r: ry }); post(...t); }
    }
    left -= l;
  });
  // ---- car parks on the bare ground inside the blocks, squared up with the nearest street
  const LOT_CARS = ([['sedan', 0xe4e6e8], ['suv', 0x101216], ['ev', 0x8a7f70], ['my', 0xf0f1f2], ['mpv', 0x101216], ['sedan', 0x14305c], ['suv', 0x6f767e], ['m3', 0x8c0c18]] as const).map(([kind, color]) => ({ kind, color, at: [] as Item[] }));
  const lots: { x: number; z: number }[] = [], bankside = (x: number, z: number, d: number) => river.some((a, i) => segDist(x, z, a, river[(i + 1) % river.length]) < d);
  for (let x = Math.ceil(minX / 30) * 30; x < maxX; x += 30) for (let z = Math.ceil(minZ / 30) * 30; z < maxZ; z += 30) {
    const k = x * 0.37 + z * 0.91;
    if (rnd(k) < 0.35 || Math.hypot(x + 165.5, z + 431.5) < 190 || map.green.some((g) => pointIn(x, z, g)) || !free(x, z, 7) || !offPath(x, z, 5) || bankside(x, z, 85)) continue;
    let near = 60, a = 0;
    for (const dx of [-24, 0, 24]) for (const dz of [-24, 0, 24]) for (const s of segs.at(x + dx, z + dz)) { const d = segDist(x, z, s.a, s.b); if (d < near) { near = d; a = Math.atan2(s.b[1] - s.a[1], s.b[0] - s.a[0]); } }
    const u: P2 = [Math.cos(a), Math.sin(a)], n: P2 = [-u[1], u[0]], P = (s: number, t: number): P2 => [x + u[0] * s + n[0] * t, z + u[1] * s + n[1] * t];
    const open = (s: number, t: number) => [-1.35, 1.35].every((i) => [-2.8, 0, 2.8].every((j) => { const p = P(s + i, t + j); return free(p[0], p[1], 0.9) && offPath(p[0], p[1], 0.5); }));
    const bays: { s: number; t: number }[] = [];
    for (const t of [-5.6, 5.6]) for (let s = -10.8; s <= 10.8; s += 2.7) if (open(s, t)) bays.push({ s, t });
    if (bays.length < 6 || !free(...P(0, 0), 3)) continue;
    lots.push({ x, z });
    bays.forEach(({ s, t }, i) => {
      for (const e of [-1.35, 1.35]) if (e > 0 || !bays.some((b) => b.t === t && Math.abs(b.s - s + 2.7) < 0.1)) quad(sp, null, P(s + e, t - 2.6), n, 0.06, 5.2);
      if (rnd(k + i * 3.1) < 0.3) return;
      const p = P(s, t + rnd(k + i) * 0.4 - 0.2), nose = rnd(k + i * 7.7) < 0.5 ? 0 : Math.PI, q = LOT_CARS[Math.floor(rnd(k * 1.3 + i * 5.9) * LOT_CARS.length)];
      q.at.push({ x: p[0], z: p[1], r: Math.atan2(n[0], n[1]) + nose + (rnd(k + i * 2.3) - 0.5) * 0.05 });
      const c = [[-0.95, -2.4], [0.95, -2.4], [0.95, 2.4], [-0.95, 2.4]].map(([i2, j]) => P(s + i2, t + j));
      c.forEach((v, j) => walls.add(v, c[(j + 1) % 4], true));
    });
    for (const s of [-13, 13]) { const p = P(s, 0); if (roomy(p[0], p[1], 0.8)) { lamps.push(p); lampItems.push({ x: p[0], z: p[1], r: Math.atan2(u[0], u[1]) }); post(...p); } }
  }
  const inLot = (x: number, z: number) => lots.some((l) => Math.hypot(l.x - x, l.z - z) < 20);
  // ---- plazas between the towers, in ordered groves; parks get loose planting
  const inPark = (x: number, z: number) => map.green.some((g) => pointIn(x, z, g));
  for (let x = Math.ceil(minX / 9) * 9; x < maxX; x += 9) for (let z = Math.ceil(minZ / 9) * 9; z < maxZ; z += 9) {
    const k = x * 0.731 + z * 1.917, cell = rnd(Math.floor(x / 36) * 3.3 + Math.floor(z / 36) * 17.1), nearPearl = Math.hypot(x + 165.5, z + 431.5);
    if (nearPearl < 64) continue;
    { const ax = x + 165.5, az = z + 431.5, f = ax * 0.21 + az * 0.98; if (f > 0 && f < 130 && Math.abs(ax * 0.98 - az * 0.21) < 13) continue; } // open axis in front of the name sign
    if (inPark(x, z)) {
      const X = x + rnd(k) * 6 - 3, Z = z + rnd(k + 1) * 6 - 3;
      if (rnd(k + 2) < (nearPearl < 260 ? 0.5 : 0.34) && roomy(X, Z, 3) && offPath(X, Z, 1.2)) { trees.push({ x: X, z: Z, r: k, k: 0.75 + rnd(k + 3) * 0.55 }); post(X, Z); }
      continue;
    }
    if (cell < 0.12 || inLot(x, z) || (x < -460 - z * 0.1 && bankside(x, z, 85)) || !roomy(x, z, 4.2) || !offPath(x, z, 1.4) || trees.some((t) => Math.abs(t.x - x) < 6 && Math.abs(t.z - z) < 6)) continue;
    const i = Math.round(x / 9), j = Math.round(z / 9);
    if ((i + j) % 2 === 0) { trees.push({ x, z, r: k, k: 0.72 + rnd(k) * 0.2 }); planters.push({ x, z, r: 0 }); post(x, z); }
    else if (cell > 0.62 && i % 2 === 0) { lamps.push([x, z]); lampKind.push({ x, z, r: cell * 3 }); post(x, z); }
    else if (cell > 0.45) benches.push({ x, z, r: (j % 2) * 1.5708 });
  }

  const metal = new THREE.MeshStandardMaterial({ color: 0x20242c, roughness: 0.6 }), parts = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.12 });
  parts.onBeforeCompile = (sh) => { // brown parts are timber, dull grey ones granite: grain and speckle in place of flat colour
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO, vON;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position; vON = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vO, vON;
      float ph(vec3 p) { p = fract(p * vec3(.1031, .1130, .0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
      float pn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec2 e = vec2(0., 1.);
        return mix(mix(mix(ph(i), ph(i + e.yxx), f.x), mix(ph(i + e.xyx), ph(i + e.yyx), f.x), f.y), mix(mix(ph(i + e.xxy), ph(i + e.yxy), f.x), mix(ph(i + e.xyy), ph(i + e.yyy), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 c = vColor.rgb; float hi = max(c.r, max(c.g, c.b)), sat = (hi - min(c.r, min(c.g, c.b))) / max(hi, .01), px = length(fwidth(vO));
        float wood = step(.6, sat) * step(c.b, c.g) * step(c.g, c.r * .75) * step(.08, c.r) * step(c.r, .4), rock = step(sat, .2) * step(.1, hi) * step(hi, .24);
        bool alongX = abs(vO.z) > abs(vO.x) && abs(vO.z) > .8; vec3 q = alongX ? vO : vO.zyx; // boards run round the rim, or along the seat
        if (wood > .5) { float g = pn(q * vec3(2.5, 60., 70.)) * .6 + pn(q * vec3(6., 140., 160.)) * .4; diffuseColor.rgb *= mix(1., .55 + .85 * g, smoothstep(.03, .006, px)); }
        if (rock > .5) { float g = pn(vO * 190.) * .55 + pn(vO * 70.) * .45; diffuseColor.rgb *= mix(1., .5 + g, smoothstep(.012, .002, px)) * (.85 + .3 * pn(vO * 5.)); } }`);
  };
  place(lampItems, lampPost(), metal, { d1: 420 });
  place(lampItems, mergeGeometries([-1, 1].map((k) => new THREE.SphereGeometry(0.2, 12, 8).scale(1, 0.8, 1).translate(k * 0.62, 6.22, 0))), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.2, 1.2) }));
  const leaf = leafTexture();
  const leaves = new THREE.MeshStandardMaterial({ map: leaf, alphaTest: 0.42, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.85, vertexColors: true, color: 0xc4cc9c, emissive: 0x4a3a14, emissiveMap: leaf, emissiveIntensity: 0.3 });
  leaves.onBeforeCompile = (sh) => { // leaves glow a little where street light shines through, and stir in the wind
    sh.uniforms.time = time;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float time;').replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      { vec2 o = instanceMatrix[3].xz; transformed.xz += .035 * vec2(sin(time * 1.3 + o.x + position.y * 2.), cos(time * 1.1 + o.y + position.x * 2.)); }
      #endif`);
    // Undo the black that filtering bleeds in from between the leaves, and keep distant twigs from thinning out.
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `vec4 twig = texture2D(map, vMapUv); vec2 tx = fwidth(vMapUv) * 512.; twig.rgb /= max(twig.a, .2); float away = clamp(log2(max(tx.x, tx.y)), 0., 4.);
      vec4 mean = textureLod(map, vMapUv, 6.); twig.rgb = mix(twig.rgb, mean.rgb / max(mean.a, .2), .15 + .4 * smoothstep(.5, 3., away)); // single leaves blend into foliage with distance
      twig.a *= 1. + .22 * away; diffuseColor *= twig;`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= twig.rgb * vColor.r;')
      .replace('#include <opaque_fragment>', `{ // compress the light, not the leaf: keeps leaf colour and texture right next to a lamp
        vec3 leafC = max(diffuseColor.rgb, vec3(.012)), lit = outgoingLight / leafC; float hi = max(lit.r, max(lit.g, lit.b));
        outgoingLight = leafC * lit / (1. + .55 * max(0., hi - .5)) * mix(vec3(1.), vec3(.86, 1., .7), smoothstep(.4, 2., hi)); }\n#include <opaque_fragment>`);
  };
  const bark = new THREE.MeshStandardMaterial({ map: tex('bark_platanus_diff'), normalMap: tex('bark_platanus_nor_gl', false), roughness: 0.95 });
  bark.onBeforeCompile = (sh) => { // London-plane bark: pale grey-green with flaked cream patches
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position + instanceMatrix[3].xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vO;
      float bh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5); }
      float bn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec2 e = vec2(0., 1.);
        return mix(mix(mix(bh(i), bh(i + e.yxx), f.x), mix(bh(i + e.xyx), bh(i + e.yyx), f.x), f.y), mix(mix(bh(i + e.xxy), bh(i + e.yxy), f.x), mix(bh(i + e.xyy), bh(i + e.yyy), f.x), f.y), f.z); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      { float g = dot(diffuseColor.rgb, vec3(.33)), a = bn(vO * vec3(9., 4., 9.)) * .7 + bn(vO * 21.) * .3, b = bn(vO * vec3(7., 3., 7.) + 30.) * .7 + bn(vO * 19.) * .3;
        vec3 k = mix(vec3(.2, .19, .15), vec3(.44, .42, .32), smoothstep(.5, .56, a)); k = mix(k, vec3(.27, .29, .2), smoothstep(.58, .63, b));
        diffuseColor.rgb = k * (.6 + 2.6 * g); }`);
  };
  place(trees, trunk(), bark, { far: trunk(false), d0: 45, d1: 420 });
  place(trees, crown(460, 0.82), leaves, { far: crown(130, 1.35), d0: 45 });
  place(trees, new THREE.CircleGeometry(0.75, 4, Math.PI / 4).rotateX(-Math.PI / 2), pitMaterial(), { ground: -12.5, d1: 160 });
  place(planters, planter(), parts, { d1: 200, dry: true });
  place(planters, cover(), leaves, { d1: 90, dry: true });
  place(benches, bench(), parts, { d1: 160, dry: true });
  place(benches, box(0.34, 0.03, 1.2, 0, 0.36, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.3, 0.7) }), { d1: 160 });
  place([...benches, ...planters], new THREE.PlaneGeometry(5.4, 5.4).rotateX(-Math.PI / 2), glowMaterial(0xffb060, 0.2), { ground: -13, d1: 260 });
  // promenade and plaza lights: slim column with a frosted lantern
  place(lampKind, mergeGeometries([new THREE.CylinderGeometry(0.13, 0.16, 0.5, 10).translate(0, 0.25, 0), new THREE.CylinderGeometry(0.05, 0.06, 3.5, 8).translate(0, 2, 0), new THREE.CylinderGeometry(0.2, 0.16, 0.05, 14).translate(0, 4.52, 0), new THREE.CylinderGeometry(0.15, 0.12, 0.06, 14).translate(0, 3.75, 0)]), metal, { d1: 300 });
  place(lampKind, new THREE.CylinderGeometry(0.15, 0.125, 0.7, 12).translate(0, 4.14, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.3, 1.75, 1.15) }));
  { // From a distance a lantern is smaller than a pixel; draw it as a point of light so the banks still sparkle.
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([...lampItems.map((q) => [q.x, 6.2, q.z]), ...lampKind.map((q) => [q.x, 4.2, q.z])].flat(), 3));
    const far = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying float k; void main(){ vec4 p = viewMatrix * vec4(position, 1.); float d = -p.z; k = smoothstep(90., 260., d) * (.45 + .55 * exp(-d / 900.)); gl_Position = projectionMatrix * p; gl_PointSize = clamp(3400. / d, 4., 12.); }',
      fragmentShader: 'varying float k; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(2.4, 1.6, .85) * k * pow(max(0., 1. - r), 2.), 1.); }' }));
    far.frustumCulled = false;
    still.add(far);
  }
  for (const { kind, color, at } of LOT_CARS) {
    const c = parkedCar(kind, color);
    place(at, c.shell, c.skin, { far: c.far, d0: 20, d1: 210 });
    place(at, c.parts, c.partsMat, { far: c.farParts, d0: 20, d1: 90 });
  }
  place(LOT_CARS.flatMap((c) => c.at), new THREE.PlaneGeometry(2.7, 5.6).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
    vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 u; void main(){ vec2 d = smoothstep(vec2(1.), vec2(.6, .8), abs(u)); gl_FragColor = vec4(vec3(1. - .86 * d.x * d.y), 1.); }' }), { ground: -11.6, d1: 160 });
  place(hedges, hedge(), leaves, { d1: 170, dry: true });
  place(hedges, mergeGeometries([paint(box(0.7, 0.05, 2.68, 0, 0.025, 0), 0x3a3936), paint(box(0.62, 0.02, 2.62, 0, 0.385, 0), 0x17110b), paint(new RoundedBoxGeometry(0.72, 0.34, 2.7, 2, 0.02).translate(0, 0.21, 0), 0x605e5a), ...[-0.35, 0.35].map((x) => paint(new RoundedBoxGeometry(0.11, 0.07, 2.82, 2, 0.02).translate(x, 0.41, 0), 0x7d7a74)), ...[-1.355, 1.355].map((z) => paint(new RoundedBoxGeometry(0.8, 0.07, 0.11, 2, 0.02).translate(0, 0.41, z), 0x7d7a74)), ...[-0.68, 0, 0.68].flatMap((z) => [-0.362, 0.362].map((x) => paint(box(0.004, 0.3, 0.012, x, 0.21, z), 0x2a2927)))]), parts, { d1: 170, dry: true });
  const bikePaint = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.15, clearcoat: 0.7, clearcoatRoughness: 0.15 });
  bikePaint.onBeforeCompile = (sh) => { // only the white parts carry the fleet colour
    sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
      #ifdef USE_INSTANCING_COLOR
      if (color.r < .98) vColor.rgb = color;
      #endif`);
  };
  place(bikes, bike(true), bikePaint, { far: bike(false), d0: 30, d1: 190, loose: true });
  place(bins, bin(), parts, { d1: 150, dry: true, loose: true });
  place(bollards, bollard(), parts, { d1: 150, dry: true, loose: true });
  buildStalls(stalls, place);
  place(poles, signalPole(), metal, { d1: 420 });
  place(shelters, shelter(), parts, { d1: 300 });
  const ads = canvas(1024, 768, (g) => {
    const ad = (i: number, stops: string[], big: string[], small: string) => {
      g.save(); g.translate((i % 2) * 512, i > 1 ? 384 : 0); g.beginPath(); g.rect(0, 0, 512, 384); g.clip();
      const l = g.createLinearGradient(0, 0, 512, 384); stops.forEach((q, k) => l.addColorStop(k / (stops.length - 1), q)); g.fillStyle = l; g.fillRect(0, 0, 512, 384);
      g.fillStyle = 'rgba(255,255,255,.13)'; for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(rnd(i * 7 + k) * 512, rnd(i * 9 + k) * 384, 30 + rnd(k) * 80, 0, 7); g.fill(); }
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '800 92px "PingFang SC", "Microsoft YaHei", sans-serif'; big.forEach((q, k) => g.fillText(q, 256, 135 + k * 105, 290));
      g.font = '500 32px "PingFang SC", "Microsoft YaHei", sans-serif'; g.fillText(small, 256, 340, 290); g.restore();
    };
    ad(0, ['#0a1a5a', '#3060d0', '#a050d0'], ['浦江夜游', '全景游船'], '每晚七点起 · 十六铺码头');
    ad(1, ['#8a1408', '#e05a20', '#ffc060'], ['鲜肉月饼', '现烤现卖'], '老字号 · 趁热吃');
    ad(2, ['#04403a', '#10a080', '#b0e070'], ['春日花展', '周末出发'], '地铁直达 · 欢迎预约');
    ad(3, ['#201020', '#a01860', '#ff7090'], ['爵士之夜', '外滩现场'], '每周五 · 晚九点');
  });
  const adMat = new THREE.MeshBasicMaterial({ map: ads, color: new THREE.Color(1.15, 1.15, 1.15) });
  for (let i = 0; i < 4; i++) {
    const g = new THREE.PlaneGeometry(1.36, 1.9).rotateY(Math.PI / 2).translate(-0.36, 1.27, 1.55), uv = g.attributes.uv;
    for (let k = 0; k < 4; k++) uv.setXY(k, ((i % 2) + 0.18 + uv.getX(k) * 0.64) / 2, ((i > 1 ? 0 : 1) + uv.getY(k)) / 2);
    place(shelters.filter((_, k) => k % 4 === i), g, adMat, { d1: 300 });
  }
  { // glass back with a route map on it, and the flag that names the lines
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x9fb6c4, roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 4 });
    place(shelters, mergeGeometries([box(0.015, 1.98, 3.02, -0.55, 1.3, -0.84), box(0.9, 1.9, 0.015, -0.1, 1.3, -2.42)]), glass, { d1: 140, dry: true });
    const sheet = canvas(1024, 512, (g) => {
      const f = '"PingFang SC", "Microsoft YaHei", sans-serif'; g.fillStyle = '#f3f5f4'; g.fillRect(0, 0, 1024, 512); g.textBaseline = 'middle';
      g.fillStyle = '#0d5aa8'; g.fillRect(0, 0, 640, 74); g.fillStyle = '#fff'; g.font = `800 40px ${f}`; g.textAlign = 'left'; g.fillText('公交线路图', 26, 39); g.font = `500 22px ${f}`; g.fillText('BUS ROUTES', 262, 41);
      [['37路', '#d6352b', ['十六铺', '新开河路', '延安东路', '福州路', '南京东路', '北京东路', '外白渡桥']], ['55路', '#1b8a4a', ['东昌路', '老码头', '新开河路', '广东路', '九江路', '四川路桥', '天潼路']], ['夜宵15路', '#e08a12', ['人民路', '金陵东路', '外滩', '汉口路', '滇池路', '圆明园路', '虎丘路']]].forEach(([n, c, st], i) => {
        const y = 128 + i * 134; g.fillStyle = c as string; g.fillRect(22, y - 30, 118, 44); g.fillStyle = '#fff'; g.font = `800 27px ${f}`; g.textAlign = 'center'; g.fillText(n as string, 81, y - 7, 108); g.fillStyle = c as string; g.fillRect(168, y - 11, 440, 8);
        (st as string[]).forEach((q, k) => { const x = 178 + k * 70; g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y - 7, 10, 0, 7); g.fill(); g.strokeStyle = c as string; g.lineWidth = 5; g.stroke(); g.fillStyle = '#222'; g.font = `600 17px ${f}`; [...q].forEach((h, m) => g.fillText(h, x, y + 19 + m * 18)); });
      });
      g.fillStyle = '#0d5aa8'; g.fillRect(656, 0, 288, 512); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = `900 92px ${f}`; g.fillText('公交', 800, 82); g.font = `600 34px ${f}`; g.fillText('BUS STOP', 800, 154); g.fillRect(684, 186, 232, 4);
      [['37', '#d6352b'], ['55', '#1b8a4a'], ['夜15', '#e08a12']].forEach(([n, c], i) => { g.fillStyle = c; g.fillRect(684, 212 + i * 94, 232, 78); g.fillStyle = '#fff'; g.font = `900 56px ${f}`; g.fillText(n + '路', 800, 254 + i * 94, 210); });
    });
    const cut = (g: THREE.BufferGeometry, x0: number, x1: number) => { const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setX(k, x0 + (x1 - x0) * uv.getX(k)); return g; };
    place(shelters, mergeGeometries([cut(new THREE.PlaneGeometry(1.1, 0.88).rotateY(Math.PI / 2).translate(-0.535, 1.72, -0.75), 0, 0.625), ...[0, Math.PI].map((a) => cut(new THREE.PlaneGeometry(0.52, 0.94).rotateY(a).translate(0.4, 2.28, 3.4 + (a ? -0.0185 : 0.0185)), 0.6406, 0.9219))]),
      new THREE.MeshBasicMaterial({ map: sheet, color: 0x9a9a98 }), { d1: 160, dry: true });
  }
  place(shelters, box(0.1, 0.02, 4.8, 0.1, 2.56, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.4, 2.6) }), { d1: 300 });
  place(shelters, new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), glowMaterial(0xcfe0ff, 0.16), { ground: -13, d1: 300 });

  // signal lenses: one mesh, lit in the shader from the same clock the traffic obeys
  {
    const p: number[] = [], a: number[] = [];
    for (const h of heads) for (const [ox, oy, oz] of [[-3.6, 5.8, 0.11], [-0.05, 3.3, 0.25 - 0.39]]) for (let k = 0; k < 3; k++) {
      const cx = ox, cy = oy + 0.37 - k * 0.37, c = Math.cos(h.r), s = Math.sin(h.r), W = (x: number, y: number, z: number) => p.push(h.x + x * c + z * s, y, h.z - x * s + z * c), z = oz < 0 ? 0 : oz;
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { W(cx + u * 0.15, cy + v * 0.15, z); a.push(u, v, k, h.ph); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('q', new THREE.Float32BufferAttribute(a, 4));
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { time }, side: THREE.DoubleSide, vertexShader: 'attribute vec4 q; varying vec4 v; void main(){ v = q; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform float time; varying vec4 v; void main(){ float r = length(v.xy); if (r > 1.) discard; float u = fract(time / ${CYCLE}. + v.w), s = u < .4 ? 2. : u < .47 ? 1. : 0.;
        vec3 c = v.z < .5 ? vec3(1., .06, .03) : v.z < 1.5 ? vec3(1., .55, .04) : vec3(.05, 1., .45); gl_FragColor = vec4(c * (abs(v.z - s) < .5 ? 3.2 * (1.1 - .5 * r) : .035), 1.); }` }));
    m.frustumCulled = false; scene.add(m);
  }
  // street-name plates with the real names
  {
    const list = [...new Set(names.map((n) => n.n))], rows = Math.ceil(list.length / 4), p: number[] = [], uv: number[] = [];
    const t = canvas(1024, rows * 72, (g) => list.forEach((n, i) => { g.save(); g.translate((i % 4) * 256, Math.floor(i / 4) * 72); g.fillStyle = '#0d4fa0'; g.fillRect(0, 0, 256, 72); g.strokeStyle = '#fff'; g.lineWidth = 4; g.strokeRect(5, 5, 246, 62); g.fillStyle = '#fff'; g.font = '700 40px "PingFang SC", "Microsoft YaHei", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, 128, 38, 226); g.restore(); }));
    for (const n of names) { const i = list.indexOf(n.n), c = Math.cos(n.r), s = Math.sin(n.r); for (const f of [1, -1]) for (const [x, y] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) { const X = x * 0.72 * f, Z = 0.03 * f; p.push(n.x + X * c + Z * s, 2.35 + y * 0.42, n.z - X * s + Z * c); uv.push(((i % 4) + (x + 1) / 2) / 4, 1 - (Math.floor(i / 4) + 1 - y) / rows); } }
    const m = new THREE.Mesh(geo(p, uv), new THREE.MeshBasicMaterial({ map: t, color: 0xb8b8b8 })); m.frustumCulled = false; scene.add(m);
    place(names.map((n) => ({ x: n.x, z: n.z, r: n.r })), mergeGeometries([...[-0.62, 0.62].map((x) => rod(V(x, 0, 0), V(x, 2.8, 0), 0.03))]), new THREE.MeshStandardMaterial({ color: 0x8c9298, roughness: 0.4, metalness: 0.6 }), { d1: 200 });
  }
  // the walkways of Waibaidu Bridge are part of its trusses (src/waibaidu.ts), not footbridges
  const truss = map.roads.filter((r) => r.n === WAIBAIDU), beside = (w: Way) => truss.some((r) => w.p.every((p) => segDist(p[0], p[1], r.p[0], r.p[r.p.length - 1]) < 9));
  buildBridges(map.elevated.filter((w) => !beside(w)), scene, (x, z) => !segs.at(x, z).some((s) => segDist(x, z, s.a, s.b) < s.r + 0.6), place);

  return {
    stalls,
    busStops: shelters.map((q): P2 => [q.x, q.z]),
    lamps, lots, trunks: trees.map((t): P2 => [t.x, t.z]), signals, crossings, views, zebra: geo(zp, zu), stops: geo(sp, sp.filter((_, i) => i % 3 < 2)),
    update(x, z, dt) {
      for (const b of blocks) { const d = Math.hypot(b.x - x, b.z - z) - 60, near = d < b.d0 && d < b.d1; if (b.near) b.near.visible = near; if (b.far) b.far.visible = !near && d < b.d1; }
      for (let i = falling.length - 1; i >= 0; i--) {
        const q = falling[i];
        q.t = Math.min(1, q.t + dt * 2.4);
        const e = 1 - (1 - q.t) ** 2, far = Math.min(6, q.v * 0.35) * e, tip = new THREE.Matrix4().makeRotationAxis(V(Math.cos(q.h), 0, -Math.sin(q.h)), 1.5 * e);
        const rest = q.m.clone().setPosition(0, 0, 0);
        q.mesh.setMatrixAt(q.i, tip.multiply(rest).setPosition(q.x + Math.sin(q.h) * far, Math.sin(q.t * Math.PI) * Math.min(1, q.v * 0.06) + 0.12 * e, q.z + Math.cos(q.h) * far));
        q.mesh.instanceMatrix.needsUpdate = true;
        if (q.t === 1) falling.splice(i, 1);
      }
    },
    knock(x, z, h, v, r) {
      let n = 0;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of props.at(x + i * CELL, z + j * CELL)) {
        if (q.t || Math.hypot(q.x - x, q.z - z) > r + 0.35) continue;
        q.t = 1e-3; q.h = v < 0 ? h + Math.PI : h; q.v = Math.abs(v); falling.push(q); n++;
      }
      return n;
    },
    clear(x, z, r) {
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (props.at(x + i * CELL, z + j * CELL).some((q) => !q.t && Math.hypot(q.x - x, q.z - z) < r)) return false;
      return true;
    },
    posts(p, r) {
      let hit = false;
      for (const q of solid.at(p.x, p.z)) { const dx = p.x - q[0], dz = p.z - q[1], d = Math.hypot(dx, dz), R = r + 0.2; if (d < R && d > 1e-4) { p.x += (dx / d) * (R - d); p.z += (dz / d) * (R - d); hit = true; } }
      return hit;
    },
  };
}

/** Footbridges with glass-and-steel railings; the expressway gets solid parapets. */
function buildBridges(ways: Way[], scene: THREE.Scene, open: (x: number, z: number) => boolean, place: (i: Item[], g: THREE.BufferGeometry, m: THREE.Material) => void) {
  const mk = () => ({ p: [] as number[], u: [] as number[] }), conc = mk(), led = mk(), rail = mk();
  const cols: Record<number, Item[]> = { 6: [], 10: [] };
  for (const w of ways) {
    if (w.k === 'steps') continue;
    const y = w.y!, h = w.w / 2, big = y > 8 && w.k.startsWith('trunk'), n = w.p.length;
    const side = w.p.map((p, i): P2 => { // mitred offsets
      const a = w.p[Math.max(0, i - 1)], b = w.p[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    });
    const band = (o: ReturnType<typeof mk>, x0: number, y0: number, x1: number, y1: number) => {
      let run = 0; const W = Math.hypot(x1 - x0, y1 - y0);
      for (let i = 1; i < n; i++) {
        const l = Math.hypot(w.p[i][0] - w.p[i - 1][0], w.p[i][1] - w.p[i - 1][1]), P = (k: number, x: number, Y: number) => [w.p[k][0] + side[k][0] * x, Y, w.p[k][1] + side[k][1] * x];
        const q = [[P(i - 1, x0, y0), run, 0], [P(i, x0, y0), run + l, 0], [P(i, x1, y1), run + l, W], [P(i - 1, x1, y1), run, W]] as [number[], number, number][];
        for (const k of [0, 1, 2, 0, 2, 3]) { o.p.push(...q[k][0]); o.u.push(q[k][1], q[k][2]); }
        run += l;
      }
    };
    const d = big ? 1.4 : 0.55, in_ = h * (big ? 0.55 : 0.8);
    band(conc, -h, y, h, y); band(conc, -in_, y - d, in_, y - d);
    for (const s of [-1, 1]) {
      band(conc, s * h, y - 0.35, s * h, y + (big ? 0.95 : 0.08)); band(conc, s * h, y - 0.35, s * in_, y - d);
      if (big) band(conc, s * (h - 0.2), y, s * (h - 0.2), y + 0.95), band(conc, s * h, y + 0.95, s * (h - 0.2), y + 0.95);
      else band(rail, s * (h - 0.06), y + 0.05, s * (h - 0.06), y + 1.15);
      band(led, s * (h + 0.02), y - 0.3, s * (h + 0.02), y - (big ? 0.18 : 0.22));
    }
    let left = 6;
    for (let i = 1; i < n; i++) { const [a, b] = [w.p[i - 1], w.p[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6; for (; left < l; left += big ? 24 : 18) { const x = a[0] + ((b[0] - a[0]) * left) / l, z = a[1] + ((b[1] - a[1]) * left) / l; if (open(x, z)) cols[y > 8 ? 10 : 6].push({ x, z, r: Math.atan2(b[0] - a[0], b[1] - a[1]) }); } left -= l; }
  }
  const mesh = (o: ReturnType<typeof mk>, m: THREE.Material, s: number) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(o.u.map((v) => v * s), 2)); g.computeVertexNormals();
    scene.add(new THREE.Mesh(g, m));
  };
  const concrete = new THREE.MeshStandardMaterial({ map: tex('grey_plaster_02_diff'), color: 0xc8ccd2, emissive: 0x2a2622, emissiveMap: tex('grey_plaster_02_diff'), side: THREE.DoubleSide, roughness: 0.9 });
  mesh(conc, concrete, 0.25);
  mesh(led, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 1.05, 1.7), side: THREE.DoubleSide }), 1);
  const bars = canvas(128, 128, (g) => { g.fillStyle = 'rgba(120,150,165,.22)'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#c4ccd2'; g.fillRect(0, 0, 128, 9); g.fillRect(0, 116, 128, 5); g.fillRect(0, 0, 8, 128); });
  bars.wrapS = bars.wrapT = THREE.RepeatWrapping;
  mesh(rail, new THREE.MeshStandardMaterial({ map: bars, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.3, emissive: 0x20262c }), 1 / 1.1);
  for (const y of [6, 10]) { const top = y - (y > 8 ? 1.3 : 0.5); place(cols[y], mergeGeometries([new THREE.CylinderGeometry(y > 8 ? 0.75 : 0.36, y > 8 ? 0.8 : 0.4, top, 14).translate(0, top / 2, 0), new THREE.CylinderGeometry(y > 8 ? 1.9 : 0.95, y > 8 ? 0.75 : 0.36, 0.7, 14).translate(0, top - 0.3, 0)]), concrete); }
}
