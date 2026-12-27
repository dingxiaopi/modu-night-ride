import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { roadGrid, segDist, waterTest } from '../src/nav.ts';

const map = JSON.parse(readFileSync(new URL('../public/map.json', import.meta.url), 'utf8'));

// Reference checks intentionally visit every edge, independent of the spatial index.
function inside(x, z, ring) {
  let wet = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x0, z0] = ring[i], [x1, z1] = ring[j];
    if (z0 > z !== z1 > z && x < (x1 - x0) * (z - z0) / (z1 - z0) + x0) wet = !wet;
  }
  return wet;
}

test('water strips agree with full polygon tests at every shoreline vertex and on both sides', () => {
  const wet = waterTest(map.water);
  for (const ring of map.water) for (const [x, z] of ring) {
    for (const dx of [-0.2, 0, 0.2]) for (const dz of [-0.2, 0, 0.2]) {
      const expected = map.water.some(r => inside(x + dx, z + dz, r));
      assert.equal(wet(x + dx, z + dz), expected, `shoreline at ${x + dx}, ${z + dz}`);
    }
  }
});

test('overlapping waterways stay wet on both sides of a cell boundary', () => {
  const wet = waterTest([
    [[-40, -48], [0, -48], [0, 48], [-40, 48]],
    [[-10, -36], [20, -36], [20, 36], [-10, 36]],
  ]);
  for (const z of [-24, 0, 24]) {
    for (const x of [-24, -5, 10]) assert.equal(wet(x, z), true);
    assert.equal(wet(25, z), false);
  }
  assert.equal(wet(0, 96), false);
});

test('road grid preserves road width, extra clearance and original segment order', () => {
  const ways = [
    { w: 8, p: [[-50, -27], [54, -27], [54, 54]] },
    { w: 6, p: [[-30, -32], [48, 48]] },
  ];
  const index = roadGrid(ways, way => way.w / 2, 4);
  const all = ways.flatMap(w => w.p.slice(1).map((b, i) => ({ a: w.p[i], b, r: w.w / 2 })));
  for (let x = -60; x <= 66; x += 2) for (let z = -42; z <= 64; z += 2) {
    for (const extra of [0, 0.16, 4]) {
      const near = ({ a, b, r }) => segDist(x, z, a, b) < r + extra;
      assert.deepEqual(index.at(x, z).filter(near), all.filter(near));
    }
  }
});
