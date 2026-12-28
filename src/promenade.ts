// What stands along Nanjing Road: bowl lamps with banners and lanterns, lit poster cases, benches; and the space left for the crowd.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { glowMaterial } from './city';
import { crowd, type Seat } from './figures';
import { GROUND_LAYER } from './layers';
import { fullCast } from './models';
import type { P2, Walls } from './nav';
import type { Street } from './street';
import { Throng, type Block, type Obstacle, type Spine } from './throng';
import { isTouch } from './touch';
import { seeThrough } from './veil';
import { approaches } from './visits';

type Face = { d: number; n: P2; h: number; x: number; z: number };
let throng: Throng | null = null;
export const promenadeCrowd = () => throng;

const tint = (g: THREE.BufferGeometry, c: number) => { const o = g.index ? g.toNonIndexed() : g, k = new THREE.Color(c), a = new Float32Array(o.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) k.toArray(a, i); o.deleteAttribute('uv'); return o.setAttribute('color', new THREE.BufferAttribute(a, 3)); };
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const rnd = (k: number) => { const v = Math.sin(k * 57.31 + 9.7) * 43758.5453; return v - Math.floor(v); };

/** Posters for the lit cases, banners for the lamps, and the paper of the lanterns, on one sheet of 1024 x 1024. */
function prints() {
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = 1024; g.textAlign = 'center'; g.textBaseline = 'middle';
  const sans = '"PingFang SC", "Microsoft YaHei", sans-serif', song = '"Songti SC", "STSong", SimSun, serif';
  const card = (i: number, stops: string[], draw: () => void) => { g.save(); g.translate(i * 256, 0); g.beginPath(); g.rect(0, 0, 256, 512); g.clip(); const l = g.createLinearGradient(0, 0, 90, 512); stops.forEach((s, k) => l.addColorStop(k / (stops.length - 1), s)); g.fillStyle = l; g.fillRect(0, 0, 256, 512); draw(); g.restore(); };
  const words = (t: string, x: number, y: number, px: number, col: string, font = sans, w = 236) => { g.font = `800 ${px}px ${font}`; g.fillStyle = col; g.fillText(t, x, y, w); };
  card(0, ['#cfc0ae', '#c9a18f', '#a8604f'], () => { // scent: a bottle in soft light
    const b = g.createLinearGradient(80, 0, 176, 0); b.addColorStop(0, '#c9785a'); b.addColorStop(0.3, '#ffe9cf'); b.addColorStop(0.65, '#e9a37a'); b.addColorStop(1, '#8c4630'); g.fillStyle = 'rgba(120,50,30,.25)'; g.beginPath(); g.ellipse(128, 372, 86, 12, 0, 0, 7); g.fill();
    g.fillStyle = b; g.beginPath(); g.roundRect(76, 214, 104, 156, 18); g.fill(); g.fillStyle = '#fff8ee'; g.fillRect(96, 268, 64, 52); g.fillStyle = '#3c2a22'; g.beginPath(); g.roundRect(104, 156, 48, 50, 6); g.fill(); g.fillStyle = '#caa46a'; g.fillRect(100, 204, 56, 11); words('木樨', 128, 294, 28, '#7a3a26', song); words('秋夜 新香', 128, 78, 42, '#6a3020', song); words('MU XI PARFUM', 128, 446, 22, '#7a3a26'); });
  card(1, ['#071a3a', '#0d3f74', '#1b8fae'], () => { // watch
    g.save(); g.translate(128, 250); g.fillStyle = '#1b2530'; g.fillRect(-30, -170, 60, 340); const r = g.createRadialGradient(-20, -24, 8, 0, 0, 92); r.addColorStop(0, '#c3ccd4'); r.addColorStop(0.72, '#9fabb5'); r.addColorStop(0.8, '#8b98a2'); r.addColorStop(1, '#c4d0d8'); g.fillStyle = r; g.beginPath(); g.arc(0, 0, 92, 0, 7); g.fill();
    for (let k = 0; k < 12; k++) { g.save(); g.rotate((k * Math.PI) / 6); g.fillStyle = '#12304c'; g.fillRect(-3, -68, 6, k % 3 ? 11 : 19); g.restore(); } g.strokeStyle = '#12304c'; g.lineCap = 'round'; g.lineWidth = 7; g.beginPath(); g.moveTo(0, 0); g.lineTo(-31, -25); g.stroke(); g.lineWidth = 4.5; g.beginPath(); g.moveTo(0, 0); g.lineTo(37, -46); g.stroke(); g.fillStyle = '#c02a2a'; g.beginPath(); g.arc(0, 0, 6, 0, 7); g.fill(); g.restore(); words('分秒 上海', 128, 44, 40, '#fff', song); words('沪江钟表 1928', 128, 474, 26, '#cfe9f4'); });
  card(2, ['#5a0a10', '#b51f22', '#f09a3c'], () => { // mooncakes
    for (const [x, y, q] of [[82, 300, 62], [178, 268, 56], [142, 372, 66]]) { g.fillStyle = 'rgba(60,0,0,.35)'; g.beginPath(); g.ellipse(x + 5, y + 12, q, q * 0.8, 0, 0, 7); g.fill(); const r = g.createRadialGradient(x - 18, y - 20, 6, x, y, q); r.addColorStop(0, '#ffdf9a'); r.addColorStop(0.6, '#d98c34'); r.addColorStop(1, '#8a4312'); g.fillStyle = r; g.beginPath(); for (let k = 0; k <= 48; k++) { const a = (k / 48) * 6.283, e = q * (0.95 + 0.05 * Math.cos(a * 12)); g.lineTo(x + Math.cos(a) * e, y + Math.sin(a) * e * 0.82); } g.fill(); g.strokeStyle = 'rgba(110,50,10,.7)'; g.lineWidth = 3; g.beginPath(); g.ellipse(x, y, q * 0.7, q * 0.56, 0, 0, 7); g.stroke(); words('福', x, y + 2, q * 0.7, 'rgba(120,54,12,.85)', song); }
    words('鲜肉月饼', 128, 92, 54, '#ffe9b8', song); words('现烤 · 趁热', 128, 150, 28, '#ffd98a'); words('丰裕食品', 128, 474, 28, '#fff0cc'); });
  card(3, ['#10192c', '#3c2352', '#c2577a'], () => { // the skyline for a night show
    g.fillStyle = '#ffdca8'; g.beginPath(); g.arc(182, 150, 40, 0, 7); g.fill(); g.fillStyle = '#0c0f1e'; for (const [x, w, h] of [[0, 36, 90], [34, 26, 150], [92, 34, 120], [128, 24, 210], [150, 40, 140], [196, 26, 178], [220, 36, 100]]) g.fillRect(x, 420 - h, w, h + 92); g.beginPath(); g.moveTo(72, 420); g.lineTo(75, 190); g.lineTo(78, 420); g.fill(); g.beginPath(); g.arc(75, 330, 15, 0, 7); g.arc(75, 264, 10, 0, 7); g.fill(); g.fillStyle = '#ffd890'; for (let k = 0; k < 70; k++) g.fillRect(4 + rnd(k) * 246, 430 - rnd(k + 90) * 120, 2.4, 3.4); words('夜上海', 128, 62, 62, '#fff', song); words('每晚八点 · 新世纪大戏院', 128, 474, 21, '#ffe6d0'); });
  g.save(); g.translate(0, 512); g.fillStyle = '#a8141c'; g.fillRect(0, 0, 256, 512); g.strokeStyle = '#f2c14e'; g.lineWidth = 7; g.strokeRect(14, 14, 228, 484); ['南', '京', '路'].forEach((t, i) => words(t, 128, 106 + i * 124, 112, '#ffdc7a', song)); words('步行街', 128, 446, 40, '#ffdc7a', song); g.restore();
  g.save(); g.translate(256, 512); const l = g.createLinearGradient(0, 0, 0, 512); l.addColorStop(0, '#8e1408'); l.addColorStop(0.25, '#f0501c'); l.addColorStop(0.5, '#ff8432'); l.addColorStop(0.8, '#f0501c'); l.addColorStop(1, '#8e1408'); g.fillStyle = l; g.fillRect(0, 0, 768, 512); g.strokeStyle = 'rgba(120,14,4,.55)'; g.lineWidth = 4; for (let k = 0; k < 24; k++) { g.beginPath(); g.moveTo(k * 32, 0); g.lineTo(k * 32, 512); g.stroke(); } for (const x of [0, 256, 512]) { words('喜', x + 70, 258, 120, '#ffe08a', song); words('福', x + 198, 258, 120, '#ffe08a', song); } g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const crop = (g: THREE.BufferGeometry, u: number, v: number, w: number, h: number) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (u + uv.getX(i) * w) / 1024, 1 - (v + (1 - uv.getY(i)) * h) / 1024); return g; };

export function furnish(scene: THREE.Scene, walls: Walls, mid: Spine[], wallAt: (i: number, side: number) => Face | null, street: Street) {
  const at = (s: number, off: number): P2 => { const q = mid[Math.max(0, Math.min(mid.length - 1, Math.round(s)))]; return [q.x - q.uz * off, q.z + q.ux * off]; };
  const road = mid.map((q) => street.roadsAt(q.x, q.z).some(({ a, b, r }) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((q.x - a[0]) * dx + (q.z - a[1]) * dz) / l)); return r > 3 && Math.hypot(q.x - a[0] - dx * t, q.z - a[1] - dz * t) < r + 1.6; }));
  // clear width on either side, a metre at a time; side streets and gaps count as the usual width
  const dist = [1, -1].map((side) => mid.map((_, i) => wallAt(i, side)?.d ?? 9)), room = (s: number, side: number) => { const l = dist[side > 0 ? 0 : 1], i = Math.max(1, Math.min(l.length - 2, Math.round(s))); return Math.min(10.5, Math.min(l[i - 1], l[i], l[i + 1])) - 1.1; };
  const fixed: Obstacle[] = [], local = ([x, z]: P2) => { let k = 0, best = Infinity; mid.forEach((q, i) => { const d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < best) { best = d; k = i; } }); const q = mid[k]; return { s: k, off: -(x - q.x) * q.uz + (z - q.z) * q.ux, d: Math.sqrt(best) }; };
  for (const t of [...street.trunks, ...street.lamps]) { const p = local(t); if (p.d < 12) fixed.push({ s: p.s, off: p.off, r: street.trunks.includes(t) ? 1.35 : 0.3 }); }
  // the marked way to the sightseeing spot stays open
  const kept = (s: number, off: number) => { const [x, z] = at(s, off); return approaches.some(({ p }) => p.some((b, i) => { if (!i) return false; const c = p[i - 1], dx = b[0] - c[0], dz = b[1] - c[1], t = Math.max(0, Math.min(1, ((x - c[0]) * dx + (z - c[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - c[0] - dx * t, z - c[1] - dz * t) < 2; })); };
  const spot = (s: number, off: number, r: number) => !kept(s, off) && s > 10 && s < mid.length - 8 && !road[Math.round(s)] && !road[Math.max(0, Math.round(s) - 4)] && !road[Math.min(mid.length - 1, Math.round(s) + 4)] && room(s, Math.sign(off)) > Math.abs(off) + 0.9 && !fixed.some((o) => Math.hypot(o.s - s, o.off - off) < o.r + r);
  const turn = (s: number) => { const q = mid[Math.round(s)]; return Math.atan2(q.ux, q.uz); }; // local z runs along the street
  const place = (s: number, off: number) => { const [x, z] = at(s, off); return new THREE.Matrix4().makeRotationY(turn(s)).setPosition(x, 0, z); };
  const block = (s: number, off: number, hx: number, hz: number) => { const m = place(s, off), p = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(([a, b]): P2 => { const v = V(a, 0, b).applyMatrix4(m); return [v.x, v.z]; }); p.forEach((v, i) => walls.add(v, p[(i + 1) % 4], true)); };

  const lampAt: THREE.Matrix4[] = [], caseAt: { m: THREE.Matrix4; k: number }[] = [], benchAt: THREE.Matrix4[] = [];
  for (let s = 20, n = 0; s < mid.length - 8; s += 9.5, n++) for (const side of [1, -1]) {
    const kind = (n + (side > 0 ? 0 : 2)) % 4, off = side * 5.35;
    if (kind === 0 && spot(s, off, 1.2)) { lampAt.push(place(s, off)); fixed.push({ s, off, r: 0.35 }); block(s, off, 0.18, 0.18); street.lamps.push(at(s, off)); }
    else if (kind === 2 && spot(s, off, 1.7)) { caseAt.push({ m: place(s, off), k: n + (side > 0 ? 1 : 0) }); fixed.push({ s, off, r: 0.85 }); block(s, off, 0.72, 0.16); }
    else if (kind === 1 && spot(s, off, 2.2)) { benchAt.push(place(s, off)); fixed.push({ s: s - 0.7, off, r: 0.75 }, { s: s + 0.7, off, r: 0.75 }); block(s, off, 0.3, 1.2); }
  }
  const lay = (g: THREE.BufferGeometry, m: THREE.Material, list: THREE.Matrix4[], name: string, layer = 0) => { if (!list.length) return null; const o = new THREE.InstancedMesh(g, m, list.length); list.forEach((q, i) => o.setMatrixAt(i, q)); o.computeBoundingSphere(); o.layers.set(layer); o.name = name; scene.add(o); return o; };
  const sheet = prints(), IRON = 0x1d1f22, GILT = 0x7a5a2a;
  const metal = seeThrough(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.5 }));
  // ---- lamps: slim bronze column, a shallow bowl that throws its light up at a disc, two banners, two lanterns
  const turned = (p: number[][], n = 20) => new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), n);
  lay(mergeGeometries([
    tint(turned([[0.2, 0], [0.2, 0.05], [0.15, 0.09], [0.135, 0.62], [0.16, 0.66], [0.16, 0.71], [0.085, 0.78], [0.07, 5.0], [0.09, 5.03], [0.09, 5.1], [0.05, 5.16], [0.05, 5.42]]), IRON), tint(turned([[0.165, 0.655], [0.172, 0.685], [0.165, 0.715]]), GILT), tint(turned([[0.094, 5.02], [0.1, 5.06], [0.094, 5.11]]), GILT),
    tint(turned([[0.06, 5.36], [0.2, 5.42], [0.42, 5.6], [0.47, 5.7], [0.45, 5.7], [0.4, 5.62]], 28), IRON), tint(turned([[0, 6.02], [0.5, 6.0], [0.56, 5.97], [0.5, 6.06], [0, 6.12]], 28), 0x8c8880), ...[0, 2.1, 4.2].map((a) => tint(new THREE.CylinderGeometry(0.009, 0.009, 0.36, 5).translate(Math.cos(a) * 0.42, 5.84, Math.sin(a) * 0.42), IRON)),
    ...[-1, 1].flatMap((s) => [...[4.72, 3.26].map((y) => tint(new THREE.CylinderGeometry(0.014, 0.014, 0.78, 6).rotateZ(Math.PI / 2).translate(s * 0.42, y, 0), IRON)), tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, 5.0, 0), V(0, 5.12, s * 0.3), V(0, 5.04, s * 0.62), V(0, 4.96, s * 0.66)]), 12, 0.013, 6), IRON), tint(new THREE.CylinderGeometry(0.004, 0.004, 0.2, 4).translate(0, 4.86, s * 0.66), IRON)])]), metal, lampAt, 'promenade lamps');
  lay(new THREE.CircleGeometry(0.4, 24).rotateX(-Math.PI / 2).translate(0, 5.66, 0), seeThrough(new THREE.MeshBasicMaterial({ color: new THREE.Color(4.2, 3.1, 1.9) })), lampAt, 'promenade bowls');
  lay(new THREE.CircleGeometry(0.5, 24).rotateX(Math.PI / 2).translate(0, 5.985, 0), seeThrough(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.45, 0.95) })), lampAt, 'promenade discs');
  const cloth = seeThrough(new THREE.MeshStandardMaterial({ map: sheet, roughness: 0.85, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: sheet, emissiveIntensity: 0.22 }));
  lay(mergeGeometries([-1, 1].flatMap((s) => [0, Math.PI].map((a) => crop(new THREE.PlaneGeometry(0.7, 1.42), 2, 514, 252, 508).rotateY(a).translate(s * 0.44, 3.99, a ? -0.006 : 0.006)))), cloth, lampAt, 'promenade banners');
  const paper = seeThrough(new THREE.MeshBasicMaterial({ map: sheet, color: new THREE.Color(1.5, 1.35, 1.25) }));
  lay(mergeGeometries([-1, 1].map((s) => crop(new THREE.SphereGeometry(0.27, 24, 14).scale(1, 0.82, 1), 258, 514, 764, 508).translate(0, 4.55, s * 0.66))), paper, lampAt, 'promenade lanterns');
  lay(mergeGeometries([-1, 1].flatMap((s) => [tint(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 14).translate(0, 4.775, s * 0.66), 0xb88a30), tint(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 14).translate(0, 4.325, s * 0.66), 0xb88a30), tint(new THREE.CylinderGeometry(0.03, 0.045, 0.3, 8).translate(0, 4.15, s * 0.66), 0xc02018)])), seeThrough(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, emissive: 0x30100a })), lampAt, 'promenade tassels', GROUND_LAYER);
  // ---- poster cases, lit from inside, facing both ways along the street
  lay(mergeGeometries([tint(new RoundedBoxGeometry(1.36, 2.42, 0.2, 3, 0.05).translate(0, 1.45, 0), 0x23262b), tint(new RoundedBoxGeometry(1.0, 0.26, 0.16, 2, 0.02).translate(0, 0.13, 0), 0x15171a), tint(new THREE.BoxGeometry(1.38, 0.025, 0.215).translate(0, 2.6, 0), 0x9a9ea4)]), metal, caseAt.map((q) => q.m), 'poster cases');
  for (let k = 0; k < 4; k++) lay(mergeGeometries([0, Math.PI].map((a, i) => crop(new THREE.PlaneGeometry(1.12, 2.16), ((k + i) % 4) * 256 + 3, 3, 250, 506).translate(0, 1.47, 0.104).rotateY(a))), seeThrough(new THREE.MeshBasicMaterial({ map: sheet, color: new THREE.Color(1.02, 1.02, 1.02) })), caseAt.filter((q) => q.k % 4 === k).map((q) => q.m), `posters ${k}`);
  { const o = lay(new THREE.PlaneGeometry(4.6, 6.4).rotateX(-Math.PI / 2), glowMaterial(0xffe2cc, 0.2), caseAt.map((q) => q.m), 'poster light', GROUND_LAYER); if (o) o.renderOrder = -12.8; }
  { const o = lay(new THREE.PlaneGeometry(11, 11).rotateX(-Math.PI / 2), glowMaterial(0xffb878, 0.2), lampAt, 'bowl light', GROUND_LAYER); if (o) o.renderOrder = -12.8; }
  // ---- benches of dark granite and teak
  lay(mergeGeometries([...[-0.8, 0.8].map((z) => tint(new RoundedBoxGeometry(0.46, 0.4, 0.3, 2, 0.02).translate(0, 0.2, z), 0x4a4644)), ...[-0.2, -0.1, 0, 0.1, 0.2].map((x) => tint(new RoundedBoxGeometry(0.082, 0.045, 2.3, 2, 0.012).translate(x, 0.43, 0), 0x7d5230))]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), benchAt, 'promenade benches');
  fullCast.then(async () => {
    const seat = (x: number, z: number, h: number, t: number): Seat => ({ x, y: 0, z, h, pose: { clip: 'm_sit', at: t } });
    const rest = crowd(['m04', 'f05', 'm01', 'f07', 'f03', 'm08'], [seat(0.02, -0.62, Math.PI / 2, 0.4), seat(0.02, 0.06, Math.PI / 2 + 0.3, 1.9), seat(-0.02, 0.72, -Math.PI / 2, 3.1)], (y, up) => (0.4 + 0.24 * Math.min(1, y)) * (0.72 + 0.4 * up), 0.78);
    for (const [i, m] of benchAt.entries()) { if (rnd(i + 3) < 0.2) continue; const o = await rest.lod(i % 3); o.addLevel(new THREE.Object3D(), 130); o.applyMatrix4(m); o.name = 'resting'; scene.add(o); }
  });

  // ---- the crowd, block by block between the side streets
  const blocks: Block[] = []; let from = -1;
  for (let i = 9; i < mid.length; i++) { const open = !road[i] && i < mid.length - 9; if (open && from < 0) from = i; if (!open && from >= 0) { if (i - from > 24) blocks.push({ a: from + 2, b: i - 3, count: Math.round((i - from) * (isTouch ? 0.24 : 0.5)) }); from = -1; } }
  throng = new Throng(mid, room, blocks, fixed, isTouch);
}
