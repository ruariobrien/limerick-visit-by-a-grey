import { test, eq, ok, near, done } from './harness.mjs';
import { createWorldView } from '../src/world-view.js';

const deg = degrees => degrees * Math.PI / 180;

function makeInput() {
  const keys = new Set();
  let lookX = 0, lookY = 0, wheel = 0;
  return {
    keys,
    axis(negativeCodes, positiveCodes) {
      const negative = negativeCodes.some(code => keys.has(code));
      const positive = positiveCodes.some(code => keys.has(code));
      return negative === positive ? 0 : negative ? -1 : 1;
    },
    down(code) {
      return keys.has(code);
    },
    takeLook(out) {
      out.x = lookX;
      out.y = lookY;
      lookX = 0;
      lookY = 0;
      return out;
    },
    takeWheel() {
      const result = wheel;
      wheel = 0;
      return result;
    },
    look(x, y) {
      lookX = x;
      lookY = y;
    },
    setWheel(value) {
      wheel = value;
    }
  };
}

function makePlayer(x = 0, y = 0, z = 0, yaw = 0) {
  return { position: { x, y, z }, yaw };
}

function openView(input = makeInput(), bounds = [-1000, -1000, 1000, 1000], groundAt = () => 0) {
  return createWorldView({ input, bounds, groundAt });
}

test('enter looks at the player from 140 metres behind', () => {
  const view = openView();
  view.enter(makePlayer(20, 0, 30, -Math.PI / 2));

  near(view.pose.x, -120);
  near(view.pose.z, 30);
  near(view.pose.y, 180);
  near(view.pose.yaw, -Math.PI / 2);
  near(view.pose.pitch, Math.atan2(-180, 140));
  near(view.focus.x, 20);
  near(view.focus.z, 30);
  near(view.focus.y, 0);
});

test('enter still looks at the player when the camera is clamped in a corner', () => {
  const view = openView(makeInput(), [0, 0, 100, 100]);
  view.enter(makePlayer(0, 0, 0, -Math.PI / 4));

  near(view.pose.x, 0);
  near(view.pose.z, 140 * Math.SQRT1_2);
  near(view.pose.y, 180);
  near(view.pose.yaw, 0);
  near(view.pose.pitch, Math.atan2(-180, view.pose.z));
  near(view.focus.x, 0);
  near(view.focus.z, 0);
});

test('E and Q change height exponentially and respect both limits', () => {
  const input = makeInput();
  const view = openView(input);
  view.enter(makePlayer());

  input.keys.add('KeyE');
  for (let i = 0; i < 10; i++) view.update(0.1);
  near(view.height, 180 * Math.exp(0.8), 1e-6);

  for (let i = 0; i < 20; i++) view.update(0.1);
  eq(view.height, 600);

  input.keys.delete('KeyE');
  input.keys.add('KeyQ');
  for (let i = 0; i < 100; i++) view.update(0.1);
  eq(view.height, 30);
});

test('the wheel applies eight percent per notch', () => {
  const input = makeInput();
  const view = openView(input);
  view.enter(makePlayer());

  input.setWheel(1);
  view.update(0);
  near(view.height, 180 * 1.08);

  input.setWheel(-1);
  view.update(0);
  near(view.height, 180);
});

test('W moves along the view direction for north and east', () => {
  for (const yaw of [0, -Math.PI / 2]) {
    const input = makeInput();
    const view = openView(input);
    view.enter(makePlayer(0, 0, 0, yaw));
    const beforeX = view.pose.x, beforeZ = view.pose.z;

    input.keys.add('KeyW');
    view.update(0.1);
    if (yaw === 0) {
      ok(view.pose.z < beforeZ, 'northward W should decrease z');
      near(view.pose.x, beforeX);
    } else {
      ok(view.pose.x > beforeX, 'eastward W should increase x');
      near(view.pose.z, beforeZ);
    }
  }
});

test('movement holds the bounds in all four directions', () => {
  const cases = [
    ['KeyW', 'z', -10],
    ['KeyS', 'z', 10],
    ['KeyA', 'x', -10],
    ['KeyD', 'x', 10]
  ];

  for (const [key, coordinate, boundary] of cases) {
    const input = makeInput();
    const view = openView(input, [-10, -10, 10, 10]);
    view.enter(makePlayer());
    view.pose.x = 0;
    view.pose.z = 0;
    input.keys.add(key);

    for (let i = 0; i < 20; i++) {
      view.update(0.1);
      ok(view.pose.x >= -10 && view.pose.x <= 10, 'x left the bounds');
      ok(view.pose.z >= -10 && view.pose.z <= 10, 'z left the bounds');
    }
    near(view.pose[coordinate], boundary, 1e-6);
  }
});

test('mouse look has the right signs and clamps pitch', () => {
  const input = makeInput();
  const view = openView(input);
  view.enter(makePlayer());
  const yaw = view.pose.yaw, pitch = view.pose.pitch;

  input.look(100, -100);
  view.update(0);
  near(view.pose.yaw, yaw - 0.22);
  near(view.pose.pitch, pitch + 0.22);

  input.look(10000, 10000);
  view.update(0);
  eq(view.pose.pitch, deg(-89));

  input.look(0, -10000);
  view.update(0);
  eq(view.pose.pitch, deg(-10));
});

test('focus follows the view, its distance cap, bounds, and the ground', () => {
  const view = openView(makeInput(), [-1000, -1000, 1000, 1000], (x, z) => x * 0.1 + z * 0.2);
  view.enter(makePlayer());
  view.pose.x = 0;
  view.pose.z = 0;
  view.pose.yaw = 0;
  view.pose.pitch = -Math.PI / 4;
  view.height = 100;
  view.update(0);

  near(view.focus.x, 0);
  near(view.focus.z, -100);
  near(view.focus.y, -20);

  view.pose.pitch = deg(-10);
  view.update(0);
  near(view.focus.z, -300);
  near(view.focus.y, -60);

  view.pose.x = 900;
  view.pose.z = 900;
  view.pose.yaw = -Math.PI / 2;
  view.update(0);
  near(view.focus.x, 1000);
  near(view.focus.y, 280);
});

test('missing and non-finite input never produces a NaN value', () => {
  const view = createWorldView({
    input: null,
    bounds: [NaN, 0, Infinity, 100],
    groundAt: () => NaN
  });
  view.enter({
    position: { x: NaN, y: Infinity, z: -Infinity },
    yaw: NaN
  });
  view.update(NaN);

  for (const key of ['x', 'y', 'z', 'yaw', 'pitch']) {
    ok(Number.isFinite(view.pose[key]), `pose.${key} should be finite`);
  }
  for (const key of ['x', 'y', 'z']) {
    ok(Number.isFinite(view.focus[key]), `focus.${key} should be finite`);
  }
  ok(Number.isFinite(view.height), 'height should be finite');

  const empty = createWorldView();
  empty.enter(null);
  empty.update(Infinity);
  for (const key of ['x', 'y', 'z', 'yaw', 'pitch']) {
    ok(Number.isFinite(empty.pose[key]), `empty pose.${key} should be finite`);
  }
});

done();
