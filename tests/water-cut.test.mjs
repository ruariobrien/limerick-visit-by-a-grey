import { test, eq, ok, near, done } from './harness.mjs';
import { createWaterCut } from '../src/water-cut.js';

function rectangle(xmin, zmin, xmax, zmax) {
  return [[xmin, zmin], [xmax, zmin], [xmax, zmax], [xmin, zmax]];
}

function signedArea(ring) {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area / 2;
}

function totalArea(pieces) {
  let area = 0;
  for (const piece of pieces) area += signedArea(piece);
  return area;
}

function onSegment(x, z, a, b) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const cross = (x - a[0]) * dz - (z - a[1]) * dx;
  if (Math.abs(cross) > 1e-8) return false;
  return x >= Math.min(a[0], b[0]) - 1e-8 &&
    x <= Math.max(a[0], b[0]) + 1e-8 &&
    z >= Math.min(a[1], b[1]) - 1e-8 &&
    z <= Math.max(a[1], b[1]) + 1e-8;
}

function onRingEdge(x, z, ring) {
  for (let i = 0; i < ring.length; i++) {
    if (onSegment(x, z, ring[i], ring[(i + 1) % ring.length])) return true;
  }
  return false;
}

function pointInRing(x, z, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j];
    const b = ring[i];
    if (onSegment(x, z, a, b)) return true;
    if ((a[1] > z) !== (b[1] > z)) {
      const crossingX = a[0] + (z - a[1]) * (b[0] - a[0]) / (b[1] - a[1]);
      if (x < crossingX) inside = !inside;
    }
  }
  return inside;
}

function inWater(x, z, water) {
  for (const shape of water) {
    if (!pointInRing(x, z, shape.p)) continue;
    let inHole = false;
    for (const hole of shape.holes || []) {
      if (pointInRing(x, z, hole)) {
        inHole = true;
        break;
      }
    }
    if (!inHole) return true;
  }
  return false;
}

function checkGrid(pieces, ring, water, minX = 0, minZ = 0, maxX = 10, maxZ = 10) {
  const inputRings = [ring];
  for (const shape of water) {
    inputRings.push(shape.p);
    inputRings.push(...(shape.holes || []));
  }
  let checked = 0;

  for (let x = minX + 0.5; x < maxX; x += 1) {
    for (let z = minZ + 0.5; z < maxZ; z += 1) {
      // Piece boundaries include artificial horizontal cuts as well as input edges.
      if (inputRings.some(input => onRingEdge(x, z, input)) ||
          pieces.some(piece => onRingEdge(x, z, piece))) continue;

      const expected = pointInRing(x, z, ring) && !inWater(x, z, water);
      let count = 0;
      for (const piece of pieces) {
        if (pointInRing(x, z, piece)) count++;
      }
      ok(expected ? count === 1 : count === 0,
        `grid point ${x},${z}: expected ${expected ? 'one land piece' : 'no piece'}, got ${count}`);
      checked++;
    }
  }
  ok(checked > 0, 'grid check should include points');
}

function checkCut(water, ring, expectedArea, grid = [0, 0, 10, 10]) {
  const world = createWaterCut(water, [-20, -20, 20, 20]);
  const pieces = world.cut(ring);
  near(totalArea(pieces), expectedArea, 1e-7);
  for (const piece of pieces) {
    eq(piece.length, 4);
    ok(signedArea(piece) > 0, 'every cut piece should have positive area');
  }
  checkGrid(pieces, ring, water, ...grid);
  return pieces;
}

function checkQuayWaterSide(quays, water) {
  for (const quay of quays) {
    const dx = quay.b[0] - quay.a[0];
    const dz = quay.b[1] - quay.a[1];
    const length = Math.hypot(dx, dz);
    ok(length > 0, 'quay edge should have length');
    const x = (quay.a[0] + quay.b[0]) / 2 - dz / length * 0.1;
    const z = (quay.a[1] + quay.b[1]) / 2 + dx / length * 0.1;
    ok(inWater(x, z, water), `quay water-side probe failed at ${x},${z}`);
  }
}

test('flat ground gives positive four-corner pieces', () => {
  const ring = rectangle(0, 0, 10, 10);
  const pieces = checkCut([], ring, 100);
  eq(pieces.length, 1);
});

test('a pool in the middle leaves land on both sides', () => {
  const ring = rectangle(0, 0, 10, 10);
  const water = [{ p: rectangle(2, 2, 8, 8) }];
  const pieces = checkCut(water, ring, 64);
  eq(pieces.length, 4);
});

test('a pool with an island keeps the island as land', () => {
  const ring = rectangle(0, 0, 10, 10);
  const water = [{
    p: rectangle(1, 1, 9, 9),
    holes: [rectangle(4, 4, 6, 6)]
  }];
  checkCut(water, ring, 40);
});

test('water reaching over the ring edge is cut away', () => {
  const ring = rectangle(0, 0, 10, 10);
  const water = [{ p: rectangle(-2, 2, 5, 8) }];
  checkCut(water, ring, 70, [-1, -1, 11, 11]);
});

test('slanted water and ring crossings add the required z levels', () => {
  const ring = rectangle(0, 0, 10, 10);
  const water = [{ p: [[-2, 2], [6, 5], [-2, 8]] }];
  checkCut(water, ring, 86.5, [-1, -1, 11, 11]);
});

test('two pools sharing an edge leave no strip or quay between them', () => {
  const ring = rectangle(0, 0, 10, 10);
  const water = [
    { p: rectangle(2, 2, 5, 8) },
    { p: rectangle(5, 2, 8, 8) }
  ];
  checkCut(water, ring, 64);
  const quays = createWaterCut(water, [-20, -20, 20, 20]).quayEdges();
  eq(quays.length, 6);
  ok(quays.every(quay => quay.a[0] !== 5 || quay.b[0] !== 5),
    'the shared edge must not get a quay');
});

test('slanted ring and water edges are interpolated at each z level', () => {
  const triangle = [[0, 0], [10, 0], [0, 10]];
  const trianglePieces = checkCut([], triangle, 50);
  eq(trianglePieces.length, 1);

  const ring = rectangle(0, 0, 10, 10);
  const water = [{ p: [[2, 2], [8, 4], [2, 8]] }];
  checkCut(water, ring, 82);
});

test('a ring wound the other way gives the same cut', () => {
  const ring = rectangle(0, 0, 10, 10);
  const water = [{ p: rectangle(2, 2, 8, 8) }];
  checkCut(water, ring.slice().reverse(), 64);
});

test('a ring wholly in water gives no pieces', () => {
  const ring = rectangle(2, 2, 8, 8);
  const water = [{ p: rectangle(0, 0, 10, 10) }];
  const pieces = checkCut(water, ring, 0);
  eq(pieces, []);
});

test('a pool along the bounds has no quay on those sides', () => {
  const water = [{ p: rectangle(0, 0, 5, 5) }];
  const quays = createWaterCut(water, [0, 0, 10, 10]).quayEdges();
  eq(quays.length, 2);
  for (const quay of quays) {
    const onLeft = Math.abs(quay.a[0]) <= 0.01 && Math.abs(quay.b[0]) <= 0.01;
    const onBottom = Math.abs(quay.a[1]) <= 0.01 && Math.abs(quay.b[1]) <= 0.01;
    ok(!onLeft && !onBottom, 'bounds-side edge should be omitted');
  }
});

test('outer-ring quay direction follows water in both windings', () => {
  for (const reverse of [false, true]) {
    const ring = rectangle(2, 2, 8, 8);
    if (reverse) ring.reverse();
    const water = [{ p: ring }];
    const quays = createWaterCut(water, [0, 0, 10, 10]).quayEdges();
    eq(quays.length, 4);
    checkQuayWaterSide(quays, water);
  }
});

test('island quay direction follows water in both windings', () => {
  for (const reverse of [false, true]) {
    const hole = rectangle(4, 4, 6, 6);
    if (reverse) hole.reverse();
    const water = [{ p: rectangle(0, 0, 10, 10), holes: [hole] }];
    const quays = createWaterCut(water, [0, 0, 10, 10]).quayEdges();
    eq(quays.length, 4);
    checkQuayWaterSide(quays, water);
  }
});

test('invalid rings are skipped', () => {
  const world = createWaterCut([
    { p: null },
    { p: [[0, 0], [1, 0]] },
    { p: [[0, 0], [1, 0], [NaN, 1]] }
  ], [0, 0, 10, 10]);
  eq(world.cut([]), []);
  eq(world.cut(null), []);
  eq(world.cut([[0, 0], [1, 0]]), []);
  eq(world.cut([[0, 0], [1, 0], [Infinity, 1]]), []);
  eq(world.quayEdges(), []);
});

done();
