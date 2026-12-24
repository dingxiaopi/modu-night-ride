// People (Microsoft Rocketbox, MIT) and vehicle assembly.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { buildCar, SHAPES } from './cars';
import { buildScooter } from './scooter';
import { glowMaterial, GROUND_LAYER } from './city';

export type CarKind = 'sedan' | 'taxi' | 'suv' | 'police' | 'mpv' | 'ev' | 'm3' | 'my' | 'ebike';
export const SPECS: Record<CarKind, { top: number; acc: number; turn: number; r: number; len: number; label: string }> = {
  sedan: { top: 44, acc: 11, turn: 2.1, r: 1.0, len: 4.9, label: '轿车' },
  taxi: { top: 40, acc: 10, turn: 2.2, r: 1.0, len: 4.75, label: '出租车' },
  suv: { top: 41, acc: 10, turn: 1.9, r: 1.05, len: 4.9, label: 'SUV' },
  police: { top: 47, acc: 13, turn: 2.4, r: 1.0, len: 4.95, label: '警车' },
  mpv: { top: 39, acc: 9, turn: 1.8, r: 1.05, len: 5.2, label: '商务车' },
  ev: { top: 43, acc: 14, turn: 2.2, r: 1.0, len: 4.45, label: '新能源车' },
  m3: { top: 50, acc: 18, turn: 2.3, r: 1.0, len: 4.8, label: '特斯拉 Model 3' },
  my: { top: 47, acc: 16, turn: 2.1, r: 1.05, len: 4.88, label: '特斯拉 Model Y' },
  ebike: { top: 23, acc: 9, turn: 2.9, r: 0.45, len: 1.8, label: '外卖电瓶车' },
};
const TESLA = [0xf0f1f2, 0xf0f1f2, 0x0b0c0f, 0x4c5158, 0x12336e, 0x8c0c18];
const PAINTS = [0xe4e6e8, 0x101216, 0x6f767e, 0x6a0f1a, 0x14305c, 0xf2f1ec, 0x26332e, 0x8a7f70];

const beamMat = glowMaterial(0xdfe8ff, 0.4);
const shadowMat = new THREE.ShaderMaterial({
  depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
  vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; vec4 p = vec4(position, 1.); gl_Position = projectionMatrix * modelViewMatrix * p; }',
  fragmentShader: 'varying vec2 u; void main(){ vec2 a = abs(u); float d = length(max(a - .35, 0.)) / .65; gl_FragColor = vec4(vec3(mix(.12, 1., smoothstep(0., 1., d))), 1.); }',
});
function ground(g: THREE.Group, mat: THREE.Material, w: number, l: number, z: number, order: number) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2).translate(0, 0, z), mat);
  m.renderOrder = order;
  m.layers.set(GROUND_LAYER);
  g.add(m);
}

const std = (color: number, roughness: number, metalness = 0) => new THREE.MeshPhysicalMaterial({ color, roughness, metalness, clearcoat: roughness < 0.4 ? 1 : 0, clearcoatRoughness: 0.1 });
const sirenLens = new RoundedBoxGeometry(0.49, 0.125, 0.25, 4, 0.045);
/** Coloured lens with moulded ribs and three bright modules behind it. */
function sirenMaterial(color: number) {
  const m = new THREE.MeshBasicMaterial({ color });
  m.customProgramCacheKey = () => 'siren';
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP; varying float vRim;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position; vRim = 1. - abs(normalize(normalMatrix * normal).z);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP; varying float vRim;').replace('#include <color_fragment>', `#include <color_fragment>
      float cell = abs(fract(vP.x * 6.1 + .5) - .5) * 2., core = smoothstep(.75, .1, cell) * smoothstep(.055, .01, abs(vP.y));
      diffuseColor.rgb = diffuseColor.rgb * (.3 + 1.5 * core + .25 * step(.8, abs(fract(vP.x * 42.) - .5) * 2.)) + vec3(.05, .055, .07) * vRim;`);
  };
  return m;
}

export function makeCar(kind: CarKind) {
  const group = new THREE.Group(), L = SPECS[kind].len;
  group.rotation.order = 'YXZ';
  let siren: THREE.Mesh[] = [], wheels: THREE.Object3D[] = [];
  if (kind === 'ebike') {
    const bike = buildScooter();
    group.add(bike.group);
    wheels = bike.wheels;
  } else {
    const PAINTS_ = kind === 'm3' || kind === 'my' ? TESLA : PAINTS;
    const car = buildCar(kind, kind === 'taxi' ? 0x0f9a94 : kind === 'police' ? 0xf0f0f0 : PAINTS_[Math.floor(Math.random() * PAINTS_.length)]);
    group.add(car.group);
    wheels = car.wheels;
  }
  ground(group, shadowMat, kind === 'ebike' ? 0.75 : 2.5, L + 0.7, 0, -11);
  ground(group, beamMat, kind === 'ebike' ? 5 : 9, 20, L / 2 + 8, -12);
  if (kind === 'police') siren = [0xff1020, 0x1040ff].map((c, i) => { // lenses of the light bar; its chassis belongs to the car body
    const m = new THREE.Mesh(sirenLens, sirenMaterial(c));
    m.position.set(i ? 0.335 : -0.335, SHAPES.police.roof + 0.108, -0.3);
    group.add(m);
    return m;
  });
  return { group, siren, wheels };
}

// ---- people
interface Gait { idle: THREE.AnimationClip; walk: THREE.AnimationClip; run: THREE.AnimationClip; sit: THREE.AnimationClip; walkSpeed: number; runSpeed: number }
const RIDER = 'Male_Adult_10';
const CIVILIANS = ['Male_Adult_09', 'Male_Adult_02', 'Business_Male_01', 'Business_Male_02', 'Business_Male_06', 'Business_Female_03', 'Female_Adult_03', 'Female_Adult_05', 'Female_Adult_11', 'Female_Adult_12', 'Male_Adult_04', 'Male_Adult_14'];
const OFFICER = 'Police_Male_03', TINTS = [0xffffff, 0xffffff, 0xc9d4e6, 0xe8d2c0, 0xb9c4b4, 0xd8c4d2, 0x9aa0ac];
const avatars = new Map<string, THREE.Object3D>(), gaits: Record<string, Gait> = {};
const HIP = 'Bip01.position';

/** Keeps rotations plus hip motion, and turns forward travel into an in-place cycle. */
function prepare(clip: THREE.AnimationClip) {
  clip.tracks = clip.tracks.filter((t) => (t.name.endsWith('.quaternion') && !t.name.includes('Nub')) || t.name === HIP);
  const hip = clip.tracks.find((t) => t.name === HIP);
  let speed = 0;
  if (hip) {
    const v = hip.values, n = hip.times.length, dz = v[(n - 1) * 3 + 2] - v[2];
    speed = dz / clip.duration;
    for (let i = 0; i < n; i++) v[i * 3 + 2] -= speed * hip.times[i];
  }
  return { clip, speed };
}

export async function loadPeople(progress: (f: number) => void) {
  const loader = new GLTFLoader(), url = (n: string) => `${import.meta.env.BASE_URL}people/${n}.glb`;
  const clips = ['m_idle_breathe_01', 'm_walk_neutral_01', 'm_run_neutral_01', 'f_idle_breathe_01', 'f_walk_neutral_01', 'f_run_neutral_01', 'm_sit_chair_breathe_01'];
  const names = [RIDER, OFFICER, ...CIVILIANS];
  let done = 0;
  const get = async (n: string) => { const g = await loader.loadAsync(url(n)); progress(++done / (clips.length + names.length)); return g; };
  const [anim, body] = await Promise.all([Promise.all(clips.map(get)), Promise.all(names.map(get))]);
  const c = anim.map((g) => prepare(g.animations[0]));
  for (const [sex, k] of [['m', 0], ['f', 3]] as const) gaits[sex] = { idle: c[k].clip, walk: c[k + 1].clip, run: c[k + 2].clip, sit: c[6].clip, walkSpeed: c[k + 1].speed, runSpeed: c[k + 2].speed };
  body.forEach((g, i) => {
    g.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const m = o.material as THREE.MeshStandardMaterial;
      m.metalness = 0;
      if (m.name.startsWith('opacity')) { m.transparent = false; m.alphaTest = 0.4; m.side = THREE.DoubleSide; }
    });
    avatars.set(names[i], g.scene);
  });
}

const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), Q = new THREE.Quaternion(), P = new THREE.Quaternion();
/** Rotates `bone` in world space so that `child` lands in the direction of `to`. */
function aim(bone: THREE.Object3D, child: THREE.Object3D, to: THREE.Vector3) {
  bone.getWorldPosition(A);
  child.getWorldPosition(B).sub(A).normalize();
  C.copy(to).sub(A).normalize();
  Q.setFromUnitVectors(B, C);
  bone.parent!.getWorldQuaternion(P);
  bone.quaternion.premultiply(P.clone().invert().multiply(Q).multiply(P));
  bone.updateMatrixWorld(true);
}
function reach(upper: THREE.Object3D, fore: THREE.Object3D, hand: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3) {
  const s = upper.getWorldPosition(new THREE.Vector3()), e = fore.getWorldPosition(new THREE.Vector3()), h = hand.getWorldPosition(new THREE.Vector3());
  const a = s.distanceTo(e), b = e.distanceTo(h), d = Math.min(s.distanceTo(target), (a + b) * 0.995);
  const dir = target.clone().sub(s).normalize(), x = (a * a - b * b + d * d) / (2 * d), y = Math.sqrt(Math.max(0, a * a - x * x));
  const bend = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  aim(upper, fore, s.addScaledVector(dir, x).addScaledVector(bend, y));
  aim(fore, hand, target);
}

let next = 0;
const dyed = new Map<string, THREE.MeshStandardMaterial>();
export function makePerson(role: 'player' | 'civilian' | 'officer') {
  const name = role === 'player' ? RIDER : role === 'officer' ? OFFICER : CIVILIANS[next++ % CIVILIANS.length], g = new THREE.Group(), model = cloneSkinned(avatars.get(name)!);
  g.add(model);
  if (role === 'civilian') { // vary clothing tone and height so repeats don't read as clones
    const tint = TINTS[Math.floor(Math.random() * TINTS.length)];
    model.scale.multiplyScalar(0.95 + Math.random() * 0.08);
    if (tint !== 0xffffff) model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const dye = (m: THREE.MeshStandardMaterial) => {
        if (!m.name.startsWith('body')) return m;
        const key = m.uuid + tint;
        if (!dyed.has(key)) { const d = m.clone(); d.color.multiply(new THREE.Color(tint)); dyed.set(key, d); }
        return dyed.get(key)!;
      };
      o.material = Array.isArray(o.material) ? o.material.map(dye) : dye(o.material);
    });
  }
  const gait = gaits[name.includes('Female') ? 'f' : 'm'], mixer = new THREE.AnimationMixer(model);
  const act = (['idle', 'walk', 'run', 'sit'] as const).map((k) => { const a = mixer.clipAction(gait[k]); a.play(); a.setEffectiveWeight(k === 'idle' ? 1 : 0); return a; });
  mixer.setTime(Math.random() * 3);
  const weight = [1, 0, 0, 0], bone = (n: string) => model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(n))!;
  ground(g, shadowMat, 0.62, 0.62, 0, -11);
  if (role === 'player') {
    const helmet = new THREE.Group(), shell = new THREE.Mesh(new THREE.SphereGeometry(0.138, 32, 20, 0, Math.PI * 2, 0, 1.75).scale(0.94, 1.02, 1.12), std(0xffd000, 0.25));
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.008, 8, 36).rotateX(Math.PI / 2).scale(0.94, 1, 1.12), std(0x111111, 0.6));
    rim.position.y = -0.022;
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.142, 24, 10, 0.55, 2.05, 1.35, 0.35).scale(0.96, 1, 1.2), std(0x111418, 0.15));
    helmet.add(shell, rim, visor);
    g.add(helmet);
    g.updateMatrixWorld(true);
    const head = bone('Bip01 Head'), p = head.getWorldPosition(new THREE.Vector3());
    helmet.position.set(p.x, p.y + 0.105, p.z + 0.022);
    helmet.updateMatrixWorld(true);
    head.attach(helmet);
  }
  const blend = (to: number[], dt: number) => { for (let i = 0; i < 4; i++) { weight[i] += (to[i] - weight[i]) * Math.min(1, dt * 9); act[i].setEffectiveWeight(weight[i]); } };
  /** Walk/run cycle whose stride matches the ground speed (m/s). */
  const move = (speed: number, dt: number) => {
    const run = THREE.MathUtils.smoothstep(speed, gait.walkSpeed * 1.9, gait.runSpeed * 1.25), go = Math.min(1, speed / 0.6);
    blend([1 - go, go * (1 - run), go * run, 0], dt);
    act[1].timeScale = speed / gait.walkSpeed;
    act[2].timeScale = Math.max(0.7, speed / gait.runSpeed);
    mixer.update(dt);
  };
  const arms = ['L', 'R'].map((s) => [bone(`Bip01 ${s} UpperArm`), bone(`Bip01 ${s} Forearm`), bone(`Bip01 ${s} Hand`)] as const);
  /** Riding pose: seated, with both hands placed on the grips. */
  const ride = (dt: number) => {
    blend([0, 0, 0, 1], dt * 3);
    mixer.update(dt);
    g.updateMatrixWorld(true);
    arms.forEach(([u, f, h], i) => {
      const x = i ? -1 : 1; // the model faces +z, so its left hand is at +x
      reach(u, f, h, g.localToWorld(new THREE.Vector3(x * 0.33, 1.06 - g.position.y, 0.5)), new THREE.Vector3(x * 0.5, -1, -0.4).transformDirection(g.matrixWorld));
    });
  };
  return { group: g, move, ride };
}
