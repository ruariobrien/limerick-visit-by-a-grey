import { test, eq, ok, near, done } from './harness.mjs';
import { createFollowCamera } from '../src/follow-camera.js';

const deg = degrees => degrees * Math.PI / 180;

function makePlayer(x = 0, y = 0, z = 0, yaw = 0, pitch = 0, speed = 0) {
  return { position: { x, y, z }, yaw, pitch, speed };
}

function openCamera(input = { takeWheel: () => 0 }) {
  return createFollowCamera({
    world: { inSolid: () => false },
    input,
    groundAt: () => 0
  });
}

test('third person starts four metres behind and to the right', () => {
  const camera = openCamera();
  const pose = camera.pose;
  camera.update(0.016, makePlayer(), 1.6);

  ok(camera.pose === pose, 'update should change the pose in place');
  eq(camera.view, 'third');
  eq(camera.near, 0.25);
  near(camera.pose.x, 0.45);
  near(camera.pose.y, 1.95);
  near(camera.pose.z, 4);
  near(camera.pose.yaw, 0);
  near(camera.pose.pitch, 0);
  ok(!camera.headHidden);
});

test('a wall two metres behind keeps the camera in front of it', () => {
  const camera = createFollowCamera({
    world: { inSolid: (x, z) => z >= 2 },
    input: { takeWheel: () => 0 },
    groundAt: () => 0
  });
  camera.update(0.016, makePlayer(), 1.6);

  ok(camera.pose.z > 0, 'the camera should remain behind the player');
  ok(camera.pose.z < 2, 'the camera should be in front of the wall');
  near(camera.pose.x, 0.45);
});

test('looking steeply up never puts the third person camera below ground clearance', () => {
  const camera = openCamera();
  const player = makePlayer();
  for (const angle of [60, 80, 89.999, 90]) {
    player.pitch = deg(angle);
    camera.update(0.016, player, 1.6);
    ok(camera.pose.y >= 0.25, `camera height at ${angle} degrees was ${camera.pose.y}`);
    ok(Number.isFinite(camera.pose.x));
    ok(Number.isFinite(camera.pose.y));
    ok(Number.isFinite(camera.pose.z));
  }
});

test('first person uses a level forward offset and hides the head', () => {
  const camera = openCamera();
  const player = makePlayer(2, 3, 4, 0, 0.6, 0);
  camera.toggle();
  eq(camera.view, 'first');
  eq(camera.near, 0.08);
  eq(camera.headHidden, true);

  camera.update(0.016, player, 1.7);
  near(camera.pose.x, 2);
  near(camera.pose.y, 4.7);
  near(camera.pose.z, 3.88);
  near(camera.pose.yaw, player.yaw);
  near(camera.pose.pitch, player.pitch);
});

test('leaving a wall grows the distance smoothly instead of jumping', () => {
  let blocked = true;
  const camera = createFollowCamera({
    world: { inSolid: (x, z) => blocked && z >= 2 },
    input: { takeWheel: () => 0 },
    groundAt: () => 0
  });
  const player = makePlayer();
  camera.update(0.016, player, 1.6);
  const before = camera.pose.z;
  ok(before < 2);

  blocked = false;
  camera.update(0.1, player, 1.6);
  const after = camera.pose.z;
  ok(after > before, 'the camera should move farther away');
  ok(after < 4, 'the camera should not jump straight to the wanted distance');
  ok(after - before < 1, 'one update should only approach the new distance');
});

test('the wheel changes the wanted distance within two to nine metres', () => {
  let wheel = 0;
  const input = {
    takeWheel() {
      const result = wheel;
      wheel = 0;
      return result;
    }
  };
  const camera = openCamera(input);
  const player = makePlayer();

  wheel = 100;
  camera.update(10, player, 1.6);
  near(camera.pose.z, 9, 1e-6);

  wheel = -100;
  camera.update(10, player, 1.6);
  near(camera.pose.z, 2);
  wheel = -100;
  camera.update(10, player, 1.6);
  near(camera.pose.z, 2);

  wheel = 100;
  camera.update(10, player, 1.6);
  near(camera.pose.z, 9, 1e-6);
});

test('missing and non-finite input never produces a NaN pose', () => {
  const camera = createFollowCamera(null);
  const player = {
    position: { x: NaN, y: Infinity, z: -Infinity },
    yaw: NaN,
    pitch: Infinity,
    speed: NaN
  };
  camera.update(NaN, player, NaN);
  for (const key of ['x', 'y', 'z', 'yaw', 'pitch']) {
    ok(Number.isFinite(camera.pose[key]), `${key} should be finite`);
  }

  camera.toggle();
  camera.update(Infinity, null, Infinity);
  for (const key of ['x', 'y', 'z', 'yaw', 'pitch']) {
    ok(Number.isFinite(camera.pose[key]), `${key} should remain finite`);
  }
});

done();
