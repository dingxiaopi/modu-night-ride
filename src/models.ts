// People (Microsoft Rocketbox, MIT) and vehicle assembly.
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { grab } from './load';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { buildBus } from './bus';
import { brakeGlow, buildCar, SHAPES } from './cars';
import { buildScooter } from './scooter';
import { GROUND_LAYER } from './city';
import { lampLit } from './light';

export type CarKind = 'sedan' | 'taxi' | 'suv' | 'police' | 'mpv' | 'ev' | 'm3' | 'my' | 'ebike' | 'bus';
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
  bus: { top: 24, acc: 5, turn: 1.15, r: 1.25, len: 10.5, label: '公交车' },
};
const TESLA = [0xf0f1f2, 0xf0f1f2, 0x0b0c0f, 0x4c5158, 0x12336e, 0x8c0c18];
const PAINTS = [0xe4e6e8, 0x101216, 0x6f767e, 0x6a0f1a, 0x14305c, 0xf2f1ec, 0x26332e, 0x8a7f70];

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
/** Paint, and the kind of delivery box if there is one. The first is the player's; the rest ride in the traffic. */
export const LIVERIES: { paint: number; box: 'yellow' | 'blue' | null; helmet: number }[] = [
  { paint: 0xffc400, box: 'yellow', helmet: 0xffd000 }, { paint: 0x1f8fe0, box: 'blue', helmet: 0x1784d8 }, { paint: 0xe9ebee, box: null, helmet: 0xe9ebee }, { paint: 0xffc400, box: 'yellow', helmet: 0xffd000 },
  { paint: 0x9c1c24, box: null, helmet: 0xe9ebee }, { paint: 0x1f8fe0, box: 'blue', helmet: 0x1784d8 }, { paint: 0x2f5a4a, box: null, helmet: 0xe9ebee }, { paint: 0x23262c, box: null, helmet: 0xe9ebee },
];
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

export function makeCar(kind: CarKind, livery = 0) {
  const group = new THREE.Group(), L = SPECS[kind].len;
  group.rotation.order = 'YXZ';
  let siren: THREE.Mesh[] = [], wheels: THREE.Object3D[] = [], brake: THREE.Object3D | null = null;
  if (kind === 'ebike') { const { paint, box } = LIVERIES[livery % LIVERIES.length], b = buildScooter(paint, box); group.add(b.group); wheels = b.wheels; }
  else if (kind === 'bus') { const b = buildBus(fullCast); group.add(b.group); wheels = b.wheels; brake = b.brake; }
  else {
    const PAINTS_ = kind === 'm3' || kind === 'my' ? TESLA : PAINTS;
    const car = buildCar(kind, kind === 'taxi' ? 0x0f9a94 : kind === 'police' ? 0xf0f0f0 : PAINTS_[Math.floor(Math.random() * PAINTS_.length)]);
    group.add(car.group);
    wheels = car.wheels;
    group.add((brake = brakeGlow(kind)));
  }
  ground(group, shadowMat, kind === 'ebike' ? 0.75 : kind === 'bus' ? 3.2 : 2.5, L + 0.7, 0, -11);
  if (kind === 'police') siren = [0xff1020, 0x1040ff].map((c, i) => { // lenses of the light bar; its chassis belongs to the car body
    const m = new THREE.Mesh(sirenLens, sirenMaterial(c));
    m.position.set(i ? 0.335 : -0.335, SHAPES.police.roof + 0.108, -0.3);
    group.add(m);
    return m;
  });
  return { group, siren, wheels, brake };
}

// ---- people
/** What someone is doing. `text` and `call` also work while walking. */
export type Act = 'idle' | 'look' | 'text' | 'call' | 'talk' | 'listen' | 'photo';
type Sex = 'm' | 'f';
const CIVILIANS = ['m01', 'f01', 'm03', 'f03', 'm05', 'f04', 'm04', 'f02', 'm07', 'f06', 'm08', 'f05', 'm09', 'f08', 'm06', 'f07', 'm02'];
export const avatars = new Map<string, THREE.Object3D>(), clips = new Map<string, THREE.AnimationClip>(), speeds = new Map<string, number>();
const HIP = 'Bip01.position', WALKS = ['walk', 'walk2', 'stroll'];

/** Turns forward travel into an in-place cycle and returns its speed. */
function prepare(clip: THREE.AnimationClip) {
  const hip = clip.tracks.find((t) => t.name === HIP);
  if (!hip) return 0;
  const v = hip.values, n = hip.times.length, speed = (v[(n - 1) * 3 + 2] - v[2]) / clip.duration;
  for (let i = 0; i < n; i++) v[i * 3 + 2] -= speed * hip.times[i];
  return speed;
}

/** The part of a clip that drives the bones in `mask`, or all the others. Parts add up to one whole pose. */
function part(name: string, key: string, mask: RegExp, inside: boolean) {
  const id = `${name}~${key}${inside ? '+' : '-'}`;
  if (!clips.has(id)) {
    const c = clips.get(name)!;
    clips.set(id, new THREE.AnimationClip(id, c.duration, c.tracks.filter((t) => mask.test(t.name) === inside)));
  }
  return id;
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const fetchModel = async (n: string, size = 0): Promise<GLTF> => loader.parseAsync(await grab(`people/${n}.glb`, size), '');
function enrol(name: string, g: GLTF) {
  g.scene.updateMatrixWorld(true);
  g.scene.traverse((o) => {
    if (!(o instanceof THREE.SkinnedMesh)) return;
    const m = o.material as THREE.MeshStandardMaterial;
    m.metalness = 0;
    if (m.name.startsWith('opacity')) { m.transparent = false; m.alphaTest = 0.4; m.side = THREE.DoubleSide; }
    o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.3).applyMatrix4(o.matrixWorld.clone().invert()); // spares a per-vertex computation for every copy
  });
  avatars.set(name, g.scene);
}
const FIRST: Record<string, number> = { rider: 363, m07: 288, f02: 347, m02: 299 }; // kB
/** The moves, the rider and a few passers-by: enough to start. `restOfCast` brings the others. */
export async function loadPeople() {
  const [anims] = await Promise.all([fetchModel('anims', 415000), ...Object.entries(FIRST).map(async ([n, kb]) => enrol(n, await fetchModel(n, kb * 1000)))]);
  for (const c of anims.animations) {
    clips.set(c.name, c);
    if (/walk|stroll|run/.test(c.name)) speeds.set(c.name, prepare(c));
  }
}
let arrived = () => {};
/** Resolves when everyone is here. */
export const fullCast = new Promise<void>((ok) => { arrived = ok; });
export async function restOfCast(each: (name: string) => void = () => {}) {
  const queue = ['officer', ...CIVILIANS].filter((n) => !avatars.has(n));
  await Promise.all([0, 1, 2].map(async () => { // three at a time leaves room for other downloads
    for (let n = queue.shift(); n; n = queue.shift()) try { enrol(n, await fetchModel(n)); each(n); } catch (e) { console.warn(e); }
  }));
  arrived();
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
export function reach(upper: THREE.Object3D, fore: THREE.Object3D, hand: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3) {
  const s = upper.getWorldPosition(new THREE.Vector3()), e = fore.getWorldPosition(new THREE.Vector3()), h = hand.getWorldPosition(new THREE.Vector3());
  const a = s.distanceTo(e), b = e.distanceTo(h), d = Math.min(s.distanceTo(target), (a + b) * 0.995);
  const dir = target.clone().sub(s).normalize(), x = (a * a - b * b + d * d) / (2 * d), y = Math.sqrt(Math.max(0, a * a - x * x));
  const bend = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  aim(upper, fore, s.addScaledVector(dir, x).addScaledVector(bend, y));
  aim(fore, hand, target);
}

export const boneOf = (o: THREE.Object3D, n: string) => o.getObjectByName(THREE.PropertyBinding.sanitizeNodeName('Bip01 ' + n))!;
const where = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
/** World frame of a phone whose screen (+z) looks along `n`, with its top towards `up`. */
function phoneFrame(at: THREE.Vector3, n: THREE.Vector3, up: THREE.Vector3) {
  const z = n.clone().normalize(), y = up.clone().addScaledVector(z, -up.dot(z)).normalize();
  return new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z).setPosition(at);
}
interface Grip { side: 'L' | 'R'; both: boolean; local: THREE.Matrix4 }
const grips = new Map<string, Grip>();
/** Finds the hand that holds the phone in a clip, and where the phone sits in it. Hands differ a little between avatars. */
function grip(name: string, sex: Sex, act: 'text' | 'call') {
  const id = name + act;
  if (!grips.has(id)) {
    const o = cloneSkinned(avatars.get(name)!), mixer = new THREE.AnimationMixer(o);
    mixer.clipAction(clips.get(`${sex}_${act}`)!).play();
    mixer.setTime(2);
    o.updateMatrixWorld(true);
    const head = where(boneOf(o, 'Head')).add(new THREE.Vector3(0, 0.09, 0.03));
    const d = (s: string) => where(boneOf(o, `${s} Hand`)).distanceTo(head), side = d('L') < d('R') ? 'L' : 'R', hand = boneOf(o, `${side} Hand`);
    const at = where(boneOf(o, `${side} Finger0`)).add(where(boneOf(o, `${side} Finger01`))).add(where(boneOf(o, `${side} Finger11`))).add(where(boneOf(o, `${side} Finger21`))).multiplyScalar(0.25);
    const m = act === 'text' ? phoneFrame(at, head.clone().sub(at), new THREE.Vector3(0, 0.7, 0.7)) : phoneFrame(at, head.clone().sub(at).setY(0), new THREE.Vector3(0, 0.85, -0.5));
    grips.set(id, { side, both: Math.abs(d('L') - d('R')) < 0.12, local: hand.matrixWorld.clone().invert().multiply(m) });
  }
  return grips.get(id)!;
}

// Hand-held things: one draw call each, shown only close to the camera.
const painted = (g: THREE.BufferGeometry, c: number) => {
  const n = g.index ? g.toNonIndexed() : g, k = new THREE.Color(c), a = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) k.toArray(a, i);
  n.deleteAttribute('uv');
  return n.setAttribute('color', new THREE.BufferAttribute(a, 3));
};
let phoneKit: [THREE.BufferGeometry, THREE.Material] | null = null, bagKit: [THREE.BufferGeometry[], THREE.Material] | null = null;
function makePhone() {
  phoneKit ??= [mergeGeometries([
    painted(new RoundedBoxGeometry(0.074, 0.155, 0.009, 2, 0.004), 0x0b0c0e), painted(new THREE.PlaneGeometry(0.067, 0.146).translate(0, 0, 0.0052), 0x9fc4ea),
    painted(new THREE.PlaneGeometry(0.056, 0.05).translate(0, 0.036, 0.0056), 0xf4f1ea), painted(new THREE.PlaneGeometry(0.056, 0.012).translate(0, -0.01, 0.0056), 0x5fb878),
    painted(new THREE.PlaneGeometry(0.02, 0.026).rotateY(Math.PI).translate(-0.02, 0.055, -0.0052), 0x2a2d31),
  ]), new THREE.MeshBasicMaterial({ vertexColors: true })];
  return new THREE.Mesh(...phoneKit);
}
function makeBag() {
  // paper shopping bags; the origin is the top of the handles
  bagKit ??= [([[0xb08a5c, 0x7d5f3c], [0xe9e4da, 0x8f1d24], [0x1f3f3a, 0xc9b48a], [0xd98a86, 0xf3ece4]] as const).map(([paper, trim]) => mergeGeometries([
    painted(new THREE.BoxGeometry(0.1, 0.3, 0.25).translate(0, -0.3, 0), paper), painted(new THREE.BoxGeometry(0.102, 0.05, 0.252).translate(0, -0.37, 0), trim),
    painted(new THREE.BoxGeometry(0.088, 0.004, 0.238).translate(0, -0.149, 0), 0x2a2520),
    ...[-1, 1].map((s) => painted(new THREE.TorusGeometry(0.055, 0.0035, 4, 10, Math.PI).rotateY(Math.PI / 2).scale(1, 2.5, 1).rotateZ(s * -0.32).translate(s * 0.045, -0.15, 0), trim)),
  ])), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 })];
  return new THREE.Mesh(bagKit[0][Math.floor(Math.random() * bagKit[0].length)], bagKit[1]);
}

let next = 0, standIn = 0;
const UP = new THREE.Vector3(0, 1, 0), M = new THREE.Matrix4(), N = new THREE.Matrix4();
/** `look` is a helmet colour, or the name of a particular avatar. While that one is still on its way someone else stands in; `wanted` tells who it should be. */
export type Role = 'player' | 'civilian' | 'officer' | 'rider';
export function makePerson(role: Role, look?: number | string, cast?: string) {
  cast ??= typeof look === 'string' ? look : undefined;
  const helmetColor = typeof look === 'number' ? look : 0xffd000;
  const wanted = cast ?? (role === 'player' ? 'rider' : role === 'officer' ? 'officer' : CIVILIANS[next++ % CIVILIANS.length]);
  const here = CIVILIANS.filter((n) => avatars.has(n)), name = avatars.has(wanted) ? wanted : here[standIn++ % here.length];
  const g = new THREE.Group(), model = cloneSkinned(avatars.get(name)!), sex: Sex = name[0] === 'f' ? 'f' : 'm', bone = (n: string) => boneOf(model, n);
  g.add(model);
  if (role === 'civilian' || role === 'rider') model.scale.multiplyScalar(0.95 + Math.random() * 0.08);
  const near = model.getObjectByName('near')!, far = model.getObjectByName('far')!;
  far.visible = false;
  let skeleton: THREE.Skeleton | null = null; // one set of bones for every part, near and far
  model.traverse((o) => { if (o instanceof THREE.SkinnedMesh) { if (skeleton) o.bind(skeleton, o.bindMatrix); else skeleton = o.skeleton; } });

  const mixer = new THREE.AnimationMixer(model), live = new Map<string, { a: THREE.AnimationAction; w: number; to: number }>();
  const walk = `${sex}_${role === 'civilian' ? WALKS[Math.floor(Math.random() * WALKS.length)] : 'walk'}`, run = `${sex}_run`, idle = `${sex}_idle`;
  const walkSpeed = speeds.get(walk)!, runSpeed = speeds.get(run)!;
  /** Only the clips in use are bound and mixed. The target weights of a pose add up to one for every bone. */
  const want = (id: string, w: number) => {
    let c = live.get(id);
    if (!c) {
      if (w < 0.01) return;
      const a = mixer.clipAction(clips.get(id)!);
      a.play();
      a.time = Math.random() * a.getClip().duration;
      live.set(id, c = { a, w: live.size ? 0 : 1, to: 0 });
    }
    c.to += w;
  };
  const settle = (rate: number) => {
    let sum = 0;
    for (const [id, c] of live) {
      c.w += (c.to - c.w) * Math.min(1, rate);
      if (!c.to && c.w < 0.004) { c.a.stop(); live.delete(id); continue; }
      c.a.setEffectiveWeight(c.w);
      c.to = 0;
      sum += c.w;
    }
    return sum;
  };
  want(idle, 1);
  settle(1);
  mixer.update(0);
  ground(g, shadowMat, 0.62, 0.62, 0, -11);
  lampLit(g);
  if (role === 'player' || role === 'rider') {
    const helmet = new THREE.Group(), shell = new THREE.Mesh(new THREE.SphereGeometry(0.138, 32, 20, 0, Math.PI * 2, 0, 1.75).scale(0.94, 1.02, 1.12), std(helmetColor, 0.25));
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.008, 8, 36).rotateX(Math.PI / 2).scale(0.94, 1, 1.12), std(0x111111, 0.6));
    rim.position.y = -0.022;
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.142, 24, 10, 0.55, 2.05, 1.35, 0.35).scale(0.96, 1, 1.2), std(0x111418, 0.15));
    helmet.add(shell, rim, visor);
    g.add(helmet);
    g.updateMatrixWorld(true);
    const head = bone('Head'), p = where(head);
    helmet.position.set(p.x, p.y + 0.105, p.z + 0.022);
    helmet.updateMatrixWorld(true);
    head.attach(helmet);
  }
  const arms = ['L', 'R'].map((s) => [bone(`${s} UpperArm`), bone(`${s} Forearm`), bone(`${s} Hand`)] as const);

  let bag: THREE.Mesh | null = null, phone: THREE.Mesh | null = null, held = '', close = true, detail = true;
  const bagArm = 0; // the right hand is for umbrellas
  const carry = (on: boolean) => { if (on && !bag) { g.add(bag = makeBag()); lampLit(bag); } if (bag) bag.userData.on = on; };
  /** Camera distance: picks the mesh, and drops the small things that would not be seen. */
  const lod = (d: number) => {
    detail = d < (detail ? 27 : 23);
    near.visible = detail; far.visible = !detail;
    close = d < 40;
    if (bag) bag.visible = close && bag.userData.on;
    if (phone) phone.visible = close && held !== '';
  };
  /** Puts the phone into the hand that the clip uses. */
  const takePhone = (act: Act, on: boolean) => {
    const id = on ? (act === 'call' ? 'call' : 'text') : '';
    if (id === held) return;
    held = id;
    if (!id) { if (phone) phone.visible = false; return; }
    const h = grip(name, sex, id as 'text' | 'call');
    phone ??= makePhone();
    phone.visible = close;
    bone(`${h.side} Hand`).add(phone);
    h.local.decompose(phone.position, phone.quaternion, phone.scale);
  };

  /** Advances the pose. The stride matches the ground speed (m/s); `act` says what the person does meanwhile. */
  const move = (speed: number, dt: number, act: Act = 'idle') => {
    const r = THREE.MathUtils.smoothstep(speed, walkSpeed * 1.9, runSpeed * 1.25), go = Math.min(1, speed / 0.6), w = go * (1 - r);
    let walking = walk;
    if (act === 'photo') {
      const mask = /(Clavicle|UpperArm|Forearm|Hand|Finger)/;
      want(part(idle, 'arms', mask, false), 1 - go);
      want(part(`${sex}_text`, 'arms', mask, true), 1 - go);
      want(walk, w);
    } else {
      want(`${sex}_${act}`, 1 - go);
      if ((act === 'text' || act === 'call') && w > 0) { // legs from the walk, phone arm and head from the other clip
        const h = grip(name, sex, act), mask = h.both ? /(Clavicle|UpperArm|Forearm|Hand|Finger|Neck|Head)/ : new RegExp(`(_${h.side}_(Clavicle|UpperArm|Forearm|Hand|Finger)|Neck|Head)`);
        walking = part(walk, h.both ? 'both' : h.side, mask, false);
        want(part(`${sex}_${act}`, h.both ? 'both' : h.side, mask, true), w);
      }
      want(walking, w);
    }
    want(run, go * r);
    settle(dt * (act === 'talk' || act === 'listen' ? 3 : 8));
    for (const [id, c] of live) if (id.startsWith(walk)) c.a.timeScale = speed / walkSpeed; else if (id === run) c.a.timeScale = Math.max(0.7, speed / runSpeed);
    letGo();
    mixer.update(dt);
    takePhone(act, (act === 'text' || act === 'call' || act === 'photo') && r < 0.3);
    if (!close) return;
    if (act === 'photo' && go < 0.5) {
      // both hands lift the phone to eye level; the wrist follows from the way the phone sits in the hand
      g.updateMatrixWorld(true);
      const h = grip(name, sex, 'text'), k = h.side === 'L' ? 0 : 1, eye = where(bone('Head')).y + 0.05, x = k ? -1 : 1;
      const at = g.localToWorld(new THREE.Vector3(0, eye - g.position.y, 0.4)), back = new THREE.Vector3(0, 0, -1).transformDirection(g.matrixWorld);
      M.multiplyMatrices(phoneFrame(at, back, UP), N.copy(h.local).invert());
      const to = new THREE.Vector3().setFromMatrixPosition(M), pole = (s: number) => new THREE.Vector3(s * 0.6, -1, -0.1).transformDirection(g.matrixWorld);
      reach(...arms[k], to, pole(x));
      const [, fore, hand] = arms[k];
      hand.quaternion.copy(fore.getWorldQuaternion(P).invert().multiply(Q.setFromRotationMatrix(M.extractRotation(M))));
      const l = g.worldToLocal(to.clone());
      reach(...arms[1 - k], g.localToWorld(l.set(-l.x, l.y, l.z)), pole(-x));
    }
    if (bag?.visible) { // hangs from the fingers and swings with the stride
      const s = bagArm ? 'R' : 'L', f = bone(`${s} Finger21`);
      f.updateWorldMatrix(true, false);
      g.worldToLocal(bag.position.setFromMatrixPosition(f.matrixWorld));
      bag.rotation.set(THREE.MathUtils.clamp(-bag.position.z * 0.5, -0.3, 0.3), 0, 0);
    }
  };
  /** Closes a hand round a scooter grip. In the hand's own frame x runs along the fingers and z across the knuckles. */
  const grasp = (i: number) => {
    const [u, f, h] = arms[i], x = i ? -1 : 1, s = i ? 'R' : 'L', turn = (v: THREE.Vector3) => v.transformDirection(g.matrixWorld);
    const K = turn(new THREE.Vector3(x * 0.95, 0, -0.3)), F = new THREE.Vector3(0, -0.3, 1); // out along the grip; the way the fingers point
    turn(F).addScaledVector(K, -F.dot(K)).normalize();
    const P = F.clone().cross(K).multiplyScalar(-x), at = g.localToWorld(new THREE.Vector3(x * 0.325, 1.06 - g.position.y, 0.582)); // palm side; middle of the grip
    if (P.y > 0) P.negate();
    reach(u, f, h, at.clone().addScaledVector(F, -0.075).addScaledVector(P, -0.032), new THREE.Vector3(x * 0.5, -1, -0.4).transformDirection(g.matrixWorld));
    const Z = K.clone().multiplyScalar(Math.sign(bone(`${s} Finger4`).position.z - bone(`${s} Finger1`).position.z)), Y = Z.clone().cross(F);
    h.quaternion.copy(f.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(F, Y, Z))));
    for (let n = 1; n < 5; n++) ['', '1', '2'].forEach((j, k) => bone(`${s} Finger${n}${j}`).quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, Math.sign(Y.dot(P))), [0.75, 1.35, 0.9][k]));
    h.updateMatrixWorld(true);
    const thumb = (a: number, b: number, c: number) => at.clone().addScaledVector(K, a).addScaledVector(F, b).addScaledVector(P, c);
    aim(bone(`${s} Finger0`), bone(`${s} Finger01`), thumb(-0.045, -0.024, 0.01)); aim(bone(`${s} Finger01`), bone(`${s} Finger02`), thumb(-0.04, 0.0, 0.03));
  };
  /** Tips a bone forward, along with all it carries. */
  const lean = (b: THREE.Object3D, by: number) => {
    const p = b.parent!.getWorldQuaternion(new THREE.Quaternion()), axis = new THREE.Vector3(1, 0, 0).transformDirection(g.matrixWorld).applyQuaternion(p.invert());
    b.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, by));
    b.updateMatrixWorld(true);
  };
  const digits = [bone('Spine1'), bone('Neck'), ...['L', 'R'].flatMap((s) => [bone(`${s} Hand`), ...[0, 1, 2, 3, 4].flatMap((n) => ['', '1', '2'].map((j) => bone(`${s} Finger${n}${j}`)))])], were = digits.map((b) => b.quaternion.clone());
  let gripping = false;
  /** Gives the back and fingers back to the clips, which only write what changes. */
  const letGo = () => { if (gripping) digits.forEach((b, i) => b.quaternion.copy(were[i])); gripping = false; };
  /** Riding pose: seated, with both hands placed on the grips. */
  const ride = (dt: number) => {
    want('m_sit', 1);
    settle(dt * 27);
    letGo();
    mixer.update(dt);
    digits.forEach((b, i) => were[i].copy(b.quaternion)); gripping = true;
    g.updateMatrixWorld(true);
    lean(bone('Spine1'), 0.34); lean(bone('Neck'), -0.28); // not from the lowest vertebra: the legs hang from it
    grasp(0); grasp(1);
  };
  /** Right hand up on the handle of an umbrella, or wherever else it is wanted. */
  const hold = (x = -0.15, y = 1.3, z = 0.24) => {
    g.updateMatrixWorld(true);
    const [u, f, h] = arms[1];
    reach(u, f, h, g.localToWorld(new THREE.Vector3(x, y, z)), new THREE.Vector3(-0.6, -1, -0.2).transformDirection(g.matrixWorld));
  };
  return { group: g, move, ride, hold, lod, carry, name, wanted, role, look, pace: walkSpeed };
}
