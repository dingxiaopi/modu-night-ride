import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
const L = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), load = (u) => L.loadAsync(u);
export async function seams(names) {
  const anims = await load('/public/people/anims.glb').catch(() => load('/people/anims.glb')), out = {};
  for (const n of names) for (const [tag, dir] of [['orig', '/data/people/'], ['pack', '/people/']]) {
    const g = (await load(dir + n + '.glb')).scene; g.updateMatrixWorld(true);
    const mx = new THREE.AnimationMixer(g), res = {};
    for (const lod of ['near', 'far']) {
      const V = []; g.getObjectByName(lod).traverse((m) => { if (m.isSkinnedMesh) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) V.push([m, i, new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld)]); } });
      const at = (q) => { const v = new THREE.Vector3().fromBufferAttribute(q[0].geometry.attributes.position, q[1]); q[0].applyBoneTransform(q[1], v); return v.applyMatrix4(q[0].matrixWorld); };
      const idle = anims.animations.find((q) => q.name === (n[0] === 'f' ? 'f_idle' : 'm_idle')); mx.stopAllAction(); mx.clipAction(idle).play(); mx.setTime(0.5); g.updateMatrixWorld(true);
      const rest = V.map(at), cell = new Map(), key = (x, y, z) => `${x},${y},${z}`, C = 0.002, pairs = [];
      rest.forEach((p, i) => { const k = key(...p.toArray().map((v) => Math.round(v / C))); (cell.get(k) ?? cell.set(k, []).get(k)).push(i); });
      for (const l of cell.values()) for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length; b++) if (rest[l[a]].distanceTo(rest[l[b]]) < (tag === 'orig' ? 0.00002 : 0.0004)) pairs.push([l[a], l[b]]);
      const r = {};
      for (const clip of [n[0] === 'f' ? 'f_walk' : 'm_walk', n[0] === 'f' ? 'f_run' : 'm_run', 'm_sit']) {
        const c = anims.animations.find((q) => q.name === clip); if (!c) continue; mx.stopAllAction(); mx.clipAction(c).play();
        let worst = 0, wide = 0, where = '';
        for (let k = 0; k < 4; k++) { mx.setTime((c.duration * k) / 4); g.updateMatrixWorld(true); const P = V.map(at); for (const [a, b] of pairs) { const d = P[a].distanceTo(P[b]) * 1000; if (d > 1.5) wide++; if (d > worst) { worst = d; where = `${V[a][0].material.name}/${V[b][0].material.name}@${rest[a].toArray().map((v) => v.toFixed(2))}`; } } }
        r[clip] = `${worst.toFixed(1)}mm wide ${wide} ${where}`;
      }
      res[lod] = { verts: V.length, pairs: pairs.length, ...r };
    }
    out[`${n} ${tag}`] = res;
  }
  return out;
}
