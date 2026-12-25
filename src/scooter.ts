// Delivery scooter. The riding pose in models.ts relies on the grips (±0.33, 1.06, 0.31) and the seat top (y 0.825).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ATLAS, decal, paint, partsMaterial, wheelGeometry } from './cars';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type Ring = [number, number, number, number, number?]; // position along the axis, offset, half width, half depth, squareness
/** Smooth skin over superellipse rings; along z (offset is y) or along y (offset is z). */
function loft(rings: Ring[], axis: 'y' | 'z', fine: boolean, sag = 0) {
  const curve = (i: number) => new THREE.CatmullRomCurve3(rings.map((r) => V(r[i] ?? 2.6, 0, 0)), false, 'catmullrom', 0.5), C = [0, 1, 2, 3, 4].map(curve);
  const N = (rings.length - 1) * (fine ? 5 : 2), M = fine ? 28 : 12, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    const [t, o, w, d, e] = C.map((c) => c.getPoint(i / N).x);
    for (let k = 0; k <= M; k++) {
      const a = (k / M) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), x = w * Math.sign(c) * Math.abs(c) ** (2 / e), v = o + d * Math.sign(s) * Math.abs(s) ** (2 / e) - sag * (x / 0.2) ** 2;
      pos.push(x, axis === 'z' ? v : t, axis === 'z' ? t : v);
    }
  }
  for (let i = 0; i < N; i++) for (let k = 0; k < M; k++) { const a = i * (M + 1) + k, b = a + M + 1; idx.push(...(axis === 'z' ? [a, a + 1, b, a + 1, b + 1, b] : [a, b, a + 1, a + 1, b, b + 1])); }
  for (const i of [0, N]) { // end caps
    const c = pos.length / 3, r = i * (M + 1); let x = 0, y = 0, z = 0;
    for (let k = 0; k < M; k++) { x += pos[(r + k) * 3] / M; y += pos[(r + k) * 3 + 1] / M; z += pos[(r + k) * 3 + 2] / M; }
    pos.push(x, y, z);
    for (let k = 0; k < M; k++) idx.push(...((i === 0) === (axis === 'z') ? [c, r + k + 1, r + k] : [c, r + k, r + k + 1]));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const n = g.attributes.normal;
  for (let i = 0; i <= N; i++) { const a = i * (M + 1), b = a + M, v = V(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); }
  return g;
}

function geometries(fine: boolean) {
  const seg = fine ? 8 : 4, black = 0x17171a, steel = 0x8a8f96, out: THREE.BufferGeometry[] = [], skin: THREE.BufferGeometry[] = [];
  const tube = (p: THREE.Vector3[], r: number, n = 16) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), fine ? n : 4, r, seg);
  const box = (w: number, h: number, d: number, r = 0.01) => new RoundedBoxGeometry(w, h, d, fine && Math.max(w, h, d) > 0.15 && r > 0.009 ? 2 : 1, r);
  const add = (g: THREE.BufferGeometry, c: number, k = 1) => { out.push(paint(g, c, k)); };
  const pair = (f: (x: number) => THREE.BufferGeometry, c: number, k = 1) => { add(f(-1), c, k); add(f(1), c, k); };

  // painted panels: tail fairing, leg shield, headlamp cowl, mudguard
  skin.push(loft([[-0.9, 0.665, 0.045, 0.018], [-0.84, 0.655, 0.09, 0.05], [-0.62, 0.6, 0.145, 0.13, 3], [-0.36, 0.54, 0.155, 0.185, 3.4], [-0.16, 0.535, 0.14, 0.195, 3.4], [-0.09, 0.53, 0.115, 0.18, 3]], 'z', fine));
  skin.push(loft([[0.34, 0.385, 0.12, 0.035, 3], [0.42, 0.42, 0.165, 0.045, 3], [0.6, 0.485, 0.2, 0.05, 3], [0.78, 0.5, 0.19, 0.055, 3], [0.93, 0.47, 0.15, 0.055, 2.6], [1.0, 0.44, 0.09, 0.04, 2.4]], 'y', fine, 0.055));
  skin.push(loft([[0.335, 1.05, 0.105, 0.04, 2.8], [0.4, 1.05, 0.13, 0.062, 2.8], [0.49, 1.035, 0.12, 0.07, 2.5], [0.535, 1.02, 0.085, 0.052, 2.3]], 'z', fine));
  const guard = (R: number, z: number, from: number, to: number, half: number) => { // wheel-hugging mudguard with a rolled edge
    const g = new THREE.CylinderGeometry(R, R, half * 2, fine ? 22 : 10, fine ? 5 : 2, true, from, to - from).rotateZ(Math.PI / 2), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const u = p.getX(i) / half, k = 1 - 0.13 * u ** 4; p.setXYZ(i, p.getX(i), p.getY(i) * k, p.getZ(i) * k); }
    g.computeVertexNormals();
    return g.translate(0, 0.235, z);
  };
  skin.push(guard(0.275, 0.67, 0.35, 2.35, 0.07));
  add(guard(0.27, 0.67, 0.36, 2.34, 0.066), 0x101012); // dark lining
  add(guard(0.272, -0.6, 1.5, 3.35, 0.062), black);

  // headlamp: bezel, bowl, projector and a daytime light line; indicators either side
  add(loft([[0.526, 1.02, 0.09, 0.055, 2.3], [0.546, 1.018, 0.082, 0.05, 2.3]], 'z', fine), black);
  add(new THREE.SphereGeometry(0.03, 14, 10).scale(1, 1, 0.4).translate(0, 1.018, 0.548), 0xfff4dd, 1.9);
  add(new THREE.TorusGeometry(0.036, 0.004, 6, 24).translate(0, 1.018, 0.549), 0xb8bcc4);
  pair((x) => tube([V(x * 0.018, 1.058, 0.546), V(x * 0.055, 1.047, 0.546), V(x * 0.072, 1.018, 0.546), V(x * 0.06, 0.992, 0.546)], 0.0045), 0xe8f2ff, 1.8);
  pair((x) => new THREE.SphereGeometry(0.026, 12, 8).scale(1.5, 0.62, 0.8).translate(x * 0.135, 0.955, 0.485), 0xff7a08, 0.8);
  // lower trim on the leg shield, horn grille
  for (let i = 0; i < 4; i++) add(box(0.15 - i * 0.014, 0.008, 0.012, 0.003).translate(0, 0.72 - i * 0.022, 0.548 - i * 0.002), black);
  add(loft([[0.45, 0.375, 0.12, 0.012, 3], [0.66, 0.436, 0.15, 0.012, 3], [0.86, 0.44, 0.12, 0.012, 3]], 'y', fine, 0.04), 0x1b1c1f); // inner panel with a glove box
  if (fine) add(box(0.17, 0.12, 0.012, 0.006).rotateX(0.12).translate(0, 0.72, 0.425), 0x222327);

  // cockpit: dash, lit display, phone with the route, bars, grips, levers, mirrors, cables
  add(box(0.19, 0.035, 0.1, 0.014).rotateX(-0.5).translate(0, 1.085, 0.355), black);
  out.push(paint(decal(0.11, 0.048, ATLAS.dash).rotateX(-1.07).rotateY(Math.PI).translate(0, 1.1026, 0.3454), 0xffffff, 1.3, true));
  add(tube([V(0.09, 1.07, 0.35), V(0.095, 1.13, 0.345)], 0.007, 4), black);
  add(box(0.082, 0.162, 0.01, 0.005).rotateX(0.42).translate(0.095, 1.18, 0.335), black);
  out.push(paint(decal(0.074, 0.152, ATLAS.phone).rotateX(-0.42).rotateY(Math.PI).translate(0.095, 1.1828, 0.3288), 0xffffff, 1.25, true));
  add(tube([V(-0.37, 1.06, 0.3), V(-0.24, 1.055, 0.35), V(0, 1.045, 0.39), V(0.24, 1.055, 0.35), V(0.37, 1.06, 0.3)], 0.013), 0x2a2c30);
  pair((x) => new THREE.CapsuleGeometry(0.0205, 0.105, 4, fine ? 12 : 6).rotateZ(Math.PI / 2).rotateY(x * 0.38).translate(x * 0.33, 1.059, 0.312), black);
  pair((x) => box(0.055, 0.045, 0.045, 0.012).rotateY(x * 0.35).translate(x * 0.235, 1.06, 0.35), black);
  if (fine) {
    for (const x of [-1, 1]) for (let i = 0; i < 6; i++) add(new THREE.TorusGeometry(0.0215, 0.0025, 4, 12).rotateY(Math.PI / 2 + x * 0.38).translate(x * (0.285 + i * 0.018), 1.059, 0.33 - i * 0.007), 0x222327);
    pair((x) => tube([V(x * 0.22, 1.058, 0.37), V(x * 0.27, 1.055, 0.385), V(x * 0.36, 1.05, 0.352)], 0.006), 0xa8adb4);
    pair((x) => tube([V(x * 0.21, 1.055, 0.37), V(x * 0.16, 1.11, 0.45), V(x * 0.07, 1.03, 0.46), V(x * 0.05, 0.93, 0.47)], 0.004), black);
  }
  pair((x) => tube([V(x * 0.25, 1.07, 0.35), V(x * 0.275, 1.17, 0.375), V(x * 0.325, 1.255, 0.385)], 0.0055), black);
  pair((x) => new THREE.SphereGeometry(0.06, fine ? 20 : 8, fine ? 12 : 6).scale(1.08, 0.72, 0.36).translate(x * 0.34, 1.27, 0.392), black);
  pair((x) => new THREE.CircleGeometry(0.054, fine ? 24 : 8).rotateY(Math.PI).scale(1.06, 0.7, 1).translate(x * 0.34, 1.27, 0.3695), 0x4a5160); // glass

  // footboard with rubber ribs over the battery case
  add(box(0.3, 0.05, 0.52, 0.02).translate(0, 0.34, 0.13), black);
  add(box(0.22, 0.1, 0.44, 0.03).translate(0, 0.275, 0.1), 0x222327);
  if (fine) for (let i = -4; i <= 4; i++) add(box(0.014, 0.008, 0.38, 0.003).translate(i * 0.028, 0.367, 0.14), 0x222327);
  pair((x) => tube([V(x * 0.152, 0.335, 0.37), V(x * 0.158, 0.33, 0.1), V(x * 0.15, 0.36, -0.14)], 0.009), steel);
  // two-part saddle with piping; its top stays at y 0.825
  add(loft([[-0.72, 0.775, 0.09, 0.03, 3], [-0.66, 0.778, 0.135, 0.05, 3], [-0.4, 0.772, 0.15, 0.053, 3.2], [-0.16, 0.762, 0.125, 0.05, 3], [-0.06, 0.745, 0.07, 0.03, 2.6]], 'z', fine, 0.012), black);
  pair((x) => tube([V(x * 0.1, 0.748, -0.71), V(x * 0.148, 0.75, -0.55), V(x * 0.153, 0.745, -0.38), V(x * 0.125, 0.735, -0.15), V(x * 0.05, 0.725, -0.055)], 0.005), 0x4a4d53);
  // side details: panel line, grab rail, reflectors
  pair((x) => tube([V(x * 0.146, 0.62, -0.7), V(x * 0.162, 0.6, -0.45), V(x * 0.152, 0.52, -0.2)], 0.006), black);
  pair((x) => box(0.008, 0.024, 0.075, 0.004).translate(x * 0.158, 0.5, -0.38), 0xff7a08, 0.7);

  // front fork and rear suspension
  add(tube([V(0, 1.02, 0.42), V(0, 0.7, 0.52), V(0, 0.52, 0.585)], 0.026, 6), 0x2a2c30);
  pair((x) => tube([V(x * 0.03, 0.545, 0.58), V(x * 0.08, 0.53, 0.585), V(x * 0.084, 0.4, 0.625)], 0.019, 8), 0x2a2c30);
  pair((x) => tube([V(x * 0.084, 0.42, 0.618), V(x * 0.084, 0.235, 0.67)], 0.013, 2), 0xb4b9c0);
  pair((x) => tube([V(x * 0.085, 0.31, -0.24), V(x * 0.09, 0.25, -0.44), V(x * 0.09, 0.235, -0.62)], 0.017, 6), 0x2a2c30);
  pair((x) => tube([V(x * 0.11, 0.24, -0.585), V(x * 0.115, 0.52, -0.5)], 0.01, 2), 0xb4b9c0);
  if (fine) pair((x) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 49 }, (_, i) => { const t = i / 48, a = t * Math.PI * 12; return V(x * 0.113 + Math.cos(a) * 0.021, 0.3 + t * 0.2, -0.567 + t * 0.06 + Math.sin(a) * 0.021); })), 60, 0.0042, 3), 0xb01818);
  for (const z of [0.67, -0.6]) add(new THREE.CylinderGeometry(0.014, 0.014, 0.21, 10).rotateZ(Math.PI / 2).translate(0, 0.235, z), steel);
  add(tube([V(0.11, 0.24, -0.1), V(0.135, 0.215, -0.24), V(0.14, 0.2, -0.36)], 0.009, 6), steel); // side stand, folded up

  // tail lamp, indicators, plate on the mudguard
  add(box(0.15, 0.04, 0.03, 0.012).translate(0, 0.655, -0.892), 0x2a0304);
  add(box(0.125, 0.012, 0.012, 0.004).translate(0, 0.664, -0.905), 0xff1408, 1.7);
  pair((x) => new THREE.SphereGeometry(0.022, 10, 8).scale(1.4, 0.7, 0.8).translate(x * 0.115, 0.645, -0.855), 0xff7a08, 0.8);
  add(box(0.155, 0.095, 0.008, 0.004).rotateX(0.3).translate(0, 0.485, -0.862), black);
  out.push(paint(decal(0.145, 0.085, ATLAS.bikePlate).rotateY(Math.PI).rotateX(0.3).translate(0, 0.485, -0.868), 0xffffff, 0.4, true));

  // rack and insulated box
  pair((x) => tube([V(x * 0.12, 0.64, -0.52), V(x * 0.19, 0.8, -0.55), V(x * 0.2, 0.862, -0.62), V(x * 0.2, 0.862, -0.93), V(x * 0.08, 0.862, -0.985), V(0, 0.862, -0.985)], 0.0095), steel);
  pair((x) => tube([V(x * 0.1, 0.65, -0.78), V(x * 0.19, 0.76, -0.84), V(x * 0.2, 0.862, -0.88)], 0.008), steel);
  for (const z of [-0.62, -0.76, -0.9]) add(tube([V(-0.2, 0.862, z), V(0.2, 0.862, z)], 0.007, 2), steel);
  const crate = (faces: (typeof ATLAS)[keyof typeof ATLAS][]) => {
    const to: THREE.BufferGeometry[] = [], put = (g: THREE.BufferGeometry, c: number) => { to.push(paint(g, c)); }, both = (f: (x: number) => THREE.BufferGeometry, c: number) => { put(f(-1), c); put(f(1), c); };
    put(box(0.535, 0.47, 0.49, 0.022).translate(0, 1.115, -0.76), 0x17171a);
    for (const [w, r, x, z, side] of [[0.5, 0, 0, 0.2465, 0], [0.5, Math.PI, 0, -0.2465, 0], [0.455, Math.PI / 2, 0.269, 0, 1], [0.455, -Math.PI / 2, -0.269, 0, 1]] as const)
      to.push(paint(decal(w, 0.435, faces[side]).rotateY(r).translate(x, 1.115, -0.76 + z), 0xffffff, 0.9, true));
    put(box(0.565, 0.055, 0.52, 0.022).translate(0, 1.368, -0.76), black);
    if (fine) {
      for (const x of [-0.17, 0.17]) put(box(0.035, 0.008, 0.525, 0.003).translate(x, 1.397, -0.76), 0x34373c);
      put(tube([V(-0.07, 1.397, -0.76), V(-0.05, 1.425, -0.76), V(0.05, 1.425, -0.76), V(0.07, 1.397, -0.76)], 0.008), 0x34373c);
      both((x) => box(0.035, 0.05, 0.012, 0.004).translate(x * 0.17, 1.33, -1.017), 0xa8adb4);
    }
    return mergeGeometries(to);
  };
  const w = wheelGeometry(0.235, 0.1, 'scooter', fine);
  return { skin: mergeGeometries(skin.map((g) => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); return n; })), rest: mergeGeometries(out), yellow: crate([ATLAS.boxBack, ATLAS.boxSide]), blue: crate([ATLAS.blueBack, ATLAS.blueSide]), wheel: mergeGeometries([w, w.clone().rotateY(Math.PI)]) };
}

let cache: { near: ReturnType<typeof geometries>; far: ReturnType<typeof geometries>; } | null = null;
const skins = new Map<number, THREE.Material>();
export function buildScooter(color = 0xffc400, box: 'yellow' | 'blue' | null = 'yellow') {
  cache ??= { near: geometries(true), far: geometries(false) };
  if (!skins.has(color)) skins.set(color, new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide }));
  const skin = skins.get(color)!, { near, far } = cache, group = new THREE.Group(), mat = partsMaterial(), wheels: THREE.Object3D[] = [];
  const lod = (k: 'skin' | 'rest' | 'wheel' | 'yellow' | 'blue', m: THREE.Material) => new THREE.LOD().addLevel(new THREE.Mesh(near[k], m), 0).addLevel(new THREE.Mesh(far[k], m), 20, 0.1);
  group.add(lod('skin', skin), lod('rest', mat));
  if (box) group.add(lod(box, mat));
  for (const z of [0.67, -0.6]) {
    const w = lod('wheel', mat), axle = new THREE.Object3D();
    w.position.set(0, 0.235, z);
    group.add(w);
    // main.ts steers a wheel's pivot and spins its first child; the fork is fixed here, so the pivot stays out of the scene
    axle.children = [w];
    wheels.push(axle);
  }
  return { group, wheels };
}
