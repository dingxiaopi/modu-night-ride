// Rain: streaks lit by the street lamps and headlights they fall past, and umbrellas over the crowd.
// Ripples on wet ground are drawn by the ground shader in city.ts from the same `rain` uniform.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LIGHT_PARS, LIGHT_UNIFORMS } from './light';

/** 0 dry .. 1 pouring. */
export const rain = { value: 0 };
const DROPS = 9000, BOX = 34, TALL = 17;
export const CLOTH = [0x15181d, 0x1d3a66, 0x15181d, 0x7a1822, 0x2c5a46, 0xc8ccd2, 0x4a3a6a, 0xb8862c];

/** A shallow eight-sided canopy with a scalloped edge, and its stick. */
let kit: [THREE.BufferGeometry, THREE.Material] | null = null;
export function brolly() {
  if (kit) return kit;
  const canopy = new THREE.ConeGeometry(0.56, 0.24, 8, 3, true), p = canopy.attributes.position;
  for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getZ(i)) / 0.56; p.setY(i, 0.24 * (1 - r * r)); }
  canopy.computeVertexNormals();
  const paint = (q: THREE.BufferGeometry, k: number) => { const n = q.index ? q.toNonIndexed() : q; n.deleteAttribute('uv'); n.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n.attributes.position.count * 3).fill(k), 3)); return n; };
  return (kit = [mergeGeometries([paint(canopy, 1), paint(new THREE.CylinderGeometry(0.009, 0.009, 1.02, 6).translate(0, -0.27, 0), 0.25)]), new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.55 })]);
}

export function buildRain(scene: THREE.Scene, time: { value: number }) {
  const g = new THREE.InstancedBufferGeometry(), seed = new Float32Array(DROPS * 4);
  for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4)); g.instanceCount = DROPS;
  const drops = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...LIGHT_UNIFORMS, time, rain },
    vertexShader: `attribute vec4 seed; uniform float time, rain; varying vec3 c; varying float v; ${LIGHT_PARS}
      void main(){
        float speed = 8.5 + 2.5 * seed.w; vec3 dir = normalize(vec3(.09, 1., .05)); // up the streak
        vec3 p; p.y = fract(seed.y - time * speed / ${TALL}.) * ${TALL}.; vec2 lean = -dir.xz * (p.y - ${TALL}.) * -1.;
        p.xz = cameraPosition.xz + mod(seed.xz * ${BOX}. + lean - cameraPosition.xz, ${BOX}.) - ${BOX / 2}.;
        p.y += max(0., cameraPosition.y - 9.);
        float d = distance(p, cameraPosition), len = .32 + .3 * seed.w; vec3 side = normalize(cross(dir, p - cameraPosition));
        vec3 q = p + dir * len * position.y + side * position.x * max(.0022, d * .00055);
        // backlit drops are the ones you see: brightest close to a lamp
        c = vec3(.05, .06, .085) + (p.y < 8. ? lampAt(vec3(p.x, min(p.y, 5.5), p.z), vec3(0., 1., 0.), 1.) * .95 : vec3(0.));
        c = c / (1. + .6 * max(c.r, max(c.g, c.b))) * smoothstep(.6, 2.2, d) * smoothstep(${BOX / 2}., ${BOX / 2 - 6}., d) * step(seed.x * .999, rain) * step(0., p.y); v = position.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.); }`,
    fragmentShader: 'varying vec3 c; varying float v; void main(){ gl_FragColor = vec4(c * v * (1. - v) * 2.6, 1.); }' }));
  drops.material.forceSinglePass = true; // additive streaks need no back-to-front sorting
  drops.frustumCulled = false; drops.renderOrder = 5; drops.layers.set(1); // the ground's own layer keeps it out of the mirror
  scene.add(drops);

  // ---- umbrellas
  const MAX = 72, brollies = new THREE.InstancedMesh(...brolly(), MAX), dummy = new THREE.Object3D();
  for (let i = 0; i < MAX; i++) brollies.setColorAt(i, new THREE.Color(CLOTH[i % CLOTH.length]));
  brollies.frustumCulled = false; brollies.count = 0; scene.add(brollies);
  return {
    /** Draws an umbrella for every slot; `null` slots keep theirs furled. */
    umbrellas(at: ({ x: number; z: number; h: number } | null)[], indoors = false) {
      const open = THREE.MathUtils.smoothstep(rain.value, 0.12, 0.3);
      drops.visible = rain.value > 0.01 && !indoors; brollies.visible = open > 0;
      if (!open) return;
      brollies.count = Math.min(MAX, at.length);
      for (let i = 0; i < brollies.count; i++) {
        const q = at[i];
        dummy.scale.setScalar(q ? open : 0); dummy.scale.y = q ? 1 : 0;
        if (q) { const s = Math.sin(q.h), k = Math.cos(q.h); dummy.position.set(q.x - k * 0.13 + s * 0.2, 1.93, q.z + s * 0.13 + k * 0.2); dummy.rotation.set(0.1, q.h, 0, 'YXZ'); }
        dummy.updateMatrix(); brollies.setMatrixAt(i, dummy.matrix);
      }
      brollies.instanceMatrix.needsUpdate = true;
    },
  };
}
