import { test, eq, ok, near, done } from './harness.mjs';
import { pointInRing, distToSegment, createCollision } from '../src/collision.js';

const bounds = [-20, -20, 20, 20];

function rectangle(xmin, zmin, xmax, zmax) {
  return [[xmin, zmin], [xmax, zmin], [xmax, zmax], [xmin, zmax]];
}

const SWEEP_STEPS = 600;
const SWEEP_RADIUS = 0.35;
const SWEEP_START_DISTANCE = SWEEP_RADIUS + 0.01;

function walkLane(world, points, r = SWEEP_RADIUS) {
  for (let i = 0; i + 1 < points.length; i++) {
    const [x, z] = points[i];
    const [nextX, nextZ] = points[i + 1];
    const result = world.move(x, z, nextX - x, nextZ - z, r);
    near(result.x, nextX);
    near(result.z, nextZ);
    ok(world.canStand(result.x, result.z, r), 'lane walk should remain standable');
  }
}

function walkSteps(world, start, end, step, r = SWEEP_RADIUS) {
  const dx = end[0] - start[0];
  const dz = end[1] - start[1];
  const length = Math.hypot(dx, dz);
  const steps = Math.ceil(length / step);
  let x = start[0];
  let z = start[1];
  ok(world.canStand(x, z, r), 'stepped walk start should be standable');
  for (let i = 1; i <= steps; i++) {
    const distance = Math.min(i * step, length);
    const nextX = start[0] + dx * distance / length;
    const nextZ = start[1] + dz * distance / length;
    const result = world.move(x, z, nextX - x, nextZ - z, r);
    x = result.x;
    z = result.z;
    ok(world.canStand(x, z, r), 'stepped walk should remain standable');
  }
  near(x, end[0]);
  near(z, end[1]);
}

function makeSweepWall(angle) {
  const tx = Math.cos(angle);
  const tz = Math.sin(angle);
  const nx = -tz;
  const nz = tx;
  const extent = 300;
  const world = createCollision({
    bounds: [-100, -100, 100, 100],
    buildings: [{ p: [
      [-extent * tx, -extent * tz],
      [extent * tx, extent * tz],
      [extent * tx + extent * nx, extent * tz + extent * nz],
      [-extent * tx + extent * nx, -extent * tz + extent * nz]
    ] }]
  });
  return { world, tx, tz, nx, nz };
}

function checkWallSweep(angle, step) {
  const wall = makeSweepWall(angle);
  for (let degrees = 15; degrees <= 85; degrees += 5) {
    const heading = degrees * Math.PI / 180;
    const cosine = Math.cos(heading);
    const sine = Math.sin(heading);
    for (const side of [-1, 1]) {
      const startX = -SWEEP_START_DISTANCE * wall.nx;
      const startZ = -SWEEP_START_DISTANCE * wall.nz;
      let x = startX;
      let z = startZ;
      const dx = step * (cosine * wall.nx + side * sine * wall.tx);
      const dz = step * (cosine * wall.nz + side * sine * wall.tz);
      ok(wall.world.canStand(startX, startZ, SWEEP_RADIUS),
        `sweep start should be standable at ${degrees} degrees`);
      for (let i = 0; i < SWEEP_STEPS; i++) {
        const result = wall.world.move(x, z, dx, dz, SWEEP_RADIUS);
        x = result.x;
        z = result.z;
        ok(wall.world.canStand(x, z, SWEEP_RADIUS),
          `unstandable position at ${degrees} degrees, side ${side}, move ${i}`);
      }
      const progress = side * ((x - startX) * wall.tx + (z - startZ) * wall.tz);
      const ideal = step * SWEEP_STEPS * sine;
      ok(progress >= 0.85 * ideal,
        `only ${progress} m of ${ideal} m ideal slide at ${degrees} degrees, side ${side}, step ${step}`);
    }
  }
}

function checkTinyCrossAxis(step) {
  const wall = makeSweepWall(-Math.PI / 4);
  const ideal = step * SWEEP_STEPS * Math.sin(Math.PI / 4);
  for (const dz of [0, 1e-9, -1e-9, 1e-4, -1e-4]) {
    const startX = -SWEEP_START_DISTANCE * wall.nx;
    const startZ = -SWEEP_START_DISTANCE * wall.nz;
    let x = startX;
    let z = startZ;
    ok(wall.world.canStand(startX, startZ, SWEEP_RADIUS),
      'tiny-component sweep start should be standable');
    for (let i = 0; i < SWEEP_STEPS; i++) {
      const result = wall.world.move(x, z, step, dz, SWEEP_RADIUS);
      x = result.x;
      z = result.z;
      ok(wall.world.canStand(x, z, SWEEP_RADIUS),
        `unstandable tiny-component position for dz ${dz}, move ${i}`);
    }
    const progress = (x - startX) * wall.tx + (z - startZ) * wall.tz;
    ok(progress >= 0.9 * ideal,
      `only ${progress} m of ${ideal} m ideal slide for dz ${dz}, step ${step}`);
  }
}

test('pointInRing handles both windings and degenerate rings', () => {
  const ring = rectangle(0, 0, 10, 10);
  ok(pointInRing(5, 5, ring), 'centre should be inside');
  ok(!pointInRing(15, 5, ring), 'outside point should be outside');
  ok(pointInRing(5, 5, ring.slice().reverse()), 'winding should not matter');
  ok(pointInRing(0, 5, ring), 'boundary should be included');
  eq(pointInRing(5, 5, []), false);
  eq(pointInRing(5, 5, null), false);
});

test('distToSegment handles zero-length segments', () => {
  near(distToSegment(3, 4, 0, 0, 0, 0), 5);
  near(distToSegment(2, 3, 0, 0, 4, 0), 3);
  near(distToSegment(-1, 0, 0, 0, 4, 0), 1);
});

test('a wall blocks movement', () => {
  const world = createCollision({
    bounds,
    buildings: [{ p: rectangle(0, -10, 1, 10) }]
  });
  ok(world.canStand(-1, 0, 0.2), 'start should be free');
  ok(!world.canStand(0.5, 0, 0.2), 'wall interior should be blocked');
  const result = world.move(-1, 0, 2, 0, 0.2);
  ok(result.x < 0, 'movement should not cross the wall');
  ok(world.canStand(result.x, result.z, 0.2), 'result should be standable');
});

test('movement slides along a straight wall', () => {
  const world = createCollision({
    bounds,
    buildings: [{ p: rectangle(0, -10, 1, 10) }]
  });
  const result = world.move(-1, 0, 2, 1, 0.2);
  ok(result.x < 0, 'the wall should stop eastward progress');
  ok(result.z > 0, 'the tangential component should remain');
  ok(world.canStand(result.x, result.z, 0.2), 'slide result should be standable');
});

test('movement slides along a 45 degree wall', () => {
  const world = createCollision({
    bounds,
    buildings: [{ p: [[-20, 20], [20, -20], [20, 20]] }]
  });
  const result = world.move(-1, 0, 1, 0, 0.2);
  ok(result.x < 0, 'the diagonal wall should still block eastward progress');
  ok(result.z < -0.05, 'the rotated fallback should slide along the diagonal');
  ok(world.canStand(result.x, result.z, 0.2), 'diagonal slide should be standable');
});

test('ranked sliding covers both sides of a 45 degree wall', () => {
  for (const step of [0.0367, 0.117]) {
    checkWallSweep(-Math.PI / 4, step);
  }
});

test('tiny cross-axis components do not stall diagonal sliding', () => {
  for (const step of [0.0367, 0.117]) {
    checkTinyCrossAxis(step);
  }
});

test('ranked sliding covers 30 degree and axis-parallel walls', () => {
  for (const angle of [Math.PI / 6, 0, Math.PI / 2]) {
    for (const step of [0.0367, 0.117]) {
      checkWallSweep(angle, step);
    }
  }
});

test('a large step cannot tunnel through a thin building', () => {
  const world = createCollision({
    bounds,
    buildings: [{ p: rectangle(0, -20, 0.5, 20) }]
  });
  const result = world.move(-2, 0, 6, 0, 0.1);
  ok(result.x < 0, 'the step should not emerge on the far side');
  ok(world.canStand(result.x, result.z, 0.1), 'result should not be inside the building');
});

test('water blocks movement', () => {
  const world = createCollision({
    bounds,
    water: [{ p: rectangle(0, -20, 20, 20) }]
  });
  ok(world.isWater(1, 0), 'water polygon should contain its interior');
  ok(!world.canStand(1, 0, 0.5), 'water should not be standable');
  const result = world.move(-2, 0, 4, 0, 0.5);
  ok(result.x < 0, 'movement should not cross the water');
  ok(world.canStand(result.x, result.z, 0.5), 'water result should be standable');
});

test('a bridge is walkable but its side is not', () => {
  const world = createCollision({
    bounds,
    water: [{ p: rectangle(-5, -5, 5, 5) }],
    roads: [{ p: [[-10, 0], [10, 0]], w: 4, b: 1 }]
  });
  ok(world.isWater(0, 0), 'the bridge should be over water');
  ok(world.onBridge(0, 0), 'bridge centre should be on the bridge');
  ok(world.canStand(0, 0, 0.5), 'bridge over water should be standable');
  ok(!world.onBridge(0, 3.1), 'outside the bridge allowance should not be a bridge');
  ok(!world.canStand(0, 4, 0.5), 'water beside the bridge should block');
  const sideStep = world.move(0, 1.499, 0, 0.2, 0.5);
  eq(sideStep, { x: 0, z: 1.499 });
});

test('wide bridge allowances are found by canStand', () => {
  const world = createCollision({
    bounds: [-20, -20, 60, 60],
    water: [{ p: rectangle(-5, 40, 5, 50) }],
    roads: [{ p: [[-10, 35], [10, 35]], w: 20, b: 1 }]
  });
  ok(world.onBridge(0, 44.5), 'point should be at the wide bridge allowance');
  ok(world.canStand(0, 44.5, 0.5), 'wide bridge should override water at its edge');
});

test('a hole in a building is a standable courtyard', () => {
  const world = createCollision({
    bounds,
    buildings: [{
      p: rectangle(0, 0, 10, 10),
      holes: [rectangle(4, 4, 6, 6)]
    }]
  });
  ok(!world.inSolid(5, 5), 'courtyard should not be solid');
  ok(world.canStand(5, 5, 0.5), 'courtyard centre should be standable');
  ok(!world.canStand(1, 1, 0.5), 'building around the courtyard should block');
  ok(!world.canStand(4.25, 5, 0.5), 'courtyard walls should provide clearance');
});

test('a hole in water is a standable island', () => {
  const world = createCollision({
    bounds,
    water: [{
      p: rectangle(0, 0, 10, 10),
      holes: [rectangle(4, 4, 6, 6)]
    }]
  });
  ok(world.isWater(1, 1), 'surrounding water should be water');
  ok(!world.isWater(5, 5), 'island should not be water');
  ok(world.canStand(5, 5, 0.5), 'island centre should be standable');
  ok(!world.canStand(1, 1, 0.5), 'surrounding water should block');
});

test('bounds are shrunk by the standing radius', () => {
  const world = createCollision({ bounds: [0, 0, 10, 10] });
  ok(world.canStand(0.5, 5, 0.5), 'shrunk boundary should be inclusive');
  ok(!world.canStand(0.49, 5, 0.5), 'point inside the radius margin should block');
  ok(world.canStand(9.5, 5, 0.5), 'far shrunk boundary should be inclusive');
  ok(!world.canStand(9.51, 5, 0.5), 'point beyond the far margin should block');
});

test('extra solids are treated like buildings', () => {
  const world = createCollision({ bounds }, [{
    p: rectangle(0, 0, 2, 2)
  }]);
  ok(world.inSolid(1, 1), 'extra solid should block');
  ok(!world.canStand(1, 1, 0.2), 'extra solid should not be standable');
});

test('a roof canopy in buildings does not block', () => {
  const world = createCollision({
    bounds,
    buildings: [{ k: 'roof', p: rectangle(0, -2, 2, 2) }]
  });
  ok(!world.inSolid(1, 0), 'roof canopy should not be solid');
  ok(world.canStand(1, 0, 0.2), 'roof canopy should be standable');
  eq(world.move(-1, 0, 4, 0, 0.2), { x: 3, z: 0 });
});

test('a house in the same place as a roof canopy blocks', () => {
  const world = createCollision({
    bounds,
    buildings: [{ k: 'house', p: rectangle(0, -2, 2, 2) }]
  });
  ok(world.inSolid(1, 0), 'house should be solid');
  ok(!world.canStand(1, 0, 0.2), 'house should not be standable');
  const result = world.move(-1, 0, 4, 0, 0.2);
  ok(result.x < 0, 'house should block movement');
});

test('an extra solid with a roof kind still blocks', () => {
  const world = createCollision({ bounds }, [{
    k: 'roof', p: rectangle(0, -2, 2, 2)
  }]);
  ok(world.inSolid(1, 0), 'extra roof solid should be solid');
  ok(!world.canStand(1, 0, 0.2), 'extra roof solid should not be standable');
  const result = world.move(-1, 0, 4, 0, 0.2);
  ok(result.x < 0, 'extra roof solid should block movement');
});

test('a roof over a bridge over water stays walkable', () => {
  const world = createCollision({
    bounds,
    buildings: [{ k: 'roof', p: rectangle(-5, -5, 5, 5) }],
    water: [{ p: rectangle(-5, -5, 5, 5) }],
    roads: [{ p: [[-10, 0], [10, 0]], w: 4, b: 1 }]
  });
  ok(world.isWater(0, 0), 'bridge should cross water');
  ok(world.onBridge(0, 0), 'bridge centre should be walkable');
  ok(!world.inSolid(0, 0), 'roof over bridge should not be solid');
  ok(world.canStand(0, 0, 0.5), 'roof over bridge should not block standing');
  eq(world.move(-4, 0, 8, 0, 0.5), { x: 4, z: 0 });
});

test('findFree and move recover from a stuck start', () => {
  const world = createCollision({
    bounds,
    buildings: [{ p: rectangle(0, 0, 10, 10) }]
  });
  const free = world.findFree(5, 5, 0.5);
  ok(world.canStand(free.x, free.z, 0.5), 'findFree should return a free point');
  ok(free.x !== 5 || free.z !== 5, 'findFree should escape the building');
  eq(world.move(5, 5, 1, 0, 0.5), free);
});

test('empty and degenerate inputs are safe', () => {
  const empty = createCollision();
  ok(empty.canStand(0, 0, 0), 'missing city data should not create obstacles');
  eq(empty.move(0, 0, 0, 0, 0), { x: 0, z: 0 });

  const world = createCollision({
    bounds: [0, 0, 10, 10],
    buildings: [{ p: [] }, { p: [[1, 1], [1, 1], [1, 1]] }],
    water: [null],
    roads: [{ p: [[2, 2], [2, 2]], w: 2, b: 1 }]
  });
  ok(world.canStand(5, 5, 0), 'degenerate shapes should not crash checks');
  ok(world.onBridge(2, 2), 'zero-length bridge segment should still work');
});

test('a lane under a building can be walked in both directions', () => {
  const world = createCollision({
    bounds,
    buildings: [{ p: rectangle(-5, -5, 5, 5) }],
    roads: [{ p: [[-10, 0], [10, 0]], w: 4, t: 1 }]
  });
  const points = [[-8, 0], [8, 0]];
  walkLane(world, points);
  walkLane(world, points.slice().reverse());
  ok(!world.inSolid(0, 0), 'lane should not be solid at radius zero');
});

test('a bent lane under a building can be walked in both directions', () => {
  const world = createCollision({
    bounds,
    buildings: [{ p: rectangle(-5, -5, 5, 5) }],
    roads: [{
      p: [[-10, 0], [-2, 0], [2, 2], [10, 2]], w: 4, t: 1
    }]
  });
  const points = [[-10, 0], [-2, 0], [2, 2], [10, 2]];
  walkLane(world, points);
  walkLane(world, points.slice().reverse());
});

test('lane allowance accounts for the standing radius', () => {
  const world = createCollision({
    bounds,
    buildings: [{ p: rectangle(-5, -5, 5, 5) }],
    roads: [{ p: [[-10, 0], [10, 0]], w: 4, t: 1 }]
  });
  ok(world.canStand(0, 1.5, 0.35), '1.5 m from the lane centre should be standable');
  ok(!world.canStand(0, 1.8, 0.35), '1.8 m from the lane centre should be blocked');
});

test('the same road without a lane marker stays blocked', () => {
  const world = createCollision({
    bounds,
    buildings: [{ p: rectangle(-5, -5, 5, 5) }],
    roads: [{ p: [[-10, 0], [10, 0]], w: 4 }]
  });
  ok(!world.canStand(0, 0, 0.35), 'unmarked road should not open the building');
  ok(world.inSolid(0, 0), 'unmarked road should leave the building solid');
});

test('a lane does not override an extra solid or its edge clearance', () => {
  const world = createCollision({
    bounds,
    roads: [{ p: [[-10, 0], [10, 0]], w: 4, t: 1 }]
  }, [{ p: rectangle(-5, -0.1, 5, 0.1) }]);
  ok(!world.canStand(0, 0, 0.35), 'extra solid interior should still block');
  ok(!world.canStand(0, 0.2, 0.35), 'extra solid edge clearance should still block');
  ok(world.inSolid(0, 0), 'extra solid should remain solid in a lane');
});

test('a lane ending on a building outline can be entered from the street', () => {
  const world = createCollision({
    bounds,
    buildings: [{ p: rectangle(0, -5, 10, 5) }],
    roads: [{ p: [[-5, 0], [0, 0]], w: 4, t: 1 }]
  });
  ok(world.canStand(0, 0, 0.35), 'lane end on the outline should be standable');
  const result = world.move(-1, 0, 1, 0, 0.35);
  near(result.x, 0);
  near(result.z, 0);
  ok(!world.inSolid(0, 0), 'lane end should not be solid at radius zero');
});

test('a lane over water is not standable', () => {
  const world = createCollision({
    bounds,
    buildings: [{ p: rectangle(-5, -5, 5, 5) }],
    water: [{ p: rectangle(-5, -5, 5, 5) }],
    roads: [{ p: [[-10, 0], [10, 0]], w: 4, t: 1 }]
  });
  ok(world.isWater(0, 0), 'lane should still be over water');
  ok(!world.canStand(0, 0, 0.35), 'lane should not override water');
});

test('a width 10 bridge accounts for the standing radius', () => {
  const world = createCollision({
    bounds,
    water: [{ p: rectangle(-10, -10, 10, 10) }],
    roads: [{ p: [[-10, 0], [10, 0]], w: 10, b: 1 }]
  });
  ok(world.canStand(0, 4.6, 0.35), '4.6 m from a width 10 bridge should be standable');
  ok(!world.canStand(0, 4.7, 0.35), '4.7 m from a width 10 bridge should be water');
});

test('a width 1 bridge uses the minimum standing limit', () => {
  const world = createCollision({
    bounds,
    water: [{ p: rectangle(-5, -5, 5, 5) }],
    roads: [{ p: [[-5, 0], [5, 0]], w: 1, b: 1 }]
  });
  ok(world.canStand(0, 0.39, 0.35), 'the minimum bridge limit should allow 0.39 m');
  ok(!world.canStand(0, 0.45, 0.35), 'the minimum bridge limit should block 0.45 m');
});

test('an open bridge end in water has no fixed allowance', () => {
  const world = createCollision({
    bounds,
    water: [{ p: rectangle(-5, -5, 5, 5) }],
    roads: [{ p: [[-5, 0], [0, 0]], w: 4, b: 1 }]
  });
  ok(world.onBridge(0, 0), 'the deck includes its endpoint');
  ok(!world.onBridge(0.45, 0), 'there is no fixed half metre extension');
  ok(!world.canStand(0.45, 0, 0.35), '0.45 m past an open water end is not standable');
  ok(!world.canStand(0.55, 0, 0.35), '0.55 m past an open water end is water');
});

test('two bridge roads can be walked across their shared angled end', () => {
  const world = createCollision({
    bounds,
    water: [{ p: rectangle(-10, -10, 10, 10) }],
    roads: [
      { p: [[-8, 0], [0, 0]], w: 4, b: 1 },
      { p: [[0, 0], [0, 8]], w: 4, b: 1 }
    ]
  });
  const points = [[-4, 0], [0.8, -1.2], [0, 4]];
  walkLane(world, points);
  walkLane(world, points.slice().reverse());
});

test('a bend within one bridge road can be walked round both ways', () => {
  const world = createCollision({
    bounds,
    water: [{ p: rectangle(-10, -10, 10, 10) }],
    roads: [{ p: [[-8, 0], [0, 0], [0, 8]], w: 4, b: 1 }]
  });
  const points = [[-4, 0], [0.8, -1.2], [0, 4]];
  walkLane(world, points);
  walkLane(world, points.slice().reverse());
});

test('a bridge connects land on both sides at the middle and near its limit', () => {
  const world = createCollision({
    bounds,
    water: [{ p: rectangle(-5, -5, 5, 5) }],
    roads: [{ p: [[-10, 0], [10, 0]], w: 4, b: 1 }]
  });
  const insideLimit = Math.max(4 / 2 - SWEEP_RADIUS, 0.4) - 0.1;
  for (const offset of [0, insideLimit]) {
    const points = [[-8, offset], [8, offset]];
    walkLane(world, points);
    walkLane(world, points.slice().reverse());
  }
});

test('walking at a quay keeps the centre at least one radius from its edge', () => {
  const world = createCollision({
    bounds,
    water: [{ p: rectangle(0, -10, 10, 10) }]
  });
  const result = world.move(-2, 0, 2, 0, SWEEP_RADIUS);
  ok(result.x <= -SWEEP_RADIUS + 1e-9, 'the centre should not cross the quay clearance');
  ok(world.canStand(result.x, result.z, SWEEP_RADIUS), 'quay result should be standable');
});

test('two water polygons sharing an edge can be crossed under a bridge', () => {
  const world = createCollision({
    bounds,
    water: [
      { p: rectangle(-5, -5, 0, 5) },
      { p: rectangle(0, -5, 5, 5) }
    ],
    roads: [{ p: [[-10, 0], [10, 0]], w: 4, b: 1 }]
  });
  const points = [[-8, 0], [8, 0]];
  walkLane(world, points);
  walkLane(world, points.slice().reverse());
});

test('parallel bridge decks connect in both directions at small and large steps', () => {
  const world = createCollision({
    bounds: [-12, -12, 12, 12],
    water: [{ p: rectangle(-10, -10, 10, 10) }],
    roads: [
      { p: [[-10, 0], [10, 0]], w: 10, b: 1 },
      { p: [[-10, 5.5], [10, 5.5]], w: 2.2, b: 1 }
    ]
  });
  for (const step of [0.0367, 0.7]) {
    walkSteps(world, [0, 0], [0, 5.5], step);
    walkSteps(world, [0, 5.5], [0, 0], step);
  }
});

test('a bridge ending short of land extends far enough to walk off and back', () => {
  const world = createCollision({
    bounds: [-8, -8, 13, 8],
    water: [{ p: rectangle(0, -5, 10, 5) }],
    roads: [{ p: [[-5, 0], [8.7, 0]], w: 4, b: 1 }]
  });
  walkSteps(world, [5, 0], [11, 0], 0.0367);
  walkSteps(world, [11, 0], [5, 0], 0.0367);
});

test('an open bridge end in open water stops with the whole circle on the deck', () => {
  const world = createCollision({
    bounds: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 },
    water: [{ p: rectangle(-20, -20, 20, 20) }],
    roads: [{ p: [[-10, 0], [0, 0]], w: 4, b: 1 }]
  });
  ok(world.canStand(-SWEEP_RADIUS, 0, SWEEP_RADIUS),
    'the circle may touch the deck endpoint');
  ok(!world.canStand(-SWEEP_RADIUS + 0.01, 0, SWEEP_RADIUS),
    'a circle point past an open water end is not dry');
  const result = world.move(-1, 0, 2, 0, SWEEP_RADIUS);
  ok(result.x <= -SWEEP_RADIUS + 1e-9, 'movement stops before the open end');
  ok(world.canStand(result.x, result.z, SWEEP_RADIUS), 'the stopped position is standable');
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    ok(world.onBridge(result.x + Math.cos(angle) * SWEEP_RADIUS,
      result.z + Math.sin(angle) * SWEEP_RADIUS), 'every circle point stays on the deck');
  }
});

test('a deck side touching a quay allows stepping onto land and back', () => {
  const world = createCollision({
    bounds: { minX: -3, maxX: 12, minZ: -12, maxZ: 12 },
    water: [{ p: rectangle(0, -10, 10, 10) }],
    roads: [{ p: [[1, -5], [1, 5]], w: 2, b: 1 }]
  });
  walkSteps(world, [1, 0], [-1, 0], 0.0367);
  walkSteps(world, [-1, 0], [1, 0], 0.0367);
});

test('a lane ending before a far building wall walks through in both directions', () => {
  const world = createCollision({
    bounds: [-8, -8, 13, 8],
    buildings: [{ p: rectangle(0, -5, 10, 5) }],
    roads: [{ p: [[-5, 0], [9, 0]], w: 2, t: 1 }]
  });
  walkSteps(world, [-2, 0], [11, 0], 0.0367);
  walkSteps(world, [11, 0], [-2, 0], 0.0367);
});

test('a lane does not open a second building beside its centreline', () => {
  const world = createCollision({
    bounds: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 },
    buildings: [
      { p: rectangle(-5, -5, 5, 5) },
      { p: rectangle(8, 0.5, 14, 5) }
    ],
    roads: [{ p: [[-10, 0], [18, 0]], w: 2, t: 1 }]
  });
  ok(world.canStand(10, 0, SWEEP_RADIUS), 'the lane line clears the second wall');
  ok(!world.canStand(10, 0.2, SWEEP_RADIUS), 'the second wall still enforces clearance');
  ok(!world.canStand(10, 0.6, SWEEP_RADIUS), 'the second building interior still blocks');
  ok(world.inSolid(10, 0.6), 'the second building remains solid');
});

test('one lane walks through two buildings in a row in both directions', () => {
  const world = createCollision({
    bounds: { minX: -8, maxX: 17, minZ: -8, maxZ: 8 },
    buildings: [
      { p: rectangle(0, -5, 4, 5) },
      { p: rectangle(6, -5, 10, 5) }
    ],
    roads: [{ p: [[-5, 0], [5, 0], [15, 0]], w: 2, t: 1 }]
  });
  walkSteps(world, [-2, 0], [12, 0], 0.0367);
  walkSteps(world, [12, 0], [-2, 0], 0.0367);
});

done();
