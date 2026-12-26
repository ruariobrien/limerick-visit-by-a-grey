import { approach, wishDirection } from './motion.js';

const MAX_DT = 0.1;
const INITIAL_HEIGHT = 180;
const MIN_HEIGHT = 15;
const MAX_HEIGHT = 600;
const ENTER_DISTANCE = 140;
const HEIGHT_RATE = 0.8;
const WHEEL_STEP = 0.08;
const MOVE_RATE = 6;
const MOVE_SPEED = 0.7;
const LOOK_RATE = 0.0022;
const MIN_PITCH = -89 * Math.PI / 180;
const MAX_PITCH = -10 * Math.PI / 180;

const FORWARD_KEYS = ['KeyW', 'ArrowUp'];
const BACKWARD_KEYS = ['KeyS', 'ArrowDown'];
const LEFT_STRAFE_KEYS = ['KeyA', 'ArrowLeft'];
const RIGHT_STRAFE_KEYS = ['KeyD', 'ArrowRight'];
const HEIGHT_DOWN_KEYS = ['KeyQ'];
const HEIGHT_UP_KEYS = ['KeyE'];

function finiteOr(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, finiteOr(value, 0)));
}

export function createWorldView(options = {}) {
  const { input, bounds, groundAt } = options || {};
  let xmin = -Infinity, zmin = -Infinity;
  let xmax = Infinity, zmax = Infinity;

  if (Array.isArray(bounds) && bounds.length >= 4 &&
      Number.isFinite(bounds[0]) && Number.isFinite(bounds[1]) &&
      Number.isFinite(bounds[2]) && Number.isFinite(bounds[3])) {
    xmin = bounds[0];
    zmin = bounds[1];
    xmax = bounds[2];
    zmax = bounds[3];
    if (xmin > xmax) {
      const swap = xmin;
      xmin = xmax;
      xmax = swap;
    }
    if (zmin > zmax) {
      const swap = zmin;
      zmin = zmax;
      zmax = swap;
    }
  }

  const pose = {
    x: 0,
    y: INITIAL_HEIGHT,
    z: 0,
    yaw: 0,
    pitch: -45 * Math.PI / 180
  };
  const focus = { x: 0, y: 0, z: 0 };
  const look = { x: 0, y: 0 };
  const wish = { x: 0, z: 0 };
  const velocity = { x: 0, z: 0 };

  function groundHeight(x, z, fallback) {
    const safeFallback = finiteOr(fallback, 0);
    if (typeof groundAt !== 'function' || !Number.isFinite(x) || !Number.isFinite(z)) {
      return safeFallback;
    }
    return finiteOr(groundAt(x, z), safeFallback);
  }

  function axis(negativeCodes, positiveCodes) {
    if (input == null || typeof input.axis !== 'function') return 0;
    return finiteOr(input.axis(negativeCodes, positiveCodes), 0);
  }

  function shiftDown() {
    return input != null && typeof input.down === 'function' &&
      Boolean(input.down('ShiftLeft') || input.down('ShiftRight'));
  }

  function wheelDelta() {
    if (input == null || typeof input.takeWheel !== 'function') return 0;
    return finiteOr(input.takeWheel(), 0);
  }

  function updateFocus() {
    const yaw = finiteOr(pose.yaw, 0);
    const pitch = clamp(finiteOr(pose.pitch, MAX_PITCH), MIN_PITCH, MAX_PITCH);
    const tangent = Math.tan(-pitch);
    const limit = 3 * camera.height;
    let distance = camera.height / tangent;
    if (!Number.isFinite(distance) || distance > limit) distance = limit;
    if (distance < 0) distance = 0;

    const forwardX = -Math.sin(yaw);
    const forwardZ = -Math.cos(yaw);
    focus.x = clamp(finiteOr(pose.x + forwardX * distance, pose.x), xmin, xmax);
    focus.z = clamp(finiteOr(pose.z + forwardZ * distance, pose.z), zmin, zmax);
    focus.y = groundHeight(
      focus.x,
      focus.z,
      groundHeight(pose.x, pose.z, 0)
    );
  }

  function enter(player) {
    const source = player != null && typeof player === 'object' ? player : null;
    const position = source != null && source.position != null &&
      typeof source.position === 'object' ? source.position : null;
    const px = finiteOr(position != null ? position.x : undefined, finiteOr(pose.x, 0));
    const pz = finiteOr(position != null ? position.z : undefined, finiteOr(pose.z, 0));
    const playerGround = groundHeight(px, pz, 0);
    const py = finiteOr(position != null ? position.y : undefined, playerGround);
    const playerYaw = finiteOr(source != null ? source.yaw : 0, 0);

    camera.height = INITIAL_HEIGHT;
    const behindX = px + Math.sin(playerYaw) * ENTER_DISTANCE;
    const behindZ = pz + Math.cos(playerYaw) * ENTER_DISTANCE;
    pose.x = clamp(finiteOr(behindX, px), xmin, xmax);
    pose.z = clamp(finiteOr(behindZ, pz), zmin, zmax);

    const cameraGround = groundHeight(pose.x, pose.z, playerGround);
    pose.y = finiteOr(
      cameraGround + camera.height,
      finiteOr(playerGround + camera.height, INITIAL_HEIGHT)
    );

    const dx = px - pose.x;
    const dz = pz - pose.z;
    const horizontal = Math.hypot(dx, dz);
    if (dx !== 0 || dz !== 0) {
      pose.yaw = finiteOr(Math.atan2(-dx, -dz), playerYaw);
    } else {
      pose.yaw = playerYaw;
    }
    const pitch = Math.atan2(py - pose.y, horizontal);
    pose.pitch = clamp(finiteOr(pitch, MAX_PITCH), MIN_PITCH, MAX_PITCH);

    velocity.x = 0;
    velocity.z = 0;
    updateFocus();
  }

  function update(dt) {
    const step = Math.max(0, Math.min(MAX_DT, finiteOr(dt, 0)));
    camera.height = clamp(
      finiteOr(camera.height, INITIAL_HEIGHT),
      MIN_HEIGHT,
      MAX_HEIGHT
    );
    pose.x = clamp(pose.x, xmin, xmax);
    pose.z = clamp(pose.z, zmin, zmax);
    pose.yaw = finiteOr(pose.yaw, 0);
    pose.pitch = clamp(
      finiteOr(pose.pitch, MAX_PITCH),
      MIN_PITCH,
      MAX_PITCH
    );

    let lookResult = look;
    if (input != null && typeof input.takeLook === 'function') {
      lookResult = input.takeLook(look);
    }
    const lookSource = lookResult != null &&
      (typeof lookResult === 'object' || typeof lookResult === 'function')
      ? lookResult
      : look;
    const lookX = finiteOr(lookSource.x, 0);
    const lookY = finiteOr(lookSource.y, 0);
    look.x = 0;
    look.y = 0;

    pose.yaw = finiteOr(pose.yaw - lookX * LOOK_RATE, pose.yaw);
    pose.pitch = clamp(
      finiteOr(pose.pitch - lookY * LOOK_RATE, pose.pitch),
      MIN_PITCH,
      MAX_PITCH
    );

    const heightAxis = axis(HEIGHT_DOWN_KEYS, HEIGHT_UP_KEYS);
    const wheel = wheelDelta();
    const keyFactor = Math.exp(heightAxis * HEIGHT_RATE * step);
    const wheelFactor = Math.pow(1 + WHEEL_STEP, wheel);
    let nextHeight = camera.height * keyFactor * wheelFactor;
    if (Number.isNaN(nextHeight)) nextHeight = camera.height;
    if (nextHeight === Infinity) nextHeight = MAX_HEIGHT;
    else if (nextHeight === -Infinity) nextHeight = MIN_HEIGHT;
    camera.height = clamp(nextHeight, MIN_HEIGHT, MAX_HEIGHT);

    const forward = axis(BACKWARD_KEYS, FORWARD_KEYS);
    const strafe = axis(LEFT_STRAFE_KEYS, RIGHT_STRAFE_KEYS);
    wishDirection(pose.yaw, forward, strafe, wish);
    const speed = MOVE_SPEED * camera.height * (shiftDown() ? 2 : 1);
    velocity.x = approach(velocity.x, wish.x * speed, MOVE_RATE, step);
    velocity.z = approach(velocity.z, wish.z * speed, MOVE_RATE, step);

    const nextX = pose.x + velocity.x * step;
    const nextZ = pose.z + velocity.z * step;
    pose.x = clamp(finiteOr(nextX, pose.x), xmin, xmax);
    pose.z = clamp(finiteOr(nextZ, pose.z), zmin, zmax);

    const fallbackGround = finiteOr(pose.y - camera.height, 0);
    const ground = groundHeight(pose.x, pose.z, fallbackGround);
    pose.y = finiteOr(
      ground + camera.height,
      finiteOr(pose.y, camera.height)
    );
    updateFocus();
  }

  const camera = { pose, height: INITIAL_HEIGHT, focus, enter, update };
  pose.x = clamp(pose.x, xmin, xmax);
  pose.z = clamp(pose.z, zmin, zmax);
  pose.y = finiteOr(groundHeight(pose.x, pose.z, 0) + camera.height, camera.height);
  updateFocus();
  return camera;
}
