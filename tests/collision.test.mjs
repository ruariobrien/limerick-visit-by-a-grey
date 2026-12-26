import { test, eq, ok, near, done } from './harness.mjs';
import { pointInRing, distToSegment, createCollision } from '../src/collision.js';

const bounds = [-20, -20, 20, 20];

function rectangle(xmin, zmin, xmax, zmax) {
  return [[xmin, zmin], [xmax, zmin], [xmax, zmax], [xmin, zmax]];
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
  const sideStep = world.move(0, 2.999, 0, 0.2, 0.5);
  eq(sideStep, { x: 0, z: 2.999 });
});

test('wide bridge allowances are found by canStand', () => {
  const world = createCollision({
    bounds: [-20, -20, 60, 60],
    water: [{ p: rectangle(-5, 40, 5, 50) }],
    roads: [{ p: [[-10, 35], [10, 35]], w: 20, b: 1 }]
  });
  ok(world.onBridge(0, 46), 'point should be at the wide bridge allowance');
  ok(world.canStand(0, 46, 0.5), 'wide bridge should override water at its edge');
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

done();
