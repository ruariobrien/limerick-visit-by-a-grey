import { test, ok, near, done } from './harness.mjs';
import { createCollision, distToSegment } from '../src/collision.js';
import {
  RIVER_STEPS, toWorld, toLocal, stepRoads, stepEntrances, stepRailings, heightAt
} from '../src/river-steps-logic.js';

const place = RIVER_STEPS[0];
const radius = 0.35;

function ring(s0, s1, t0, t1) {
  return [
    toWorld(place, s0, t0), toWorld(place, s1, t0),
    toWorld(place, s1, t1), toWorld(place, s0, t1)
  ];
}

function makeWorld() {
  const [x, z] = place.origin;
  return createCollision({
    bounds: [x - 30, z - 30, x + 30, z + 30],
    water: [{ p: ring(-40, 60, 0, 60) }],
    roads: stepRoads().slice(0, 1)
  }, stepRailings().slice(0, 4));
}

function walk(world, points, step = 0.04) {
  let x = points[0][0];
  let z = points[0][1];
  ok(world.canStand(x, z, radius), 'walk start should be standable');
  for (let i = 0; i + 1 < points.length; i++) {
    const startX = x;
    const startZ = z;
    const end = points[i + 1];
    const dx = end[0] - startX;
    const dz = end[1] - startZ;
    const length = Math.hypot(dx, dz);
    const count = Math.ceil(length / step);
    for (let j = 1; j <= count; j++) {
      const distance = Math.min(j * step, length);
      const nextX = startX + dx * distance / length;
      const nextZ = startZ + dz * distance / length;
      const result = world.move(x, z, nextX - x, nextZ - z, radius);
      x = result.x;
      z = result.z;
      ok(world.canStand(x, z, radius), 'walk should remain standable');
    }
    near(x, end[0]);
    near(z, end[1]);
  }
}

function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

test('local and world coordinates round-trip at every place', () => {
  for (const place of RIVER_STEPS) {
    for (const [s, t] of [[0, 0], [3.2, 1.7], [-4.1, 8.3]]) {
      const [x, z] = toWorld(place, s, t);
      const local = toLocal(place, x, z);
      near(local[0], s);
      near(local[1], t);
    }
  }
});

test('step entrances leave kerb gaps at every place', () => {
  const entrances = stepEntrances();
  ok(entrances.length === RIVER_STEPS.length && entrances.length === 5, 'there should be five step entrances');
  for (let i = 0; i < RIVER_STEPS.length; i++) {
    const place = RIVER_STEPS[i];
    const [a, b] = entrances[i].p;
    const distance = s => {
      const [x, z] = toWorld(place, s, -0.25);
      return distToSegment(x, z, a[0], a[1], b[0], b[1]);
    };
    for (const s of [0, 0.5, 1, 1.5, 2]) {
      ok(distance(s) <= 1.1, 'entrance points should be within the kerb gap');
    }
    for (const s of [-0.5, 2.5]) {
      ok(distance(s) > 1.1, 'points outside the entrance should be beyond the kerb gap');
    }
  }
});

test('river-step heights follow the slope, landing and river', () => {
  const at = (s, t) => heightAt(...toWorld(place, s, t));
  near(at(1, 1.1), 0);
  near(at(2, 1.1), 0);
  near(at(4.4, 1.1), -1.36);
  near(at(6.8, 1.1), -2.72);
  near(at(12, 1.1), -2.72);
  near(at(10, -0.5), 0);
  near(at(10, 5), -2.72);
  near(heightAt(10000, 10000), 0);
  near(heightAt(NaN, 0), 0);
  ok(!Object.is(at(2, 1.1), -0), 'height should not be negative zero');
});

test('the Thomond steps can be walked out onto the landing and back', () => {
  const world = makeWorld();
  const points = [[1, -1.5], [1, 1.1], [16.4, 1.1], [1, 1.1], [1, -1.5]]
    .map(([s, t]) => toWorld(place, s, t));
  walk(world, points);
});

test('the quay railing prevents crossings at the landing', () => {
  const world = makeWorld();
  for (const [start, end, riverSide] of [
    [[10, 1], [10, -1.5], true],
    [[10, -1.5], [10, 1], false]
  ]) {
    const a = toWorld(place, ...start);
    const b = toWorld(place, ...end);
    ok(world.canStand(a[0], a[1], radius), 'crossing start should be standable');
    const result = world.move(a[0], a[1], b[0] - a[0], b[1] - a[1], radius);
    const local = toLocal(place, result.x, result.z);
    ok(riverSide ? local[1] > 0.3 : local[1] < -0.4,
      'the railing should stop the crossing');
    ok(world.canStand(result.x, result.z, radius), 'crossing result should be standable');
  }
});

test('low railings block feet but not the camera, including overlaps', () => {
  const centre = toWorld(place, 8.5, 1);
  const low = createCollision({}, [{ p: ring(8, 9, 0.8, 1.2), low: true }]);
  ok(!low.inSolid(centre[0], centre[1]), 'camera should see over a railing');
  ok(!low.canStand(centre[0], centre[1], radius), 'railing should block feet');

  const solid = createCollision({}, [{ p: ring(8, 9, 0.8, 1.2) }]);
  ok(solid.inSolid(centre[0], centre[1]), 'ordinary solid should block the camera');

  const overlap = createCollision({}, [
    { p: ring(8, 9, 0.8, 1.2), low: true },
    { p: ring(8.4, 8.6, 0.9, 1.1) }
  ]);
  ok(overlap.inSolid(centre[0], centre[1]), 'an overlapping solid should still block');
});

test('200 seeded walks stay standable with smooth heights', () => {
  const world = makeWorld();
  const configurations = [
    { start: [1, 1.1], step: 0.04 },
    { start: [1, 1.1], step: 0.12 },
    { start: [12, 1.1], step: 0.04 },
    { start: [12, 1.1], step: 0.12 }
  ];
  for (let walkIndex = 0; walkIndex < 200; walkIndex++) {
    const configuration = configurations[walkIndex % configurations.length];
    const random = seeded((0x51f15e + walkIndex * 0x9e3779b1) >>> 0);
    let current = toWorld(place, ...configuration.start);
    ok(world.canStand(current[0], current[1], radius), 'random walk start should be standable');
    let previousHeight = heightAt(current[0], current[1]);
    for (let i = 0; i < 2000; i++) {
      const angle = random() * Math.PI * 2;
      const ds = Math.cos(angle) * configuration.step;
      const dt = Math.sin(angle) * configuration.step;
      const dx = ds * place.along[0] + dt * place.out[0];
      const dz = ds * place.along[1] + dt * place.out[1];
      const result = world.move(current[0], current[1], dx, dz, radius);
      const distance = Math.hypot(result.x - current[0], result.z - current[1]);
      const nextHeight = heightAt(result.x, result.z);
      ok(world.canStand(result.x, result.z, radius), 'random walk should remain standable');
      ok(Math.abs(nextHeight - previousHeight) <= 0.6 * distance + 0.001,
        'random walk height should change smoothly');
      current = [result.x, result.z];
      previousHeight = nextHeight;
    }
  }
});

done();
