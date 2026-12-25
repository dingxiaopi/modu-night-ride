// Delivery scooter. Modelled in Blender (scripts/vehicles/build-scooter.py); the printed pictures and the insulated box are added here.
// The riding pose in models.ts relies on the grips (±0.325, 1.06, 0.31) and the seat top (y 0.825).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ATLAS, decal, paint, partsMaterial } from './cars';
import { vehiclePart } from './vehicles';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** Dash, navigation phone and number plate; and the box in both colours. */
function extras(fine: boolean) {
  const black = 0x17171a, tube = (p: THREE.Vector3[], r: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), fine ? 16 : 4, r, fine ? 8 : 4);
  const box = (w: number, h: number, d: number, r = 0.01) => new RoundedBoxGeometry(w, h, d, fine && Math.max(w, h, d) > 0.15 && r > 0.009 ? 3 : 1, r);
  const crate = (faces: (typeof ATLAS)[keyof typeof ATLAS][]) => {
    const to: THREE.BufferGeometry[] = [], put = (g: THREE.BufferGeometry, c: number) => { to.push(paint(g, c)); }, both = (f: (x: number) => THREE.BufferGeometry, c: number) => { put(f(-1), c); put(f(1), c); };
    put(box(0.535, 0.47, 0.49, 0.022).translate(0, 1.115, -0.76), 0x17171a);
    for (const [w, r, x, z, side] of [[0.5, 0, 0, 0.2465, 0], [0.5, Math.PI, 0, -0.2465, 0], [0.455, Math.PI / 2, 0.269, 0, 1], [0.455, -Math.PI / 2, -0.269, 0, 1]] as const)
      to.push(paint(decal(w, 0.435, faces[side]).rotateY(r).translate(x, 1.115, -0.76 + z), 0xffffff, 0.9, true));
    put(box(0.565, 0.055, 0.52, 0.022).translate(0, 1.368, -0.76), black);
    if (fine) {
      for (const x of [-0.17, 0.17]) put(box(0.035, 0.008, 0.525, 0.003).translate(x, 1.397, -0.76), 0x34373c);
      put(tube([V(-0.07, 1.397, -0.76), V(-0.05, 1.425, -0.76), V(0.05, 1.425, -0.76), V(0.07, 1.397, -0.76)], 0.008), 0x34373c);
      both((x) => box(0.035, 0.05, 0.012, 0.004).translate(x * 0.17, 1.33, -1.017), 0xa8adb4);
    }
    return mergeGeometries(to);
  };
  const prints = mergeGeometries([paint(decal(0.11, 0.048, ATLAS.dash).rotateX(-1.07).rotateY(Math.PI).translate(0, 1.1026, 0.3454), 0xffffff, 1.12, true),
    paint(decal(0.074, 0.152, ATLAS.phone).rotateX(-0.42).rotateY(Math.PI).translate(0.095, 1.1832, 0.3283), 0xffffff, 0.5, true),
    paint(decal(0.145, 0.085, ATLAS.bikePlate).rotateY(Math.PI).rotateX(0.3).translate(0, 0.5, -0.8685), 0xffffff, 0.4, true)]);
  return { prints, yellow: mergeGeometries([prints, crate([ATLAS.boxBack, ATLAS.boxSide])]), blue: mergeGeometries([prints, crate([ATLAS.blueBack, ATLAS.blueSide])]) };
}

let cache: { near: ReturnType<typeof extras>; far: ReturnType<typeof extras> } | null = null;
const skins = new Map<number, THREE.Material>(), both = THREE.DoubleSide;
const rest = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, envMapIntensity: 1.2, side: both }), metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.26, metalness: 0.75, envMapIntensity: 2.4, side: both });
const wheel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.35, envMapIntensity: 1.6, side: both }), lamp = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(3.2, 3.2, 3.2) });
export function buildScooter(color = 0xffc400, box: 'yellow' | 'blue' | null = 'yellow') {
  cache ??= { near: extras(true), far: extras(false) };
  if (!skins.has(color)) skins.set(color, new THREE.MeshPhysicalMaterial({ color, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.3, side: both }));
  const { near, far } = cache, group = new THREE.Group(), wheels: THREE.Object3D[] = [], kind = box ?? 'prints';
  const lod = (p: string, m: THREE.Material) => new THREE.LOD().addLevel(new THREE.Mesh(vehiclePart(`scooter/${p}`), m), 0).addLevel(new THREE.Mesh(vehiclePart(`scooter/${p}_far`), m), 18, 0.1);
  group.add(lod('skin', skins.get(color)!), lod('rest', rest), lod('metal', metal), lod('lamp', lamp), new THREE.LOD().addLevel(new THREE.Mesh(near[kind], partsMaterial()), 0).addLevel(new THREE.Mesh(far[kind], partsMaterial()), 18, 0.1));
  for (const z of [0.67, -0.6]) {
    const w = lod(z > 0 ? 'wheel' : 'wheel_rear', wheel), axle = new THREE.Object3D();
    w.position.set(0, 0.235, z);
    group.add(w);
    // main.ts steers a wheel's pivot and spins its first child; the fork is fixed here, so the pivot stays out of the scene
    axle.children = [w];
    wheels.push(axle);
  }
  return { group, wheels };
}
