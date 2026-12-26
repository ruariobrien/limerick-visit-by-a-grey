const THIGH_LENGTH = 0.30;
const SHIN_LENGTH = 0.27;
const MAX_LEG_REACH = THIGH_LENGTH + SHIN_LENGTH - 1e-4;
const GAIT_WALK_SPEED = 0.6;
const GAIT_RUN_SPEED = 1.8;
const GAIT_RUN_BLEND = 3.2;
const WALK_STANCE = 0.58;
const RUN_STANCE = 0.28;
const MAX_STRIDE = 0.5;
const STRIDE_SCALE = 0.62;
const STRIDE_OFFSET = 0.5;
const IDLE_DROP = 0.569;
const WALK_DROP = 0.52;
const RUN_DROP = 0.505;
const WALK_LIFT = 0.09;
const RUN_LIFT = 0.2;
const BODY_TO_ANKLE = 0.05;

function clamp(value, minimum, maximum) {
  return Math.min(Math.max(value, minimum), maximum);
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function smooth01(t) {
  return t * t * (3 - 2 * t);
}

// Fill a reusable state rather than returning a new object on every frame.
function gait(v, out) {
  const w = clamp(v / GAIT_WALK_SPEED, 0, 1);
  const run = clamp((v - GAIT_RUN_SPEED) / GAIT_RUN_BLEND, 0, 1);
  const stride = Math.min(
    MAX_STRIDE, STRIDE_SCALE * v / (v + STRIDE_OFFSET)
  );
  const stance = mix(WALK_STANCE, RUN_STANCE, run);
  out.w = w;
  out.run = run;
  out.stride = stride;
  out.stance = stance;
  out.rate = v > 0 ? v * stance / stride : 0;
  out.drop = mix(IDLE_DROP, mix(WALK_DROP, RUN_DROP, run), w);
  out.lift = mix(WALK_LIFT, RUN_LIFT, run) * w;
  return out;
}

// Solve the two-bone leg for a foot target relative to the hip. The output is
// also reusable; short records any target beyond the leg's reach.
function leg(p, g, flight, out) {
  let forward;
  let lift;
  p -= Math.floor(p);
  if (p < g.stance) {
    forward = g.stride * (0.5 - p / g.stance);
    lift = 0;
  } else {
    const swing = (p - g.stance) / (1 - g.stance);
    forward = g.stride * (smooth01(swing) - 0.5);
    lift = g.lift * Math.sin(Math.PI * swing);
  }

  const down = g.drop + flight - lift;
  const targetReach = Math.hypot(forward, down);
  const reach = Math.min(targetReach, MAX_LEG_REACH);
  const knee = -Math.acos(clamp(
    (reach * reach - THIGH_LENGTH * THIGH_LENGTH - SHIN_LENGTH * SHIN_LENGTH) /
      (2 * THIGH_LENGTH * SHIN_LENGTH),
    -1, 1
  ));
  const hip = Math.atan2(forward, down) + Math.acos(clamp(
    (THIGH_LENGTH * THIGH_LENGTH + reach * reach - SHIN_LENGTH * SHIN_LENGTH) /
      (2 * THIGH_LENGTH * reach),
    -1, 1
  ));
  out.h = hip;
  out.k = knee;
  out.short = targetReach - reach;
  return out;
}

export { BODY_TO_ANKLE, SHIN_LENGTH, THIGH_LENGTH, clamp, gait, leg };
