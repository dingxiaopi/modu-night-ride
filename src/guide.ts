import type { Graph, Walls } from './nav';

export interface Point {
  x: number;
  z: number;
}
export type Journey = { node: number; dist: Float64Array };
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

/** Snap to a road segment, then choose the cheaper end. Node-only snapping
 * reports zero halfway along the last block and draws a U-turn behind us. */
export function directions(graph: Graph, pos: Point, target: Journey, heading: number, walls?: Pick<Walls, 'ray'>) {
  const { nodes } = graph,
    { dist, node } = target;
  const direct = distance(pos, nodes[node]);
  let near = Infinity,
    metres = Infinity,
    first = node;
  for (let i = 0; i < nodes.length; i++) {
    if (!Number.isFinite(dist[i])) continue;
    const a = nodes[i],
      x = pos.x - a.x,
      z = pos.z - a.z;
    for (const e of a.e) {
      if (e.tunnel || e.to < i) continue;
      const b = nodes[e.to],
        dx = b.x - a.x,
        dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, (x * dx + z * dz) / (e.len * e.len || 1)));
      const off = Math.hypot(x - dx * t, z - dz * t);
      if (off > near + 0.01) continue;
      const left = t * e.len + dist[i],
        right = (1 - t) * e.len + dist[e.to];
      const cost = off + Math.min(left, right);
      if (off >= near - 0.01 && cost >= metres) continue;
      near = off;
      metres = cost;
      first = left < right ? i : e.to;
    }
  }
  const goal = nodes[node];
  const close = direct <= 24 && (!walls || walls.ray(pos.x, pos.z, goal.x, goal.z) === 1);
  if (close || first === node) {
    first = node;
    metres = direct;
  }
  // From a pavement or parallel alley, even the nearest centreline can be
  // behind a wall. Rejoin at a visible junction before tracing the route.
  if (!close && walls && walls.ray(pos.x, pos.z, nodes[first].x, nodes[first].z) < 1) {
    const join = graph.nearest(pos.x, pos.z, (p, i) =>
      Number.isFinite(dist[i]) && Math.abs(p.x - pos.x) < 120 && Math.abs(p.z - pos.z) < 120 &&
      walls.ray(pos.x, pos.z, p.x, p.z) === 1);
    if (join >= 0) {
      first = join;
      metres = distance(pos, nodes[join]) + dist[join];
    }
  }
  let hint = '',
    road = '',
    length = 0,
    prev = pos,
    from = heading;
  for (let i = first; i >= 0 && length < 250;) {
    const p = nodes[i],
      d = distance(prev, p);
    if (d > 3) {
      const to = Math.atan2(p.x - prev.x, p.z - prev.z);
      const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from));
      const bend = Math.abs(delta);
      // At the junction itself the incoming segment is effectively zero
      // metres. Keep using the rider's heading until the turn is made.
      if (bend > (i === first ? 1.98 : 0.68)) {
        const turn = bend > 2.6 ? '掉头' : delta > 0 ? '左转' : '右转';
        hint = (turn === '左转' ? '↰ ' : turn === '右转' ? '↱ ' : '↶ ') + (length >= 4 ? Math.round(length) + ' 米后' : '') + turn;
        if (turn !== '掉头' && i !== first) road = p.e.find(e => nodes[e.to] === prev)?.name ?? '';
        break;
      }
      from = to;
    }
    length += d;
    const next = graph.next(i, dist);
    if (p.e.some((e) => e.to === next && e.tunnel)) {
      hint = '↗ ' + Math.round(length) + ' 米后进入人民路隧道';
      break;
    }
    prev = p;
    i = next;
  }
  return { first, metres, hint: close ? '◎ 接近目的地，请减速' : hint ? hint + (road ? '进入' + road : '') : '↑ 沿黄线前进' };
}
