import { test, eq, ok, near, done } from './harness.mjs';
import {
  wrapAngle,
  wishDirection,
  approach,
  approachAngle,
  stepVelocity,
  clearDistance,
  smoothstep01
} from '../src/motion.js';

const deg = degrees => degrees * Math.PI / 180;

test('wrapAngle keeps angles in (-PI, PI]', () => {
  near(wrapAngle(0), 0);
  near(wrapAngle(Math.PI), Math.PI);
  near(wrapAngle(-Math.PI), Math.PI);
  near(wrapAngle(3 * Math.PI), Math.PI);
  near(wrapAngle(-3 * Math.PI), Math.PI);
  near(wrapAngle(Math.PI + 0.25), -Math.PI + 0.25);
  near(wrapAngle(-Math.PI - 0.25), Math.PI - 0.25);
  near(wrapAngle(2 * Math.PI), 0);
  near(wrapAngle(1e-12), 1e-12);
  near(wrapAngle(-1e-12), -1e-12);
  eq(wrapAngle(NaN), 0);
  eq(wrapAngle(Infinity), 0);
  eq(wrapAngle(), 0);
});

test('wishDirection maps forward and right at four yaw angles', () => {
  const cases = [
    [deg(0), { x: 0, z: -1 }, { x: 1, z: 0 }],
    [deg(90), { x: -1, z: 0 }, { x: 0, z: -1 }],
    [deg(180), { x: 0, z: 1 }, { x: -1, z: 0 }],
    [deg(270), { x: 1, z: 0 }, { x: 0, z: 1 }]
  ];
  for (const [yaw, forward, right] of cases) {
    const forwardOut = {};
    const forwardResult = wishDirection(yaw, 1, 0, forwardOut);
    ok(forwardResult === forwardOut, 'wishDirection should return its out object');
    near(forwardOut.x, forward.x);
    near(forwardOut.z, forward.z);

    const rightOut = {};
    wishDirection(yaw, 0, 1, rightOut);
    near(rightOut.x, right.x);
    near(rightOut.z, right.z);
  }
});

test('wishDirection normalizes diagonals and handles zero and invalid input', () => {
  const diagonal = wishDirection(0, 1, 1, {});
  near(diagonal.x, Math.SQRT1_2);
  near(diagonal.z, -Math.SQRT1_2);
  near(Math.hypot(diagonal.x, diagonal.z), 1);

  const clamped = wishDirection(0, 2, 2, {});
  near(clamped.x, diagonal.x);
  near(clamped.z, diagonal.z);
  eq(wishDirection(0, 0, 0, {}), { x: 0, z: 0 });
  eq(wishDirection(NaN, NaN, NaN), { x: 0, z: 0 });

  const omittedOut = wishDirection(0, 1, 0);
  near(omittedOut.x, 0);
  near(omittedOut.z, -1);
});

test('approach is exponential and composes over time', () => {
  const expected = 2 + 8 * (1 - Math.exp(-4 * 0.1));
  near(approach(2, 10, 4, 0.1), expected);

  const once = approach(2, 10, 4, 0.1);
  let repeated = 2;
  for (let i = 0; i < 10; i++) repeated = approach(repeated, 10, 4, 0.01);
  near(once, repeated);

  eq(approach(2, 10, 4, 0), 2);
  eq(approach(2, 10, 4, -1), 2);
  eq(approach(), 0);
  eq(approach(2, Infinity, 4, 0.1), 2);
  eq(approach(2, 10, NaN, 0.1), 2);
  eq(approach(2, 10, 4, NaN), 2);
});

test('approachAngle takes the short way around', () => {
  const halfRate = Math.log(2) / 0.1;
  near(approachAngle(deg(170), deg(-170), halfRate, 0.1), Math.PI);
  near(wrapAngle(approachAngle(deg(170), deg(-170), 100, 1)), deg(-170));
  eq(approachAngle(deg(170), deg(-170), 10, 0), deg(170));
  eq(approachAngle(NaN, NaN, 1, 1), 0);
  eq(approachAngle(1, NaN, 1, 1), 1);
});

test('stepVelocity accelerates, decelerates, and stops small velocities', () => {
  const accelerating = { x: 0, z: 0 };
  const result = stepVelocity(accelerating, { x: 1, z: 0 }, 2, 0.1);
  ok(result === accelerating, 'stepVelocity should return its velocity object');
  near(accelerating.x, 2 * (1 - Math.exp(-10 * 0.1)));
  near(accelerating.z, 0);

  const decelerating = { x: 2, z: 0 };
  stepVelocity(decelerating, { x: 0, z: 0 }, 2, 0.1);
  near(decelerating.x, 2 * Math.exp(-14 * 0.1));
  near(decelerating.z, 0);

  const small = { x: 0.005, z: 0 };
  stepVelocity(small, { x: 0, z: 0 }, 1, 0.1);
  eq(small, { x: 0, z: 0 });

  const unchanged = { x: 1, z: -2 };
  stepVelocity(unchanged, { x: 1, z: 0 }, 3, 0);
  eq(unchanged, { x: 1, z: -2 });

  const invalid = { x: NaN, z: Infinity };
  stepVelocity(invalid, null, 1, 0.1);
  eq(invalid, { x: 0, z: 0 });
  eq(stepVelocity(null, null, 1, 0.1), { x: 0, z: 0 });
});

test('clearDistance returns the full clear length and handles a blocked start', () => {
  near(clearDistance(() => false, 0, 0, 3, 4, 0.5, 10), 5);
  eq(clearDistance(() => true, 0, 0, 3, 4, 0.5, 0.2), 0);
});

test('clearDistance samples through a wall thicker than the step', () => {
  const clearance = clearDistance(
    (x, z) => z === 0 && x >= 4.25 && x <= 5.25,
    0, 0, 10, 0, 0.5, 0.25
  );
  near(clearance, 4.25);
});

test('clearDistance includes the endpoint and handles equal points', () => {
  near(clearDistance(x => x === 1, 0, 0, 1, 0, 0.25, 0.1), 0.9);

  let calls = 0;
  const result = clearDistance(() => {
    calls++;
    return false;
  }, 2, 3, 2, 3, 0.5, 1);
  eq(result, 0);
  eq(calls, 1);
});

test('clearDistance uses bounded steps, clamps margin, and rejects bad input', () => {
  const points = [];
  clearDistance((x, z) => {
    points.push([x, z]);
    return false;
  }, 0, 0, 1, 0, 0.3, 0);
  eq(points.length, 5);
  near(points[4][0], 1);
  for (let i = 1; i < points.length; i++) {
    const distance = Math.hypot(
      points[i][0] - points[i - 1][0],
      points[i][1] - points[i - 1][1]
    );
    ok(distance <= 0.3 + 1e-9, 'each clearDistance step should be bounded');
  }

  eq(clearDistance(x => x >= 0.5, 0, 0, 1, 0, 0.5, 10), 0);
  eq(clearDistance(null, 0, 0, 1, 0, 0.1, 0), 0);
  eq(clearDistance(() => false, NaN, 0, 1, 0, 0.1, 0), 0);
  eq(clearDistance(() => false, 0, 0, 1, 0, 0, 0), 0);
  eq(clearDistance(() => false, 0, 0, 1, 0, Infinity, 0), 0);
});

test('smoothstep01 clamps and handles non-finite input', () => {
  eq(smoothstep01(-1), 0);
  eq(smoothstep01(0), 0);
  near(smoothstep01(0.25), 0.15625);
  near(smoothstep01(0.5), 0.5);
  eq(smoothstep01(1), 1);
  eq(smoothstep01(2), 1);
  eq(smoothstep01(NaN), 0);
  eq(smoothstep01(), 0);
  eq(smoothstep01(Infinity), 1);
  eq(smoothstep01(-Infinity), 0);
});

done();
