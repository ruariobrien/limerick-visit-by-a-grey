import { test, eq, ok, near, done } from './harness.mjs';
import { createTerrain, cutTriangles } from '../src/terrain-logic.js';

const realData = JSON.parse(read('data/terrain.json'));

const grid3 = {
  x: 0, z: 0, step: 10, nx: 3, nz: 3,
  h: [0, 100, 200, 300, 400, 500, 600, 700, 800]
};
const grid4 = {
  x: 0, z: 0, step: 10, nx: 4, nz: 4,
  h: [0, 100, 250, 400, 200, 350, 500, 650, 450, 600, 750, 900, 700, 850, 1000, 1150]
};

function throws(fn) {
  let error = null;
  try { fn(); } catch (caught) { error = caught; }
  ok(error instanceof Error && error.message.length > 0, 'expected a clear Error');
}

function expand(positions, added) {
  const p = positions.slice();
  for (let i = 0; i < added.length; i += 3) {
    const a = added[i] * 3;
    const b = added[i + 1] * 3;
    const t = added[i + 2];
    p.push(
      p[a] + (p[b] - p[a]) * t,
      p[a + 1] + (p[b + 1] - p[a + 1]) * t,
      p[a + 2] + (p[b + 2] - p[a + 2]) * t
    );
  }
  return p;
}

function area(p, a, b, c) {
  return ((p[b * 3] - p[a * 3]) * (p[c * 3 + 2] - p[a * 3 + 2]) -
    (p[b * 3 + 2] - p[a * 3 + 2]) * (p[c * 3] - p[a * 3])) / 2;
}

function area3D(p, a, b, c) {
  const abx = p[b * 3] - p[a * 3];
  const aby = p[b * 3 + 1] - p[a * 3 + 1];
  const abz = p[b * 3 + 2] - p[a * 3 + 2];
  const acx = p[c * 3] - p[a * 3];
  const acy = p[c * 3 + 1] - p[a * 3 + 1];
  const acz = p[c * 3 + 2] - p[a * 3 + 2];
  return Math.hypot(
    aby * acz - abz * acy,
    abz * acx - abx * acz,
    abx * acy - aby * acx
  ) / 2;
}

function randomGenerator(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function originalWeights(p, id, triangle) {
  const ax = triangle[0], ay = triangle[1], az = triangle[2];
  const abx = triangle[3] - ax, aby = triangle[4] - ay, abz = triangle[5] - az;
  const acx = triangle[6] - ax, acy = triangle[7] - ay, acz = triangle[8] - az;
  const apx = p[id * 3] - ax, apy = p[id * 3 + 1] - ay, apz = p[id * 3 + 2] - az;
  const dot = (a, b, c, d, e, f) => a * d + b * e + c * f;
  const d00 = dot(abx, aby, abz, abx, aby, abz);
  const d01 = dot(abx, aby, abz, acx, acy, acz);
  const d11 = dot(acx, acy, acz, acx, acy, acz);
  const d20 = dot(apx, apy, apz, abx, aby, abz);
  const d21 = dot(apx, apy, apz, acx, acy, acz);
  const denominator = d00 * d11 - d01 * d01;
  ok(Math.abs(denominator) > 1e-12, 'the original triangle must have area');
  const v = (d11 * d20 - d01 * d21) / denominator;
  const w = (d00 * d21 - d01 * d20) / denominator;
  return [1 - v - w, v, w];
}

function checkPieceSurface(p, ids, triangle, terrain) {
  const weights = ids.map(id => originalWeights(p, id, triangle));
  const samples = [
    [0, 1, 2].map(() => 1 / 3),
    [0.5, 0.5, 0],
    [0.5, 0, 0.5],
    [0, 0.5, 0.5]
  ];
  for (const sample of samples) {
    let x = 0, y = 0, z = 0, lifted = 0, originalY = 0;
    const original = [triangle[1], triangle[4], triangle[7]];
    for (let i = 0; i < 3; i++) {
      const id = ids[i];
      x += p[id * 3] * sample[i];
      y += p[id * 3 + 1] * sample[i];
      z += p[id * 3 + 2] * sample[i];
      lifted += (p[id * 3 + 1] + terrain.heightAt(p[id * 3], p[id * 3 + 2])) * sample[i];
      for (let j = 0; j < 3; j++) originalY += weights[i][j] * original[j] * sample[i];
    }
    near(lifted, originalY + terrain.heightAt(x, z), 1e-6);
    ok(Number.isFinite(y), 'sample must be finite');
  }
}

function onSegment(p, id, a, b) {
  const x = p[id * 3], z = p[id * 3 + 2];
  const ax = p[a * 3], az = p[a * 3 + 2];
  const bx = p[b * 3], bz = p[b * 3 + 2];
  const dx = bx - ax, dz = bz - az;
  const length = Math.hypot(dx, dz);
  const cross = (x - ax) * dz - (z - az) * dx;
  const along = ((x - ax) * dx + (z - az) * dz) / (length * length);
  return Math.abs(cross) <= 1e-6 * length && along >= -1e-7 && along <= 1 + 1e-7;
}

function sharedPoints(positions, indices, data) {
  const cut = cutTriangles(positions, indices, data);
  const p = expand(positions, cut.added);
  const points = new Set();
  for (const id of cut.indices) {
    if (onSegment(p, id, 0, 2)) {
      points.add(Math.round(p[id * 3] * 1e6) + ',' + Math.round(p[id * 3 + 2] * 1e6));
    }
  }
  return [...points].sort();
}

test('heightAt interpolates both triangles, clamps, and validates data', () => {
  const terrain = createTerrain(grid3);
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 3; i++) {
      eq(terrain.heightAt(i * 10, j * 10), grid3.h[j * 3 + i] / 100);
    }
  }
  near(terrain.heightAt(2, 3), 1.1);
  near(terrain.heightAt(8, 7), 2.9);
  near(terrain.heightAt(4, 6 - 1e-8), terrain.heightAt(4, 6 + 1e-8), 1e-6);
  near(terrain.heightAt(-100, 15), terrain.heightAt(0, 15));
  near(terrain.heightAt(100, 15), terrain.heightAt(20, 15));
  near(terrain.heightAt(5, -100), terrain.heightAt(5, 0));
  near(terrain.heightAt(5, 100), terrain.heightAt(5, 20));
  eq(terrain.heightAt(NaN, 0), 0);
  eq(terrain.heightAt(0, Infinity), 0);
  throws(() => createTerrain(null));
  throws(() => createTerrain({ ...grid3, h: grid3.h.slice(1) }));
  throws(() => createTerrain({ ...grid3, nx: 4 }));
});

test('the real terrain grid has the expected dimensions and heights', () => {
  const data = realData;
  eq(data.nx, 50);
  eq(data.nz, 54);
  eq(data.h.length, 50 * 54);
  let minimum = Infinity;
  let maximum = -Infinity;
  for (const height of data.h) {
    minimum = Math.min(minimum, height);
    maximum = Math.max(maximum, height);
  }
  ok(minimum >= 0 && maximum <= 2500, `height range was ${minimum}..${maximum} cm`);
  const terrain = createTerrain(data);
  near(terrain.heightAt(0, 0), 0);
  ok(terrain.heightAt(-424, 1199) > 8);
});

test('a triangle inside one half square is unchanged', () => {
  const positions = [1, 2, 1, 4, 2, 1, 1, 2, 4];
  const cut = cutTriangles(positions, [0, 1, 2], grid4);
  eq(cut.indices, [0, 1, 2]);
  eq(cut.added, []);
});

test('a large triangle is partitioned without changing area or turning', () => {
  const positions = [-100, 0, -100, 200, 0, -100, -100, 0, 200];
  const cut = cutTriangles(positions, [0, 1, 2], grid4);
  const p = expand(positions, cut.added);
  const originalArea = area(p, 0, 1, 2);
  let sum = 0;
  for (let i = 0; i < cut.indices.length; i += 3) {
    const a = cut.indices[i], b = cut.indices[i + 1], c = cut.indices[i + 2];
    const pieceArea = area(p, a, b, c);
    ok(pieceArea > 0, `piece turned the wrong way: ${pieceArea}`);
    sum += pieceArea;
    const points = [a, b, c].map(id => ({
      u: p[id * 3] / 10,
      w: p[id * 3 + 2] / 10
    }));
    const us = points.map(v => v.u), ws = points.map(v => v.w);
    const minU = Math.min(...us), maxU = Math.max(...us);
    const minW = Math.min(...ws), maxW = Math.max(...ws);
    const inside = minU >= -1e-6 && maxU <= 3 + 1e-6 &&
      minW >= -1e-6 && maxW <= 3 + 1e-6;
    for (let k = 0; k < 4; k++) {
      ok(!(minU < k - 1e-6 && maxU > k + 1e-6), `piece crosses u=${k}`);
      ok(!(minW < k - 1e-6 && maxW > k + 1e-6), `piece crosses w=${k}`);
    }
    if (inside) {
      const sums = points.map(v => v.u + v.w);
      const minS = Math.min(...sums), maxS = Math.max(...sums);
      for (let k = 1; k <= 5; k++) {
        ok(!(minS < k - 1e-6 && maxS > k + 1e-6), `piece crosses u+w=${k}`);
      }
    }
  }
  near(sum, originalArea, 1e-6);
  for (let i = 0; i < cut.added.length; i += 3) {
    const n = positions.length / 3 + i / 3;
    ok(cut.added[i] < n && cut.added[i + 1] < n, 'added corners must refer backwards');
    ok(cut.added[i + 2] >= 0 && cut.added[i + 2] <= 1, 'added t must be in [0, 1]');
  }
});

test('lifted random and upright pieces follow heightAt', () => {
  const terrain = createTerrain(grid4);
  const random = randomGenerator(918273);
  for (let n = 0; n < 300; n++) {
    const triangle = [];
    const upright = n % 7 === 0;
    const fixedZ = -20 + random() * 70;
    for (let corner = 0; corner < 3; corner++) {
      triangle.push(-25 + random() * 80, -5 + random() * 20,
        upright ? fixedZ : -25 + random() * 80);
    }
    const cut = cutTriangles(triangle, [0, 1, 2], grid4);
    const p = expand(triangle, cut.added);
    for (let i = 0; i < cut.indices.length; i += 3) {
      checkPieceSurface(p, cut.indices.slice(i, i + 3), triangle, terrain);
    }
  }
});

test('neighbouring triangles receive the same points on their shared edge', () => {
  const positions = [0, 0, 0, 25, 0, 5, 5, 0, 25, -10, 0, 10];
  const first = sharedPoints(positions, [0, 1, 2], grid4);
  const second = sharedPoints(positions, [0, 2, 3], grid4);
  eq(first, second);
  ok(first.length > 2, 'the shared edge should have been cut');
});

test('corners and edges on grid lines do not make slivers', () => {
  const cases = [
    [10, 0, 0, 20, 0, 0, 0, 0, 10],
    [0, 0, 0, 10, 0, 0, 0, 0, 10],
    [10, 0, 0, 20, 0, 0, 10, 0, 10]
  ];
  for (const positions of cases) {
    const cut = cutTriangles(positions, [0, 1, 2], grid4);
    const p = expand(positions, cut.added);
    for (let i = 0; i < cut.indices.length; i += 3) {
      ok(Math.abs(area(p, cut.indices[i], cut.indices[i + 1], cut.indices[i + 2])) >= 1e-9,
        'a sliver was emitted');
    }
  }
  const point = [2, 0, 2, 2, 4, 2, 2, 8, 2];
  const cut = cutTriangles(point, [0, 1, 2], grid4);
  eq(cut.indices, [0, 1, 2]);
  eq(cut.added, []);
});

test('a triangle reaching past the real grid keeps its projected area', () => {
  const positions = [-3000, 0, 0, 3000, 0, 100, 0, 0, 4000];
  const originalArea = area(positions, 0, 1, 2);
  const cut = cutTriangles(positions, [0, 1, 2], realData);
  const p = expand(positions, cut.added);
  let sum = 0;
  for (let i = 0; i < cut.indices.length; i += 3) {
    sum += area(p, cut.indices[i], cut.indices[i + 1], cut.indices[i + 2]);
  }
  ok(Math.abs(sum - originalArea) / Math.abs(originalArea) < 1e-6,
    `projected area changed from ${originalArea} to ${sum}`);
});

test('rounded upright triangles keep their 3D area on the real grid', () => {
  const random = randomGenerator(123456);
  const centerX = realData.x + (realData.nx - 1) * realData.step / 2;
  const centerZ = realData.z + (realData.nz - 1) * realData.step / 2;
  for (let n = 0; n < 2000; n++) {
    const x = centerX + (random() - 0.5) * 20;
    const z = centerZ + (random() - 0.5) * 20;
    const angle = random() * Math.PI * 2;
    const length = 5 + random() * 60;
    const dx = Math.cos(angle) * length / 2;
    const dz = Math.sin(angle) * length / 2;
    const positions = [
      x - dx, 0, z - dz,
      x + dx, 0, z + dz,
      x, 9, z
    ].map(value => Math.fround(value));
    const originalArea = area3D(positions, 0, 1, 2);
    const cut = cutTriangles(positions, [0, 1, 2], realData);
    const p = expand(positions, cut.added);
    let sum = 0;
    for (let i = 0; i < cut.indices.length; i += 3) {
      sum += area3D(p, cut.indices[i], cut.indices[i + 1], cut.indices[i + 2]);
    }
    ok(Math.abs(sum - originalArea) <= 0.01,
      `triangle ${n}: 3D area changed from ${originalArea} to ${sum}`);
  }
});

done();
