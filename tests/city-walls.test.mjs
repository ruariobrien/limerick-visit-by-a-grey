import { test, eq, ok, near, done } from './harness.mjs';
import { cityWallPieces } from '../src/city-walls.js';
import { pointInRing, distToSegment } from '../src/collision.js';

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

test('a clear wall gives one piece with a 1.4 m wide footprint', () => {
  const pieces = cityWallPieces({ walls: [{ p: [[0, 0], [10, 0]] }] });
  eq(pieces.length, 1);
  eq(pieces[0].a, [0, 0]);
  eq(pieces[0].b, [10, 0]);
  eq(pieces[0].p.length, 4);
  near(signedArea(pieces[0].p), 14);
  ok(signedArea(pieces[0].p) > 0, 'footprint winding should be positive');
  near(Math.hypot(
    pieces[0].p[0][0] - pieces[0].p[3][0],
    pieces[0].p[0][1] - pieces[0].p[3][1]
  ), 1.4);
});

test('a right-angle road leaves a nine metre opening', () => {
  const pieces = cityWallPieces({
    walls: [{ p: [[-10, 0], [10, 0]] }],
    roads: [{ p: [[0, -10], [0, 10]], w: 6 }]
  });
  eq(pieces.length, 2);
  const opening = pieces[1].a[0] - pieces[0].b[0];
  ok(opening >= 9 && opening <= 9.5, `opening was ${opening}`);
});

test('a diagonal road keeps every footprint clear of its allowance', () => {
  const road = { p: [[-10, -10], [10, 10]], w: 6 };
  const pieces = cityWallPieces({
    walls: [{ p: [[-10, 0], [10, 0]] }],
    roads: [road]
  });
  eq(pieces.length, 2);
  for (const piece of pieces) {
    for (let i = 0; i < piece.p.length; i++) {
      const a = piece.p[i];
      const b = piece.p[(i + 1) % piece.p.length];
      for (let j = 0; j <= 20; j++) {
        const t = j / 20;
        const x = a[0] + (b[0] - a[0]) * t;
        const z = a[1] + (b[1] - a[1]) * t;
        const distance = distToSegment(
          x, z, road.p[0][0], road.p[0][1], road.p[1][0], road.p[1][1]
        );
        ok(distance >= 3.5 - 1e-9, `footprint came within ${distance} m of road`);
      }
    }
  }
});

test('a wall ending in water stops before the water', () => {
  const pieces = cityWallPieces({
    walls: [{ p: [[0, 0], [10, 0]] }],
    water: [{ p: rectangle(8, -5, 20, 5) }]
  });
  eq(pieces.length, 1);
  near(pieces[0].b[0], 7.75);
  ok(pieces[0].b[0] < 8, 'piece should end before the water');
});

test('a building leaves a gap in the wall', () => {
  const pieces = cityWallPieces({
    walls: [{ p: [[0, 0], [10, 0]] }],
    buildings: [{ p: rectangle(4, -2, 6, 2) }]
  });
  eq(pieces.length, 2);
  ok(pieces[0].b[0] < 4, 'first piece should stop at the building');
  ok(pieces[1].a[0] > 6, 'second piece should start after the building');
});

test('a bend extends both footprints into the corner', () => {
  const pieces = cityWallPieces({
    walls: [{ p: [[0, 0], [10, 0], [10, 10]] }]
  });
  eq(pieces.length, 2);
  near(pieces[0].b[0], 10.7);
  near(pieces[1].a[1], -0.7);
  ok(pointInRing(10.5, 0, pieces[0].p), 'first footprint should reach the corner');
  ok(pointInRing(10.5, 0, pieces[1].p), 'second footprint should reach the corner');
});

test('a closed square wall overlaps at all four corners', () => {
  const pieces = cityWallPieces({
    walls: [{ p: [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]] }]
  });
  eq(pieces.length, 4);
  const expected = [
    { a: [-0.7, 0], b: [10.7, 0] },
    { a: [10, -0.7], b: [10, 10.7] },
    { a: [10.7, 10], b: [-0.7, 10] },
    { a: [0, 10.7], b: [0, -0.7] }
  ];
  for (let i = 0; i < pieces.length; i++) {
    near(pieces[i].a[0], expected[i].a[0]);
    near(pieces[i].a[1], expected[i].a[1]);
    near(pieces[i].b[0], expected[i].b[0]);
    near(pieces[i].b[1], expected[i].b[1]);
  }
  const corners = [
    { point: [-0.5, -0.5], pieces: [0, 3] },
    { point: [10.5, -0.5], pieces: [0, 1] },
    { point: [10.5, 10.5], pieces: [1, 2] },
    { point: [-0.5, 10.5], pieces: [2, 3] }
  ];
  for (const corner of corners) {
    for (const index of corner.pieces) {
      ok(pointInRing(corner.point[0], corner.point[1], pieces[index].p),
        `corner ${corner.point} should be covered by piece ${index}`);
    }
  }
});

test('a wall shorter than one metre gives no pieces', () => {
  eq(cityWallPieces({ walls: [{ p: [[0, 0], [0.8, 0]] }] }), []);
});

test('empty, missing, and degenerate data give no pieces', () => {
  eq(cityWallPieces(), []);
  eq(cityWallPieces({}), []);
  eq(cityWallPieces({ walls: [] }), []);
  eq(cityWallPieces({ walls: [null, {}, { p: [[0, 0], [0.005, 0]] }] }), []);
});

done();
