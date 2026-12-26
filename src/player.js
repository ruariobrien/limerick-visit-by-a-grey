import { approach, approachAngle, stepVelocity, wishDirection } from './motion.js';

const RADIUS = 0.35;
const MAX_DT = 0.1;
const WALK_SPEED = 2.2;
const RUN_SPEED = 7;
const TURN_SPEED = 2.2;
const LOOK_SENSITIVITY = 0.0022;
const MIN_PITCH = -Math.PI / 3;
const MAX_PITCH = 70 * Math.PI / 180;

const FORWARD_KEYS = ['KeyW', 'ArrowUp'];
const BACKWARD_KEYS = ['KeyS', 'ArrowDown'];
const LEFT_STRAFE_KEYS = ['KeyA'];
const RIGHT_STRAFE_KEYS = ['KeyD'];
const LEFT_TURN_KEYS = ['ArrowLeft'];
const RIGHT_TURN_KEYS = ['ArrowRight'];

function finiteOr(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

export function createPlayer(options) {
  const { world, input, x, z, yaw, groundAt } = options;
  const startX = finiteOr(x, 0);
  const startZ = finiteOr(z, 0);
  const startYaw = finiteOr(yaw, 0);
  const look = { x: 0, y: 0 };
  const wish = { x: 0, z: 0 };
  const velocity = { x: 0, z: 0 };

  function groundHeight(atX, atZ, fallback) {
    return finiteOr(groundAt(atX, atZ), fallback);
  }

  const player = {
    position: {
      x: startX,
      y: groundHeight(startX, startZ, 0),
      z: startZ
    },
    yaw: startYaw,
    pitch: 0,
    bodyYaw: startYaw,
    speed: 0,
    enabled: true,
    update,
    teleport
  };

  function axis(negativeCodes, positiveCodes) {
    return finiteOr(input.axis(negativeCodes, positiveCodes), 0);
  }

  function shiftDown() {
    return input.down('ShiftLeft') || input.down('ShiftRight');
  }

  function update(dt) {
    const step = clamp(finiteOr(dt, 0), 0, MAX_DT);

    if (!player.enabled) {
      player.speed = 0;
      velocity.x = 0;
      velocity.z = 0;
      return;
    }

    input.takeLook(look);
    const lookX = finiteOr(look.x, 0);
    const lookY = finiteOr(look.y, 0);
    look.x = 0;
    look.y = 0;

    const turn = axis(LEFT_TURN_KEYS, RIGHT_TURN_KEYS);
    player.yaw = finiteOr(player.yaw - turn * TURN_SPEED * step, player.yaw);
    player.yaw = finiteOr(
      player.yaw - lookX * LOOK_SENSITIVITY,
      player.yaw
    );
    player.pitch = clamp(
      finiteOr(player.pitch - lookY * LOOK_SENSITIVITY, player.pitch),
      MIN_PITCH,
      MAX_PITCH
    );

    const forward = axis(BACKWARD_KEYS, FORWARD_KEYS);
    const strafe = axis(LEFT_STRAFE_KEYS, RIGHT_STRAFE_KEYS);
    wishDirection(player.yaw, forward, strafe, wish);
    const speed = shiftDown() ? RUN_SPEED : WALK_SPEED;
    stepVelocity(velocity, wish, speed, step);

    const oldX = player.position.x;
    const oldZ = player.position.z;
    const dx = velocity.x * step;
    const dz = velocity.z * step;

    let nextX = oldX;
    let nextZ = oldZ;
    const next = world.move(oldX, oldZ, dx, dz, RADIUS);
    if (next != null && typeof next === 'object') {
      nextX = finiteOr(next.x, oldX);
      nextZ = finiteOr(next.z, oldZ);
    }

    const actualX = nextX - oldX;
    const actualZ = nextZ - oldZ;
    player.position.x = nextX;
    player.position.z = nextZ;

    if (step > 0) {
      velocity.x = actualX / step;
      velocity.z = actualZ / step;
    } else {
      velocity.x = 0;
      velocity.z = 0;
    }
    const actualSpeed = Math.hypot(velocity.x, velocity.z);
    player.speed = approach(player.speed, actualSpeed, 12, step);

    if (forward !== 0 || strafe !== 0) {
      // Backing straight up keeps the facing direction. Other movement follows
      // the real slide when there is enough of one, or the wished direction.
      const targetYaw = forward < 0 && strafe === 0
        ? player.yaw
        : actualSpeed > 0.8
          ? Math.atan2(-actualX, -actualZ)
          : Math.atan2(-wish.x, -wish.z);
      player.bodyYaw = approachAngle(player.bodyYaw, targetYaw, 10, step);
    }

    const targetGround = groundHeight(nextX, nextZ, player.position.y);
    player.position.y = approach(player.position.y, targetGround, 30, step);
  }

  function teleport(x, z, yaw) {
    const requestedX = finiteOr(x, player.position.x);
    const requestedZ = finiteOr(z, player.position.z);
    let freeX = requestedX;
    let freeZ = requestedZ;

    const free = world.findFree(requestedX, requestedZ, RADIUS);
    if (free != null && typeof free === 'object') {
      freeX = finiteOr(free.x, requestedX);
      freeZ = finiteOr(free.z, requestedZ);
    }

    player.position.x = freeX;
    player.position.z = freeZ;
    player.position.y = groundHeight(freeX, freeZ, player.position.y);
    player.yaw = finiteOr(yaw, player.yaw);
    player.bodyYaw = player.yaw;
    player.speed = 0;
    velocity.x = 0;
    velocity.z = 0;
  }

  return player;
}
