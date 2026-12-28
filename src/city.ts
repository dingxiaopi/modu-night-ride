import { buildLilong, claimLilong, lilongLanes } from './lilong';
import { bundEdge } from './bund';
import { stalls } from './shopfronts';
import { buildNanjing, NANJING, shopFronts } from './nanjing';
import { buildKerbs } from './kerb';
// Builds the static city: facades, landmarks, ground, river and street furniture.
import { GROUND_LAYER } from './layers';
import { columnShape, landmark, Stonework } from './stonework';
import * as THREE from 'three';
import { LIGHT_PARS, LIGHT_UNIFORMS } from './light';
import { Mirror } from './mirror';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CITY_GLOW, FACADE_COLOR, FACADE_PARS } from './facade.glsl';
import { roadGrid, segDist, waterTest, Walls, type CityMap, type P2, type Way } from './nav';
import { buildPearl, FEET, globe, PEARL, rooftopNames } from './pearl';
import { buildRiver } from './river';
import { buildWaibaidu, WAIBAIDU, WALK } from './waibaidu';
import { tex } from './load';
import { rain } from './rain';
import { buildStreet, type Street } from './street';

export { GROUND_LAYER };
export const FOG = new THREE.Color(0x141a30);
export const FOG_DENSITY = 0.00055;
/** Amber western twilight, cool blue hour and the first light over Pudong. */
export const twilight = { value: 0 };
export const time = { value: 0 };
export const show = { value: 0 }; // light show over Lujiazui, 0..1

const STYLE: Record<string, number> = { old: 0, mid: 1, glass: 2, bund: 3, gold: 4, tower: 5, stone: 6, plain: 7, screen: 8, roof: 9, crown: 10, hall: 11, fins: 12, piers: 13, bands: 14, edges: 15 };
/** Lighting schemes for the Lujiazui towers; see `look` in facade.glsl.ts. */
const LOOKS = ['fins', 'piers', 'bands', 'edges'] as const;
/** Towers worth matching by hand: scheme, light colour (0.2 white, 0.6 gold, 0.86 blue) and massing. */
const TOWERS: Record<number, { look: (typeof LOOKS)[number]; tone: number; kind?: number }> = {
  423304682: { look: 'fins', tone: 0.2, kind: 5 }, 164968674: { look: 'fins', tone: 0.2, kind: 5 }, // IFC pair
  166602811: { look: 'edges', tone: 0.2 }, 164957792: { look: 'bands', tone: 0.6 },
  447130387: { look: 'fins', tone: 0.86, kind: 2 }, 447130389: { look: 'fins', tone: 0.86, kind: 2 },
  135635393: { look: 'piers', tone: 0.6 }, 375966620: { look: 'edges', tone: 0.6 }, 446935274: { look: 'bands', tone: 0.2 },
  520990200: { look: 'piers', tone: 0.6, kind: 4 }, 446935273: { look: 'edges', tone: 0.86, kind: 4 }, // the two media walls
  164968799: { look: 'fins', tone: 0.6 }, 281580982: { look: 'piers', tone: 0.6 }, 281583582: { look: 'piers', tone: 0.6 },
  166126953: { look: 'fins', tone: 0.6, kind: 2 }, 166126958: { look: 'fins', tone: 0.6, kind: 2 },
};
/** Moving things the wet ground stops reflecting beyond `reach` metres. */
const extras: THREE.Object3D[] = [];
export const reflectWithin = (o: THREE.Object3D, reach: number) => { o.userData.mirror = reach; extras.push(o); };
/** People and goods for the shop windows (scripts/folk.html). */
const folkSheet = () => tex('folk');
const pointIn = (x: number, z: number, r: P2[]) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++)
    if (r[i][1] > z !== r[j][1] > z && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  return c;
};
const area = (r: P2[]) => r.reduce((s, p, i) => {
  const q = r[(i + 1) % r.length];
  return s + p[0] * q[1] - q[0] * p[1];
}, 0) / 2;

/** Accumulates facade triangles with the attributes the window shader needs. */
class Facades {
  /** Walls that carry shop windows at street level; told to the shader as a fraction added to the style. */
  static front: (a: P2, b: P2) => boolean = () => false;
  pos: number[] = []; nor: number[] = []; fuv: number[] = []; info: number[] = []; edge: number[] = [];

  private vert(x: number, y: number, z: number, n: number[], u: number, v: number, s: number, seed: number, h: number, e = 0, len = 0) {
    this.pos.push(x, y, z); this.nor.push(n[0], n[1], n[2]); this.fuv.push(u, v); this.info.push(s, seed, h); this.edge.push(e, len);
  }
  /** `ys` gives a ring one height per corner, for slanted tops. */
  loft(rings: { y: number; p: P2[]; ys?: number[] }[], style: string, seed: number, cap = true, trim = false) {
    const s = STYLE[style], H = rings[rings.length - 1].y;
    rings = rings.map((r) => (area(r.p) < 0 ? { y: r.y, p: [...r.p].reverse(), ys: r.ys && [...r.ys].reverse() } : r));
    for (let k = 1; k < rings.length; k++) {
      const lo = rings[k - 1], hi = rings[k];
      let u = 0;
      for (let i = 0; i < lo.p.length; i++) {
        const j = (i + 1) % lo.p.length, a = lo.p[i], b = lo.p[j], c = hi.p[j], d = hi.p[i];
        const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
        if (len < 0.01 && Math.hypot(c[0] - d[0], c[1] - d[1]) < 0.01) continue;
        const ya = lo.ys?.[i] ?? lo.y, yb = lo.ys?.[j] ?? lo.y, yc = hi.ys?.[j] ?? hi.y, yd = hi.ys?.[i] ?? hi.y;
        const n = new THREE.Vector3(d[0] - a[0], hi.y - lo.y, d[1] - a[1])
          .cross(new THREE.Vector3(c[0] - a[0], hi.y - lo.y, c[1] - a[1])).normalize().toArray();
        const quad: [P2, number, number][] = [[a, ya, u], [d, yd, u], [c, yc, u + len], [a, ya, u], [c, yc, u + len], [b, yb, u + len]];
        const own = Facades.front(a, b) ? s + 0.3 : s;
        for (const [p, y, uu] of quad) this.vert(p[0], y, p[1], n, uu, y, own, seed, H, uu - u, trim ? -len : len); // a negative length marks a moulding
        u += len;
      }
    }
    const top = rings[rings.length - 1];
    if (cap) this.cap(top.p, [], H, seed, top.ys);
  }
  private cap(ring: P2[], holes: P2[][], y: number, seed: number, ys?: number[]) {
    const v = (r: P2[]) => r.map((p) => new THREE.Vector2(p[0], p[1]));
    const all = [ring, ...holes].flat();
    for (const t of THREE.ShapeUtils.triangulateShape(v(ring), holes.map(v))) {
      const [a, b, c] = t.map((i) => [...all[i], ys?.[i] ?? y] as const);
      const flip = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0;
      for (const p of flip ? [c, b, a] : [a, b, c]) this.vert(p[0], p[2], p[1], [0, 1, 0], p[0], p[1], STYLE.roof, seed, y);
    }
  }
  extrude(ring: P2[], holes: P2[][], y0: number, y1: number, style: string, seed: number) {
    if (area(ring) < 0) ring = [...ring].reverse();
    this.loft([{ y: y0, p: ring }, { y: y1, p: ring }], style, seed, false);
    this.cap(ring, holes, y1, seed);
  }
  /** High-rise massing: setbacks, tapers, slanted tops and lit crowns, picked per building. */
  highrise(ring: P2[], H: number, seed: number, kind = Math.floor((seed * 77.7) % 5), look = 'glass') {
    if (area(ring) < 0) ring = [...ring].reverse();
    const A6 = area(ring) * 6; let cx = 0, cz = 0;
    ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length], k = p[0] * q[1] - q[0] * p[1]; cx += ((p[0] + q[0]) * k) / A6; cz += ((p[1] + q[1]) * k) / A6; });
    const at = (k: number) => ring.map((p): P2 => [cx + (p[0] - cx) * k, cz + (p[1] - cz) * k]);
    const step = (y0: number, y1: number, k: number, style = look) => this.loft([{ y: y0, p: at(k) }, { y: y1, p: at(k) }], style, seed);
    if (kind === 0) { step(0, H * 0.7, 1); step(H * 0.7, H * 0.87, 0.86); step(H * 0.87, H - 7, 0.7); step(H - 7, H, 0.6, 'crown'); }
    else if (kind === 1) { this.loft([{ y: 0, p: at(1) }, { y: H * 0.6, p: at(1) }, { y: H * 0.85, p: at(0.93) }, { y: H - 10, p: at(0.82) }], look, seed); step(H - 10, H, 0.76, 'crown'); }
    else if (kind === 2) { // wedge top, high side chosen by seed
      const a = seed * 40, d = ring.map((p) => p[0] * Math.cos(a) + p[1] * Math.sin(a)), lo = Math.min(...d), hi = Math.max(...d), drop = Math.min(30, H * 0.14);
      this.loft([{ y: 0, p: at(1) }, { y: H - drop, p: at(1) }], look, seed, false);
      this.loft([{ y: H - drop, p: at(1) }, { y: H, p: at(1), ys: d.map((v) => H - drop * (1 - (v - lo) / (hi - lo)) * 0.96) }], 'crown', seed);
    } else if (kind === 3) { step(0, H - 17, 1); step(H - 17, H - 14, 0.88, 'plain'); step(H - 14, H, 1, 'crown'); }
    else if (kind === 6) { step(0, H - 5, 1); step(H - 5, H, 1, 'crown'); }
    else if (kind === 5) { // shoulders that curve in to a tall open lantern
      step(0, H * 0.62, 1); step(H * 0.62, H * 0.8, 0.95);
      this.loft([0, 0.35, 0.65, 1].map((t) => ({ y: H * (0.8 + 0.11 * t), p: at(0.9 - 0.1 * t * t) })), look, seed);
      this.loft([0, 0.3, 0.6, 0.85, 1].map((t) => ({ y: H * (0.91 + 0.09 * t), p: at(0.8 - 0.2 * t * t) })), 'crown', seed);
    } else { step(0, H - 9, 1); step(H - 9, H, 0.8, 'crown'); }
    if (seed * 13 % 1 > 0.6) this.loft([{ y: H, p: rect(0.9, 0.9).map((p): P2 => [cx + p[0], cz + p[1]]) }, { y: H * 1.12, p: rect(0.15, 0.15).map((p): P2 => [cx + p[0], cz + p[1]]) }], 'plain', seed);
    return [cx, H + 1, cz];
  }
  /** Media wall hung just off the run of faces that look towards `dir`. */
  screen(ring: P2[], y0: number, y1: number, dir: P2, channel: number) {
    if (area(ring) < 0) ring = [...ring].reverse();
    const n = ring.length, faces = ring.map((a, i) => { const b = ring[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, o: P2 = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; return { a, b, l, o, on: o[0] * dir[0] + o[1] * dir[1] > 0.6 }; });
    let first = faces.findIndex((q, i) => q.on && !faces[(i + n - 1) % n].on);
    if (first < 0) return;
    let best: typeof faces = [];
    for (let s = 0; s < n; s++) { const run: typeof faces = []; for (let k = 0; k < n && faces[(s + k) % n].on; k++) run.push(faces[(s + k) % n]); if (run.reduce((t, q) => t + q.l, 0) > best.reduce((t, q) => t + q.l, 0)) best = run; }
    const total = best.reduce((t, q) => t + q.l, 0);
    let u = 0;
    for (const q of best) {
      const P = (p: P2): P2 => [p[0] + q.o[0] * 0.5, p[1] + q.o[1] * 0.5], a = P(q.a), b = P(q.b), u0 = u / total, u1 = (u + q.l) / total;
      for (const [p, y, uu, v] of [[a, y0, u0, 0], [a, y1, u0, 1], [b, y1, u1, 1], [a, y0, u0, 0], [b, y1, u1, 1], [b, y0, u1, 0]] as [P2, number, number, number][])
        this.vert(p[0], y, p[1], [q.o[0], 0, q.o[1]], uu, v, STYLE.screen, channel, (y1 - y0) / total);
      u += q.l;
    }
  }
  /** Moulding that projects from the wall: cornices, string courses, plinths. */
  ledge(ring: P2[], y0: number, y1: number, out: number, style: string, seed: number) {
    if (area(ring) < 0) ring = [...ring].reverse();
    const off = Facades.offset(ring);
    this.loft([{ y: y0, p: off(0) }, { y: y0 + (y1 - y0) * 0.45, p: off(out * 0.6) }, { y: y0 + (y1 - y0) * 0.5, p: off(out) }, { y: y1, p: off(out) }, { y: y1 + 0.08, p: off(-0.25) }], style, seed, false, true);
  }
  /** Real depth on a glazed block: entrance canopy, roof upstand, and either sun fins or floor slabs. */
  relief(ring: P2[], H: number, seed: number) {
    if (area(ring) < 0) ring = [...ring].reverse();
    const kind = (seed * 53) % 1;
    if (H > 9) this.ledge(ring, 5.42, 5.86, 1.5, 'plain', seed);
    this.ledge(ring, H - 0.25, H + 0.95, 0.34, 'plain', seed);
    if (kind < 0.35) { for (let y = 8.2; y < H - 1.5; y += 4.1) this.ledge(ring, y - 0.14, y + 0.1, 0.62, 'plain', seed); return; }
    const deep = kind < 0.7 ? 0.5 : 0.26, half = kind < 0.7 ? 0.11 : 0.05;
    let u = 0;
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.01) return;
      const t: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], o: P2 = [t[1], -t[0]], y0 = H > 9 ? 5.86 : 0.2, y1 = H - 0.25;
      for (let k = Math.ceil((u + 0.2) / 2.7) * 2.7; k < u + l - 0.2; k += 2.7) {
        const at = (s: number, d: number): P2 => [a[0] + t[0] * (k - u + s) + o[0] * d, a[1] + t[1] * (k - u + s) + o[1] * d];
        const c = [at(-half, 0), at(-half, deep), at(half, deep), at(half, 0)], ns = [[-t[0], 0, -t[1]], [o[0], 0, o[1]], [t[0], 0, t[1]]];
        for (let q = 0; q < 3; q++) for (const [p, y, uu] of [[c[q], y0, 0], [c[q], y1, 0], [c[q + 1], y1, 1], [c[q], y0, 0], [c[q + 1], y1, 1], [c[q + 1], y0, 1]] as [P2, number, number][]) this.vert(p[0], y, p[1], ns[q], uu * 0.3 + k, y, STYLE.plain, seed, H);
      }
      u += l;
    });
  }
  /** Mitred offset of a ring (positive = outwards). */
  static offset(ring: P2[]) {
    if (area(ring) < 0) ring = [...ring].reverse();
    const n = ring.length, dir = ring.map((a, i): P2 => { const b = ring[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; });
    return (d: number) => ring.map((p, i): P2 => {
      const a = dir[(i + n - 1) % n], b = dir[i], k = d / Math.max(0.45, 1 + a[0] * b[0] + a[1] * b[1]);
      return [p[0] + (a[0] + b[0]) * k, p[1] + (a[1] + b[1]) * k];
    });
  }
  mesh(m: THREE.MeshStandardMaterial) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('fuv', new THREE.Float32BufferAttribute(this.fuv, 2));
    g.setAttribute('info', new THREE.Float32BufferAttribute(this.info, 3));
    g.setAttribute('edge', new THREE.Float32BufferAttribute(this.edge, 2));
    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'facades';
    return mesh;
  }
  static material() {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { time, show, tPlaster: { value: tex('grey_plaster_02_diff') }, tBrick: { value: tex('white_sandstone_blocks_02_diff') }, tFolk: { value: folkSheet() }, tSign: { value: signAtlas() }, tScreen: { value: screenAtlas() }, stalls });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 fuv, edge; attribute vec3 info; varying vec2 vF, vE; varying vec3 vI; varying vec3 vWp; varying vec3 vWn;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvF = fuv; vE = edge; vI = info; vWp = position; vWn = normal;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + CITY_GLOW + FACADE_PARS)
        .replace('#include <color_fragment>', FACADE_COLOR)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .06, glassy);')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += glow;')
        // a pixel on a grazing edge can come out infinite, and bloom turns that one pixel into a white ball
        .replace('#include <opaque_fragment>', 'if (!(dot(outgoingLight, vec3(1.)) < 1e4)) outgoingLight = vec3(0.);\noutgoingLight = min(outgoingLight, vec3(6.));\n#include <opaque_fragment>')
        .replace('#include <fog_fragment>', `#include <fog_fragment>
          { float md = length(vWp - cameraPosition); gl_FragColor.rgb += vec3(.026, .022, .032) * exp(-max(vWp.y, 0.) / 85.) * (1. - exp(-md * md / 1.6e6)) + GLOW * cityGlow(cameraPosition, (vWp - cameraPosition) / md, md); }`); // light-soaked river haze
    };
    return m;
  }
}

const rot = (p: P2[], c: P2, a: number): P2[] =>
  p.map(([x, z]) => [c[0] + x * Math.cos(a) - z * Math.sin(a), c[1] + x * Math.sin(a) + z * Math.cos(a)]);
const rect = (w: number, d: number): P2[] => [[-w, -d], [w, -d], [w, d], [-w, d]];

function addLandmarks(map: CityMap, f: Facades, scene: THREE.Object3D) {
  const L = map.landmarks;

  // Shanghai Tower: 632 m, rounded triangle twisting ~120 degrees with a V notch.
  const tc: P2 = [406, 268];
  f.extrude(L.tower.p, [], 0, 28, 'glass', 0.31);
  const rings = [];
  const ST = 120;
  for (let i = 0; i <= 96; i++) {
    const t = i / 96, R = 41 * (1 - 0.45 * Math.pow(t, 1.15)), p: P2[] = [], ys: number[] = [];
    for (let k = 0; k < ST; k++) {
      const a = (k / ST) * Math.PI * 2;
      const notch = Math.exp(-(((a - 1.05) / 0.085) ** 2)) * 0.15;
      const r = R * (0.92 + 0.1 * Math.cos(3 * a) - notch);
      ys.push(t * 632 - Math.max(0, (t - 0.93) / 0.07) * 34 * (0.5 - 0.5 * Math.cos(a - 1.05)));
      p.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    rings.push({ y: t * 632, p: rot(p, tc, t * 2.09), ys });
  }
  f.loft(rings, 'tower', 0.63);
  // the notch carries one unbroken line of light as it winds up the tower
  const seam = (a: number, k: number) => Array.from({ length: 95 }, (_, i) => {
    const t = 0.045 + (i / 94) * 0.915, r = 41 * (1 - 0.45 * Math.pow(t, 1.15)) * k, [x, z] = rot([[Math.cos(a) * r, Math.sin(a) * r]], tc, t * 2.09)[0];
    return new THREE.Vector3(x, t * 632, z);
  });
  scene.add(new THREE.Mesh(mergeGeometries([0.93, 1.17].map((a) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(seam(a, 0.825)), 190, 0.42, 5))), tubeMaterial(1.3, 1.6, 2)));

  // World Financial Center: square plan sliced down to a blade, trapezoid aperture near the top.
  const sc: P2 = [575, 158], A = Math.PI / 4 + 0.35, s = 41; // s = half diagonal
  const hex = (w: number): P2[] => [[s, 0], [s - Math.min(w, s), Math.min(w, s)], [-s + Math.min(w, s), Math.min(w, s)], [-s, 0], [-s + Math.min(w, s), -Math.min(w, s)], [s - Math.min(w, s), -Math.min(w, s)]];
  const blade = (t: number) => rot(hex(s * (1 - 0.8 * Math.pow(t, 1.25))), sc, A);
  f.loft(Array.from({ length: 21 }, (_, i) => ({ y: (i / 20) * 418, p: blade((i / 20) * 0.85) })), 'edges', 0.52);
  const thick = (y: number) => s * (1 - 0.8 * Math.pow(y / 492, 1.25));
  const wing = (sgn: number, inner: number, y: number) => { // the same blade carried on past either side of the opening
    const w = thick(y), p: P2[] = [[inner, -w], [s - w, -w], [s, 0], [s - w, w], [inner, w]];
    return rot(sgn > 0 ? p : p.map(([x, z]) => [-x, z] as P2).reverse(), sc, A);
  };
  for (const g of [-1, 1]) f.loft([{ y: 418, p: wing(g, 15, 418) }, { y: 468, p: wing(g, 24, 468) }], 'edges', 0.52);
  f.loft([{ y: 468, p: blade(468 / 492) }, { y: 492, p: blade(1) }], 'edges', 0.52);
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(50, 0.6, thick(468) * 2 - 0.4).rotateY(-A).translate(sc[0], 467.8, sc[1]), new THREE.MeshBasicMaterial({ color: 0x2c343e }))); // soffit

  // light lines up the blade edges and around the aperture
  const lights: THREE.BufferGeometry[] = [];
  const tube = (a: P2, ya: number, b: P2, yb: number, r = 0.45) => {
    const v = new THREE.Vector3(b[0] - a[0], yb - ya, b[1] - a[1]);
    lights.push(new THREE.CylinderGeometry(r, r, v.length(), 5, 1, true).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize())).translate((a[0] + b[0]) / 2, (ya + yb) / 2, (a[1] + b[1]) / 2));
  };
  const spot = (x: number, z: number) => rot([[x, z]], sc, A)[0];
  for (const g of [-1, 1]) {
    tube(spot(g * (s + 0.3), 0), 30, spot(g * (s + 0.3), 0), 492);
    for (const d of [-1, 1]) { const lo = d * (thick(418) + 0.2), hi = d * (thick(468) + 0.2), top = d * (thick(492) + 0.2); tube(spot(g * 15, lo), 418, spot(g * 24, hi), 468); if (g > 0) { tube(spot(-24, hi), 468, spot(24, hi), 468); tube(spot(-15, lo), 418, spot(15, lo), 418); tube(spot(-s + 8, top), 492, spot(s - 8, top), 492, 0.7); } }
  }
  scene.add(new THREE.Mesh(mergeGeometries(lights), tubeMaterial(1.5, 1.9, 2.5)));

  // Jin Mao: pagoda-like setbacks that shorten towards the top.
  const jc: P2 = [418, 83];
  f.extrude(L.jinmao.p, [], 0, 24, 'gold', 0.2);
  const notched = (w: number): P2[] => {
    const n = w * 0.68;
    return [[-n, -w], [n, -w], [n, -n], [w, -n], [w, n], [n, n], [n, w], [-n, w], [-n, n], [-w, n], [-w, -n], [-n, -n]];
  };
  const tiers = [0, 92, 160, 212, 252, 283, 307, 326, 341, 353, 363, 371];
  for (let i = 1; i < tiers.length; i++) {
    const w = 28 - (i - 1) * 1.2 - Math.max(0, i - 6) * 1.7;
    f.loft([{ y: tiers[i - 1], p: rot(notched(w), jc, 0.3) }, { y: tiers[i] - 5, p: rot(notched(w), jc, 0.3) },
      { y: tiers[i], p: rot(notched(w * 1.07), jc, 0.3) }], 'gold', 0.44);
  }
  f.loft([{ y: 371, p: rot(rect(4, 4), jc, 0.3) }, { y: 420, p: rot(rect(0.3, 0.3), jc, 0.3) }], 'gold', 0.1);

  buildPearl(scene);
  const [px, pz] = PEARL, round = (r: number, n = 64) => Array.from({ length: n }, (_, i): P2 => [px + Math.cos((i * 2 * Math.PI) / n) * r, pz + Math.sin((i * 2 * Math.PI) / n) * r]);
  f.extrude(L.pearl.p, [], 0, 7, 'hall', 0.9);
  f.ledge(L.pearl.p, 6.3, 7.5, 2.2, 'plain', 0.9);
  f.loft([{ y: 0, p: round(30.5) }, { y: 7.7, p: round(30.5) }], 'hall', 0.9);
  f.loft([{ y: 7.7, p: round(21) }, { y: 12.5, p: round(21) }], 'hall', 0.9);
  rooftopNames(map, scene);

  // International Convention Center: the two riverside globes.
  const icc = map.buildings.find((b) => b.n === '上海国际会议中心');
  if (icc) {
    const a = icc.p.reduce((m, p) => (p[1] < m[1] ? p : m)), b = icc.p.reduce((m, p) => (p[0] < m[0] ? p : m));
    for (const [p, r] of [[a, 24], [b, 19]] as const) {
      const cx = p[0] + (icc.p.reduce((s, q) => s + q[0], 0) / icc.p.length - p[0]) * 0.06, cz = p[1] + (icc.p.reduce((s, q) => s + q[1], 0) / icc.p.length - p[1]) * 0.06;
      globe(scene, cx, cz, r);
    }
  }

  // Bund rooftops people recognise.
  const at = (name: string) => {
    const b = map.buildings.find((q) => q.n === name);
    if (!b) return null;
    const xs = b.p.map((p) => p[0]), zs = b.p.map((p) => p[1]);
    return { b, c: [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2] as P2, east: Math.max(...xs) };
  };
  const BUND = 0.32; // frontage runs slightly off north
  /** Floodlit roof or column material: `ribs` seams per turn, light falling off with height. */
  const lit = (color: number, glow: number, ribs: number, y0: number, h: number, flatShading = false) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.7, flatShading, side: THREE.DoubleSide });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vR;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = vec3(uv, (modelMatrix * vec4(position, 1.)).y);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vR;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float ru = vR.x * ${ribs.toFixed(1)}, rw = fwidth(ru), rib = mix(smoothstep(.06, .06 + rw, abs(fract(ru) - .5)), .9, smoothstep(.3, .9, rw));
          float cw = fwidth(vR.z), course = mix(smoothstep(.04, .04 + cw, fract(vR.z / 1.1) * 1.1), .96, smoothstep(.3, .9, cw));
          diffuseColor.rgb *= mix(.45, 1., rib) * mix(.75, 1., course);`)
        .replace('#include <emissivemap_fragment>', `float hy = clamp((vR.z - ${y0.toFixed(1)}) / ${h.toFixed(1)}, 0., 1.);
          totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .8, .52) * ${glow.toFixed(2)} * (.35 + .9 * exp(-hy * 2.6));`);
    };
    return m;
  };
  const lathe = (pts: number[][], seg: number, m: THREE.Material, x: number, y: number, z: number, turn = 0) => {
    const o = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), seg), m);
    o.position.set(x, y, z); o.rotation.y = turn; scene.add(o);
    return o;
  };
  const circle = (r: number, c: P2, n = 32) => Array.from({ length: n }, (_, i): P2 => [c[0] + Math.cos((i * 2 * Math.PI) / n) * r, c[1] + Math.sin((i * 2 * Math.PI) / n) * r]);
  /** Giant-order columns on a podium across the middle of the river front. */
  const portico = (ring: P2[], count: number, gap: number, top: number) => {
    if (area(ring) < 0) ring = [...ring].reverse();
    let best = 0, e: { m: P2; o: P2; t: P2 } | null = null;
    ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, o: P2 = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
      if (o[0] > 0.75 && l > best) { best = l; e = { m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], o, t: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }; } });
    if (!e) return;
    const { m, o, t } = e as { m: P2; o: P2; t: P2 }, half = Math.min(best / 2 - 0.5, ((count - 1) * gap) / 2 + 1.4), sc2 = Math.min(1, half / (((count - 1) * gap) / 2 + 1.4));
    const at2 = (u: number, d: number): P2 => [m[0] + t[0] * u + o[0] * d, m[1] + t[1] * u + o[1] * d];
    const slab = (y0: number, y1: number, d: number, style = 'stone') => f.loft([y0, y1].map((y) => ({ y, p: [at2(-half, -0.2), at2(half, -0.2), at2(half, d), at2(-half, d)] })), style, 0.05);
    slab(0, 5.3, 2.1); slab(top, top + 1.5, 2.1); slab(top + 1.5, top + 2, 2.6);
    const shape = columnShape(top - 5.3), mat = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.35, 0.9, 0.52) }), turn = Math.atan2(o[0], o[1]);
    for (let i = 0; i < count; i++) { const p = at2((i - (count - 1) / 2) * gap * sc2, 1.2), q = new THREE.Mesh(shape, mat); q.position.set(p[0], 5.3, p[1]); q.rotation.y = turn; scene.add(q); }
  };
  const custom = at('上海海关');
  if (custom) {
    const c: P2 = [custom.east - 14.5, custom.c[1]];
    landmark(scene, 'tower', c, 0, -BUND);
    const cv = document.createElement('canvas'), q = cv.getContext('2d')!;
    cv.width = cv.height = 512; q.translate(256, 256);
    let shown = -1;
    const draw = () => { // the hands follow the visitor's own clock
    const now = new Date(), min = now.getMinutes();
    if (min === shown) return false;
    shown = min;
    q.fillStyle = '#3a2c18'; q.beginPath(); q.arc(0, 0, 256, 0, 7); q.fill();
    q.fillStyle = '#f4dfae'; q.beginPath(); q.arc(0, 0, 232, 0, 7); q.fill();
    q.fillStyle = '#1a140c'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.font = '700 50px Georgia, serif';
    ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((n, i) => { q.save(); q.rotate((i * Math.PI) / 6); q.fillText(n, 0, -178); q.restore(); });
    for (let i = 0; i < 60; i++) { q.save(); q.rotate((i * Math.PI) / 30); q.fillRect(-2, -228, i % 5 ? 3 : 7, 14); q.restore(); }
    for (const [a, w, l] of [[((now.getHours() % 12) + min / 60) * 30, 17, 118], [min * 6, 11, 186]]) { q.save(); q.rotate((a * Math.PI) / 180); q.beginPath(); q.moveTo(-w, 26); q.lineTo(0, -l); q.lineTo(w, 26); q.fill(); q.restore(); }
    return true;
    };
    draw();
    const dial = new THREE.CanvasTexture(cv); dial.colorSpace = THREE.SRGBColorSpace; dial.anisotropy = 8;
    setInterval(() => { if (draw()) dial.needsUpdate = true; }, 2000);
    const face = new THREE.MeshBasicMaterial({ map: dial, color: new THREE.Color(0.82, 0.78, 0.7) });
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 - BUND, g = new THREE.Mesh(new THREE.CircleGeometry(4.1, 48), face);
      g.position.set(c[0] + Math.sin(a) * 6.75, 58.2, c[1] + Math.cos(a) * 6.75); g.rotation.y = a; scene.add(g);
    }
    portico(custom.b.p, 4, 4.2, 17);
  }
  const bank = at('上海浦东发展银行');
  if (bank) {
    const c: P2 = [bank.east - 22, bank.c[1]], y = bank.b.h;
    landmark(scene, 'dome', c, y, -BUND);
    portico(bank.b.p, 6, 4.4, 20);
  }
  const peace = at('和平饭店');
  if (peace) {
    const c: P2 = [peace.east - 15, peace.c[1]], y = peace.b.h, turn = Math.PI / 4 - BUND, k = Math.SQRT2;
    f.loft([y, y + 7].map((v) => ({ y: v, p: rot(rect(8.6, 8.6), c, BUND) })), 'bund', 0.55);
    f.ledge(rot(rect(8.6, 8.6), c, BUND), y + 6.2, y + 7.6, 0.7, 'stone', 0.55);
    lathe([[8.7 * k, 0], [7.7 * k, 1.6], [1.5 * k, 17.6], [1.5 * k, 18.6], [1.05 * k, 18.8], [0.95 * k, 21], [1.2 * k, 21.2], [0.1, 25]], 4, lit(0x3f8f74, 1.35, 44, y + 7, 22, true), c[0], y + 7.4, c[1], turn);
    lathe([[0.1, 0], [0.04, 7]], 6, new THREE.MeshStandardMaterial({ color: 0x888888 }), c[0], y + 32, c[1]);
    for (let i = 0; i < 4; i++) { // dormers on each slope
      const a = (i * Math.PI) / 2 - BUND, p: P2 = [c[0] + Math.sin(a) * 6.4, c[1] + Math.cos(a) * 6.4];
      f.loft([{ y: y + 8.5, p: rot(rect(1.4, 1.4), p, BUND) }, { y: y + 12.2, p: rot(rect(1.4, 1.4), p, BUND) }, { y: y + 14, p: rot(rect(0.1, 0.1), p, BUND) }], 'stone', 0.55);
    }
  }
}

// ---- flat ground layers, painted in order without depth so they never z-fight
function strip(ways: Way[], extra: number, y = 0) {
  const pos: number[] = [], uv: number[] = [];
  for (const w of ways) {
    const h = w.w / 2 + extra;
    let run = 0;
    for (let i = 1; i < w.p.length; i++) {
      const [a, b] = [w.p[i - 1], w.p[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 0.05) continue;
      const nx = (-(b[1] - a[1]) / l) * h, nz = ((b[0] - a[0]) / l) * h;
      const q = [[a[0] + nx, a[1] + nz, h, run], [b[0] + nx, b[1] + nz, h, run + l], [b[0] - nx, b[1] - nz, -h, run + l], [a[0] - nx, a[1] - nz, -h, run]];
      for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(q[k][0], y, q[k][1]); uv.push(q[k][2], q[k][3]); }
      run += l;
      for (let k = 0; k < 8; k++) { // round joint
        const t0 = (k / 8) * Math.PI * 2, t1 = ((k + 1) / 8) * Math.PI * 2;
        pos.push(b[0], y, b[1], b[0] + Math.sin(t0) * h, y, b[1] + Math.cos(t0) * h, b[0] + Math.sin(t1) * h, y, b[1] + Math.cos(t1) * h);
        uv.push(99, 0, 99, 0, 99, 0);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
const flat = (rings: P2[][]) =>
  new THREE.ShapeGeometry(rings.map((r) => new THREE.Shape(r.map((p) => new THREE.Vector2(p[0], -p[1])))));

const GLSL_VERT = `uniform mat4 textureMatrix; varying vec4 vM; varying vec3 vW; varying vec2 vU;
  void main(){ vU = uv; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vM = textureMatrix * MIRROR;
  gl_Position = projectionMatrix * viewMatrix * w; }`;
const GLSL_NOISE = `
  float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  vec3 fogged(vec3 c, float d){ return mix(fogColor + vec3(.055, .04, .055) * smoothstep(1300., 3600., d), c, exp(-d * d * ${(FOG_DENSITY * FOG_DENSITY).toExponential(4)})); }`;

export interface City { walls: Walls; /** In the water and not on a bridge. */ sunk: (x: number, z: number) => boolean; street: Street; mirror: Mirror; river: (dt: number) => void }

export function buildCity(map: CityMap, scene: THREE.Scene): City {
  claimLilong(map);
  const onWater = waterTest(map.water);
  const f = new Facades(), beacons: number[][] = [[406, 634, 268], [418, 421, 83], [575, 494, 158], [-165.5, 469, -431.5]];
  // Keep whole buildings together, with larger cells for the distant skyline.
  // Both the camera and the mirror can now skip blocks outside their view.
  const blocks = new Map<string, Facades>();
  function block(x: number, z: number, size: number) {
    const key = `${size}/${Math.floor(x / size)}/${Math.floor(z / size)}`;
    let batch = blocks.get(key);
    if (!batch) blocks.set(key, batch = new Facades());
    return batch;
  }
  const AURORA = 520990200, CITI = 446935273; // the two riverside towers with full-height screens
  // Stepped towers are mapped as nested parts. Each part goes straight up in one shared scheme:
  // if they tapered separately, the inner ones would burst through the outer walls.
  const high = map.buildings.filter((b) => b.s === 'glass' && b.m === 0 && b.h >= 88 && !b.o?.length), nested = new Map<number, number>();
  const middle = (r: P2[]): P2 => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
  for (const a of high) for (const b of high) if (a !== b && Math.abs(area(a.p)) < Math.abs(area(b.p)) && pointIn(...middle(a.p), b.p)) {
    const root = nested.get(b.id) ?? b.id;
    nested.set(b.id, root); nested.set(a.id, root);
  }
  Facades.front = shopFronts(map);
  const relief = new Stonework(Facades.front), old = map.buildings.filter((b) => b.m < 4 && b.p[0][0] < -300).map((b) => { const xs = b.p.map((p) => p[0]), zs = b.p.map((p) => p[1]); return { b, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) }; });
  for (const b of map.buildings) {
    if (b.s === 'lilong') continue; // modelled house by house in lilong.ts
    const f = block(b.p[0][0], b.p[0][1], 480);
    const seed = (b.id % 9973) / 9973, size = Math.abs(area(b.p));
    // party walls coincide in the source data; a tiny per-building inset stops them flickering
    const ring = Facades.offset(b.p)(-0.01 - seed * 0.09);
    // Lujiazui's low blocks are malls, banks and club houses, not walk-up flats
    if (b.s === 'mid' && ring[0][0] > -620 && ring[0][0] < 760) b.s = 'glass';
    if (b.s === 'glass' && b.m === 0 && b.h >= 88 && !b.o?.length) {
      const root = nested.get(b.id), own = TOWERS[root ?? b.id] ?? TOWERS[b.id], tint = root ? (root % 9973) / 9973 : seed;
      const kind = root ? 6 : own?.kind ?? Math.floor((seed * 77.7) % 5);
      const look = own?.look ?? (ring[0][0] > -620 ? LOOKS[Math.floor((tint * 997) % 4)] : 'glass');
      // the light colour is read from fract(seed * 13.7)
      beacons.push(f.highrise(ring, b.h, own ? ((b.id % 13) + own.tone) / 13.7 : tint, kind, look));
      if (b.id === AURORA) f.screen(ring, 26, b.h - 12, [-0.9, -0.43], 0);
      if (b.id === CITI) f.screen(ring, 40, b.h - 12, [-0.9, -0.43], 1);
      continue;
    }
    f.extrude(ring, b.o ?? [], b.m, b.h, b.s, seed);
    if (b.m > 0) continue;
    if (b.s === 'bund' && size > 60) {
      f.ledge(b.p, 0, 0.9, 0.22, 'stone', seed);
      relief.dress(b, seed, (x, z) => old.some((q) => q.b !== b && x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1 && pointIn(x, z, q.b.p)));
      f.ledge(b.p, 4.7, 5.25, 0.38, 'stone', seed);
      if (b.h > 20) f.ledge(b.p, b.h - 5.4, b.h - 4.9, 0.45, 'stone', seed);
      f.ledge(b.p, b.h - 1.1, b.h + 0.5, 0.95, 'stone', seed);
    } else if (b.s === 'glass' && size > 60 && ring[0][0] > -620) { if (Math.hypot(ring[0][0] - PEARL[0], ring[0][1] - PEARL[1]) < 620) f.relief(ring, b.h, seed); }
    else if (b.s !== 'glass' && b.h > 7 && size > 60) relief.cooling(b, seed, (x, z) => old.some((q) => q.b !== b && x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1 && pointIn(x, z, q.b.p))), f.ledge(b.p, b.h - 0.5, b.h + 0.55, 0.28, 'plain', seed);
    // stair heads, tanks and plant on flat roofs
    const xs = b.p.map((p) => p[0]), zs = b.p.map((p) => p[1]);
    let placed = 0;
    for (let k = 0; k < 40 && placed < Math.min(b.s === 'glass' ? 16 : 5, size / 160); k++) {
      const q = (n: number) => { const v = Math.sin(b.id * 0.0137 + k * 78.2 + n * 37.7) * 43758.5; return v - Math.floor(v); };
      const w = 1.2 + q(3) * 2.6, d = 1.2 + q(4) * 2.2, x = Math.min(...xs) + q(1) * (Math.max(...xs) - Math.min(...xs)), z = Math.min(...zs) + q(2) * (Math.max(...zs) - Math.min(...zs));
      const box: P2[] = [[x - w, z - d], [x + w, z - d], [x + w, z + d], [x - w, z + d]];
      if (!box.every((p) => pointIn(p[0], p[1], b.p))) continue;
      f.extrude(box, [], b.h, b.h + 1.3 + q(5) * 2.4, 'plain', q(6));
      if (b.s === 'glass' && q(7) > 0.4) { // cooling tower: louvred box with a fan cowl on top
        const top = b.h + 1.3 + q(5) * 2.4, cr = Math.min(w, d) * 0.72, ringAt = (rr: number) => Array.from({ length: 14 }, (_, i): P2 => [x + Math.cos((i * Math.PI) / 7) * rr, z + Math.sin((i * Math.PI) / 7) * rr]);
        f.loft([{ y: top, p: ringAt(cr) }, { y: top + 0.7, p: ringAt(cr * 0.92) }, { y: top + 0.7, p: ringAt(cr * 0.8) }, { y: top + 0.2, p: ringAt(cr * 0.75) }], 'plain', q(6), true);
      }
      placed++;
    }
  }
  // The banks just off the map close the view along the river: North Bund first, then the south. Positions are approximate: x, z, height, half width, half depth, kind, look, tone.
  const FAR_BANKS: [number, number, number, number, number, number, (typeof LOOKS)[number], number][] = [
    [-290, -1335, 320, 27, 27, -1, 'fins', 0.2], // White Magnolia Plaza
    [1045, -1835, 263, 25, 25, 5, 'fins', 0.2], [1130, -1880, 263, 25, 25, 5, 'fins', 0.2], // Raffles City twins
    [-690, -985, 130, 13, 24, 4, 'bands', 0.6], [-625, -1050, 118, 13, 24, 4, 'bands', 0.6], // Hyatt on the Bund
    [-450, -1215, 105, 22, 16, 3, 'piers', 0.6], [-150, -1390, 172, 18, 18, 1, 'edges', 0.2], [-20, -1420, 138, 24, 15, 0, 'piers', 0.6], [95, -1475, 198, 19, 19, 0, 'fins', 0.86],
    [215, -1490, 150, 22, 17, 3, 'bands', 0.2], [330, -1545, 180, 18, 20, 1, 'fins', 0.6], [470, -1555, 135, 26, 16, 4, 'piers', 0.6], [600, -1590, 210, 19, 19, 5, 'edges', 0.2],
    [740, -1610, 160, 20, 18, 0, 'fins', 0.6], [880, -1640, 188, 19, 19, 2, 'bands', 0.86], [-380, -1480, 150, 18, 18, 1, 'fins', 0.6], [10, -1590, 165, 18, 18, 4, 'edges', 0.6],
    // South Bund: the BFC twins, then Dongjiadu further upriver
    [-230, 1010, 180, 21, 21, 1, 'fins', 0.6], [-160, 1085, 180, 21, 21, 1, 'fins', 0.6], [-330, 1060, 110, 24, 16, 3, 'bands', 0.6], [-60, 1190, 135, 18, 20, 0, 'piers', 0.6],
    [20, 1290, 300, 25, 25, 5, 'edges', 0.2], [-70, 1370, 200, 20, 20, 0, 'fins', 0.86], [120, 1440, 170, 19, 19, 2, 'bands', 0.2], [220, 1560, 150, 22, 17, 4, 'piers', 0.6], [-190, 1300, 145, 18, 18, 1, 'edges', 0.6],
    // riverside flats on the Pudong side
    [560, 1090, 125, 24, 14, 3, 'piers', 0.6], [640, 1190, 140, 22, 15, 0, 'edges', 0.6], [720, 1330, 128, 24, 14, 3, 'fins', 0.2], [800, 1480, 150, 20, 16, 1, 'bands', 0.6],
  ];
  FAR_BANKS.forEach(([x, z, h, w, d, kind, look, tone], i) => {
    const seed = (i + tone) / 13.7, turn = 0.42;
    if (kind >= 0) { beacons.push(f.highrise(rot(rect(w, d), [x, z], turn), h, seed, kind, look)); return; }
    // four petals in plan, closing towards the tips
    const N = 40, ring = (k: number) => Array.from({ length: N }, (_, j): P2 => { const a = (j / N) * Math.PI * 2, r = w * k * (1 + 0.09 * Math.cos(4 * a)); return [x + Math.cos(a + turn) * r, z + Math.sin(a + turn) * r]; });
    const tips = (lo: number, hi: number) => Array.from({ length: N }, (_, j) => lo + (hi - lo) * Math.abs(Math.cos((j / N) * Math.PI * 4)) ** 0.8);
    const waist = h - 62, brim = tips(waist + 4, waist + 26);
    f.loft([{ y: 0, p: ring(0.94) }, { y: h * 0.35, p: ring(1.03) }, { y: h * 0.62, p: ring(1) }, { y: waist + 26, p: ring(0.9), ys: brim }], look, seed, false);
    f.loft([{ y: waist, p: ring(0.8) }, { y: h - 26, p: ring(0.74) }, { y: h, p: ring(0.6), ys: tips(h - 26, h) }], 'crown', 4.2 / 13.7); // a cool white seed that lights the petals fully
    beacons.push([x, h + 1, z]);
  });
  // Skyline beyond the mapped area, so the city does not stop at the edge.
  const { minX: X0, maxX: X1, minZ: Z0, maxZ: Z1 } = map.bounds;
  for (let k = 0; k < 5200; k++) {
    const q = (n: number) => { const v = Math.sin(k * 12.9898 + n * 78.233) * 43758.5453; return v - Math.floor(v); };
    const x = -3900 + q(1) * 7800, z = -3400 + q(2) * 6800, w = 9 + q(3) * 14, d = 9 + q(4) * 14;
    if (x > X0 - 45 && x < X1 + 45 && z > Z0 - 45 && z < Z1 + 45) continue;
    if (FAR_BANKS.some((t) => Math.hypot(t[0] - x, t[1] - z) < 75)) continue;
    if ([[0, 0], [70, 0], [-70, 0], [0, 70], [0, -70]].some(([a, b]) => onWater(x + a, z + b))) continue;
    const h = 14 + q(5) * 34 + (q(6) > 0.82 ? 40 + q(7) * 130 : 0);
    const f = block(x, z, 1400);
    if (h > 88) f.highrise(rot(rect(w, d), [x, z], q(8)), h, q(9)); else f.extrude(rot(rect(w, d), [x, z], q(8)), [], 0, h, h > 60 ? 'glass' : 'mid', q(9));
  }
  { // the aquarium's glass pyramid rises out of its podium
    const b = map.buildings.find((q) => q.id === 404676268);
    if (b) { const c: P2 = [27, -515], at = (k: number) => b.p.map((p): P2 => [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k]); f.loft([{ y: b.h, p: at(0.8) }, { y: 31, p: at(0.12) }], 'glass', 0.905); f.loft([{ y: 31, p: at(0.12) }, { y: 33.5, p: at(0.09) }], 'crown', 0.02); }
  }
  addLandmarks(map, f, scene);
  const facadeMaterial = Facades.material();
  scene.add(f.mesh(facadeMaterial));
  for (const batch of blocks.values()) scene.add(batch.mesh(facadeMaterial));
  relief.build(scene);
  { // Beams from the rooftops during the light show: camera-facing ribbons that fan out over the river
    const at: number[][] = map.buildings.filter((b) => TOWERS[b.id] && b.h > 90).map((b) => [b.p.reduce((s, p) => s + p[0], 0) / b.p.length, b.h, b.p.reduce((s, p) => s + p[1], 0) / b.p.length]);
    at.push([411.9, 628, 272.9], [572.5, 490, 158.1], [419.3, 380, 82]);
    at.sort((a, b) => a[2] - b[2]);
    const base: number[] = [], uvk: number[] = [];
    at.forEach((p, i) => { for (const [u, v] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) { base.push(...p); uvk.push(u, v, i); } });
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(base, 3)).setAttribute('uvk', new THREE.Float32BufferAttribute(uvk, 3));
    const beams = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { time, show },
      vertexShader: `uniform float time; attribute vec3 uvk; varying vec2 u; varying float k; void main(){ u = uvk.xy; k = uvk.z;
        float a = sin(time * .42 + k * .55) * .75; vec3 d = normalize(vec3(-.45 + .3 * sin(time * .31 + k * .2), 1., a));
        vec3 side = normalize(cross(d, position - cameraPosition)); gl_Position = projectionMatrix * viewMatrix * vec4(position + d * u.y * 760. + side * u.x * mix(1.5, 26., u.y), 1.); }`,
      fragmentShader: `uniform float show; varying vec2 u; varying float k; void main(){ float e = max(exp(-u.x * u.x * 5.) - .0067, 0.), f = pow(clamp(1. - u.y, 0., 1.), 1.7) * (.35 + .65 * exp(-u.y * 9.));
        gl_FragColor = vec4(mix(vec3(.6, .8, 1.), vec3(1., .8, .5), step(.66, fract(k * .37))) * e * f * .62 * show, 1.); }` }));
    beams.frustumCulled = false;
    scene.add(beams);
    beams.name = 'beams'; beams.layers.set(GROUND_LAYER); // thin lines only scribble on the water, so keep them out of the mirror
  }
  // Aviation beacons
  const bg = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(beacons.flat(), 3));
  scene.add(new THREE.Points(bg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { time },
    vertexShader: 'uniform float time; varying float k; void main(){ k = .15 + .85 * pow(.5 + .5 * sin(time * 2.4 + position.x), 4.); vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = clamp(5200. / -p.z, 4., 26.); }',
    fragmentShader: 'varying float k; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(3., .12, .08) * k * pow(max(0., 1. - d), 2.), 1.); }' })));

  // River mirror; its texture is reused for wet asphalt.
  const mirror = new Mirror(flat(map.water), Math.min(1440, innerWidth), Math.min(900, innerHeight), new THREE.ShaderMaterial({
      name: 'river', depthTest: false, depthWrite: false,
      uniforms: { tDiffuse: { value: null }, textureMatrix: { value: null }, time, fogColor: { value: FOG } },
      vertexShader: GLSL_VERT.replace('MIRROR', 'vec4(position, 1.)'),
      fragmentShader: `uniform sampler2D tDiffuse; uniform float time; uniform vec3 fogColor; varying vec4 vM; varying vec3 vW; ${GLSL_NOISE}
        void main(){
          vec2 p = vW.xz; float d = distance(cameraPosition, vW);
          float swell = noise(p * .07 + time * .12) - .5, chop = noise(p * 1.7 + vec2(-time, time * .8)), near = exp(-d / 90.);
          // From up high a pixel covers many ripples: fade each octave before it turns into static.
          float px = max(length(dFdx(p)), length(dFdy(p))) * smoothstep(6., 50., cameraPosition.y);
          vec2 keep = 1. - smoothstep(vec2(.25), vec2(1.1), px * vec2(.33, 1.)); chop = mix(.5, chop, keep.y);
          vec2 n = (vec2(noise(p * .35 + time * .5), noise(p * .3 - time * .4)) - .5) * keep.x + (vec2(noise(p * 1.1 - time * .7), noise(p * .9 + time * .6)) - .5) * keep.y;
          swell *= 1. - smoothstep(.25, 1.1, px * .07);
          n += vec2(swell, swell * .8) + (chop - .5) * near;
          // Each wave tilts towards a different height of the skyline, which draws lights out into long
          // columns. Weighting by brightness keeps them brilliant instead of averaging them to grey.
          vec2 uv = vM.xy / vM.w; vec3 r = vec3(0.); float sum = 0., wide = 1.1 + 1.7 * near, graze = pow(1. - clamp((cameraPosition.y - vW.y) / d, 0., 1.), 4.);
          for (int i = 0; i < 8; i++) {
            float o = (float(i) - 3.5) / 3.5; vec3 c = min(textureLod(tDiffuse, uv + n * vec2(.009, .03) * mix(.45, 1., graze) + vec2(n.x * o * .004, o * abs(o) * .085 * graze), wide).rgb, vec3(2.2));
            float k = exp(-o * o * 1.6) * (.22 + dot(c, vec3(.3, .5, .2))); r += c * k; sum += k;
          }
          r /= sum;
          float facet = mix(1., .62 + .75 * smoothstep(.3, .72, noise(p * vec2(.55, .4) + vec2(time * .35, -time * .5)) * .6 + chop * .4), exp(-d / 420.));
          float fr = .3 + .66 * graze;
          gl_FragColor = vec4(fogged(vec3(.006, .012, .026) + r * fr * facet, d * .6), 1.);
        }`,
  }));
  mirror.rotation.x = -Math.PI / 2;
  // The mirror's own camera sees only the main layer: ground layers sample this very texture.
  // Wet ground blurs what it reflects: people and vehicles further off, and the finer furniture, can be left out.
  let hidden: THREE.Object3D[] = [];
  mirror.hide = (eye, on) => {
    if (on) hidden = extras.filter((o) => o.visible && Math.hypot(o.position.x - eye.x, o.position.z - eye.z) > (o.userData.mirror as number));
    for (const o of hidden) o.visible = !on;
  };
  const mu = mirror.material.uniforms;

  const layer = (g: THREE.BufferGeometry, order: number, body: string, additive = false) => {
    const m = new THREE.ShaderMaterial({
      uniforms: { ...LIGHT_UNIFORMS, rain, tDiffuse: mu.tDiffuse, textureMatrix: { value: new THREE.Matrix4() }, time, fogColor: { value: FOG },
        tAsphalt: { value: tex('asphalt_02_diff') }, tAsphaltN: { value: tex('asphalt_02_nor_gl', false) }, tPave: { value: tex('granite_tile_03_diff') }, tPaveN: { value: tex('granite_tile_03_nor_gl', false) }, tGrass: { value: tex('leafy_grass_diff') } },
      vertexShader: GLSL_VERT.replace('MIRROR', 'inverse(mat4(1.,0.,0.,0., 0.,0.,-1.,0., 0.,1.,0.,0., 0.,0.,0.,1.)) * w'),
      fragmentShader: `uniform sampler2D tDiffuse, tAsphalt, tAsphaltN, tPave, tPaveN, tGrass; uniform float time, rain; uniform vec3 fogColor; varying vec4 vM; varying vec3 vW; varying vec2 vU; ${GLSL_NOISE} ${LIGHT_PARS}
        vec3 lit(vec3 albedo) { vec3 e = lampAt(vec3(vW.x, 0., vW.z), vec3(0., 1., 0.), .1) * 6.5; e /= 1. + .28 * max(e.r, max(e.g, e.b)); vec3 q = albedo * (vec3(.46, .52, .7) + e); float m = max(q.r, max(q.g, q.b)); return q * (m > .3 ? (.3 + .32 * (1. - exp(-(m - .3) / .32))) / m : 1.); } // white paint rolls off instead of burning out
        // road paint: rubbed off where the stones of the asphalt stand proud, more so in patches
        float worn() { float g = dot(texture2D(tAsphalt, vW.xz / 1.9).rgb, vec3(.33)), m = dot(textureLod(tAsphalt, vW.xz / 1.9, 7.).rgb, vec3(.33)); return smoothstep(-.75, .25, (m - g) / m + noise(vW.xz * .9) * .8 - .55 + noise(vW.xz * 3.1) * .3); }
        // Mirror image, roughened by the surface normal; standing water where the noise is high.
        // rings where drops land: one drop at a time in each cell of two overlapping grids
        vec2 rings(vec2 p){ vec2 s = vec2(0.);
          for (int i = 0; i < 2; i++) { vec2 g = p * (i == 0 ? 2.1 : 3.3) + float(i) * 17.3, id = floor(g), f = fract(g) - .5; float h = hash(id), t = time * (1.1 + .5 * h) + h * 9.; h = hash(id + floor(t)); t = fract(t);
            f -= (vec2(h, fract(h * 57.)) - .5) * .45; float r = length(f), w = r - t * .42; s += f / max(r, .02) * sin(w * 62.) * exp(-w * w * 240.) * (1. - t) * step(h, .8); }
          return s; }
        vec3 wet(float k, vec2 nrm){
          float pud = smoothstep(.52 - .16 * rain, .7 - .14 * rain, noise(vW.xz * .17) * .75 + noise(vW.xz * .7) * .25), d = distance(cameraPosition, vW);
          float fr = .12 + .88 * pow(1. - clamp((cameraPosition.y - vW.y) / d, 0., 1.), 4.);
          vec2 o = nrm * mix(.05, .004, pud); float near = rain * smoothstep(26., 6., d); if (near > .01) { vec2 q = rings(vW.xz) * near; o += q * mix(.012, .05, pud); k *= max(.2, 1. + dot(q, vec2(1.5, 1.1)) * mix(.6, 1.6, pud)); } vec3 r = vec3(0.); float sp = mix(.02, .003, pud);
          // Each tap reads a copy of the reflection as coarse as the gap to the next one: smooth streaks, with neither ghosts nor grain.
          float sum = 0., lod = log2(max(1., sp * .9 * float(textureSize(tDiffuse, 0).y)));
          for (int i = 0; i < 8; i++) { float q = (float(i) + .5) / 4. - 1., a = 1. - .8 * q * q; sum += a; r += a * textureLod(tDiffuse, vM.xy / vM.w + o + vec2((float(i & 1) - .5) * .004 * (1. - pud), q * 3.6 * sp), lod).rgb; }
          return r / sum * k * fr * mix(.45, 1.25, pud); }
        void main(){ vec3 c; ${body} gl_FragColor = vec4(fogged(c, distance(cameraPosition, vW)), 1.); }`,
      side: THREE.DoubleSide, depthTest: false, depthWrite: false,
    });
    m.uniforms.textureMatrix = mu.textureMatrix;
    if (additive) m.blending = THREE.AdditiveBlending;
    const o = new THREE.Mesh(g, m);
    o.renderOrder = order;
    o.frustumCulled = false;
    o.layers.set(GROUND_LAYER);
    scene.add(o);
    return o;
  };
  layer(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), -20,
    `c = texture2D(tPave, vW.xz / 2.4).rgb * vec3(.5, .52, .56) * (.8 + .25 * noise(vW.xz * .25));
    if (vW.x < -905. && vW.x > -1072. && vW.z < 137. && vW.z > -521.) { // the Bund promenade: pale slabs laid along the river, dark bands across and along
      vec2 bank[13] = vec2[13](${bundEdge(map).slice(0, 13).map((p) => `vec2(${p[0].toFixed(1)}, ${p[1].toFixed(1)})`).join(', ')}); float d = 1e4, run = 0., s = 0.;
      for (int i = 1; i < 13; i++) { vec2 e = bank[i] - bank[i - 1], q = vW.xz - bank[i - 1]; float l = length(e), t = clamp(dot(q, e) / (l * l), 0., 1.), r = length(q - e * t); if (r < d) { d = r; s = run + t * l; } run += l; }
      if (d < 52.) { vec2 w = vec2(fwidth(d), fwidth(vW.x) + fwidth(vW.z)) + 1e-3, cell = vec2(d / .9, s / 1.35 + .5 * mod(floor(d / .9), 2.)), f = abs(fract(cell) - .5); float show = smoothstep(.5, .06, w.y);
        float joint = max(smoothstep(.5 - .012 - w.x, .5, f.x), smoothstep(.5 - .008 - w.y * .7, .5, f.y)) * show, band = max(1. - smoothstep(.45, .45 + w.y, abs(fract(s / 13.5 + .5) - .5) * 13.5), max(1. - smoothstep(.45, .45 + w.x, abs(d - 3.6)), 1. - smoothstep(.45, .45 + w.x, abs(d - 27.))));
        vec3 slab = c * vec3(1.32, 1.22, 1.1) * mix(1., .86 + .28 * hash(floor(cell)), show); slab = mix(slab, c * vec3(.86, .78, .74), band); c = slab * (1. - .45 * joint); } }
    c = lit(c); c += wet(.5, texture2D(tPaveN, vW.xz / 2.4).xy - .5);
    vec2 beyond = max(abs(vW.xz) - vec2(1440., 900.), 0.); float out1 = smoothstep(0., 60., max(beyond.x, beyond.y));
    if (out1 > 0.) { // streets of the city past the mapped area: lamplit carriageways, lamps and tail lights
      vec2 g = mat2(.966, .259, -.259, .966) * vW.xz, fw = max(fwidth(g), vec2(.01)); vec3 s = vec3(0.);
      for (int i = 0; i < 2; i++) {
        vec2 q = i == 0 ? g : g.yx, w = i == 0 ? fw : fw.yx; float P = i == 0 ? 118. : 164., id = floor(q.x / P), x = (fract(q.x / P) - .5) * P, main = step(.68, hash(vec2(id, float(i) + 3.)));
        float hw = mix(5., 11., main), cov = 1. - smoothstep(hw - w.x, hw + w.x, abs(x));
        s += vec3(1., .6, .28) * cov * mix(.05, .13, main) * hw / (hw + w.x);
        float r = max(1.1, max(w.x, w.y) * .8), ly = (fract(q.y / 32.) - .5) * 32., lamp = exp(-(pow(abs(x) - hw, 2.) + ly * ly) / (r * r));
        s += vec3(1.5, .95, .5) * lamp * min(1., 3. / r);
        float lane = exp(-pow((abs(x) - hw * .45) / max(1., w.x), 2.)), car = step(.72, hash(vec2(floor((q.y + sign(x) * time * 9.) / 14.), id + float(i) * 57.)));
        s += (x > 0. ? vec3(1.1, .1, .05) : vec3(1., .92, .75)) * lane * car * main * .4 * min(1., 2. / max(1., w.x)); }
      c = mix(c, c * .55 + s, out1); }`);
  layer(flat(map.green).rotateX(-Math.PI / 2), -19, 'float gl = dot(texture2D(tGrass, vW.xz / 2.7).rgb, vec3(.3, .6, .1)); c = gl * vec3(.13, .2, .085) * (.45 + .75 * noise(vW.xz * .3)) * (.7 + .5 * noise(vW.xz * .035)); c = lit(c);');
  // the tower's forecourt: rings of pale and dark granite with light set into the joints
  layer(new THREE.CircleGeometry(68, 96).rotateX(-Math.PI / 2).translate(PEARL[0], 0, PEARL[1]), -18.5, `vec2 q = vW.xz - vec2(${PEARL[0].toFixed(1)}, ${PEARL[1].toFixed(1)}); float r = length(q), a = atan(q.y, q.x) / 6.2832, fr = fwidth(r);
    float band = mod(floor(r / 4.), 2.), wedge = mod(floor(a * 36. + .5 * band), 2.); vec3 st = texture2D(tPave, vW.xz / 1.8).rgb;
    c = st * mix(vec3(.95, .9, .86), vec3(.38, .36, .38), mix(band, wedge, .35)) * (.7 + .4 * noise(vW.xz * .4));
    float jr = abs(fract(r / 4. + .5) - .5) * 4.; c = lit(c * mix(.55, 1., smoothstep(.02, .04 + fr, jr)));
    float led = (1. - smoothstep(.05, .09 + fr, abs(mod(r + 4., 16.) - 8.))) * step(.25, fract(a * 72.));
    c += led * mix(vec3(1., .25, .6), vec3(.45, .3, 1.), .5 + .5 * sin(time * .8 - r * .1)) * 1.1; c += wet(.55, texture2D(tPaveN, vW.xz / 1.8).xy - .5);`);
  layer(strip(map.walks, 0), -18, 'c = texture2D(tPave, vW.zx / 1.6).rgb * vec3(.72, .7, .7) * (.7 + .4 * noise(vW.xz * .5)); c = lit(c); c += wet(.45, texture2D(tPaveN, vW.zx / 1.6).xy - .5);');
  // Nanjing Road: pale granite from wall to wall, and the red-gold band down the middle
  { const own = map.walks.filter((w) => w.n === NANJING);
    layer(strip(own.map((w) => ({ ...w, w: 17 })), 0), -17.95, `if (vU.x > 90.) { c = vec3(0.); } vec2 q = vW.xz / 1.4; c = texture2D(tPave, vW.xz / 1.9).rgb * vec3(.5, .475, .45) * (.95 + .1 * hash(floor(vW.xz / 1.9))) * (.86 + .2 * noise(vW.xz * .4)) * mix(1., .7, rain); c = lit(c); c += wet(mix(.5, 1.15, rain), texture2D(tPaveN, vW.xz / 1.9).xy - .5);`);
    layer(strip(own.map((w) => ({ ...w, w: 4.6 })), 0), -17.9, `if (vU.x > 90.) discard; float a = abs(vU.x), e = smoothstep(.05, .02, abs(a - 2.1)), j = smoothstep(.02, .008, abs(fract(vU.y / 2.4 + .5) - .5) * 2.4);
      c = texture2D(tPave, vW.xz / 2.6).rgb * mix(vec3(.5, .3, .24), vec3(.44, .255, .205), step(.5, fract(vU.y / 4.8))) * mix(1., .7, rain) * (1. - .5 * j); c = mix(c, vec3(.85, .6, .22), e * .8); c = lit(c); c += wet(mix(.6, 1.25, rain), texture2D(tPaveN, vW.xz / 2.6).xy - .5);`); }
  mirror.renderOrder = -17;
  mirror.frustumCulled = false;
  mirror.layers.set(GROUND_LAYER);
  scene.add(mirror);
  layer(strip(map.roads, 0.5), -16, 'float jw = fwidth(vU.y); c = texture2D(tPave, vW.xz / 1.1).rgb * vec3(.52, .53, .55) * (.85 + .3 * hash(vec2(floor(vU.y / 1.2), 7.))); c *= 1. - .6 * smoothstep(.015 + jw, .005, abs(fract(vU.y / 1.2) - .5) * 1.2) * smoothstep(.3, .05, jw); c = lit(c);'); // kerb
  layer(strip(map.roads, 0), -15, `vec3 as = texture2D(tAsphalt, vW.xz / 4.5).rgb; float al = dot(as, vec3(.33)), am = dot(textureLod(tAsphalt, vW.xz / 4.5, 6.).rgb, vec3(.33)); as *= mix(1., max(al, am * mix(.62, .8, noise(vW.xz * .05))) / max(al, .01), .9); // cracks sealed, only faint seams left
    c = as * (.24 + .16 * noise(vW.xz * .12)); c *= 1. - .5 * smoothstep(.55, .8, noise(vW.xz * .17)); c = lit(c); c += wet(1.15, texture2D(tAsphaltN, vW.xz / 4.5).xy - .5);`);
  // the lanes of He'an Li: worn stone setts falling to a gutter in the middle
  layer(strip(lilongLanes(), 0.6), -14.9, `vec2 q = vW.xz * vec2(4.6, 6.8); q.x += .5 * mod(floor(q.y), 2.); vec2 id = floor(q), e = min(fract(q), 1. - fract(q)) / vec2(4.6, 6.8), fw = fwidth(vW.xz) + 1e-4; float r = hash(id + 7.), fade = smoothstep(.09, .02, max(fw.x, fw.y)), gap = max(clamp(.5 - (e.x - .008) / fw.x, 0., 1.), clamp(.5 - (e.y - .008) / fw.y, 0., 1.)) * fade;
    c = texture2D(tPave, vW.xz / 1.7).rgb * vec3(.5, .49, .47) * (.62 + .6 * r * fade) * (1. - .7 * gap) * (.7 + .5 * noise(vW.xz * .6)); if (vU.x < 90.) c *= mix(.5, 1., smoothstep(.04, .16, abs(vU.x))); c = lit(c); c += wet(1.1, (vec2(r, hash(id)) - .5) * .5);`);
  const lanes = map.roads.filter((r) => r.w >= 7 && !r.k.endsWith('link'));
  layer(strip(lanes, 0), -14, `if (vU.x > 90.) discard; float a = abs(vU.x);
    float dash = step(abs(mod(a, 3.3)), .14) * step(.5, a) * step(fract(vU.y / 9.), .42);
    float mid = step(a, .1); if (dash + mid < .5) discard; float wear = worn(); c = mix(vec3(.3), vec3(.34, .24, .05), mid) * mix(.35, 1., wear) * .85; c = lit(c);`);

  // ---- collision
  const walls = new Walls();
  const drive = map.roads.filter((r) => r.k !== 'service');
  const near = (ways: Way[], pad: (w: Way) => number) => {
    const segments = roadGrid(ways, pad);
    return (x: number, z: number) => segments.at(x, z).some(({ a, b, r }) => segDist(x, z, a, b) < r);
  };
  const onRoad = near(drive, () => 2.5);
  for (const b of map.buildings) if (b.m < 3) walls.addRing(b.p, onRoad);
  for (const l of Object.values(map.landmarks)) walls.addRing(l.p, onRoad);
  for (const [x, z] of FEET) walls.addRing(Array.from({ length: 10 }, (_, i): P2 => [x + Math.cos((i * Math.PI) / 5) * 6.4, z + Math.sin((i * Math.PI) / 5) * 6.4]), onRoad);
  const bridges = map.roads.filter((r) => r.b);
  const crossing = near(map.roads, (w) => (w.n === WAIBAIDU ? WALK : w.w / 2 + 1));
  const quay = map.water.flatMap((r) => walls.addRing(r, crossing, true)), parapet: [P2, P2][] = [];
  for (const w of bridges) if (w.n === WAIBAIDU) buildWaibaidu(w, scene, walls); else for (const side of [-1, 1]) for (let i = 1; i < w.p.length; i++) {
    const [a, b] = [w.p[i - 1], w.p[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, o = (side * (w.w / 2 + 1)) / l;
    const p: P2 = [a[0] - (b[1] - a[1]) * o, a[1] + (b[0] - a[0]) * o], q: P2 = [b[0] - (b[1] - a[1]) * o, b[1] + (b[0] - a[0]) * o];
    walls.add(p, q, true);
    parapet.push([p, q]);
  }
  // where the balustrade stops for a bridge, close the bank right up to the bridge railing
  const deck = (x: number, z: number, slack = 0) => bridges.some((w) => w.p.some((b, i) => {
    if (!i) return false;
    const a = w.p[i - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, s = (x - a[0]) * ux + (z - a[1]) * uz, t = (z - a[1]) * ux - (x - a[0]) * uz;
    return Math.abs(t) < (w.n === WAIBAIDU ? WALK : w.w / 2 + 1) + slack && s > (i === 1 ? -9 : -1) && s < l + (i === w.p.length - 1 ? 9 : 1);
  }));
  for (const r of map.water) r.forEach((a, i) => {
    const b = r[(i + 1) % r.length], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5), at = (k: number): P2 => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
    for (let k = 0; k < n; k++) { const p = at(k), q = at(k + 1), m: P2 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; if (crossing(...m) && !deck(...m)) walls.add(p, q, true); }
  });
  /** In the water, and not on a bridge over it. */
  const sunk = (x: number, z: number) => onWater(x, z) && !deck(x, z, 0.1);
  const { minX, maxX, minZ, maxZ } = map.bounds;
  walls.addRing([[minX, minZ], [maxX, minZ], [maxX, maxZ], [minX, maxZ]], () => false);

  // ---- quay parapets and street furniture
  const dummy = new THREE.Object3D();
  const instanced = (g: THREE.BufferGeometry, m: THREE.Material, n: number, set: (i: number) => void) => {
    // one batch per 180 m block, so whatever is off screen is skipped
    const blocks = new Map<string, THREE.Matrix4[]>();
    for (let i = 0; i < n; i++) {
      dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); set(i); dummy.updateMatrix();
      const k = `${Math.floor(dummy.position.x / 480)},${Math.floor(dummy.position.z / 480)}`;
      blocks.set(k, [...(blocks.get(k) ?? []), dummy.matrix.clone()]);
    }
    return [...blocks.values()].map((list) => {
      const o = new THREE.InstancedMesh(g, m, list.length);
      list.forEach((q, i) => o.setMatrixAt(i, q));
      o.computeBoundingSphere();
      scene.add(o);
      return o;
    });
  };
  const stone = new THREE.MeshStandardMaterial({ color: 0x8a8378, emissive: 0x6a4a20, emissiveIntensity: 0.35 });
  instanced(new THREE.BoxGeometry(0.35, 1.1, 1), stone, parapet.length, (i) => {
    const [a, b] = parapet[i];
    dummy.position.set((a[0] + b[0]) / 2, 0.55, (a[1] + b[1]) / 2);
    dummy.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1]);
    dummy.scale.z = Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.1;
  });

  // riverside balustrade: granite kerb, piers with caps, steel rails between them
  const along = (y: number, h: number, w: number) => (i: number) => {
    const [a, b] = quay[i];
    dummy.position.set((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2); dummy.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1]); dummy.scale.set(w, h, Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.06);
  };
  const unit = new THREE.BoxGeometry(1, 1, 1), steel = new THREE.MeshStandardMaterial({ color: 0xb4bac2, roughness: 0.3, metalness: 0.7, emissive: 0x30281e });
  const granite = new THREE.MeshStandardMaterial({ map: tex('grey_plaster_02_diff'), color: 0xc8c2b8, roughness: 0.75, emissive: 0x2a2018 });
  instanced(unit, granite, quay.length, along(0.17, 0.34, 0.42));
  const rails = mergeGeometries([[1.08, 0.075], [0.86, 0.035], [0.68, 0.035], [0.5, 0.035]].map(([y, t]) => new THREE.BoxGeometry(t, t, 1).translate(0, y, 0)));
  instanced(rails, steel, quay.length, along(0, 1, 1));
  const pier = mergeGeometries([new THREE.BoxGeometry(0.34, 1.1, 0.34).translate(0, 0.55, 0), new THREE.BoxGeometry(0.44, 0.1, 0.44).translate(0, 1.14, 0), new THREE.ConeGeometry(0.27, 0.14, 4, 1).rotateY(Math.PI / 4).translate(0, 1.26, 0)]);
  instanced(pier, granite, quay.length, (i) => { const [a, b] = quay[i]; dummy.position.set(a[0], 0, a[1]); dummy.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1]); });

  { // a line of light under the coping, all along the water. It never gets thinner than about a pixel, so it still reads from the far bank
    const pos: number[] = [], side: number[] = [];
    for (const [a, b] of quay) {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l;
      const o = onWater(mx + nx, mz + nz) ? 0.24 : -0.24;
      for (const [p, s] of [[a, -1], [b, -1], [b, 1], [a, -1], [b, 1], [a, 1]] as const) { pos.push(p[0] + nx * o, 0.3, p[1] + nz * o); side.push(s); }
    }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('side', new THREE.Float32BufferAttribute(side, 1));
    const line = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide,
      vertexShader: 'attribute float side; varying float k; void main(){ float h = max(.035, distance(cameraPosition, position) * .0008); k = mix(1., .5, smoothstep(.05, .6, h)); gl_Position = projectionMatrix * viewMatrix * vec4(position + vec3(0., side * h + max(h - .1, 0.), 0.), 1.); }',
      fragmentShader: 'varying float k; void main(){ gl_FragColor = vec4(vec3(2.6, 1.65, .8) * k, 1.); }' }));
    line.frustumCulled = false;
    scene.add(line);
  }

  const street = buildStreet(map, scene, walls, pointIn);
  layer(street.zebra, -13.6, 'if (fract(vU.x / .9 + .25) < .5) discard; c = vec3(.4) * mix(.4, 1., worn()); c = lit(c * .85); c += wet(.4, vec2(0.));');
  layer(street.stops, -13.6, 'c = vec3(.36) * mix(.45, 1., worn()); c = lit(c * .85);');

  // ---- sky
  const sky = new THREE.Mesh(new THREE.SphereGeometry(4500, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { fogColor: { value: FOG }, twilight },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d; uniform vec3 fogColor; uniform float twilight; ${GLSL_NOISE} ${CITY_GLOW} void main(){ float h = max(normalize(d).y, 0.);
      vec3 n = normalize(d); vec2 p = n.xz / (h + .18) * 1.6; float c = 0., a = .5;
      for (int i = 0; i < 5; i++) { c += a * noise(p); p = p * 2.1 + 7.; a *= .5; }
      vec3 base = mix(fogColor * 1.25 + vec3(.05, .026, .02) * exp(-h * 8.), vec3(.004, .009, .025), smoothstep(0., .6, h));
      float east = .5 + .5 * n.x; // Lujiazui lights the sky from below
      base += mix(vec3(.02, .022, .038), vec3(.042, .032, .056), east) * exp(-h * 3.2);
      float lj = cityGlow(cameraPosition, n, 4000.), cloud = smoothstep(.42, .75, c);
      float light = abs(twilight), sun = pow(max(0., twilight < 0. ? -n.x : n.x), 5.);
      vec3 horizon = mix(vec3(.36,.21,.19), vec3(1.3,.38,.10), sun);
      vec3 dusk = mix(horizon, vec3(.032,.083,.23), smoothstep(0.,.55,h));
      base += light * (dusk + cloud * mix(vec3(.14,.07,.1),vec3(.65,.26,.12),sun));
      gl_FragColor = vec4(base + GLOW * lj + cloud * (vec3(.04, .033, .045) * (.35 + exp(-h * 2.5)) + vec3(.16, .075, .085) * lj), 1.); }`,
  }));
  sky.renderOrder = -30;
  sky.frustumCulled = false;
  scene.add(sky);
  { const kerbs = buildKerbs(map.roads, street, (x, z) => !onWater(x, z), new THREE.Color(FOG), FOG_DENSITY); kerbs.traverse((o) => o.layers.set(GROUND_LAYER)); scene.add(kerbs); }
  buildNanjing(map, scene, walls, street);
  buildLilong(scene, walls, street.lamps);
  fuse(scene);
  return { walls, sunk, street, mirror, river: buildRiver(scene) };
}

const SHOPS = ['沪上生煎馆', '老弄堂面馆', '阿婆葱油饼', '兰州牛肉面', '城隍糕团店', '江南小笼', '福兴烟杂店', '好邻便利店', '康泰大药房', '旺角茶餐厅', '蓝湾咖啡', '梧桐书店', '春风理发店', '永兴五金', '鸿运水果', '丽人美甲', '申城旗袍', '大光明眼镜', '海上花烘焙', '阿强修车行', '四季鲜花', '川味火锅', '渔家海鲜', '时光照相馆', '宏达房产', '金凤珠宝', '快捷干洗', '本帮菜馆', '夜归人烧烤', '茶语奶茶', '东方棋牌室', '外滩小酒馆',
  // upscale tenants for the Lujiazui podiums
  '浦江会客厅', '云顶咖啡', '东岸银行', '星河影城', '臻品超市', '悦己美妆', '观江餐厅', '申光书局', '远望数码', '金桥证券', '白玉兰酒店', '青禾轻食', '沐光花艺', '环宇钟表', '江畔健身', '新颜珠宝'];
/** 2 x 24 shop signs: RGB is the lettering colour, dark areas take the board colour. */
function signAtlas() {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = 2048; c.height = 3840;
  const fonts = ['"PingFang SC", "Microsoft YaHei", sans-serif', '"Songti SC", SimSun, serif', '"Kaiti SC", KaiTi, serif', '"Heiti SC", "Microsoft YaHei", sans-serif'];
  SHOPS.forEach((name, i) => {
    const x = (i % 2) * 1024, y = Math.floor(i / 2) * 160;
    g.fillStyle = `hsl(${[4, 150, 212, 28, 346, 45, 190, 0][i % 8]} ${i % 8 === 7 ? 0 : 75}% ${12 + (i % 3) * 5}%)`;
    g.fillRect(x, y, 1024, 160);
    g.fillStyle = ['#fff6e0', '#ffd76a', '#ffffff', '#ff7a5c', '#aef0ff'][(i * 3) % 5];
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `700 112px ${fonts[i % 4]}`;
    g.letterSpacing = '18px';
    g.fillText(name, x + (i % 3 === 0 ? 470 : 512), y + 86, 860);
    if (i % 3 === 0) { g.font = '600 30px sans-serif'; g.letterSpacing = '4px'; g.fillText('24H', x + 945, y + 84); }
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/** 2 x 2 frames for the riverside media walls (portrait). */
function screenAtlas() {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = 1024; c.height = 2048;
  const text = (s: string, x: number, y: number, px: number, col: string, font = '"PingFang SC", "Microsoft YaHei", sans-serif') => { g.font = `800 ${px}px ${font}`; g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y, 480); };
  const frame = (i: number, stops: string[], draw: () => void) => {
    g.save(); g.translate((i % 2) * 512, Math.floor(i / 2) * 1024); g.beginPath(); g.rect(0, 0, 512, 1024); g.clip();
    const l = g.createLinearGradient(0, 0, 160, 1024); stops.forEach((q, k) => l.addColorStop(k / (stops.length - 1), q)); g.fillStyle = l; g.fillRect(0, 0, 512, 1024); draw(); g.restore();
  };
  frame(0, ['#5a0010', '#d01830', '#ff7a30'], () => { [...'上海你好'].forEach((q, k) => text(q, 256, 150 + k * 240, 230, '#fff2d0')); });
  frame(1, ['#02104a', '#1060c8', '#30d0e0'], () => { for (let k = 0; k < 7; k++) { g.strokeStyle = `rgba(255,255,255,${0.12 + k * 0.07})`; g.lineWidth = 16; g.beginPath(); for (let x = 0; x <= 512; x += 16) g.lineTo(x, 560 + k * 62 + Math.sin(x / 70 + k) * 34); g.stroke(); } text('浦江', 256, 190, 220, '#ffffff'); text('夜色', 256, 420, 220, '#ffffff'); });
  frame(2, ['#1a0038', '#8020a0', '#ff60a0'], () => { for (let k = 0; k < 5; k++) for (let p = 0; p < 8; p++) { g.save(); g.translate(130 + (k % 2) * 250, 130 + k * 190); g.rotate((p * Math.PI) / 4); g.fillStyle = `hsla(${330 + k * 12} 90% 80% / .8)`; g.beginPath(); g.ellipse(62, 0, 58, 24, 0, 0, 7); g.fill(); g.restore(); } });
  frame(3, ['#2a1400', '#c07810', '#ffe090'], () => { text('I', 256, 190, 260, '#fff'); text('♥', 256, 480, 330, '#e01020'); text('SH', 256, 790, 280, '#fff'); });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
/** A pool of light on the ground: brightens what it falls on instead of veiling it. */
export function glowMaterial(color: number, strength: number) {
  return new THREE.ShaderMaterial({
    transparent: false, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor,
    uniforms: { c: { value: new THREE.Color(color).multiplyScalar(strength * 14) } },
    vertexShader: `varying vec2 u; void main(){ u = uv * 2. - 1.; vec4 p = vec4(position, 1.);
      #ifdef USE_INSTANCING
      p = instanceMatrix * p;
      #endif
      gl_Position = projectionMatrix * modelViewMatrix * p; }`,
    fragmentShader: 'varying vec2 u; uniform vec3 c; void main(){ float d = max(0., 1. - length(u)); gl_FragColor = vec4(c * d * d, 1.); }',
  });
}

/** Light tube on a landmark: a bold outline from across the river that calms down to a slim strip close by. */
function tubeMaterial(r: number, g: number, b: number) {
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vFar; varying vec3 vN2, vE2;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvFar = smoothstep(120., 700., length(mvPosition.xyz)); vN2 = normalMatrix * normal; vE2 = mvPosition.xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFar; varying vec3 vN2, vE2;')
      .replace('#include <opaque_fragment>', 'outgoingLight *= mix(.12 + .5 * pow(abs(dot(normalize(vN2), normalize(vE2))), 6.), 1., vFar);\n#include <opaque_fragment>');
  };
  return m;
}

/** Joins loose static meshes that share a material, one per 240 m block: hundreds of draw calls become a few. */
function fuse(scene: THREE.Object3D) {
  const by = new Map<string, THREE.Mesh[]>(), at = new THREE.Vector3();
  for (const o of scene.children) {
    if (o.type !== 'Mesh' || (o as THREE.InstancedMesh).isInstancedMesh || o.name || o.children.length || !o.frustumCulled || o.layers.mask !== 1 || o.renderOrder) continue;
    const m = o as THREE.Mesh, g = m.geometry;
    if (Array.isArray(m.material) || Object.keys(g.morphAttributes).length) continue;
    m.updateMatrix(); g.computeBoundingSphere(); at.copy(g.boundingSphere!.center).applyMatrix4(m.matrix);
    const k = `${m.material.uuid} ${Object.keys(g.attributes).sort()} ${Math.floor(at.x / 240)} ${Math.floor(at.z / 240)}`, l = by.get(k);
    if (l) l.push(m); else by.set(k, [m]);
  }
  for (const l of by.values()) {
    if (l.length < 3) continue;
    const joined = mergeGeometries(l.map((m) => { const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); return g.applyMatrix4(m.matrix); }));
    if (!joined) continue;
    for (const m of l) scene.remove(m);
    scene.add(new THREE.Mesh(joined, l[0].material));
  }
}
