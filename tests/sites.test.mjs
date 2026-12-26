import { test, eq, ok, near, done } from './harness.mjs';
import {
  pickSite,
  createVisit,
  createDiscoveries,
  bearingTo,
  compassPoint
} from '../src/sites-logic.js';

const PI = Math.PI;
const TAU = PI * 2;

function makeSite(id, x, z, r) {
  return { id, x, z, r };
}

function makeStorage(text) {
  const values = {};
  if (text !== undefined) values['limerick-discovered'] = text;
  return {
    values,
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(values, key) ? values[key] : null;
    },
    setItem(key, value) {
      values[key] = value;
    }
  };
}

function storedIds(storage) {
  return JSON.parse(storage.values['limerick-discovered']);
}

test('pickSite follows the radius, overlap, and current-site examples', () => {
  const a = makeSite('a', 0, 0, 40);
  const b = makeSite('b', 30, 0, 10);
  const sites = [a, b];

  ok(pickSite(sites, 0, 0, null) === a);
  ok(pickSite(sites, 22, 0, null) === b);
  ok(pickSite(sites, 18, 0, 'b') === b);
  ok(pickSite(sites, 13, 0, 'b') === a);
  ok(pickSite(sites, 45, 0, 'a') === a);
  eq(pickSite(sites, 45, 0, null), null);
  ok(pickSite(sites, 22, 0, 'a') === b);
});

test('pickSite includes both edges and handles an empty list', () => {
  const a = makeSite('a', 0, 0, 10);
  ok(pickSite([a], 10, 0, null) === a);
  eq(pickSite([a], 10.5, 0, null), null);
  ok(pickSite([a], 16, 0, 'a') === a);
  eq(pickSite([a], 16.5, 0, 'a'), null);
  eq(pickSite([], 0, 0, null), null);
});

test('pickSite changes only once in each direction during a 0.5 m walk', () => {
  const a = makeSite('a', 0, 0, 10);
  let current = pickSite([a], 0, 0, null);
  let changes = 0;

  function walk(fromX, toX) {
    const direction = Math.sign(toX - fromX);
    const steps = Math.round(Math.abs(toX - fromX) / 0.5);
    changes = 0;
    for (let i = 1; i <= steps; i++) {
      const x = fromX + direction * i * 0.5;
      const next = pickSite([a], x, 0, current ? current.id : null);
      if (next !== current) {
        changes++;
        current = next;
      }
    }
  }

  for (let i = 0; i < 3; i++) {
    walk(0, 30);
    eq(changes, 1);
    eq(current, null);
    walk(30, 0);
    eq(changes, 1);
    ok(current === a);
  }
});

test('createVisit opens for a new site and closes when leaving', () => {
  const a = makeSite('a', 0, 0, 10);
  const b = makeSite('b', 30, 0, 10);
  const visit = createVisit();

  eq(visit.site, null);
  eq(visit.open, false);
  visit.update(a);
  ok(visit.site === a);
  eq(visit.open, true);
  visit.update(a);
  eq(visit.open, true);
  visit.update(b);
  ok(visit.site === b);
  eq(visit.open, true);
  visit.update(null);
  eq(visit.site, null);
  eq(visit.open, false);
  visit.update(a);
  eq(visit.open, true);
});

test('createVisit close stays closed until leaving or reopening', () => {
  const a = makeSite('a', 0, 0, 10);
  const b = makeSite('b', 30, 0, 10);
  const visit = createVisit();

  visit.update(a);
  visit.close();
  eq(visit.open, false);
  visit.update(a);
  eq(visit.open, false);
  visit.reopen();
  eq(visit.open, true);

  visit.close();
  visit.update(b);
  eq(visit.open, true);
  visit.close();
  visit.update(null);
  visit.reopen();
  eq(visit.open, false);
  visit.update(a);
  eq(visit.open, true);
});

test('createDiscoveries adds each known id once and saves it', () => {
  const storage = makeStorage();
  const discoveries = createDiscoveries(['a', 'b'], storage);

  eq(discoveries.count, 0);
  eq(discoveries.total, 2);
  ok(discoveries.add('a'));
  eq(discoveries.count, 1);
  ok(discoveries.has('a'));
  ok(!discoveries.add('a'));
  ok(!discoveries.add('unknown'));
  ok(!discoveries.has('unknown'));
  eq(discoveries.count, 1);
  eq(storedIds(storage), ['a']);
  ok(discoveries.add('b'));
  eq(discoveries.count, 2);
  eq(storedIds(storage), ['a', 'b']);
});

test('createDiscoveries ignores missing, broken, and non-list saved data', () => {
  const badValues = [
    undefined,
    null,
    '',
    '{broken',
    JSON.stringify({ id: 'a' }),
    JSON.stringify('a'),
    JSON.stringify(4),
    JSON.stringify(null)
  ];

  for (const value of badValues) {
    const discoveries = createDiscoveries(['a', 'b'], makeStorage(value));
    eq(discoveries.count, 0);
    eq(discoveries.total, 2);
    ok(discoveries.add('a'));
    eq(discoveries.count, 1);
  }
});

test('createDiscoveries keeps known saved ids only once', () => {
  const storage = makeStorage(JSON.stringify(['a', 'a', 'unknown', 'b', 'b']));
  const discoveries = createDiscoveries(['a', 'b', 'c'], storage);

  eq(discoveries.count, 2);
  eq(discoveries.total, 3);
  ok(discoveries.has('a'));
  ok(discoveries.has('b'));
  ok(!discoveries.has('unknown'));
  ok(!discoveries.add('a'));
  ok(!discoveries.add('unknown'));
  ok(discoveries.add('c'));
  eq(storedIds(storage).sort(), ['a', 'b', 'c']);
});

test('createDiscoveries survives storage read and write failures', () => {
  const readFailure = {
    getItem() { throw new Error('read failed'); },
    setItem(key, value) { this.saved = value; }
  };
  const fromReadFailure = createDiscoveries(['a'], readFailure);
  eq(fromReadFailure.count, 0);
  ok(fromReadFailure.add('a'));
  eq(fromReadFailure.count, 1);
  eq(readFailure.saved, '["a"]');

  const writeFailure = {
    getItem() { return null; },
    setItem() { throw new Error('write failed'); }
  };
  const fromWriteFailure = createDiscoveries(['a'], writeFailure);
  ok(fromWriteFailure.add('a'));
  eq(fromWriteFailure.count, 1);
  ok(!fromWriteFailure.add('a'));
});

test('createDiscoveries works with null storage and finds the nearest site', () => {
  const a = makeSite('a', 0, 0, 10);
  const b = makeSite('b', 10, 0, 10);
  const c = makeSite('c', 0, 20, 10);
  const sites = [a, b, c];
  const discoveries = createDiscoveries(['a', 'b', 'c'], null);

  eq(discoveries.nearest([], 3, 4), null);
  let next = discoveries.nearest(sites, 3, 4);
  ok(next.site === a);
  near(next.distance, 5);

  ok(discoveries.add('a'));
  next = discoveries.nearest(sites, 3, 4);
  ok(next.site === b);
  near(next.distance, Math.sqrt(65));

  ok(discoveries.add('b'));
  next = discoveries.nearest(sites, 3, 4);
  ok(next.site === c);
  near(next.distance, Math.sqrt(265));

  ok(discoveries.add('c'));
  eq(discoveries.nearest(sites, 3, 4), null);
  eq(discoveries.count, 3);
});

test('createDiscoveries merges saved ids from another window before adding', () => {
  const storage = makeStorage();
  const first = createDiscoveries(['a', 'b', 'c'], storage);
  const second = createDiscoveries(['a', 'b', 'c'], storage);

  ok(first.add('a'));
  ok(second.add('b'));
  eq(storedIds(storage).sort(), ['a', 'b']);
  ok(first.add('c'));
  eq(storedIds(storage).sort(), ['a', 'b', 'c']);
  ok(first.has('b'));
});

test('bearingTo gives the stated examples', () => {
  near(bearingTo(0, 0, 0, 10, 0), PI / 2);
  near(bearingTo(0, 0, 0, 0, 10), PI);
  near(bearingTo(0, 0, PI / 2, 0, -10), PI / 2);
  near(bearingTo(0, 0, -PI / 2, 10, 0), 0);
  eq(bearingTo(2, 3, 1.2, 2, 3), 0);
});

test('bearingTo covers all four directions at four yaw angles', () => {
  const targets = {
    N: [0, -10],
    E: [10, 0],
    S: [0, 10],
    W: [-10, 0]
  };
  const cases = [
    [0, { N: 0, E: PI / 2, S: PI, W: -PI / 2 }],
    [PI / 2, { N: PI / 2, E: PI, S: -PI / 2, W: 0 }],
    [PI, { N: PI, E: -PI / 2, S: 0, W: PI / 2 }],
    [-PI / 2, { N: -PI / 2, E: 0, S: PI / 2, W: PI }]
  ];

  for (const [yaw, expected] of cases) {
    for (const direction of Object.keys(targets)) {
      const [x, z] = targets[direction];
      const angle = bearingTo(0, 0, yaw, x, z);
      near(angle, expected[direction]);
      ok(angle > -PI && angle <= PI, 'bearing must be in (-PI, PI]');
    }
  }
});

test('bearingTo keeps the sign for small offsets from an axis', () => {
  near(bearingTo(0, 0, 0, 1e-9, -10), 1e-10);
  near(bearingTo(0, 0, 0, -1e-9, -10), -1e-10);
  near(bearingTo(0, 0, 0, 10, 1e-9), PI / 2 + 1e-10);
  near(bearingTo(0, 0, 0, 10, -1e-9), PI / 2 - 1e-10);
});

test('compassPoint uses the nearest of eight directions', () => {
  const cases = [
    [0, 'N'],
    [PI / 4, 'NW'],
    [PI / 2, 'W'],
    [3 * PI / 4, 'SW'],
    [PI, 'S'],
    [5 * PI / 4, 'SE'],
    [3 * PI / 2, 'E'],
    [7 * PI / 4, 'NE'],
    [-PI / 2, 'E'],
    [7 * PI, 'S'],
    [2 * PI, 'N'],
    [-2 * PI, 'N'],
    [100 * TAU, 'N'],
    [-100 * TAU, 'N'],
    [0.1, 'N'],
    [-0.1, 'N'],
    [PI / 4 + 0.1, 'NW'],
    [-PI / 4 - 0.1, 'NE']
  ];

  for (const [yaw, expected] of cases) eq(compassPoint(yaw), expected);
});

done();
