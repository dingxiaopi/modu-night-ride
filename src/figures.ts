// People frozen in a pose. Bus passengers are real avatars skinned once on the CPU and merged into a single mesh;
// customers behind shop windows are drawn from a sheet of pictures of the same avatars.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { avatars, boneOf, clips, reach } from './models';

export interface Pose { clip: string; at: number; /** Hand targets in the figure's own space; `L` is at +x. */ L?: number[]; R?: number[] }
const V = new THREE.Vector3(), N = new THREE.Vector3();
const PARTS = ['body', 'head', 'opacity'], CELL = 384;

/** Triangles of `name` held in `pose`, standing at the origin and facing +z. `part` tells which texture each piece uses. */
export function freeze(name: string, pose: Pose, fine: boolean) {
  const o = cloneSkinned(avatars.get(name)!), mixer = new THREE.AnimationMixer(o), out: { part: number; g: THREE.BufferGeometry }[] = [];
  mixer.clipAction(clips.get(pose.clip.replace('*', name[0] === 'f' ? 'f' : 'm'))!).play();
  mixer.setTime(pose.at);
  o.updateMatrixWorld(true);
  for (const side of ['L', 'R'] as const) if (pose[side]) reach(boneOf(o, `${side} UpperArm`), boneOf(o, `${side} Forearm`), boneOf(o, `${side} Hand`), new THREE.Vector3(...pose[side]!), new THREE.Vector3(side === 'L' ? 0.6 : -0.6, -1, -0.3));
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

/** One picture holding the clothes, faces and hair of a few avatars. */
function sheet(names: string[]) {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = CELL * names.length; c.height = CELL * 3;
  names.forEach((n, i) => avatars.get(n)!.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (m?.map) g.drawImage(m.map.image as CanvasImageSource, i * CELL, Math.max(0, PARTS.findIndex((q) => m.name.startsWith(q))) * CELL, CELL, CELL);
  }));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4;
  return t;
}

export interface Seat { x: number; y: number; z: number; h: number; pose: Pose }
/** A crowd as one mesh per level of detail. `light` gives the brightness at a point with a given upward-facing share. */
export function crowd(names: string[], seats: Seat[], light: (y: number, up: number) => number, warm = 0.93) {
  const map = sheet(names), mat = new THREE.MeshBasicMaterial({ map, vertexColors: true, alphaTest: 0.4, side: THREE.DoubleSide });
  const one = (s: Seat, i: number, shift: number, fine: boolean) => {
    const col = (i + shift) % names.length;
    return freeze(names[col], s.pose, fine).map(({ part, g }) => {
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
