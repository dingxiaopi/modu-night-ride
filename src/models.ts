// People (Microsoft Rocketbox, MIT) and vehicle assembly.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { buildBus } from './bus';
import { brakeGlow, buildCar, platesFor, wheelGeometry } from './cars';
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

// ---- delivery scooter
const std = (color: number, roughness: number, metalness = 0) => new THREE.MeshPhysicalMaterial({ color, roughness, metalness, clearcoat: roughness < 0.4 ? 1 : 0, clearcoatRoughness: 0.1 });
let scooterParts: [THREE.BufferGeometry, THREE.Material][] | null = null;
/** Paint, and the delivery box's colour if there is one. The first is the player's; the rest ride in the traffic. */
export const LIVERIES: { paint: number; box: number | null }[] = [
  { paint: 0xffd000, box: 0xffd000 }, { paint: 0x1f8fe0, box: 0x1784d8 }, { paint: 0xe9ebee, box: null }, { paint: 0xffd000, box: 0xffd000 },
  { paint: 0x9c1c24, box: null }, { paint: 0x1f8fe0, box: 0x1784d8 }, { paint: 0x2f5a4a, box: null }, { paint: 0x23262c, box: null },
];
const liveryPaint = new Map<string, THREE.Material>();
function scooter(livery = 0) {
  if (!scooterParts) {
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const tube = (pts: THREE.Vector3[], r: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, r, 8);
    const side = (pts: number[][], w: number, bevel: number) => {
      const s = new THREE.Shape();
      s.moveTo(pts[0][0], pts[0][1]);
      s.splineThru(pts.slice(1).map(([z, y]) => new THREE.Vector2(z, y)));
      s.closePath();
      return new THREE.ExtrudeGeometry(s, { depth: w - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 24 }).translate(0, 0, -(w / 2 - bevel)).rotateY(-Math.PI / 2);
    };
    const body = std(0xffd000, 0.3), black = std(0x101113, 0.55), metal = std(0x8a8f96, 0.35, 0.8);
    const merge = (gs: THREE.BufferGeometry[]) => mergeGeometries(gs.map((g) => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); return n; }));
    const wheel = (z: number) => wheelGeometry(0.235, 0.1).translate(0, 0.235, z);
    scooterParts = [
      [merge([
        side([[-0.78, 0.62], [-0.45, 0.72], [-0.12, 0.7], [-0.1, 0.4], [-0.3, 0.33], [-0.62, 0.42]], 0.3, 0.05),
        side([[0.36, 0.36], [0.5, 0.42], [0.55, 0.72], [0.47, 1.0], [0.41, 0.98], [0.44, 0.7]], 0.36, 0.05),
        new THREE.TorusGeometry(0.275, 0.05, 8, 18, 2).rotateY(Math.PI / 2).rotateX(0.5).scale(1.2, 1, 1).translate(0, 0.235, 0.66),
      ]), body],
      [merge([
        new RoundedBoxGeometry(0.3, 0.07, 0.56, 3, 0.03).translate(0, 0.33, 0.12), new RoundedBoxGeometry(0.29, 0.11, 0.66, 4, 0.05).translate(0, 0.77, -0.38),
        new RoundedBoxGeometry(0.24, 0.13, 0.09, 3, 0.03).translate(0, 1.04, 0.47), tube([v(-0.36, 1.06, 0.3), v(-0.24, 1.05, 0.36), v(0, 1.02, 0.42), v(0.24, 1.05, 0.36), v(0.36, 1.06, 0.3)], 0.017),
        ...[-1, 1].map((x) => new THREE.CapsuleGeometry(0.021, 0.1, 4, 10).rotateZ(Math.PI / 2).translate(x * 0.33, 1.06, 0.31)),
        ...[-1, 1].map((x) => new THREE.SphereGeometry(0.06, 14, 10).scale(1, 0.7, 0.35).translate(x * 0.33, 1.27, 0.38)), ...[-1, 1].map((x) => tube([v(x * 0.27, 1.06, 0.36), v(x * 0.3, 1.18, 0.38), v(x * 0.33, 1.25, 0.39)], 0.006)),
      ]), black],
      [merge([tube([v(0, 1.0, 0.44), v(0, 0.6, 0.55), v(0, 0.48, 0.6)], 0.025), ...[-1, 1].map((x) => tube([v(x * 0.075, 0.5, 0.6), v(x * 0.08, 0.235, 0.67)], 0.02)),
        ...[-1, 1].map((x) => tube([v(x * 0.1, 0.55, -0.5), v(x * 0.1, 0.235, -0.6)], 0.022)), tube([v(-0.2, 0.86, -0.55), v(-0.2, 0.86, -0.98), v(0.2, 0.86, -0.98), v(0.2, 0.86, -0.55)], 0.011)]), metal],
      [new RoundedBoxGeometry(0.54, 0.48, 0.5, 3, 0.03).translate(0, 1.12, -0.76), std(0xffd000, 0.75)],
      [mergeGeometries([wheel(0.67), wheel(-0.6)]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide })],
      [new THREE.SphereGeometry(0.055, 14, 10).scale(1.3, 0.8, 0.5).translate(0, 0.92, 0.565), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 4, 3.6) })],
      [new RoundedBoxGeometry(0.2, 0.05, 0.03, 2, 0.01).translate(0, 0.64, -0.83), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.08, 0.04) })],
      [new THREE.BoxGeometry(0.56, 0.045, 0.52).translate(0, 1.0, -0.76), new THREE.MeshStandardMaterial({ color: 0xcccccc, emissive: 0x777777, roughness: 0.3 })],
      [new RoundedBoxGeometry(0.56, 0.05, 0.52, 2, 0.02).translate(0, 1.37, -0.76), black],
    ];
  }
  const g = new THREE.Group();
  const { paint, box } = LIVERIES[livery % LIVERIES.length], dye = (color: number, rough: number) => {
    const key = `${color}/${rough}`;
    if (!liveryPaint.has(key)) liveryPaint.set(key, std(color, rough));
    return liveryPaint.get(key)!;
  };
  scooterParts.forEach(([geo, mat], i) => {
    if (box === null && (i === 3 || i > 6)) return; // no box, no band, no lid
    const own = livery === 0 ? mat : i === 0 ? dye(paint, 0.3) : i === 3 ? dye(box!, 0.75) : mat;
    g.add(new THREE.Mesh(geo, own));
  });
  return g;
}

export function makeCar(kind: CarKind, livery = 0) {
  const group = new THREE.Group(), L = SPECS[kind].len;
  group.rotation.order = 'YXZ';
  let siren: THREE.Mesh[] = [], wheels: THREE.Object3D[] = [], brake: THREE.Object3D | null = null;
  if (kind === 'ebike') group.add(scooter(livery));
  else if (kind === 'bus') { const b = buildBus(); group.add(b.group); wheels = b.wheels; brake = b.brake; }
  else {
    const PAINTS_ = kind === 'm3' || kind === 'my' ? TESLA : PAINTS;
    const car = buildCar(kind, kind === 'taxi' ? 0x0f9a94 : kind === 'police' ? 0xf0f0f0 : PAINTS_[Math.floor(Math.random() * PAINTS_.length)]);
    group.add(car.group);
    wheels = car.wheels;
    group.add(platesFor(kind), (brake = brakeGlow(kind)));
  }
  ground(group, shadowMat, kind === 'ebike' ? 0.75 : kind === 'bus' ? 3.2 : 2.5, L + 0.7, 0, -11);
  if (kind === 'police') {
    const base = new THREE.Mesh(new RoundedBoxGeometry(1.16, 0.05, 0.28, 2, 0.02), new THREE.MeshStandardMaterial({ color: 0x111111 }));
    base.position.set(0, 1.49, -0.3);
    group.add(base);
    siren = [0xff1020, 0x1040ff].map((c, i) => {
      const m = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.12, 0.25, 3, 0.04), new THREE.MeshBasicMaterial({ color: c }));
      m.position.set(i ? 0.3 : -0.3, 1.56, -0.3);
      group.add(m);
      return m;
    });
  }
  return { group, siren, wheels, brake };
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
export function makePerson(role: 'player' | 'civilian' | 'officer' | 'rider', helmetColor = 0xffd000) {
  const name = role === 'player' ? RIDER : role === 'officer' ? OFFICER : CIVILIANS[next++ % CIVILIANS.length], g = new THREE.Group(), model = cloneSkinned(avatars.get(name)!);
  g.add(model);
  if (role === 'civilian' || role === 'rider') { // vary clothing tone and height so repeats don't read as clones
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
  lampLit(g);
  if (role === 'player' || role === 'rider') {
    const helmet = new THREE.Group(), shell = new THREE.Mesh(new THREE.SphereGeometry(0.138, 32, 20, 0, Math.PI * 2, 0, 1.75).scale(0.94, 1.02, 1.12), std(helmetColor, 0.25));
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
  /** Right hand up on the handle of an umbrella, or wherever else it is wanted. */
  const hold = (x = -0.15, y = 1.3, z = 0.24) => {
    g.updateMatrixWorld(true);
    const [u, f, h] = arms[1];
    reach(u, f, h, g.localToWorld(new THREE.Vector3(x, y, z)), new THREE.Vector3(-0.6, -1, -0.2).transformDirection(g.matrixWorld));
  };
  return { group: g, move, ride, hold };
}
