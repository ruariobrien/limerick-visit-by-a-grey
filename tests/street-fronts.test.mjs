import { test, eq, ok, near, done } from './harness.mjs';
import { chooseFronts } from '../src/street-fronts-logic.js';

const square = [[0, 0], [10, 0], [10, 10], [0, 10]];
const southRoad = () => ({ p: [[-5, -2], [15, -2]], w: 4 });

function house(id = 'b', p = square, extra = {}) {
  return { id, h: 8, k: 'house', p, ...extra };
}

function city(buildings, roads = [southRoad()]) {
  return { buildings, roads };
}

function frontFor(raw, roads, skip) {
  const fronts = chooseFronts(city([raw], roads), skip);
  eq(fronts.length, 1);
  return fronts[0];
}

function length(front) {
  return Math.hypot(front.bx - front.ax, front.bz - front.az);
}

function normal(front) {
  const dx = front.bx - front.ax, dz = front.bz - front.az;
  const size = Math.hypot(dx, dz);
  return [dz / size, -dx / size];
}

function assertSouthEdge(front, width) {
  near(front.az, 0);
  near(front.bz, 0);
  near(length(front), width);
  near(normal(front)[0], 0);
  near(normal(front)[1], -1);
}

test('a square beside a road chooses the road-facing edge', () => {
  const front = frontFor(house(), [southRoad()]);
  assertSouthEdge(front, 10);
  eq(front.kind, 'door');
});

test('reversing a ring does not reverse the selected front', () => {
  const forward = chooseFronts(city([house()]));
  const reverse = chooseFronts(city([house('b', square.slice().reverse())]));
  eq(reverse, forward);
  assertSouthEdge(reverse[0], 10);
});

test('a terrace middle house never chooses a shared wall', () => {
  const buildings = [0, 10, 20].map((x, i) => house(['left', 'middle', 'right'][i],
    square.map(point => [point[0] + x, point[1]])));
  const fronts = chooseFronts(city(buildings,
    [{ p: [[-5, -2], [35, -2]], w: 4 }]));
  eq(fronts.length, 3);
  for (const front of fronts) {
    near(normal(front)[0], 0);
    near(normal(front)[1], -1);
    near(front.az, 0);
    near(front.bz, 0);
  }
});

test('equally near roads choose the longest edge', () => {
  const ring = [[0, 0], [20, 0], [20, 10], [0, 10]];
  const roads = [
    { p: [[5, -2], [15, -2]], w: 4 },
    { p: [[22, -5], [22, 15]], w: 4 }
  ];
  assertSouthEdge(frontFor(house('b', ring), roads), 20);
});

test('a road behind every wall does not count as a front road', () => {
  const roads = [{ p: [[4, 5], [6, 5]], w: 4 }];
  eq(chooseFronts(city([house()], roads)), []);
});

test('only a footpath nearby falls back to the longest free edge', () => {
  const ring = [[0, 0], [20, 0], [20, 10], [0, 10]];
  const roads = [{ p: [[5, -2], [15, -2]], w: 4, k: 'footway' }];
  assertSouthEdge(frontFor(house('b', ring), roads), 20);
});

test('sheds, low buildings, and skipped buildings get no front', () => {
  eq(chooseFronts(city([house('shed', square, { k: 'shed' })])), []);
  eq(chooseFronts(city([house('low', square, { h: 3 })])), []);
  eq(chooseFronts(city([house('skip')]), new Set(['skip'])), []);
});

test('retail buildings get shopfronts', () => {
  const front = frontFor(house('shop', square, { k: 'retail' }));
  eq(front.kind, 'shop');
});

test('the selected bay is always a valid bay', () => {
  for (const width of [2, 3.2, 6.4, 10, 20, 40, 100]) {
    for (const k of ['house', 'retail']) {
      const ring = [[0, 0], [width, 0], [width, 10], [0, 10]];
      const roads = [{ p: [[-5, -2], [width + 5, -2]], w: 4 }];
      const front = frontFor(house(`b${width}${k}`, ring, { k }), roads);
      ok(Number.isInteger(front.bay));
      ok(front.first >= 0 && front.first < front.bays);
      ok(front.count >= 1 && front.first + front.count <= front.bays);
      ok(front.bay >= front.first && front.bay < front.first + front.count,
        `bay ${front.bay} was outside ${front.first}..${front.first + front.count}`);
      if (front.kind === 'shop') ok(front.count <= 6);
      ok(Number.isFinite(front.height) && front.height > 0);
    }
  }
});

test('a lane takes only the bays inside its clearance', () => {
  const roads = [{ p: [[4, -1], [6, -1]], w: 2, t: 1 }];
  const fronts = chooseFronts(city([house()], roads));
  eq(fronts.length, 1);
  near(fronts[0].ax, 10);
  near(fronts[0].bx, 10);
  near(fronts[0].az, 0);
  near(fronts[0].bz, 10);
  eq(fronts[0].first, 0);
  eq(fronts[0].count, 3);
});

test('front direction is strict a hair off either side of the wall', () => {
  const inFront = frontFor(house(), [{ p: [[-5, -1e-9], [15, -1e-9]], w: 4 }]);
  assertSouthEdge(inFront, 10);
  const behind = [{ p: [[-5, 1e-9], [15, 1e-9]], w: 4 }];
  eq(chooseFronts(city([house()], behind)), []);
});

test('a long shop uses six bays in the middle of the free run', () => {
  const ring = [[0, 0], [40, 0], [40, 10], [0, 10]];
  const front = frontFor(house('shop', ring, { k: 'retail' }),
    [{ p: [[-5, -2], [45, -2]], w: 4 }]);
  eq(front.kind, 'shop');
  ok(front.bays === 12 || front.bays === 13);
  eq(front.count, 6);
  eq(front.first, Math.floor((front.bays - 6) / 2));
  ok(front.bay >= front.first && front.bay < front.first + front.count);
});

test('a lane through the middle leaves only bays outside its clearance', () => {
  const ring = [[0, 0], [20, 0], [20, 10], [0, 10]];
  const roads = [
    { p: [[-5, -2], [25, -2]], w: 4 },
    { p: [[10, -5], [10, 15]], w: 4, t: 1 }
  ];
  const front = frontFor(house('b', ring), roads);
  assertSouthEdge(front, 20);
  eq(front.bays, 6);
  eq(front.first, 0);
  eq(front.count, 2);
  eq(front.bay, 0);
  for (let i = front.first; i < front.first + front.count; i++) {
    const start = i * 20 / front.bays, end = (i + 1) * 20 / front.bays;
    const distance = end < 10 ? 10 - end : start > 10 ? start - 10 : 0;
    ok(distance >= 2.6 - 1e-9, `bay ${i} is too close to the lane`);
  }
});

test('a lane at a shared corner does not take the shop corner bay', () => {
  const neighbourRing = square.map(point => [point[0] + 10, point[1]]);
  const roads = [southRoad(), { p: [[10, -5], [10, 15]], w: 4, t: 1 }];
  const fronts = chooseFronts(city([
    house('shop', square, { k: 'retail' }), house('neighbour', neighbourRing)
  ], roads));
  const front = fronts.find(item => item.id === 'shop');
  ok(front);
  assertSouthEdge(front, 10);
  eq(front.bays, 3);
  eq(front.first, 0);
  eq(front.count, 2);
  ok(front.first !== 2 && front.bay !== 2);
});

test('a one-bay wall with a lane in it is not chosen', () => {
  const ring = [[0, 0], [4, 0], [4, 3], [0, 3]];
  const roads = [{ p: [[0, 0], [4, 0]], w: 4, t: 1 }];
  const fronts = chooseFronts(city([house('b', ring)], roads));
  eq(fronts.length, 1);
  near(fronts[0].az, 3);
  near(fronts[0].bz, 3);
  eq(fronts[0].count, 1);
});

test('an empty city produces no fronts', () => {
  eq(chooseFronts({}), []);
  eq(chooseFronts({ buildings: [], roads: [] }), []);
});

done();
