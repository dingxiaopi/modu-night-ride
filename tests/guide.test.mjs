import assert from 'node:assert/strict';
import test from 'node:test';
import { Graph } from '../src/nav.ts';
import { directions } from '../src/guide.ts';

const streets = (...paths) =>
  new Graph(
    paths.map((p) => ({ p, w: 8, k: 'street' })),
    { minX: -1000, maxX: 1000, minZ: -1000, maxZ: 1000 }
  );
const to = (graph, node) => ({ node, dist: graph.field(node, true) });

test('remaining metres are measured from the rider even on the last segment', () => {
  const g = streets([
    [0, 0],
    [100, 0],
  ]);
  const result = directions(g, { x: 88, z: 0 }, to(g, 1), Math.PI / 2);
  assert.equal(result.metres, 12);
  assert.match(result.hint, /减速/);
});

test('the route starts ahead even when the node behind is nearer', () => {
  for (const sign of [-1, 1]) {
    const g = streets([
      [0, 100],
      [0, 0],
      [sign * 80, 0],
    ]);
    const result = directions(g, { x: 0, z: 78 }, to(g, 2), Math.PI);
    assert.equal(result.first, 1);
    assert.equal(result.metres, 158);
    assert.ok(result.hint.endsWith('78 米后' + (sign > 0 ? '右转' : '左转')));
  }
});

test('next compares the complete route including the outgoing street', () => {
  const g = streets(
    [
      [0, 0],
      [0, 20],
      [0, 60],
    ],
    [
      [0, 0],
      [10, 60],
      [0, 60],
    ]
  );
  const { dist } = to(g, 2);
  assert.equal(dist[0], 60);
  assert.equal(g.next(0, dist), 1);
  assert.equal(g.next(2, dist), -1);
});

test('a wall between parallel lanes prevents the last-block shortcut', () => {
  const g = streets([
    [0, 0],
    [0, 80],
    [12, 80],
    [12, 0],
  ]);
  const result = directions(g, { x: 0, z: 5 }, to(g, 3), 0, { ray: () => 0.5 });
  assert.equal(result.metres, 167);
  assert.equal(result.first, 1);
});

test('a crossing uses tunnel length and gives directions to the entrance', () => {
  const g = streets(
    [
      [0, 0],
      [60, 0],
    ],
    [
      [660, 0],
      [730, 0],
    ]
  );
  g.link(1, 2, 8, true, true, true);
  const result = directions(g, { x: 10, z: 0 }, to(g, 3), Math.PI / 2);
  assert.equal(result.metres, 520);
  assert.match(result.hint, /50 米后进入人民路隧道/);
});

test('a turn stays on screen as the rider reaches the junction', () => {
  const g = streets([[0, 60], [0, 0], [-60, 0]]);
  const target = to(g, 2);
  for (const z of [2, 0]) {
    assert.match(directions(g, { x: 0, z }, target, Math.PI).hint, /左转/);
  }
  assert.doesNotMatch(directions(g, { x: -5, z: 0 }, target, -Math.PI / 2).hint, /左转/);
});

test('a nearby destination behind a wall requires a visible way back to the street', () => {
  const g = streets([[0, 0], [0, 40], [10, 40], [10, 0]]);
  const walls = { ray: (x, z, tx, tz) => tx === 10 && tz < 40 ? .5 : 1 };
  const nav = directions(g, { x: 6, z: 0 }, to(g, 3), Math.PI, walls);
  assert.equal(nav.first, 0);
  assert.equal(nav.metres, 96);
  assert.doesNotMatch(nav.hint, /减速/);
});

test('visitor paths reach a shop without adding a shortcut for traffic', () => {
  const base = streets([[0, 0], [0, 40]]);
  const path = { k: 'footway', w: 2, n: '南京东路', p: [[0, 40], [20, 40], [40, 40]] };
  const g = new Graph([path], { minX: -100, maxX: 100, minZ: -100, maxZ: 100 }, base);
  const nav = directions(g, { x: 0, z: 10 }, to(g, 3), 0);
  assert.equal(nav.metres, 70);
  assert.match(nav.hint, /30 米后左转进入南京东路/);
  assert.equal(base.nodes.length, 2);
  assert.equal(base.nodes[1].e.length, 1);
});
