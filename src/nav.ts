// Map data types, street graph and 2D collision.
export type P2 = [number, number];
export interface Building { id: number; h: number; m: number; p: P2[]; o?: P2[][]; n?: string; s: string }
export interface Way { k: string; w: number; p: P2[]; n?: string; o?: 1; b?: 1; y?: number }
export interface CityMap {
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  landmarks: Record<string, { c: P2; p: P2[] }>;
  buildings: Building[]; water: P2[][]; green: P2[][];
  roads: Way[]; walks: Way[]; elevated: Way[];
}

export const segDist = (x: number, z: number, a: P2, b: P2) => {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
};

/** Insert a bounding box into every cell it touches. Callers still test exact distances. */
export const GRID_SIZE = 24;
export function grid<T>() {
  const cells = new Map<string, T[]>(), cell = (v: number) => Math.floor(v / GRID_SIZE);
  return {
    at: (x: number, z: number) => cells.get(`${cell(x)},${cell(z)}`) ?? [],
    add(x0: number, z0: number, x1: number, z1: number, value: T) {
      for (let i = cell(x0); i <= cell(x1); i++) for (let j = cell(z0); j <= cell(z1); j++) {
        const key = `${i},${j}`, list = cells.get(key);
        if (list) list.push(value); else cells.set(key, [value]);
      }
    },
  };
}

export function roadGrid(ways: Way[], radius: (way: Way) => number, extra = 0) {
  const segments = grid<{ a: P2; b: P2; r: number }>();
  for (const w of ways) {
    const r = radius(w), pad = r + extra;
    for (let i = 1; i < w.p.length; i++) {
      const a = w.p[i - 1], b = w.p[i];
      segments.add(Math.min(a[0], b[0]) - pad, Math.min(a[1], b[1]) - pad,
        Math.max(a[0], b[0]) + pad, Math.max(a[1], b[1]) + pad, { a, b, r });
    }
  }
  return segments;
}

/** Only shoreline edges in the query's horizontal strip can intersect its ray.
 * Count crossings separately for each ring so overlapping stretches stay wet. */
export function waterTest(rings: P2[][]) {
  const row = (z: number) => Math.floor(z / GRID_SIZE);
  const strips = new Map<number, Map<P2[], [P2, P2][]>>();
  for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if (a[1] === b[1]) continue;
    for (let k = row(Math.min(a[1], b[1])); k <= row(Math.max(a[1], b[1])); k++) {
      let strip = strips.get(k);
      if (!strip) strips.set(k, strip = new Map());
      const edges = strip.get(ring);
      if (edges) edges.push([a, b]); else strip.set(ring, [[a, b]]);
    }
  }
  return (x: number, z: number) => {
    const strip = strips.get(row(z));
    if (!strip) return false;
    for (const edges of strip.values()) {
      let inside = false;
      for (const [a, b] of edges) {
        if (a[1] > z !== b[1] > z && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
      }
      if (inside) return true;
    }
    return false;
  };
}

export interface Edge { to: number; len: number; w: number; legal: boolean; tunnel: boolean; name?: string }
export interface GNode { x: number; z: number; e: Edge[] }

export class Graph {
  nodes: GNode[] = [];
  private ids = new Map<string, number>();

  constructor(roads: Way[], bounds: CityMap['bounds'], base?: Graph) {
    // A navigation overlay can add footpaths without changing traffic or order generation.
    if (base) {
      this.ids = new Map(base.ids);
      this.nodes = base.nodes.map(n => ({ ...n, e: n.e.slice() }));
    }
    const inside = (p: P2) => p[0] > bounds.minX + 8 && p[0] < bounds.maxX - 8 && p[1] > bounds.minZ + 8 && p[1] < bounds.maxZ - 8;
    for (const r of roads) {
      for (let i = 1; i < r.p.length; i++) {
        if (!inside(r.p[i - 1]) || !inside(r.p[i])) continue; // beyond the map edge
        const a = this.id(r.p[i - 1]), b = this.id(r.p[i]);
        if (a !== b) this.link(a, b, r.w, true, !r.o, false, r.n);
      }
    }
  }
  private id(p: P2) {
    const k = String(p);
    let i = this.ids.get(k);
    if (i === undefined) { i = this.nodes.length; this.nodes.push({ x: p[0], z: p[1], e: [] }); this.ids.set(k, i); }
    return i;
  }
  link(a: number, b: number, w: number, ab: boolean, ba: boolean, tunnel: boolean, name?: string) {
    const A = this.nodes[a], B = this.nodes[b];
    const len = tunnel ? 400 : Math.hypot(A.x - B.x, A.z - B.z);
    A.e.push({ to: b, len, w, legal: ab, tunnel, name });
    B.e.push({ to: a, len, w, legal: ba, tunnel, name });
  }
  /** Drops streets a car cannot physically pass (building passages, narrow gaps). */
  prune(walls: Walls) {
    this.nodes.forEach((node, i) => {
      node.e = node.e.filter((e) => {
        // Always test from the lower index, so both directions get the same verdict.
        const n = this.nodes[Math.min(i, e.to)], t = this.nodes[Math.max(i, e.to)];
        if (walls.ray(n.x, n.z, t.x, t.z) < 1) return false;
        for (let s = 0; s <= e.len; s += 2) {
          const k = s / e.len;
          if (walls.resolve({ x: n.x + (t.x - n.x) * k, z: n.z + (t.z - n.z) * k }, 1.2)) return false;
        }
        return true;
      });
    });
  }
  nearest(x: number, z: number, ok?: (n: GNode, i: number) => boolean) {
    let best = -1, d = Infinity;
    this.nodes.forEach((n, i) => {
      const q = (n.x - x) ** 2 + (n.z - z) ** 2;
      if (q < d && (!ok || ok(n, i))) { d = q; best = i; }
    });
    return best;
  }
  /** Distance from every node to `target` (binary-heap Dijkstra). */
  field(target: number, tunnels: boolean) {
    const dist = new Float64Array(this.nodes.length).fill(Infinity);
    const heap: [number, number][] = [[0, target]];
    dist[target] = 0;
    while (heap.length) {
      const top = heap[0], last = heap.pop()!;
      if (heap.length) {
        let i = 0;
        for (;;) {
          let c = 2 * i + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
          if (heap[c][0] >= last[0]) break;
          heap[i] = heap[c]; i = c;
        }
        heap[i] = last;
      }
      if (top[0] > dist[top[1]]) continue;
      for (const e of this.nodes[top[1]].e) {
        if (e.tunnel && !tunnels) continue;
        const nd = dist[top[1]] + e.len;
        if (nd >= dist[e.to]) continue;
        dist[e.to] = nd;
        let i = heap.push([nd, e.to]) - 1;
        while (i > 0) {
          const p = (i - 1) >> 1;
          if (heap[p][0] <= nd) break;
          heap[i] = heap[p]; heap[p] = [nd, e.to]; i = p;
        }
      }
    }
    return dist;
  }
  next(i: number, dist: Float64Array) {
    let best = -1;
    // A long link may end closer to the goal yet be a detour.
    let cost = Infinity;
    for (const e of this.nodes[i].e) if (dist[e.to] < dist[i] && dist[e.to] + e.len < cost) {
      cost = dist[e.to] + e.len;
      best = e.to;
    }
    return best;
  }
}

const CELL = 16;
type Seg = [number, number, number, number];

export class Walls {
  private grid = new Map<number, Seg[]>();
  private key = (cx: number, cz: number) => (cx + 500) * 1000 + cz + 500;

  private low = new WeakSet<Seg>();

  /** `low` walls (parapets) stop bodies but not the camera. */
  add(a: P2, b: P2, low = false) {
    const s: Seg = [a[0], a[1], b[0], b[1]];
    if (low) this.low.add(s);
    for (let cx = Math.floor(Math.min(a[0], b[0]) / CELL); cx <= Math.floor(Math.max(a[0], b[0]) / CELL); cx++) {
      for (let cz = Math.floor(Math.min(a[1], b[1]) / CELL); cz <= Math.floor(Math.max(a[1], b[1]) / CELL); cz++) {
        const k = this.key(cx, cz), l = this.grid.get(k);
        if (l) l.push(s); else this.grid.set(k, [s]);
      }
    }
  }
  /** Adds a ring in short pieces, leaving gaps where `skip` says a road passes. */
  addRing(ring: P2[], skip: (x: number, z: number) => boolean, low = false) {
    const kept: [P2, P2][] = [];
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4));
      const at = (t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      for (let k = 0; k < n; k++) {
        const p = at(k / n), q = at((k + 1) / n);
        if (skip((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)) continue;
        this.add(p, q, low);
        kept.push([p, q]);
      }
    });
    return kept;
  }
  /** Pushes a circle out of walls. Returns the hit normal, if any. */
  resolve(pos: { x: number; z: number }, r: number) {
    let hit: P2 | null = null;
    for (let pass = 0; pass < 2; pass++) {
      for (let cx = Math.floor((pos.x - r) / CELL); cx <= Math.floor((pos.x + r) / CELL); cx++) {
        for (let cz = Math.floor((pos.z - r) / CELL); cz <= Math.floor((pos.z + r) / CELL); cz++) {
          for (const s of this.grid.get(this.key(cx, cz)) ?? []) {
            const dx = s[2] - s[0], dz = s[3] - s[1];
            const t = Math.max(0, Math.min(1, ((pos.x - s[0]) * dx + (pos.z - s[1]) * dz) / (dx * dx + dz * dz || 1)));
            const nx = pos.x - s[0] - dx * t, nz = pos.z - s[1] - dz * t, d = Math.hypot(nx, nz);
            if (d >= r || d < 1e-5) continue;
            hit = [nx / d, nz / d];
            pos.x += hit[0] * (r - d);
            pos.z += hit[1] * (r - d);
          }
        }
      }
    }
    return hit;
  }
  /** Fraction (0..1) of the segment that is free of walls. */
  ray(x0: number, z0: number, x1: number, z1: number, overLow = false) {
    let best = 1;
    const dx = x1 - x0, dz = z1 - z0, steps = Math.ceil(Math.hypot(dx, dz) / 8) + 1;
    const seen = new Set<number>();
    for (let i = 0; i <= steps; i++) {
      const k = this.key(Math.floor((x0 + (dx * i) / steps) / CELL), Math.floor((z0 + (dz * i) / steps) / CELL));
      if (seen.has(k)) continue;
      seen.add(k);
      for (const s of this.grid.get(k) ?? []) {
        if (overLow && this.low.has(s)) continue;
        const ex = s[2] - s[0], ez = s[3] - s[1], den = dx * ez - dz * ex;
        if (Math.abs(den) < 1e-9) continue;
        const t = ((s[0] - x0) * ez - (s[1] - z0) * ex) / den;
        const u = ((s[0] - x0) * dz - (s[1] - z0) * dx) / den;
        if (t > 0 && t < best && u >= 0 && u <= 1) best = t;
      }
    }
    return best;
  }
}
