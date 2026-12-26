import { approach, clearDistance } from './motion.js';

const TAU = Math.PI * 2;
const INITIAL_DISTANCE = 4;
const MIN_DISTANCE = 2;
const MAX_DISTANCE = 9;
const WHEEL_STEP = 0.6;
const PIVOT_HEIGHT = 0.35;
const SHOULDER_DISTANCE = 0.45;
const FIRST_PERSON_FORWARD = 0.12;
const FIRST_PERSON_NEAR = 0.08;
const THIRD_PERSON_NEAR = 0.25;
const GROUND_CLEARANCE = 0.25;
const GROUND_STEP = 0.1;
const GROUND_LOOK_AHEAD = 0.3;
const MAX_HEIGHT_ABOVE_GROUND = 16;
const HEAD_HIDE_DISTANCE = 0.8;
const COLLISION_STEP = 0.15;
const COLLISION_MARGIN = 0.3;
const HORIZONTAL_EPSILON = 1e-6;
const BOB_HEIGHT = 0.03;
const RUN_SPEED = 7;
const BOB_RADIANS_PER_METRE = 4;
const BOB_PERIOD_DISTANCE = TAU / BOB_RADIANS_PER_METRE;

function finiteOr(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

function nothingBlocked() {
  return false;
}

export function createFollowCamera(options = {}) {
  const { world, input, groundAt } = options || {};
  const pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  const inSolid = world != null && typeof world.inSolid === 'function'
    ? world.inSolid
    : nothingBlocked;
  let wantedDistance = INITIAL_DISTANCE;
  let usedDistance = INITIAL_DISTANCE;
  let bobPhase = 0;
  let previousX = 0;
  let previousZ = 0;
  let hasPrevious = false;

  function groundHeight(x, z, fallback) {
    const safeFallback = finiteOr(fallback, 0);
    if (typeof groundAt !== 'function' || !Number.isFinite(x) || !Number.isFinite(z)) {
      return safeFallback;
    }
    return finiteOr(groundAt(x, z), safeFallback);
  }

  // Follow the ray outwards and stop at the first place where the ground is in
  // the way. The ground is read a little further on, to keep off steep edges.
  function groundLimited(distance, startX, startY, startZ,
                         rayX, rayY, rayZ, length, fallbackGround) {
    const limit = Math.max(0, finiteOr(distance, 0));
    if (!(length > 0)) return 0;
    const clearAt = (along) => {
      const ahead = (along + GROUND_LOOK_AHEAD) / length;
      const ground = groundHeight(startX + rayX * ahead, startZ + rayZ * ahead, fallbackGround);
      const here = groundHeight(startX + rayX * along / length, startZ + rayZ * along / length, fallbackGround);
      return startY + rayY * along / length >= Math.max(ground, here) + GROUND_CLEARANCE;
    };
    const steps = Math.ceil(limit / GROUND_STEP);
    let clear = 0;
    for (let i = 0; i <= steps; i++) {
      const along = Math.min(limit, i * GROUND_STEP);
      if (clearAt(along)) { clear = along; continue; }
      let blocked = along;
      for (let k = 0; k < 12; k++) {
        const middle = (clear + blocked) / 2;
        if (clearAt(middle)) clear = middle; else blocked = middle;
      }
      return clear;
    }
    return limit;
  }

  function toggle() {
    camera.view = camera.view === 'third' ? 'first' : 'third';
    camera.near = camera.view === 'first' ? FIRST_PERSON_NEAR : THIRD_PERSON_NEAR;
    camera.headHidden = camera.view === 'first';
  }

  function update(dt, player, eyeHeight) {
    const step = Math.max(0, finiteOr(dt, 0));
    const source = player != null && typeof player === 'object' ? player : null;
    const position = source != null && source.position != null &&
      typeof source.position === 'object' ? source.position : null;
    const px = finiteOr(position != null ? position.x : 0, 0);
    const py = finiteOr(position != null ? position.y : 0, 0);
    const pz = finiteOr(position != null ? position.z : 0, 0);
    const yaw = finiteOr(source != null ? source.yaw : 0, 0);
    const pitch = finiteOr(source != null ? source.pitch : 0, 0);
    const speed = finiteOr(source != null ? source.speed : 0, 0);
    const eye = finiteOr(eyeHeight, 0);
    const forwardX = -Math.sin(yaw);
    const forwardZ = -Math.cos(yaw);

    pose.yaw = yaw;
    pose.pitch = pitch;

    if (camera.view === 'first') {
      if (input != null && typeof input.takeWheel === 'function') {
        input.takeWheel();
      }
      let walked = hasPrevious
        ? Math.hypot(px - previousX, pz - previousZ)
        : Math.max(0, speed) * step;
      if (!Number.isFinite(walked) || walked < 0) walked = 0;
      // Distance, rather than elapsed time, drives the bob phase.
      bobPhase = (bobPhase +
        (walked % BOB_PERIOD_DISTANCE) * BOB_RADIANS_PER_METRE) % TAU;
      previousX = px;
      previousZ = pz;
      hasPrevious = true;

      const speedFactor = Math.min(1, Math.max(0, speed) / RUN_SPEED);
      const bob = Math.sin(bobPhase) * BOB_HEIGHT * speedFactor;
      pose.x = finiteOr(px + forwardX * FIRST_PERSON_FORWARD, px);
      pose.y = finiteOr(py + eye + bob, py);
      pose.z = finiteOr(pz + forwardZ * FIRST_PERSON_FORWARD, pz);
      camera.near = FIRST_PERSON_NEAR;
      camera.headHidden = true;
      return;
    }

    hasPrevious = false;
    let wheel = 0;
    if (input != null && typeof input.takeWheel === 'function') {
      wheel = finiteOr(input.takeWheel(), 0);
    }
    const changedDistance = wantedDistance + wheel * WHEEL_STEP;
    if (Number.isFinite(changedDistance)) {
      wantedDistance = clamp(changedDistance, MIN_DISTANCE, MAX_DISTANCE);
    } else if (wheel > 0) {
      wantedDistance = MAX_DISTANCE;
    } else if (wheel < 0) {
      wantedDistance = MIN_DISTANCE;
    }

    const pivotY = finiteOr(py + eye + PIVOT_HEIGHT, py);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const shoulderTargetX = px + rightX * SHOULDER_DISTANCE;
    const shoulderTargetZ = pz + rightZ * SHOULDER_DISTANCE;
    const shoulderClearance = clearDistance(
      inSolid, px, pz, shoulderTargetX, shoulderTargetZ,
      COLLISION_STEP, COLLISION_MARGIN
    );
    const shoulderDistance = groundLimited(
      clamp(finiteOr(shoulderClearance, 0), 0, SHOULDER_DISTANCE),
      px, pivotY, pz, rightX, 0, rightZ, 1, py
    );
    const shoulderX = px + rightX * shoulderDistance;
    const shoulderZ = pz + rightZ * shoulderDistance;

    const pitchCos = Math.cos(pitch);
    const pitchSin = Math.sin(pitch);
    const backX = -forwardX * wantedDistance * pitchCos;
    const backZ = -forwardZ * wantedDistance * pitchCos;
    const backY = -wantedDistance * pitchSin;
    const endX = shoulderX + backX;
    const endY = pivotY + backY;
    const endZ = shoulderZ + backZ;
    const endGround = groundHeight(endX, endZ, py);
    let targetDistance = wantedDistance;

    // Above the height limit the 2D solid test would incorrectly treat a
    // building below the camera as an obstruction.
    if (endY <= endGround + MAX_HEIGHT_ABOVE_GROUND) {
      const horizontalLength = Math.hypot(backX, backZ);
      if (horizontalLength > HORIZONTAL_EPSILON) {
        const horizontalClearance = clearDistance(
          inSolid, shoulderX, shoulderZ, endX, endZ,
          COLLISION_STEP, COLLISION_MARGIN
        );
        const fraction = clamp(
          finiteOr(horizontalClearance, 0) / horizontalLength, 0, 1
        );
        targetDistance = wantedDistance * fraction;
      }
    }

    targetDistance = groundLimited(
      targetDistance, shoulderX, pivotY, shoulderZ, backX, backY, backZ, wantedDistance, py
    );
    targetDistance = clamp(finiteOr(targetDistance, 0), 0, wantedDistance);

    if (targetDistance < usedDistance) usedDistance = targetDistance;
    else usedDistance = approach(usedDistance, targetDistance, 4, step);
    usedDistance = groundLimited(
      usedDistance, shoulderX, pivotY, shoulderZ, backX, backY, backZ, wantedDistance, py
    );
    usedDistance = clamp(finiteOr(usedDistance, 0), 0, wantedDistance);

    const fraction = usedDistance / wantedDistance;
    pose.x = finiteOr(shoulderX + backX * fraction, shoulderX);
    pose.y = finiteOr(pivotY + backY * fraction, pivotY);
    pose.z = finiteOr(shoulderZ + backZ * fraction, shoulderZ);

    // This also covers a pivot below the ground when given an invalid eye height.
    const finalGround = groundHeight(pose.x, pose.z, py);
    const minimumY = finalGround + GROUND_CLEARANCE;
    if (pose.y < minimumY) pose.y = minimumY;
    if (!Number.isFinite(pose.y)) pose.y = finiteOr(pivotY, 0);

    camera.near = THIRD_PERSON_NEAR;
    camera.headHidden = Math.hypot(
      pose.x - px, pose.y - pivotY, pose.z - pz
    ) < HEAD_HIDE_DISTANCE;
  }

  const camera = {
    pose,
    view: 'third',
    near: THIRD_PERSON_NEAR,
    headHidden: false,
    toggle,
    update
  };
  return camera;
}
