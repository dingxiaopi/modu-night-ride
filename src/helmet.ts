// Delivery rider's half-shell helmet: brow cut high, sides down over the ears, raised centre band, smoked visor, chin strap.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const ease = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** How far down the shell reaches (angle from the crown) at azimuth `a`, 0 being straight ahead. */
const edge = (a: number) => { const b = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); return 1.4 + 0.5 * ease(0.75, 1.35, b) - 0.12 * ease(2, 2.8, b); };
/** Point on the shell, `out` metres proud of it. */
const at = (a: number, v: number, out = 0) => {
  const s = Math.sin(v), x = s * Math.sin(a), y = Math.cos(v), z = s * Math.cos(a), side = Math.abs(x);
  const band = 0.0035 * (1 - ease(0.2, 0.26, side)) * ease(-0.15, 0.1, y), groove = -0.002 * Math.exp(-(((side - 0.56) / 0.035) ** 2)) * ease(0.15, 0.4, y);
  const r = 0.14 + band + groove + out, tuck = 1 - 0.1 * ease(1.45, 2, v);
  return new THREE.Vector3(x * r * 0.95 * tuck, y * r * 1.03, z * r * 1.13 * tuck);
};
function sheet(nu: number, nv: number, p: (u: number, v: number) => THREE.Vector3) {
  const g = new THREE.PlaneGeometry(1, 1, nu, nv), q = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < q.count; i++) { const w = p(uv.getX(i), 1 - uv.getY(i)); q.setXYZ(i, w.x, w.y, w.z); }
  g.computeVertexNormals();
  return g;
}
const loop = (pts: THREE.Vector3[], r: number, closed: boolean, n = 72) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed), n, r, 7, closed);

let parts: { shell: THREE.BufferGeometry; trim: THREE.BufferGeometry; visor: THREE.BufferGeometry; tape: THREE.BufferGeometry } | undefined;
function build() {
  const shell = sheet(96, 40, (u, v) => { const a = (u - 0.5) * Math.PI * 2 + Math.PI; return at(a, Math.max(1e-3, v * edge(a))); });
  { // the sheet closes on itself at the front: share the normals across that join
    const n = shell.attributes.normal, w = 97; for (let j = 0; j <= 40; j++) { const a = j * w, b = a + 96, v = new THREE.Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); }
    for (let i = 0; i < w; i++) n.setXYZ(i, 0, 1, 0);
  }
  const ring = Array.from({ length: 48 }, (_, i) => { const a = (i / 48) * Math.PI * 2; return at(a, edge(a), 0.001); });
  const lining = sheet(48, 10, (u, v) => { const a = -(u - 0.5) * Math.PI * 2; return at(a, edge(a) - v * 0.5, -0.005 - 0.004 * v); });
  const pivots = [-1, 1].map((s) => new THREE.CylinderGeometry(0.013, 0.015, 0.008, 18).rotateZ(Math.PI / 2).translate(...at(s * 1.28, 1.36, 0.003).toArray()));
  const vents = [-1, 1].flatMap((s) => [0.62, 0.95].map((v) => sheet(8, 10, (x, y) => { const r = Math.sqrt(Math.max(0, 1 - (y * 2 - 1) ** 2)); return at(s * (0.42 + (x - 0.5) * 0.17 * r) * (0.8 / Math.sin(v)), v + (y - 0.5) * 0.2, 0.0012); })));
  const e = at(1.62, edge(1.62)), strap = loop([new THREE.Vector3(e.x - 0.012, e.y, 0.012), new THREE.Vector3(0.083, -0.1, 0.03), new THREE.Vector3(0.056, -0.165, 0.062), new THREE.Vector3(0, -0.186, 0.078), new THREE.Vector3(-0.056, -0.165, 0.062), new THREE.Vector3(-0.083, -0.1, 0.03), new THREE.Vector3(-e.x + 0.012, e.y, 0.012)], 0.0045, false, 36);
  const trim = mergeGeometries([loop(ring, 0.0055, true, 144), lining, ...pivots, ...vents, strap]);
  const visor = sheet(36, 8, (u, v) => { const a = (u - 0.5) * 2.5, w = 1 - 0.55 * (Math.abs(u - 0.5) * 2) ** 3; return at(a, 1.33 + (v - 0.5) * 0.46 * w, 0.011); });
  const tape = sheet(20, 3, (u, v) => at(Math.PI + (u - 0.5) * 1.1, 1.36 + v * 0.13, 0.0015));
  return { shell, trim, visor, tape };
}

export function makeHelmet(color: number) {
  const g = new THREE.Group(), p = (parts ??= build());
  const mat = (c: number, roughness: number, clearcoat = 0, side: THREE.Side = THREE.FrontSide) => new THREE.MeshPhysicalMaterial({ color: c, roughness, clearcoat, clearcoatRoughness: 0.08, side });
  const smoke = mat(0x0c0f14, 0.12, 1, THREE.DoubleSide); smoke.transparent = true; smoke.opacity = 0.82; smoke.envMapIntensity = 3;
  g.add(new THREE.Mesh(p.shell, mat(color, 0.35, 1)), new THREE.Mesh(p.trim, mat(0x121316, 0.7, 0, THREE.DoubleSide)), new THREE.Mesh(p.visor, smoke), new THREE.Mesh(p.tape, mat(0xc4c8cc, 0.45)));
  return g;
}
