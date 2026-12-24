// Street light for the whole city, kept in two top-down maps that every lit surface reads:
// `tLamp`, baked once from the lamps and lit facades, and `tCar`, redrawn each frame around the
// camera with headlights, brake lights and sirens.
import * as THREE from 'three';
import type { Building, P2 } from './nav';

const HALF: P2 = [1440, 900]; // metres covered by the lamp map, either side of the origin
const REACH = 150; // the same for the car map, around the camera
const target = (w: number, h: number) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false });
const lampMap = target(2048, 1280), carMap = target(768, 768);
const U = { tLamp: { value: lampMap.texture }, tCar: { value: carMap.texture }, carAt: { value: new THREE.Vector2() } };

/** lampAt(p, n, k): lamp light at world point p facing n, plus car light. `k` is the share that ignores facing. */
export const LIGHT_PARS = `uniform sampler2D tLamp, tCar; uniform vec2 carAt;
  vec4 lampDir(vec3 p) { // xyz: where the light comes from, scaled by strength; w: total strength
    vec4 l = texture2D(tLamp, p.xz / vec2(${2 * HALF[0]}., ${2 * HALF[1]}.) + .5);
    return vec4(l.y, l.z * clamp((6.5 - p.y) / 6.5, -.5, 1.), l.w, l.x) * exp(-max(p.y - 6., 0.) / 3.5); }
  vec3 carLight(vec3 p) {
    vec2 q = (p.xz - carAt) / ${REACH}.; float m = max(abs(q.x), abs(q.y)); if (m > 1.) return vec3(0.);
    return texture2D(tCar, q * .5 + .5).rgb * smoothstep(1., .85, m) * exp(-max(p.y - .7, 0.) * .8); }
  const vec3 LAMP = vec3(1., .61, .27);
  vec3 lampAt(vec3 p, vec3 n, float k) { vec4 l = lampDir(p); return LAMP * (max(dot(n, l.xyz), 0.) * (1. - k) + l.w * k) + carLight(p); }`;
export const LIGHT_UNIFORMS = U;

const done = new WeakSet<THREE.Material>();
/** Makes every standard material under `o` take light from the maps. */
export function lampLit(o: THREE.Object3D) {
  o.traverse((q) => {
    const m = (q as THREE.Mesh).material;
    for (const mat of m ? (Array.isArray(m) ? m : [m]) : []) {
      if (!(mat instanceof THREE.MeshStandardMaterial) || done.has(mat)) continue;
      done.add(mat);
      const before = mat.onBeforeCompile, key = mat.customProgramCacheKey() + 'lamp';
      mat.customProgramCacheKey = () => key;
      mat.onBeforeCompile = (sh, r) => {
        before.call(mat, sh, r);
        Object.assign(sh.uniforms, U);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + LIGHT_PARS)
          .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          { vec3 lN = normal * mat3(viewMatrix), lP = cameraPosition - vViewPosition * mat3(viewMatrix), lV = normalize(cameraPosition - lP);
            vec3 at = lP + vec3(lN.x, 0., lN.z) * 1.1; vec4 l = lampDir(at);
            vec3 lE = LAMP * (max(dot(lN, l.xyz), 0.) * .75 + l.w * .25) * 2. + carLight(at) * .6;
            reflectedLight.directDiffuse += material.diffuseColor * lE * 1.1 / (1. + .55 * max(lE.r, max(lE.g, lE.b)));
            if (material.roughness < .5 && l.w > .01) reflectedLight.directSpecular += LAMP * l.w * pow(max(dot(reflect(-lV, lN), normalize(l.xyz + 1e-4)), 0.), mix(120., 20., material.roughness * 2.)) * mix(.3, .06, material.roughness * 2.); }`);
      };
      mat.needsUpdate = true;
    }
  });
}

const camera = new THREE.Camera();
const material = (vertexShader: string, fragmentShader: string, uniforms = {}) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms,
  depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
function draw(r: THREE.WebGLRenderer, to: THREE.WebGLRenderTarget, scene: THREE.Scene) {
  const old = r.getRenderTarget();
  r.setRenderTarget(to); r.clear(); r.render(scene, camera); r.setRenderTarget(old);
}

export function bakeLamps(renderer: THREE.WebGLRenderer, lamps: P2[], buildings: Building[]) {
  const scene = new THREE.Scene(), g = quad(), scale = `vec2(${HALF[0]}., ${HALF[1]}.)`;
  g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(lamps.flat()), 2));
  g.instanceCount = lamps.length;
  const points = new THREE.Mesh(g, material(`attribute vec2 at; varying vec2 d; void main(){ d = position.xy * 34.; gl_Position = vec4((at + d) / ${scale}, 0., 1.); }`,
    `varying vec2 d; void main(){ float s = dot(d, d), w = pow(36. / (36. + s), 1.4) * smoothstep(34., 20., sqrt(s)), l = sqrt(s + 42.); gl_FragColor = w * vec4(1., -d.x / l, 6.48 / l, -d.y / l); }`));
  // floodlit stone and shop windows light the pavement in front of them
  const pos: number[] = [], info: number[] = [];
  for (const b of buildings) {
    if (b.m >= 3) continue;
    const k = b.s === 'bund' ? 0.6 : 0.2, R = b.s === 'bund' ? 20 : 11, p = b.p;
    const turn = Math.sign(p.reduce((s, a, i) => { const c = p[(i + 1) % p.length]; return s + a[0] * c[1] - c[0] * a[1]; }, 0));
    p.forEach((a, i) => {
      const c = p[(i + 1) % p.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (l < 4) return;
      const n: P2 = [(turn * (c[1] - a[1])) / l, (-turn * (c[0] - a[0])) / l];
      const v = (q: P2, d: number, side: number) => { pos.push(q[0] + n[0] * d, q[1] + n[1] * d, side); info.push(n[0], n[1], d / R, k); };
      v(a, 0, 0); v(c, 0, l); v(c, R, l); v(a, 0, 0); v(c, R, l); v(a, R, 0);
    });
  }
  const w = new THREE.BufferGeometry();
  w.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); w.setAttribute('info', new THREE.Float32BufferAttribute(info, 4));
  const walls = new THREE.Mesh(w, material(`attribute vec4 info; varying vec4 f; void main(){ f = info; gl_Position = vec4(position.xy / ${scale}, 0., 1.); }`,
    'varying vec4 f; void main(){ float w = f.w * exp(-f.z * 3.) * (1. - f.z); gl_FragColor = w * vec4(1., -f.x * .75, .6, -f.y * .75); }'));
  points.frustumCulled = walls.frustumCulled = false;
  scene.add(points, walls);
  draw(renderer, lampMap, scene);
}

/** One light carried by a car: `kind` 0 headlights, 1 a round pool; `size` its radius. */
export interface CarLamp { x: number; z: number; h: number; kind: 0 | 1; size: number; color: [number, number, number] }
const MAX = 128, spots = quad(), carScene = new THREE.Scene();
const put = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4), tint = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
spots.setAttribute('put', put); spots.setAttribute('tint', tint);
const carQuads = new THREE.Mesh(spots, material(`attribute vec4 put, tint; uniform vec2 carAt; varying vec2 d; varying vec4 t;
  void main(){ t = tint; float s = sin(put.z), c = cos(put.z); d = t.w < .5 ? vec2(position.x * 14., position.y * 20. + 19.) : position.xy * put.w;
    vec2 w = vec2(d.x * c + d.y * s, -d.x * s + d.y * c); d = t.w < .5 ? d : position.xy; gl_Position = vec4((put.xy + w - carAt) / ${REACH}., 0., 1.); }`,
`varying vec2 d; varying vec4 t; void main(){ float k;
    if (t.w < .5) { // two dipped beams: flat-topped, with a hot spot each and a soft end
      float s = max(d.y, 0.), a = d.x / (s + 2.2), b = abs(d.x) - .65;
      k = smoothstep(0., 3.5, s) * (exp(-s / 9.) * 1.1 + .25 * exp(-s * s / 500.)) * smoothstep(39., 26., s) * (exp(-pow(abs(a) / .42, 3.)) * .75 + .6 * exp(-b * b / (.35 + s * s * .012)));
    } else k = pow(max(0., 1. - length(d)), 2.);
    gl_FragColor = vec4(t.rgb * k, 1.); }`, U));
carQuads.frustumCulled = false;
carScene.add(carQuads);
export function drawCarLamps(renderer: THREE.WebGLRenderer, x: number, z: number, list: CarLamp[]) {
  U.carAt.value.set(x, z);
  const n = Math.min(MAX, list.length);
  for (let i = 0; i < n; i++) { const l = list[i]; put.setXYZW(i, l.x, l.z, l.h, l.size); tint.setXYZW(i, ...l.color, l.kind); }
  put.needsUpdate = tint.needsUpdate = true;
  spots.instanceCount = n;
  draw(renderer, carMap, carScene);
}
