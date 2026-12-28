// Real relief for the old fronts: window surrounds, pediments, balconies, arches and cornice brackets, plus the two landmarks
// modelled whole. Shapes come from scripts/bund/build-bund.py; the window grid must match style 3 in facade.glsl.ts.
import * as THREE from 'three';
import { GROUND_LAYER } from './layers';
import type { Building, P2 } from './nav';
import { vehiclePart } from './vehicles';

const CELL_X = 3.6, CELL_Y = 4.6, LO = 0.29, HI = 0.71;
const fract = (v: number) => v - Math.floor(v), mix = (a: number, b: number, t: number) => a + (b - a) * t;
const area = (r: P2[]) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

/** Unshaded stone whose light is in its colours, with courses cut into it. `courses` is their height in metres, 0 for none. */
function baked(courses: number, side: THREE.Side = THREE.DoubleSide) {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, side });
  m.customProgramCacheKey = () => 'baked' + courses;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vS, vM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = position; vM = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vS, vM; float hs(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.55); }').replace('#include <color_fragment>', `#include <color_fragment>
      ${courses ? `{ vec3 n = abs(normalize(vM)); float u = n.x > n.z ? vS.z : vS.x, row = floor(vS.y / ${courses.toFixed(2)}), fy = fwidth(vS.y) + 1e-4, fu = fwidth(u) + 1e-4;
        float a = u / 1.3 + .5 * mod(row, 2.), jy = abs(fract(vS.y / ${courses.toFixed(2)} + .5) - .5) * ${courses.toFixed(2)}, ju = abs(fract(a + .5) - .5) * 1.3, on = step(n.y, .5) * (1. - smoothstep(.06, .3, max(fy, fu)));
        diffuseColor.rgb *= 1. - .42 * on * max(clamp(.5 - (jy - .014) / fy, 0., 1.), clamp(.5 - (ju - .011) / fu, 0., 1.));
        diffuseColor.rgb *= 1. + on * (.18 * hs(vec2(row, floor(a))) - .09); }` : ''}`);
  };
  return m;
}

/** A landmark modelled whole, standing at `c` on height `y`. */
export function landmark(scene: THREE.Object3D, name: 'tower' | 'dome', c: P2, y: number, turn: number) {
  const o = new THREE.LOD().addLevel(new THREE.Mesh(vehiclePart(`bund/${name}`), baked(name === 'tower' ? 0.56 : 0)), 0).addLevel(new THREE.Mesh(vehiclePart(`bund/${name}_far`), baked(0)), 330, 0.05);
  o.position.set(c[0], y, c[1]); o.rotation.y = turn; o.name = name;
  scene.add(o);
}
/** The fluted column stretched to `h` metres; base and capital keep their shape. */
export function columnShape(h: number) {
  const g = vehiclePart('bund/column').clone(), p = g.attributes.position = g.attributes.position.clone();
  for (let i = 0; i < p.count; i++) { const v = p.getY(i); p.setY(i, v <= 0.9 ? v : v >= 1.9 ? h - 2.65 + v : 0.9 + (v - 0.9) * (h - 1.65)); }
  return g;
}

/** Cases yellow and stain with age. */
export const weathered = (k: number) => { const v = Math.abs(Math.sin(k * 57.3 + 4.1) * 43758.5) % 1; return new THREE.Color(1, 1, 1).lerp(new THREE.Color(0.62, 0.55, 0.42), v * v * 0.9).multiplyScalar(0.75 + 0.3 * ((v * 7) % 1)); };
let coolMat: THREE.MeshStandardMaterial | null = null;
/** Outdoor units of air-conditioners, grouped so that only the nearest carry their grilles and pipes. */
export function aircons(to: THREE.Object3D, all: { m: THREE.Matrix4; c: THREE.Color }[]) {
  coolMat ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.05, side: THREE.DoubleSide });
  const groups = new Map<string, typeof all>();
  for (const q of all) { const k = `${Math.floor(q.m.elements[12] / 36)},${Math.floor(q.m.elements[14] / 36)}`, l = groups.get(k); if (l) l.push(q); else groups.set(k, [q]); }
  for (const l of groups.values()) {
    const c = new THREE.Vector3(), v = new THREE.Vector3(); for (const q of l) c.add(v.setFromMatrixPosition(q.m)); c.divideScalar(l.length).setY(0);
    const lod = new THREE.LOD(), back = new THREE.Matrix4().makeTranslation(-c.x, 0, -c.z); lod.position.copy(c); lod.name = 'aircons';
    const make = (n: string) => { const o = new THREE.InstancedMesh(vehiclePart(`washing/${n}`), coolMat!, l.length); l.forEach((q, i) => { o.setMatrixAt(i, q.m.clone().premultiply(back)); o.setColorAt(i, q.c); }); o.computeBoundingSphere(); o.layers.set(GROUND_LAYER); return o; };
    lod.addLevel(make('aircon_solid'), 0).addLevel(make('aircon_mid'), 26, 0.05).addLevel(make('aircon_far'), 55, 0.05).addLevel(new THREE.Object3D(), 140); to.add(lod);
    lod.updateWorldMatrix(true, true); lod.updateMatrixWorld = () => {}; // they never move: spare the walk every frame
  }
}

type Piece = 'win_plain' | 'win_tri' | 'win_seg' | 'win_balcony' | 'win_arch' | 'modillion';
export class Stonework {
  constructor(private front: (a: P2, b: P2) => boolean = () => false) {}
  private cool: { m: THREE.Matrix4; c: THREE.Color }[] = [];
  private blocks = new Map<string, Map<Piece, { m: THREE.Matrix4; c: THREE.Color }[]>>();
  private put(kind: Piece, x: number, y: number, z: number, turn: number, c: THREE.Color, long = 1) {
    const k = `${Math.floor(x / 70)},${Math.floor(z / 70)}`, b = this.blocks.get(k) ?? new Map(), l = b.get(kind) ?? [];
    this.blocks.set(k, b); b.set(kind, l);
    l.push({ m: new THREE.Matrix4().makeRotationY(turn).scale(new THREE.Vector3(long, 1, 1)).setPosition(x, y, z), c });
  }
  /** Dresses every long wall of a building; `taken` says whether a point lies inside a neighbour. */
  dress(b: Building, seed: number, taken: (x: number, z: number) => boolean) {
    const ring = area(b.p) < 0 ? [...b.p].reverse() : b.p, H = b.h, inset = 0.01 + seed * 0.09;
    // the same stone and floodlight as facade.glsl.ts gives the wall behind
    const lerp = (a: number[], c: number[], t: number) => a.map((v, i) => mix(v, c[i], t));
    const wall = fract(seed * 3.7) > 0.82 ? [0.4, 0.29, 0.22] : lerp([0.52, 0.43, 0.32], [0.42, 0.43, 0.44], fract(seed * 7)), tint = lerp([1, 0.45, 0.1], [1, 0.58, 0.22], fract(seed * 5.3));
    const colour = (y: number) => {
      const crest = Math.max(y - (H - 5.2), 0), up = 0.1 + 1.15 * Math.exp(-Math.max(y - 1, 0) / 5) + 0.3 * Math.exp(-Math.abs(y - H * 0.5) / 5) + (y > H - 5.2 ? 1.15 * Math.exp(-crest / 3.2) : 0) + 0.5 * Math.exp(-Math.max(H - 1.2 - y, 0) / 1.1);
      const k = 1.3 * (0.7 + 0.6 * fract(seed * 19)) * up * 1.65 * 0.62;
      return new THREE.Color(...(wall.map((w, i) => (w * (tint[i] * k + 0.16)) / [0.62, 0.52, 0.39][i]) as [number, number, number]));
    };
    const style = Math.floor(fract(seed * 61) * 4), round = fract(seed * 23) > 0.6; // which hoods this house wears
    let u = 0;
    ring.forEach((a, i) => {
      const c = ring[(i + 1) % ring.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]), u0 = u; u += L;
      if (L < 9) return;
      const shops = this.front(a, c);
      const t: P2 = [(c[0] - a[0]) / L, (c[1] - a[1]) / L], o: P2 = [t[1], -t[0]], turn = Math.atan2(o[0], o[1]);
      const at = (s: number, d: number): P2 => [a[0] + t[0] * s + o[0] * d, a[1] + t[1] * s + o[1] * d];
      for (let col = Math.floor(u0 / CELL_X); col * CELL_X < u0 + L; col++) {
        const x0 = col * CELL_X - u0, mid = x0 + CELL_X / 2;
        if (x0 + LO * CELL_X < 0.1 || x0 + HI * CELL_X > L - 0.1 || taken(...at(mid, 1.3))) continue;
        for (let row = 0; row * CELL_Y + 3.68 < H - 1.25; row++) {
          const y = row * CELL_Y, top = y + 0.8 * CELL_Y;
          if (row === 0 && shops) continue; // plate glass, drawn by the facade shader
          if (row === 0 && H > 9 && L > 13 && x0 + CELL_X > L / 2 - 2.5 && x0 < L / 2 + 2.5) continue; // the entrance
          const arched = row === 0 || (round && top > H - 10 && top < H - 4 && y + 2.6 > H - 10), last = (row + 1) * CELL_Y + 3.68 >= H - 1.25, [px, pz] = at(mid, -inset);
          const kind: Piece = arched ? 'win_arch' : row === 1 && H > 14 && style < 3 ? (style === 0 ? 'win_tri' : style === 1 ? 'win_seg' : col % 2 ? 'win_tri' : 'win_seg') : row === 2 && !last && (col + Math.floor(seed * 9)) % 3 === 0 && style !== 1 ? 'win_balcony' : 'win_plain';
          this.put(kind, px, y, pz, turn, colour(y + 2.2));
        }
      }
      const n = Math.max(1, Math.round(L / 3.6)), long = L / n / 3.6;
      for (let k = 0; k < n; k++) { const s = (k + 0.5) * (L / n); if (!taken(...at(s, 1.3))) this.put('modillion', ...at3(at(s, -inset), H - 1.08), turn, colour(H - 1.6), long); }
    });
  }
  /** Outdoor units on the piers between the windows of ordinary old blocks (styles 0 and 1: cells of 3.3 x 3.5 m). */
  cooling(b: Building, seed: number, taken: (x: number, z: number) => boolean) {
    const ring = area(b.p) < 0 ? [...b.p].reverse() : b.p, share = 0.16 + 0.34 * fract(seed * 43), inset = 0.01 + seed * 0.09;
    let u = 0, n = Math.floor(seed * 1e5);
    ring.forEach((a, i) => {
      const c = ring[(i + 1) % ring.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]), u0 = u; u += L; if (L < 5) return;
      const t: P2 = [(c[0] - a[0]) / L, (c[1] - a[1]) / L], o: P2 = [t[1], -t[0]], turn = Math.atan2(o[0], o[1]);
      for (let col = Math.ceil((u0 + 0.8) / 3.3); col * 3.3 < u0 + L - 0.8; col++) {
        const s = col * 3.3 - u0, x = a[0] + t[0] * s, z = a[1] + t[1] * s; if (taken(x + o[0] * 1.2, z + o[1] * 1.2)) continue;
        for (let row = 1; (row + 1) * 3.5 < b.h - 0.3; row++) { n++; if (fract(Math.sin(n * 12.9898) * 43758.5453) > share) continue;
          const y = row * 3.5 + 0.95 + fract(n * 0.377) * 0.9; if (y < 5) continue;
          this.cool.push({ m: new THREE.Matrix4().makeRotationY(turn).setPosition(x - o[0] * inset, y, z - o[1] * inset), c: weathered(n) }); }
      }
    });
  }
  build(scene: THREE.Object3D) {
    aircons(scene, this.cool);
    const mat = baked(0);
    for (const kinds of this.blocks.values()) {
      const all = [...kinds.values()].flat(), box = new THREE.Box3(), v = new THREE.Vector3();
      for (const q of all) box.expandByPoint(v.setFromMatrixPosition(q.m));
      const mid = box.getCenter(new THREE.Vector3()).setY(0), lod = new THREE.LOD(), near = new THREE.Group(), back = new THREE.Matrix4().makeTranslation(-mid.x, 0, -mid.z);
      for (const [kind, l] of kinds) {
        const g = new THREE.InstancedMesh(vehiclePart(`bund/${kind}`), mat, l.length);
        l.forEach((q, i) => { g.setMatrixAt(i, q.m.premultiply(back)); g.setColorAt(i, q.c); });
        g.computeBoundingSphere(); g.layers.set(GROUND_LAYER); near.add(g); // too fine to show in a reflection
      }
      lod.name = 'stonework'; lod.position.copy(mid); lod.addLevel(near, 0).addLevel(new THREE.Object3D(), 175, 0.03); scene.add(lod);
    }
  }
}
const at3 = (p: P2, y: number): [number, number, number] => [p[0], y, p[1]];
