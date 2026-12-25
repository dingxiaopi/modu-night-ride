// Meshes modelled in Blender (scripts/vehicles, scripts/bund): plain geometries with baked vertex colours, looked up by name.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { grab } from './load';

const shelf = new Map<string, THREE.BufferGeometry>();
/** Fetches one model; its parts then answer to `file/part`. */
export async function loadVehicle(file: string, size: number, folder = 'vehicles') {
  const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(await grab(`${folder}/${file}.glb`, size), '');
  g.scene.updateMatrixWorld(true);
  g.scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const from = o.geometry as THREE.BufferGeometry, out = new THREE.BufferGeometry(), V = new THREE.Vector3(), N = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
    // compressed files store small integers; the game merges and bends these shapes, so unpack them once
    const p = from.attributes.position, n = from.attributes.normal, c = from.attributes.color, P = new Float32Array(p.count * 3), Q = new Float32Array(p.count * 3), C = new Float32Array(p.count * 3).fill(1);
    for (let i = 0; i < p.count; i++) {
      V.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).toArray(P, i * 3);
      V.fromBufferAttribute(n, i).applyMatrix3(N).normalize().toArray(Q, i * 3);
      if (c) V.fromBufferAttribute(c, i).toArray(C, i * 3);
    }
    out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(Q, 3)); out.setAttribute('color', new THREE.BufferAttribute(C, 3));
    out.setIndex(from.index);
    shelf.set(`${file}/${o.name}`, out);
  });
}
export function vehiclePart(name: string) {
  const g = shelf.get(name);
  if (!g) throw new Error(`no model part ${name}`);
  return g;
}
