import { test, eq, ok, near, done } from './harness.mjs';
import { createRoutes, inTheWay } from '../src/traffic-logic.js';
import { planSigns } from '../src/street-signs-logic.js';

const roads = [
  { p: [[0, 0], [100, 0]], w: 8, k: 'secondary', n: 'Main Street' },
  { p: [[100, 0], [300, 0]], w: 8, k: 'secondary', n: 'Main Street' },
  { p: [[100, 0], [100, 80]], w: 6, k: 'residential', n: 'Side Lane' },
  { p: [[0, 0], [0, 50]], w: 2, k: 'footway' }
];

test('only roads for driving make routes', () => {
  eq(createRoutes(roads).ways.length, 3);
  eq(createRoutes(null).ways.length, 0);
});

test('vehicles keep to the left of the road', () => {
  const routes = createRoutes(roads);
  // Driving east (+x), the left is north (-z).
  const east = routes.place({ road: 0, i: 0, dir: 1, s: 10 });
  near(east.x, 10);
  near(east.z, -2);
  near(east.yaw, -Math.PI / 2);
  const west = routes.place({ road: 0, i: 0, dir: -1, s: 10 });
  near(west.x, 90);
  near(west.z, 2);
});

test('a vehicle drives on through junctions and turns back at a dead end', () => {
  const routes = createRoutes(roads);
  const straight = routes.advance({ road: 0, i: 0, dir: 1, s: 95 }, 10, () => 0);
  eq([straight.road, straight.dir], [1, 1]);
  near(straight.s, 5);
  const turned = routes.advance({ road: 0, i: 0, dir: 1, s: 95 }, 10, () => 0.99);
  eq([turned.road, turned.dir], [2, 1]);
  const back = routes.advance({ road: 2, i: 0, dir: 1, s: 75 }, 10, () => 0.5);
  eq([back.road, back.dir], [2, -1]);
  near(back.s, 5);
});

test('spawning respects the distance band', () => {
  const routes = createRoutes(roads);
  const state = routes.spawn(0, 0, 150, 250, () => 0.5);
  eq(state.road, 1);
  eq(routes.spawn(0, 0, 900, 950), null);
});

test('only what lies ahead in the lane is in the way', () => {
  // Facing north (yaw 0 looks along -z).
  ok(inTheWay(0, 0, 0, 0.5, -5, 8));
  ok(!inTheWay(0, 0, 0, 0.5, 5, 8), 'behind');
  ok(!inTheWay(0, 0, 0, 4, -5, 8), 'in the other lane');
  ok(!inTheWay(0, 0, 0, 0, -20, 8), 'too far ahead');
});

test('name plates stand at corners, STOP where a lane meets a main road', () => {
  const plan = planSigns(roads);
  ok(plan.plates.some(plate => plate.name === 'Side Lane'));
  ok(plan.plates.some(plate => plate.name === 'Main Street'));
  eq(plan.stops.length, 1);
  // The STOP sign is on the lane, on the driver's left, facing the driver.
  const stop = plan.stops[0];
  near(stop.z, 4);
  near(stop.x, 100 - 3.8);
  eq([stop.nx, stop.nz], [0, 1]);
  eq(plan.limits.length, 1);
});

done();
