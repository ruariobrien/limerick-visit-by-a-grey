const TAU = Math.PI * 2;

function finiteOr(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

function approachFactor(rate, dt) {
  const safeRate = finiteOr(rate, 0);
  const safeDt = finiteOr(dt, 0);
  if (safeRate <= 0 || safeDt <= 0) return 0;
  return 1 - Math.exp(-safeRate * safeDt);
}

function interpolate(current, target, factor) {
  if (factor === 0) return current;
  if (factor === 1) return target;
  const delta = target - current;
  if (Number.isFinite(delta)) return current + delta * factor;
  return current * (1 - factor) + target * factor;
}

export function wrapAngle(a) {
  if (!Number.isFinite(a)) return 0;
  let wrapped = a % TAU;
  if (wrapped <= -Math.PI) wrapped += TAU;
  else if (wrapped > Math.PI) wrapped -= TAU;
  return wrapped === 0 ? 0 : wrapped;
}

export function wishDirection(yaw, forward, strafe, out) {
  if (!out || typeof out !== 'object') out = {};
  yaw = finiteOr(yaw, 0);
  forward = Math.max(-1, Math.min(1, finiteOr(forward, 0)));
  strafe = Math.max(-1, Math.min(1, finiteOr(strafe, 0)));

  const length = Math.hypot(forward, strafe);
  if (length === 0) {
    out.x = 0;
    out.z = 0;
    return out;
  }
  if (length > 1) {
    forward /= length;
    strafe /= length;
  }

  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  let x = -sin * forward + cos * strafe;
  let z = -cos * forward - sin * strafe;
  const worldLength = Math.hypot(x, z);
  if (worldLength > 1) {
    x /= worldLength;
    z /= worldLength;
  }
  out.x = x === 0 ? 0 : x;
  out.z = z === 0 ? 0 : z;
  return out;
}

export function approach(current, target, rate, dt) {
  const safeCurrent = finiteOr(current, 0);
  const safeTarget = finiteOr(target, safeCurrent);
  return interpolate(safeCurrent, safeTarget, approachFactor(rate, dt));
}

export function approachAngle(current, target, rate, dt) {
  const safeCurrent = finiteOr(current, 0);
  const safeTarget = finiteOr(target, safeCurrent);
  const delta = wrapAngle(wrapAngle(safeTarget) - wrapAngle(safeCurrent));
  return approach(safeCurrent, safeCurrent + delta, rate, dt);
}

export function stepVelocity(velocity, wish, speed, dt) {
  if (!velocity || typeof velocity !== 'object') velocity = {};
  const x = finiteOr(velocity.x, 0);
  const z = finiteOr(velocity.z, 0);
  const wishX = wish ? finiteOr(wish.x, 0) : 0;
  const wishZ = wish ? finiteOr(wish.z, 0) : 0;
  const safeSpeed = Math.max(0, finiteOr(speed, 0));
  const hasWish = wishX !== 0 || wishZ !== 0;
  const factor = approachFactor(hasWish ? 10 : 14, dt);

  if (factor === 0) {
    velocity.x = x;
    velocity.z = z;
    return velocity;
  }

  const targetX = finiteOr(wishX * safeSpeed, 0);
  const targetZ = finiteOr(wishZ * safeSpeed, 0);
  let nextX = finiteOr(interpolate(x, targetX, factor), x);
  let nextZ = finiteOr(interpolate(z, targetZ, factor), z);
  if (!hasWish && Math.hypot(nextX, nextZ) < 0.01) {
    nextX = 0;
    nextZ = 0;
  }
  velocity.x = nextX;
  velocity.z = nextZ;
  return velocity;
}

export function clearDistance(isBlocked, fromX, fromZ, toX, toZ, step, margin) {
  if (typeof isBlocked !== 'function' ||
      !Number.isFinite(fromX) || !Number.isFinite(fromZ) ||
      !Number.isFinite(toX) || !Number.isFinite(toZ)) return 0;

  const length = Math.hypot(toX - fromX, toZ - fromZ);
  if (!Number.isFinite(length)) return 0;
  if (isBlocked(fromX, fromZ)) return 0;
  if (length === 0) return 0;
  if (!Number.isFinite(step) || step <= 0) return 0;

  const steps = Math.ceil(length / step);
  if (!Number.isSafeInteger(steps)) return 0;
  const safeMargin = Math.max(0, finiteOr(margin, 0));

  for (let i = 1; i <= steps; i++) {
    const distance = i === steps ? length : i * step;
    const t = distance / length;
    const x = i === steps ? toX : fromX * (1 - t) + toX * t;
    const z = i === steps ? toZ : fromZ * (1 - t) + toZ * t;
    if (isBlocked(x, z)) return Math.max(0, distance - safeMargin);
  }
  return length;
}

export function smoothstep01(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  if (!Number.isFinite(t)) return 0;
  return t * t * (3 - 2 * t);
}
