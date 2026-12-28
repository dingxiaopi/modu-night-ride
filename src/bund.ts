// The evening crowd on the Bund promenade: people strolling along the river and leaning on the balustrade to look at Lujiazui.
import type { CityMap, P2, Walls } from './nav';
import type { Street } from './street';
import { Throng, type Block, type Obstacle, type Spine } from './throng';
import { isTouch } from './touch';

const INLAND = 15; // the line they walk along, metres from the water
/** The river edge from the ferry pier to the park, southern end first. */
export const bundEdge = (map: CityMap) => { for (const w of map.water) { const l = w.filter((p) => p[0] < -920 && p[0] > -1030 && p[1] < 140 && p[1] > -525); if (l.length > 8) return l; } return []; };

export function buildBund(map: CityMap, walls: Walls, street: Street, sunk: (x: number, z: number) => boolean) {
  const edge = bundEdge(map); if (!edge.length) return null;
  // one metre apart, then smoothed so that the bends are walked and not turned
  let line: P2[] = []; for (let i = 1; i < edge.length; i++) { const [a, b] = [edge[i - 1], edge[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n: P2 = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; for (let t = 0; t < l; t++) line.push([a[0] + ((b[0] - a[0]) * t) / l + n[0] * INLAND, a[1] + ((b[1] - a[1]) * t) / l + n[1] * INLAND]); }
  for (let k = 0; k < 40; k++) line = line.map((p, i) => (i && i < line.length - 1 ? [(line[i - 1][0] + p[0] * 2 + line[i + 1][0]) / 4, (line[i - 1][1] + p[1] * 2 + line[i + 1][1]) / 4] : p));
  const even: P2[] = [line[0]]; let left = 1; for (let i = 1; i < line.length; i++) { let [x, z] = line[i - 1]; const [bx, bz] = line[i]; for (;;) { const l = Math.hypot(bx - x, bz - z); if (l < left) { left -= l; break; } x += ((bx - x) * left) / l; z += ((bz - z) * left) / l; even.push([x, z]); left = 1; } }
  const mid: Spine[] = even.map(([x, z], i) => { const a = even[Math.max(0, i - 2)], b = even[Math.min(even.length - 1, i + 2)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { x, z, ux: (b[0] - a[0]) / l, uz: (b[1] - a[1]) / l }; });
  // `off` grows towards (-uz, ux): find out which side the water is on
  const at = (s: number, off: number): P2 => { const q = mid[Math.max(0, Math.min(mid.length - 1, Math.round(s)))]; return [q.x - q.uz * off, q.z + q.ux * off]; };
  const m = Math.floor(mid.length / 2), river = sunk(...at(m, INLAND + 6)) ? 1 : -1;
  const onRoad = (x: number, z: number) => street.roadsAt(x, z).some(({ a, b, r }) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < r + 1.2; });
  const reach = [1, -1].map((side) => mid.map((_, s) => { let d = 0; for (; d < 22; d += 0.5) { const [x, z] = at(s, side * (d + 0.9)); if (sunk(x, z) || onRoad(x, z) || walls.resolve({ x, z }, 0.35)) break; } return d; }));
  const room = (s: number, side: number) => { const l = reach[side > 0 ? 0 : 1], i = Math.max(1, Math.min(l.length - 2, Math.round(s))); return Math.max(0.6, Math.min(l[i - 1], l[i], l[i + 1])); };
  const fixed: Obstacle[] = [], put = (x: number, z: number, r: number) => { let k = 0, best = Infinity; mid.forEach((q, i) => { const d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < best) { best = d; k = i; } }); const q = mid[k]; if (best < 300) fixed.push({ s: k, off: -(x - q.x) * q.uz + (z - q.z) * q.ux, r }); };
  for (const [x, z] of [...street.trunks, ...street.lamps]) put(x, z, 0.35);
  for (const [x, z, r] of street.clutter) put(x, z, r);
  const blocks: Block[] = [], gaze: { s: number; off: number; side: number }[] = [], few = isTouch ? 0.45 : 1;
  let a = -1; for (let s = 6; s < mid.length - 5; s++) { const open = room(s, 1) + room(s, -1) > 8 && s < mid.length - 6; if (open && a < 0) a = s; if (a >= 0 && (!open || s - a >= 90)) { if (s - a > 20) blocks.push({ a, b: s - 1, count: Math.round((s - a) * 0.33 * few) }); a = open ? s : -1; } }
  for (let s = 10; s < mid.length - 8;) { // twos and threes at the rail
    const n = 1 + Math.floor(Math.random() * 3), off = river * Math.min(room(s, river) - 0.1, INLAND - 1.5);
    if (Math.abs(off) > 9) for (let k = 0; k < n; k++) if (!fixed.some((o) => Math.hypot(o.s - s - k * 0.72, o.off - off) < o.r + 0.4)) gaze.push({ s: s + k * 0.72, off: off - river * Math.random() * 0.2, side: river });
    s += n * 0.72 + (4 + Math.random() * 11) / few;
  }
  return new Throng(mid, room, blocks, fixed, isTouch, { name: 'throng bund', gaze, sun: { side: -river, k: 0.34 } });
}
