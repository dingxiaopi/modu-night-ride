// The trolleybus circuit round the Bund: its route, the overhead wires with their poles, and the two trolley poles on the roof of every vehicle.
import * as THREE from 'three';
import { seeThrough } from './veil';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FOG, FOG_DENSITY, GROUND_LAYER } from './city';
import type { Graph, P2, Walls } from './nav';
import type { Street } from './street';

const WIRE = 5.72, GAUGE = 0.3, BASE = new THREE.Vector3(0, 3.42, -0.6), BOOM = 6;
/** Places the circuit passes, in order: up the river side of the Bund, down past the old banks. */
const STOPS: P2[] = [[-985, 150], [-1058, -516], [-1092, -731], [-1083, -207]];
let line: { x: number; z: number; ux: number; uz: number }[] = []; // wire centreline, one point a metre
export const circuit: number[] = [];

/** Shortest legal way from node `a` to node `b`; never doubles back on itself. */
function drive(graph: Graph, a: number, b: number, from: number) {
  const best = new Map<string, number>([[`${a},${from}`, 0]]), prev = new Map<string, string>(), queue: [number, number, number][] = [[0, a, from]];
  while (queue.length) {
    let m = 0; for (let i = 1; i < queue.length; i++) if (queue[i][0] < queue[m][0]) m = i;
    const [d, n, p] = queue.splice(m, 1)[0], k = `${n},${p}`;
    if (n === b && d > 0) { const out = [n]; let q = k; while (prev.has(q)) { q = prev.get(q)!; out.push(+q.split(',')[0]); } return out.reverse(); }
    for (const e of graph.nodes[n].e) { if (!e.legal || e.tunnel || e.w < 9 || e.to === p) continue; const q = `${e.to},${n}`, D = d + e.len; if (D < (best.get(q) ?? Infinity)) { best.set(q, D); prev.set(q, k); queue.push([D, e.to, n]); } }
  }
  return null;
}
export function buildCircuit(graph: Graph, scene: THREE.Scene, street: Street, walls: Walls, lane: (w: number) => number, blocked: (x: number, z: number) => boolean) {
  const at = STOPS.map((p) => graph.nearest(p[0], p[1], (n) => n.e.some((e) => e.legal && e.w >= 9)));
  let from = -1;
  for (let i = 0; i < at.length; i++) { const leg = drive(graph, at[i], at[(i + 1) % at.length], from); if (!leg) { console.warn('trolley circuit broken at', STOPS[i]); circuit.length = 0; return; } circuit.push(...leg.slice(0, -1)); from = leg[leg.length - 2]; }
  // the lane the vehicles keep to, rounded at the corners
  let pts: P2[] = []; const half: number[] = [];
  circuit.forEach((n, i) => {
    const a = graph.nodes[n], b = graph.nodes[circuit[(i + 1) % circuit.length]], e = a.e.find((q) => q.to === circuit[(i + 1) % circuit.length])!, l = Math.hypot(b.x - a.x, b.z - a.z) || 1, ux = (b.x - a.x) / l, uz = (b.z - a.z) / l, o = lane(e.w);
    for (let s = 0; s < l; s += 1) { pts.push([a.x + ux * s - uz * o, a.z + uz * s + ux * o]); half.push(e.w / 2 - o); }
  });
  const N = pts.length;
  for (let k = 0; k < 60; k++) pts = pts.map((p, i): P2 => { const a = pts[(i + N - 1) % N], b = pts[(i + 1) % N]; return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4]; });
  line = pts.map((p, i) => { const a = pts[(i + N - 1) % N], b = pts[(i + 1) % N], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { x: p[0], z: p[1], ux: (b[0] - a[0]) / l, uz: (b[1] - a[1]) / l }; });
  // poles at the kerb, about every 30 m where there is room
  const clear = (x: number, z: number) => !blocked(x, z) && !street.lamps.some((q) => Math.hypot(q[0] - x, q[1] - z) < 1.8) && !street.trunks.some((q) => Math.hypot(q[0] - x, q[1] - z) < 1.5) && !street.crossings.some((c) => Math.hypot(c.x - x, c.z - z) < c.half + 2.5 && Math.abs((x - c.x) * c.ux + (z - c.z) * c.uz) < 3) && street.clear(x, z, 0.7);
  const posts: { i: number; x: number; z: number; r: number; k: number }[] = [];
  for (let i = 12, last = -99; i < N; i++) {
    if (i - last < 28) continue;
    const q = line[i], reach = half[i] + 0.62, x = q.x - q.uz * reach, z = q.z + q.ux * reach;
    if (!clear(x, z)) continue;
    posts.push({ i, x, z, r: Math.atan2(q.uz, -q.ux), k: reach / 3 }); last = i;
    const c: P2[] = [[x - 0.14, z - 0.14], [x + 0.14, z - 0.14], [x + 0.14, z + 0.14], [x - 0.14, z + 0.14]]; c.forEach((v, j) => walls.add(v, c[(j + 1) % 4], true));
  }
  const tint = (g: THREE.BufferGeometry, c: number) => { const o = g.index ? g.toNonIndexed() : g, k = new THREE.Color(c), a = new Float32Array(o.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) k.toArray(a, i); o.deleteAttribute('uv'); return o.setAttribute('color', new THREE.BufferAttribute(a, 3)); };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), GREEN = 0x24443a, IRON = 0x17191b, tube = (p: THREE.Vector3[], r: number, c: number, n = 12) => tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), n, r, 6), c);
  const post = mergeGeometries([
    tint(new THREE.LatheGeometry([[0.2, 0], [0.2, 0.12], [0.16, 0.18], [0.15, 0.85], [0.18, 0.9], [0.18, 0.98], [0.115, 1.08], [0.085, 4.2], [0.1, 4.25], [0.1, 4.33], [0.075, 4.4], [0.062, 7.1], [0.09, 7.14], [0.09, 7.2], [0.03, 7.32], [0.055, 7.42], [0.0, 7.5]].map(([r, y]) => new THREE.Vector2(r, y)), 14), GREEN),
    tube([V(0, 6.1, 0), V(0, 6.2, 1.6), V(0, 6.22, 3.55)], 0.03, GREEN), tube([V(0, 7.0, 0), V(0, 6.62, 1.6), V(0, 6.24, 3.2)], 0.01, IRON, 4),
    tube([V(0, 5.35, 0.06), V(0, 5.5, 0.5), V(0, 5.95, 0.62), V(0, 6.06, 0.34), V(0, 5.9, 0.24)], 0.014, GREEN, 18), // wrought scroll
    ...[-GAUGE, GAUGE].flatMap((o) => [tint(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 5).translate(0, WIRE + 0.25, 3 + o), IRON), tint(new THREE.CylinderGeometry(0.045, 0.045, 0.09, 8).translate(0, WIRE + 0.3, 3 + o), 0x5a2c18)]),
    tint(new THREE.BoxGeometry(0.03, 0.03, GAUGE * 2 + 0.2).translate(0, WIRE + 0.17, 3), IRON)]);
  const all = new THREE.InstancedMesh(post, seeThrough(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.35 })), posts.length), d = new THREE.Object3D();
  posts.forEach((p, i) => { d.position.set(p.x, 0, p.z); d.rotation.y = p.r; d.scale.set(1, 1, p.k); d.updateMatrix(); all.setMatrixAt(i, d.matrix); });
  all.computeBoundingSphere(); all.name = 'trolley poles'; all.layers.set(GROUND_LAYER); scene.add(all);
  // the wires: ribbons that never get thinner than a pixel, only fainter
  const pos: number[] = [], dir: number[] = [], idx: number[] = [];
  for (const o of [-GAUGE, GAUGE]) {
    const base = pos.length / 3;
    for (let i = 0; i <= N; i += 2) { const q = line[i % N]; for (const s of [-1, 1]) { pos.push(q.x - q.uz * o, WIRE, q.z + q.ux * o); dir.push(q.ux, s, q.uz); } }
    for (let i = 0; i + 3 < pos.length / 3 - base; i += 2) { const v = base + i; idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('dir', new THREE.Float32BufferAttribute(dir, 3)); g.setIndex(idx);
  const wires = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { fogColor: { value: FOG } },
    vertexShader: `attribute vec3 dir; varying float a, d; void main(){ vec3 v = position - cameraPosition; d = length(v); float w = max(.011, d * .00062); a = min(1., .011 / w * 1.5);
      vec3 o = normalize(cross(vec3(dir.x, 0., dir.z), v / d)); gl_Position = projectionMatrix * viewMatrix * vec4(position + o * dir.y * w, 1.); }`,
    fragmentShader: `varying float a, d; uniform vec3 fogColor; void main(){ gl_FragColor = vec4(mix(vec3(.006), fogColor, 1. - exp(-d * d * ${(FOG_DENSITY ** 2).toExponential(3)})), a * smoothstep(420., 200., d)); }` }));
  wires.name = 'trolley wires'; wires.frustumCulled = false; wires.layers.set(GROUND_LAYER); wires.renderOrder = 2; scene.add(wires);
}

interface Poles { arms: THREE.Object3D[]; spark: THREE.Mesh; i: number; next: number; on: boolean }
const rigs = new WeakMap<THREE.Object3D, Poles>();
let kit: { arm: THREE.BufferGeometry; mat: THREE.Material; spark: THREE.BufferGeometry; flash: THREE.Material } | null = null;
export function fitPoles(body: THREE.Object3D) {
  kit ??= { arm: mergeGeometries([new THREE.CylinderGeometry(0.018, 0.034, BOOM - 0.1, 8).rotateX(-Math.PI / 2).translate(0, 0, -BOOM / 2), new THREE.CylinderGeometry(0.045, 0.045, 0.7, 8).rotateX(-Math.PI / 2).translate(0, 0, -0.35), new THREE.BoxGeometry(0.045, 0.07, 0.16).translate(0, 0.015, -BOOM)]),
    mat: new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.4, metalness: 0.6 }), spark: new THREE.IcosahedronGeometry(0.07, 1), flash: new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 13, 22) }) };
  const k = kit, arms = [-1, 1].map((s) => { const a = new THREE.Mesh(k.arm, k.mat); a.position.set(s * GAUGE, BASE.y, BASE.z); a.name = 'pole'; body.add(a); return a; });
  const spark = new THREE.Mesh(k.spark, k.flash); spark.visible = false; spark.name = 'spark'; body.add(spark);
  rigs.set(body, { arms, spark, i: -1, next: 4 + Math.random() * 8, on: false });
}
const back = new THREE.Vector3(0, 0, -1), aim = new THREE.Vector3(), q = new THREE.Quaternion();
/** Keeps the poles on the wire. Off the circuit they are hooked down on the roof. Returns whether the vehicle has current. */
export function trackPoles(body: THREE.Object3D, v: number, dt: number) {
  const r = body.children.map((o) => rigs.get(o)).find(Boolean), N = line.length;
  if (!r || !N) return false;
  const s = Math.sin(body.rotation.y), c = Math.cos(body.rotation.y), bx = body.position.x + s * BASE.z, bz = body.position.z + c * BASE.z;
  const off = (i: number) => (line[i].x - bx) ** 2 + (line[i].z - bz) ** 2;
  if (r.i < 0 || off(r.i) > 400) { r.i = 0; for (let i = 0; i < N; i += 5) if (off(i) < off(r.i)) r.i = i; }
  for (let k = 0; k < 30; k++) { const a = (r.i + 1) % N, b = (r.i + N - 1) % N; if (off(a) < off(r.i)) r.i = a; else if (off(b) < off(r.i)) r.i = b; else break; }
  const near = line[r.i];
  r.on = off(r.i) < (r.on ? 17 : 9) && near.ux * s + near.uz * c > 0.2;
  let j = r.i; if (r.on) for (let k = 0; k < 9 && off(j) < 5.53 ** 2; k++) j = (j + N - 1) % N;
  body.updateMatrixWorld();
  r.arms.forEach((arm, k) => {
    const o = (k ? 1 : -1) * GAUGE;
    if (r.on) { const p = line[j]; body.worldToLocal(aim.set(p.x + p.uz * o, WIRE - 0.05, p.z - p.ux * o)).sub(arm.position).normalize(); } else aim.set(0, 0.004, -1);
    arm.quaternion.slerp(q.setFromUnitVectors(back, aim), Math.min(1, dt * (r.on ? 14 : 3)));
  });
  r.next -= dt * Math.min(1, Math.abs(v) / 4);
  if (r.next < 0) r.next = 5 + Math.random() * 14;
  r.spark.visible = r.on && r.next < 0.16 && Math.sin(r.next * 170) > -0.3; // a flash where the shoe crosses a joint
  if (r.spark.visible) { const a = r.arms[r.next > 0.08 ? 0 : 1]; r.spark.position.set(0, 0.06, -BOOM).applyQuaternion(a.quaternion).add(a.position); }
  return r.on;
}
