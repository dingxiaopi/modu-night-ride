// Waibaidu (Garden) Bridge, 1907: two riveted camelback truss spans over the mouth of Suzhou Creek.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { time } from './city';
import { tex } from './load';
import type { P2, Walls, Way } from './nav';

export const WAIBAIDU = '外白渡桥';
/** Half-widths: truss planes, and the outer rail of the cantilevered walkways. */
export const TRUSS = 6.35, WALK = 9.5;
const PANELS = 8, TOP = [0.5, 6.1, 7.9, 8.9, 9.2, 8.9, 7.9, 6.1, 0.5], LOW = 0.45;

type V3 = [number, number, number];
/** Box-section member from a to b; `w` across the bridge, `t` in the truss plane. */
function member(a: V3, b: V3, w: number, t: number) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), len = d.length();
  const z = d.normalize(), ref = Math.abs(z.x) > 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const y = new THREE.Vector3().crossVectors(z, ref).normalize(), x = new THREE.Vector3().crossVectors(y, z);
  return new THREE.BoxGeometry(w, t, len).applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z).setPosition(A.add(B).multiplyScalar(0.5)));
}

// Floodlights drift between ice blue, white and gold. Pink stays with the Oriental Pearl.
const TINT = `vec3 tint(float t){ float u = fract(t / 48.) * 3.; vec3 a = vec3(.24, .5, 1.), b = vec3(.75, .86, 1.), c = vec3(1., .68, .3);
  return u < 1. ? mix(a, b, smoothstep(.55, 1., u)) : u < 2. ? mix(b, c, smoothstep(.55, 1., u - 1.)) : mix(c, a, smoothstep(.55, 1., u - 2.)); }`;

export function buildWaibaidu(way: Way, scene: THREE.Scene, walls: Walls) {
  const a = way.p[0], b = way.p[way.p.length - 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
  const group = new THREE.Group(), span = (len - 2) / 2;
  group.position.set((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2);
  group.rotation.y = Math.atan2(ux, uz);
  scene.add(group);

  const steel: THREE.BufferGeometry[] = [], led: THREE.BufferGeometry[] = [], add = (p: V3, q: V3, w: number, t: number) => steel.push(member(p, q, w, t));
  for (const s of [-1, 1]) {
    const z0 = s < 0 ? -span - 0.5 : 0.5, at = (i: number) => z0 + (i * span) / PANELS;
    for (const x of [-TRUSS, TRUSS]) {
      add([x, LOW, at(0)], [x, LOW, at(PANELS)], 0.46, 0.62);
      for (let i = 0; i < PANELS; i++) {
        add([x, TOP[i], at(i)], [x, TOP[i + 1], at(i + 1)], 0.5, 0.44);           // end posts and arched top chord
        if (i > 0) led.push(member([x + Math.sign(x) * 0.3, TOP[i] + 0.12, at(i)], [x + Math.sign(x) * 0.3, TOP[i + 1] + 0.12, at(i + 1)], 0.05, 0.09));
        if (i > 0 && i < PANELS - 1) {                                             // crossed diagonals
          add([x - 0.06, LOW, at(i)], [x - 0.06, TOP[i + 1], at(i + 1)], 0.1, 0.24);
          add([x + 0.06, TOP[i], at(i)], [x + 0.06, LOW, at(i + 1)], 0.1, 0.24);
        }
      }
      for (let i = 1; i < PANELS; i++) {
        const z = at(i), y = TOP[i];
        for (const e of [-0.15, 0.15]) add([x, LOW, z + e], [x, y, z + e], 0.34, 0.07); // paired channels with lacing
        for (let k = 0; LOW + 0.5 + k * 0.42 < y - 0.4; k++) { const h = LOW + 0.5 + k * 0.42, f = k % 2 ? 1 : -1; for (const o of [-0.16, 0.16]) add([x + o, h, z - 0.13 * f], [x + o, h + 0.42, z + 0.13 * f], 0.02, 0.05); }
        steel.push(new THREE.BoxGeometry(0.56, 0.8, 1.15).translate(x, y - 0.12, z), new THREE.BoxGeometry(0.52, 0.85, 1.1).translate(x, LOW + 0.12, z)); // gusset plates
      }
    }
    for (let i = 1; i < PANELS; i++) { // overhead: struts, knee braces and wind bracing
      const z = at(i), y = TOP[i];
      add([-TRUSS, y, z], [TRUSS, y, z], 0.3, 0.34);
      if (y > 7) add([-TRUSS, y - 1.1, z], [TRUSS, y - 1.1, z], 0.18, 0.2);
      const drop = y > 7 ? 1.1 : 0;
      for (const x of [-1, 1]) add([x * TRUSS, y - drop - 1.1, z], [x * (TRUSS - 1.4), y - drop, z], 0.14, 0.16);
      if (drop) for (let k = -3; k < 3; k++) add([k * 2, y - (k % 2 ? 1.1 : 0), z], [(k + 1) * 2, y - (k % 2 ? 0 : 1.1), z], 0.07, 0.1);
      if (i < PANELS - 1) { add([-TRUSS, y, z], [TRUSS, TOP[i + 1], at(i + 1)], 0.14, 0.12); add([TRUSS, y, z], [-TRUSS, TOP[i + 1], at(i + 1)], 0.14, 0.12); }
    }
  }
  // walkways carried outside the trusses on brackets, with a lattice railing
  const end = span + 0.5, deck: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    deck.push(new THREE.BoxGeometry(4.6, 0.13, end * 2 + 3).translate(s * 7.4, 0.065, 0));
    for (const [y, t] of [[1.12, 0.09], [0.62, 0.04], [0.18, 0.05]]) add([s * WALK, y, -end], [s * WALK, y, end], t, t);
    for (let z = -end; z <= end + 0.01; z += end / 26) {
      add([s * WALK, 0, z], [s * WALK, 1.18, z], 0.09, 0.09);
      if (z < end - 0.1) { const q = z + end / 26; add([s * WALK, 0.18, z], [s * WALK, 1.12, q], 0.02, 0.035); add([s * WALK, 1.12, z], [s * WALK, 0.18, q], 0.02, 0.035); }
    }
    led.push(new THREE.BoxGeometry(0.05, 0.07, end * 2).translate(s * (WALK + 0.06), 0.07, 0));
  }
  const mat = new THREE.MeshStandardMaterial({ color: 0x59636e, roughness: 0.55, metalness: 0.35 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.time = time;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO, vN0;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position; vN0 = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform float time; varying vec3 vO, vN0; ${TINT}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { // lamps on the lower chord light the steel from below, inside and out
          float up = .3 + .7 * max(0., -vN0.y) + .35 * abs(vN0.x) + .2 * abs(vN0.z), h = clamp(vO.y / 9.2, 0., 1.);
          float pool = .72 + .28 * cos(vO.z * 6.2832 / 6.6);
          totalEmissiveRadiance += (tint(time + vO.z * .06) * mix(.3, .2, h) * pool + vec3(1., .6, .25) * .2 * exp(-vO.y * .8)) * up; }`);
  };
  group.add(new THREE.Mesh(mergeGeometries(steel), mat));
  group.add(new THREE.Mesh(mergeGeometries(led), new THREE.ShaderMaterial({ uniforms: { time },
    vertexShader: 'varying float z; void main(){ z = position.z; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float time; varying float z; ${TINT} void main(){ gl_FragColor = vec4(tint(time + z * .06) * 1.9, 1.); }` })));
  const stone = new THREE.MeshStandardMaterial({ map: tex('grey_plaster_02_diff'), color: 0x9a9894, roughness: 0.9, emissive: 0x17130f });
  // the walkway deck, the mid-stream pier and both abutments
  // (roads and water write no depth, so nothing may reach below y = 0 or it would show through them)
  const pier = mergeGeometries([-1, 1].map((k) => new THREE.CylinderGeometry(1.5, 1.6, 0.5, 20).translate(k * (WALK + 0.1), 0.25, 0)));
  group.add(new THREE.Mesh(mergeGeometries([...deck.map((g) => g.toNonIndexed()), pier.toNonIndexed(), ...[-1, 1].flatMap((s) => [-1, 1].map((k) => new THREE.BoxGeometry(1.1, 1.7, 1.5).translate(k * (WALK + 0.1), 0.85, s * (end + 0.8)).toNonIndexed()))]), stone));

  { // name plate over each portal
    const c = document.createElement('canvas'), g = c.getContext('2d')!;
    c.width = 512; c.height = 112;
    g.fillStyle = '#1c232b'; g.fillRect(0, 0, 512, 112); g.strokeStyle = '#d9b36a'; g.lineWidth = 5; g.strokeRect(7, 7, 498, 98);
    g.fillStyle = '#f4d698'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 62px "STKaiti", "Kaiti SC", "KaiTi", serif'; g.fillText('外 白 渡 桥', 200, 60);
    g.font = '600 34px Georgia, serif'; g.fillText('1907', 436, 60);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const y = TOP[1], z = end - span / PANELS + 0.35, m = new THREE.MeshBasicMaterial({ map: t });
    for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1), m); p.position.set(0, y, s * z); if (s < 0) p.rotation.y = Math.PI; group.add(p); }
  }

  // trusses stop cars; people can use the walkways behind them
  const pt = (x: number, z: number): P2 => [group.position.x + ux * z + uz * x, group.position.z + uz * z - ux * x];
  for (const s of [-1, 1]) for (const [x, e] of [[TRUSS - 0.3, end], [WALK, end + 1]]) for (let k = 0; k < 14; k++) walls.add(pt(s * x, -e + (k * e) / 7), pt(s * x, -e + ((k + 1) * e) / 7), true);
}
