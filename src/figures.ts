// People frozen in a pose. Bus passengers are real avatars skinned once on the CPU and merged into a single mesh;
// customers behind shop windows are drawn from a sheet of pictures of the same avatars.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { avatars, boneOf, clasp, clips, reach } from './models';

export interface Pose { clip: string; at: number; /** Hand targets in the figure's own space; `L` is at +x. */ L?: number[]; R?: number[]; /** Both hands on a steering wheel: centre, radius, tilt, and how far up the rim they sit. */ wheel?: { c: number[]; r: number; tilt: number; at: number[] }; /** One hand round a bar or strap, in the space the seat is placed in. */ hold?: { side: 0 | 1; at: number[]; K: number[]; F: number[] } }
const V = new THREE.Vector3(), N = new THREE.Vector3();
const PARTS = ['body', 'head', 'opacity'], CELL = 384;

/** Triangles of `name` held in `pose`, standing at the origin and facing +z. `part` tells which texture each piece uses. */
export function freeze(name: string, pose: Pose, fine: boolean, seat?: Seat) {
  const o = cloneSkinned(avatars.get(name)!), mixer = new THREE.AnimationMixer(o), out: { part: number; g: THREE.BufferGeometry }[] = [];
  mixer.clipAction(clips.get(pose.clip.replace('*', name[0] === 'f' ? 'f' : 'm'))!).play();
  mixer.setTime(pose.at);
  o.updateMatrixWorld(true);
  for (const side of ['L', 'R'] as const) if (pose[side]) reach(boneOf(o, `${side} UpperArm`), boneOf(o, `${side} Forearm`), boneOf(o, `${side} Hand`), new THREE.Vector3(...pose[side]!), new THREE.Vector3(side === 'L' ? 0.6 : -0.6, -1, -0.3));
  if (pose.wheel) for (const i of [0, 1]) {
    const { c, r: R, tilt, at } = pose.wheel, a = i ? Math.PI - at[1] : at[0], turn = new THREE.Matrix4().makeRotationX(-tilt), dir = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(turn);
    const rim = dir(Math.cos(a) * R, 0, Math.sin(a) * R).add(new THREE.Vector3(...c)), K = dir(Math.sin(a) * (i ? -1 : 1), 0, -Math.cos(a) * (i ? -1 : 1)), F = dir(Math.cos(a) * 0.55, -0.12, 0.9);
    clasp(o, i, rim, K, F, new THREE.Vector3(i ? -0.7 : 0.7, -1, -0.25));
  }
  if (pose.hold && seat) {
    const back = new THREE.Matrix4().makeRotationY(seat.h).setPosition(seat.x, seat.y, seat.z).invert(), { side, at, K, F } = pose.hold;
    clasp(o, side, new THREE.Vector3(...at).applyMatrix4(back), new THREE.Vector3(...K).transformDirection(back), new THREE.Vector3(...F).transformDirection(back), new THREE.Vector3(side ? -0.5 : 0.5, -1, 0.1));
  }
  o.getObjectByName(fine ? 'near' : 'far')!.traverse((m) => {
    if (!(m instanceof THREE.SkinnedMesh)) return;
    m.skeleton.update();
    const p = m.geometry.attributes.position, n = m.geometry.attributes.normal, uv = m.geometry.attributes.uv, P = new Float32Array(p.count * 3), Q = new Float32Array(p.count * 3), U = new Float32Array(p.count * 2), k = 0.01 / m.getWorldScale(V).x;
    for (let i = 0; i < p.count; i++) {
      V.fromBufferAttribute(p, i); N.fromBufferAttribute(n, i).normalize().multiplyScalar(k).add(V);
      m.applyBoneTransform(i, V).applyMatrix4(m.matrixWorld); m.applyBoneTransform(i, N).applyMatrix4(m.matrixWorld);
      N.sub(V).normalize().toArray(Q, i * 3); V.toArray(P, i * 3); U[i * 2] = uv.getX(i); U[i * 2 + 1] = uv.getY(i);
    }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(P, 3)).setAttribute('normal', new THREE.BufferAttribute(Q, 3)).setAttribute('uv', new THREE.BufferAttribute(U, 2));
    g.setIndex(Array.from(m.geometry.index!.array));
    out.push({ part: Math.max(0, PARTS.findIndex((q) => (m.material as THREE.Material).name.startsWith(q))), g });
  });
  return out;
}

/** One picture holding the clothes, faces and hair of a few avatars. `dye` recolours their garments: a tint, and white gloves over the hands. */
export function sheet(names: string[], dye?: [number, number, number]) {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = CELL * names.length; c.height = CELL * 3;
  names.forEach((n, i) => avatars.get(n)!.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (m?.map) g.drawImage(m.map.image as CanvasImageSource, i * CELL, Math.max(0, PARTS.findIndex((q) => m.name.startsWith(q))) * CELL, CELL, CELL);
  }));
  if (dye) {
    const d = g.getImageData(0, 0, c.width, CELL), p = d.data;
    for (let i = 0; i < p.length; i += 4) {
      const [r, y, b] = [p[i], p[i + 1], p[i + 2]], l = (r + y + b) / 3;
      if (r > b * 1.35 && r > y * 1.12 && l > 40) { const q = Math.min(255, 150 + l * 0.75); p[i] = p[i + 1] = q; p[i + 2] = q * 0.98; } // skin on the body sheet is hands
      else if (l > 70) for (let k = 0; k < 3; k++) p[i + k] = Math.min(255, l * dye[k]);
    }
    g.putImageData(d, 0, 0);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4;
  return t;
}

export interface Seat { x: number; y: number; z: number; h: number; pose: Pose }
/** A crowd as one mesh per level of detail. `light` gives the brightness at a point with a given upward-facing share. */
export function crowd(names: string[], seats: Seat[], light: (y: number, up: number) => number, warm = 0.93, dye?: [number, number, number]) {
  // Optional cast downloads can fail. Match a loaded stand-in to the pose's animation set.
  names = names.map(n => avatars.has(n) ? n : n.startsWith('f') ? 'f02' : 'm07');
  const map = sheet(names, dye), mat = new THREE.MeshBasicMaterial({ map, vertexColors: true, alphaTest: 0.4, side: THREE.DoubleSide });
  const one = (s: Seat, i: number, shift: number, fine: boolean) => {
    const col = (i + shift) % names.length;
    return freeze(names[col], s.pose, fine, s).map(({ part, g }) => {
      g.rotateY(s.h).translate(s.x, s.y, s.z);
      const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, k = new Float32Array(p.count * 3);
      for (let j = 0; j < p.count; j++) {
        const l = light(p.getY(j), n.getY(j)); k[j * 3] = l; k[j * 3 + 1] = l * (0.5 + warm / 2); k[j * 3 + 2] = l * warm;
        const wrap = (v: number) => THREE.MathUtils.clamp(v - Math.floor(v), 0.004, 0.996);
        uv.setXY(j, (col + wrap(uv.getX(j))) / names.length, (part + wrap(uv.getY(j))) / 3);
      }
      g.deleteAttribute('normal');
      return g.setAttribute('color', new THREE.BufferAttribute(k, 3));
    });
  };
  // posing is slow, so it is spread out: one person per frame, one crowd at a time
  let queue: Promise<unknown> = Promise.resolve();
  const build = async (shift: number, fine: boolean) => {
    const all: THREE.BufferGeometry[] = [];
    for (let i = 0; i < seats.length; i++) { all.push(...one(seats[i], i, shift, fine)); await new Promise((ok) => setTimeout(ok, 16)); }
    return mergeGeometries(all);
  };
  const made = new Map<string, Promise<THREE.BufferGeometry>>();
  const get = (shift: number, fine: boolean) => {
    const key = `${shift}${fine}`;
    if (!made.has(key)) { const g = queue.then(() => build(shift, fine)); queue = g; made.set(key, g); }
    return made.get(key)!;
  };
  const lod = async (shift: number) => {
    const o = new THREE.LOD().addLevel(new THREE.Mesh(await get(shift, false), mat), 16, 0.1);
    get(shift, true).then((g) => o.addLevel(new THREE.Mesh(g, mat), 0)); // the light version fills in meanwhile
    return o;
  };
  return { lod, get, mat };
}
