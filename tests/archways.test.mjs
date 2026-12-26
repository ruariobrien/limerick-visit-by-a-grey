import { test, eq, ok, near, done } from './harness.mjs';
import { findArchways } from '../src/archways-logic.js';

const square = [[0, 0], [10, 0], [10, 10], [0, 10]];

function lane(p, w = 4) {
  return { p, w, t: 1 };
}

function city(ring = square, road = lane([[-5, 5], [15, 5]]), buildings) {
  return {
    buildings: buildings || [{ id: 'b', h: 8, k: 'house', p: ring }],
    roads: [road]
  };
}

function assertArch(arch, x, z, nx, nz, at, width = 4) {
  near(arch.x, x);
  near(arch.z, z);
  near(arch.nx, nx);
  near(arch.nz, nz);
  near(arch.width, width);
  near(arch.at, at);
  near(Math.hypot(arch.nx, arch.nz), 1);
}

test('a straight lane through a square gets two outward archways', () => {
  const arches = findArchways(city());
  eq(arches.length, 2);
  assertArch(arches[0], 0, 5, -1, 0, 5);
  assertArch(arches[1], 10, 5, 1, 0, 15);
  eq(arches[0].building, 'b');
  eq(arches[0].lane, 0);
});

test('reversing a building ring does not reverse the archways', () => {
  const forward = findArchways(city());
  const reverse = findArchways(city(square.slice().reverse()));
  eq(reverse.length, 2);
  for (let i = 0; i < 2; i++) {
    near(reverse[i].x, forward[i].x);
    near(reverse[i].z, forward[i].z);
    near(reverse[i].nx, forward[i].nx);
    near(reverse[i].nz, forward[i].nz);
    near(reverse[i].at, forward[i].at);
  }
});

test('two edges meeting at an extra corner make one crossing', () => {
  const ring = [[0, 0], [5, 0], [10, 0], [10, 10], [0, 10]];
  const arches = findArchways(city(ring, lane([[5, -5], [5, 15]])));
  eq(arches.length, 2);
  assertArch(arches[0], 5, 0, 0, -1, 5);
  assertArch(arches[1], 5, 10, 0, 1, 15);
});

test('a lane along a wall does not make an archway', () => {
  eq(findArchways(city(square, lane([[0, 0], [10, 0]]))), []);
  eq(findArchways(city(square, lane([[-5, 0], [15, 0]]))), []);
});

test('a lane ending inside gets only the wall it crosses', () => {
  const arches = findArchways(city(square, lane([[-5, 5], [5, 5]])));
  eq(arches.length, 1);
  assertArch(arches[0], 0, 5, -1, 0, 5);
});

test('touching buildings each get their own pair of archways', () => {
  const other = square.map(p => [p[0] + 10, p[1]]);
  const buildings = [
    { id: 'a', h: 8, k: 'house', p: square },
    { id: 'b', h: 8, k: 'house', p: other }
  ];
  const arches = findArchways(city(square, lane([[-5, 5], [25, 5]]), buildings));
  eq(arches.length, 4);
  for (const id of ['a', 'b']) {
    const pair = arches.filter(arch => arch.building === id);
    eq(pair.length, 2);
    near(pair[0].nx, -1);
    near(pair[1].nx, 1);
  }
  const shared = arches.filter(arch => arch.x === 10);
  eq(shared.length, 2);
  ok(shared.some(arch => arch.building === 'a' && arch.nx === 1));
  ok(shared.some(arch => arch.building === 'b' && arch.nx === -1));
});

test('roof outlines and empty cities are ignored', () => {
  const roof = [{ id: 'roof', h: 8, k: 'roof', p: square }];
  eq(findArchways(city(square, lane([[-5, 5], [15, 5]]), roof)), []);
  eq(findArchways({}), []);
  eq(findArchways({ buildings: [], roads: [] }), []);
});

test('lane widths are clamped to the archway opening limits', () => {
  const narrow = findArchways(city(square, lane([[-5, 5], [15, 5]], 2.2)));
  const wide = findArchways(city(square, lane([[-5, 5], [15, 5]], 7)));
  eq(narrow.length, 2);
  eq(wide.length, 2);
  near(narrow[0].width, 2.4);
  near(narrow[1].width, 2.4);
  near(wide[0].width, 5);
  near(wide[1].width, 5);
});

test('only roads marked as lanes are searched', () => {
  const road = { p: [[-5, 5], [15, 5]], w: 4 };
  eq(findArchways(city(square, road)), []);
});

test('a lane a hair off a wall is not treated as running along it', () => {
  const arches = findArchways(city(square, lane([[-5, 1e-9], [15, 1e-9]])));
  eq(arches.length, 2);
  near(arches[0].x, 0);
  near(arches[0].z, 1e-9);
  near(arches[1].x, 10);
  near(arches[1].z, 1e-9);
});

test('a stepped wall brings the street arch forward to the step', () => {
  const ring = [[0, 0], [5, 0], [5, -0.3], [10, -0.3], [10, 10], [0, 10]];
  const arches = findArchways(city(ring, lane([[5, -5], [5, 15]])));
  const street = arches.find(arch => arch.at === 5);
  ok(street);
  near(street.forward, 0.3, 0.01);
  near(street.z + street.nz * street.forward, -0.3, 0.01);
});

test('a flat wall needs no forward offset', () => {
  const arches = findArchways(city());
  eq(arches.length, 2);
  for (const arch of arches) near(arch.forward, 0);
});

test('a neighbouring wall farther forward counts toward the offset', () => {
  const neighbour = {
    id: 'neighbour', h: 8, k: 'house',
    p: [[-5, 0], [-0.2, 0], [-0.2, 10], [-5, 10]]
  };
  const main = { id: 'main', h: 8, k: 'house', p: square };
  const arches = findArchways(city(square, lane([[-5, 5], [15, 5]]), [main, neighbour]));
  const arch = arches.find(item => item.building === 'main' && item.x === 0);
  ok(arch);
  near(arch.forward, 0.2, 0.01);
});

done();
