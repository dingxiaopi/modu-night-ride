// Acting for the trailer: poses laid over the game's own walking and riding clips.
import * as THREE from 'three';
import { boneOf, reach } from '/src/models.ts';

const v = (x, y, z) => new THREE.Vector3(x, y, z), clamp = (t) => Math.max(0, Math.min(1, t)), ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
const cast = new WeakMap();
/** Hooks a person so that `pose(actor)` runs after every pose the game gives them. `act` replaces what the game has them do. */
export function actor(m) {
  if (cast.has(m)) return cast.get(m);
  const g = m.group, bones = [], self = { m, g, act: null, pose: null };
  g.traverse((o) => { if (o.isBone) bones.push(o); });
  const read = () => bones.map((b) => [b.quaternion.clone(), b.position.clone()]);
  const write = (s) => bones.forEach((b, i) => { b.quaternion.copy(s[i][0]); b.position.copy(s[i][1]); });
  let own = null; // the game's pose, given back before it works out the next one
  for (const k of ['move', 'ride']) {
    const f = m[k];
    m[k] = (...a) => {
      if (own) write(own);
      if (k === 'move' && self.act) a[2] = self.act;
      f(...a); own = read();
      if (self.pose) { g.updateMatrixWorld(true); self.pose(self, k); }
    };
  }
  const bone = (n) => boneOf(g, n), dir = (x, y, z) => v(x, y, z).transformDirection(g.matrixWorld), at = (x, y, z) => g.localToWorld(v(x, y, z));
  Object.assign(self, { bone, dir, at, read, write,
    /** Runs `f` and keeps the share `w` of what it did. */
    blend(w, f) { const a = read(); f(); const b = read(); bones.forEach((o, i) => { o.quaternion.copy(a[i][0]).slerp(b[i][0], w); o.position.copy(a[i][1]).lerp(b[i][1], w); }); g.updateMatrixWorld(true); },
    /** Turns a bone about an axis of the body. */
    turn(n, x, y, z, by) { const b = bone(n), p = b.parent.getWorldQuaternion(new THREE.Quaternion()).invert(); b.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(dir(x, y, z).applyQuaternion(p), by)); b.updateMatrixWorld(true); },
    shift(n, x, y, z) { const b = bone(n); if (!b) return; const p = b.getWorldPosition(v(0, 0, 0)).add(dir(x, y, z).multiplyScalar(Math.hypot(x, y, z))); b.position.copy(b.parent.worldToLocal(p)); b.updateMatrixWorld(true); },
  });
  cast.set(m, self);
  return self;
}

/** Two fingers up beside the face, a smile, the head tipped towards the hand. `w` brings it in, `t` keeps it alive. */
export function victory(a, w, t) {
  if (w <= 0) return;
  const { bone, dir, at, turn, shift } = a;
  a.blend(ease(w), () => {
    turn('Spine2', 0, 0, 1, 0.05 + 0.012 * Math.sin(t * 2.1)); turn('Head', 0, 0, 1, 0.13 + 0.03 * Math.sin(t * 1.7)); turn('Head', 1, 0, 0, -0.03);
    const u = bone('R UpperArm'), f = bone('R Forearm'), h = bone('R Hand'), wag = 0.1 * Math.sin(t * 5);
    reach(u, f, h, at(-0.29 - 0.008 * Math.sin(t * 5), 1.455, 0.2), dir(-0.75, -1, 0.05));
    // palm to the camera, fingers up: x runs along the fingers, z across the knuckles
    const F = dir(-0.16 - wag, 1, 0.06), K = dir(-1, 0, 0).addScaledVector(F, -dir(-1, 0, 0).dot(F)).normalize(), P = F.clone().cross(K);
    const s = Math.sign(bone('R Finger4').position.z - bone('R Finger1').position.z), Z = K.clone().multiplyScalar(s), Y = Z.clone().cross(F), c = Math.sign(Y.dot(P));
    h.quaternion.copy(f.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(F, Y, Z))));
    const X = new THREE.Vector3(1, 0, 0), up = v(0, 1, 0), z = v(0, 0, 1), q = (ax, r) => new THREE.Quaternion().setFromAxisAngle(ax, r);
    for (const [n, splay] of [[1, 0.17], [2, -0.15]]) { bone(`R Finger${n}`).quaternion.copy(q(up, splay * s).multiply(q(z, c * 0.04))); for (const j of ['1', '2']) bone(`R Finger${n}${j}`).quaternion.copy(q(z, c * 0.05)); }
    for (const n of [3, 4]) ['', '1', '2'].forEach((j, i) => bone(`R Finger${n}${j}`).quaternion.copy(q(z, c * [1.35, 1.65, 1.1][i])));
    h.updateMatrixWorld(true);
    const palm = h.getWorldPosition(v(0, 0, 0)).addScaledVector(F, 0.075).addScaledVector(P, 0.045).addScaledVector(K, 0.012); // thumb folds over the ring finger
    for (const [b, k, l] of [['', '1', 0.6], ['1', '2', 1]]) {
      const o = bone(`R Finger0${b}`), o2 = bone(`R Finger0${k}`), A = o.getWorldPosition(v(0, 0, 0)), B = o2.getWorldPosition(v(0, 0, 0)).sub(A).normalize(), C = palm.clone().sub(A).normalize(), p = o.parent.getWorldQuaternion(new THREE.Quaternion());
      o.quaternion.premultiply(p.clone().invert().multiply(new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(B, C), l)).multiply(p)); o.updateMatrixWorld(true);
    }
    smile(a, 1);
  });
}
export function smile(a, k) {
  for (const [s, x] of [['L', 1], ['R', -1]]) { a.shift(`${s}MouthCorner`, 0.0075 * x * k, 0.0085 * k, -0.003 * k); a.shift(`${s}Cheek`, 0.002 * x * k, 0.005 * k, 0.002 * k); }
}

/** Steps through onto the scooter from its left. `k` 0 = standing beside it, 1 = seated; `stood` is the standing pose (actor.read()). */
export function climb(a, k, stood) {
  if (k >= 1) return;
  const { g, bone, dir } = a, body = ease((k - 0.15) / 0.75), seat = g.position.clone(), side = dir(1, 0, 0).setY(0).normalize(), fwd = dir(0, 0, 1).setY(0).normalize();
  const foot = (s) => bone(`${s} Foot`).getWorldPosition(v(0, 0, 0)), on = { L: foot('L'), R: foot('R') };
  const from = seat.clone().setY(0).addScaledVector(side, 0.62).addScaledVector(fwd, 0.12);
  const now = a.read(); a.write(stood); g.position.copy(from); g.updateMatrixWorld(true);
  const off = { L: foot('L'), R: foot('R') }; a.write(now);
  g.position.lerpVectors(from, seat, body); g.position.y += Math.sin(body * Math.PI) * 0.05;
  a.blend(1 - body, () => a.write(stood));
  const step = (s, t, lift) => { const e = ease(t), p = off[s].clone().lerp(on[s], e); p.y += Math.sin(e * Math.PI) * lift; reach(bone(`${s} Thigh`), bone(`${s} Calf`), bone(`${s} Foot`), p, dir(s === 'L' ? 0.15 : -0.1, 0.3, 1)); };
  step('R', k / 0.6, 0.3); step('L', (k - 0.62) / 0.38, 0.12);
}
