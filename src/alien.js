import { createAlienBody } from './alien-body.js';

const TAU = Math.PI * 2;
const IDLE_SPEED = 0.1;
const WALK_SPEED = 1.8;
const RUN_SPEED = 5;
const SPEED_TIME_CONSTANT = 0.15;
const MAX_DT = 0.1;
const IDLE_TURN_TIME = 0.8;
const BLINK_TIME = 0.12;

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
const FLIGHT_HEIGHT = 0;
const LEG_PHASE_OFFSET = 0.5;

function clamp(value, minimum, maximum) {
  return Math.min(Math.max(value, minimum), maximum);
}

function randomBetween(minimum, maximum) {
  return minimum + Math.random() * (maximum - minimum);
}

// The first blend is idle -> walk; the second is walk -> run. At the named
// speeds the corresponding pose is therefore exact, with no discontinuity
// between the two blends.
function blendPose(idle, walk, run, walkWeight, runWeight) {
  const walking = idle + (walk - idle) * walkWeight;
  return walking + (run - walking) * runWeight;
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

export function createAlien() {
  const alien = createAlienBody();
  const group = alien.group;
  const joints = alien.joints;
  const eyeHeight = alien.eyeHeight;

  let smoothedSpeed = 0;
  let phase = 0;
  let breathPhase = 0;

  const gaitState = {
    w: 0, run: 0, stride: 0, stance: 0, rate: 0, drop: 0, lift: 0
  };
  const leftLegPose = { h: 0, k: 0, short: 0 };
  const rightLegPose = { h: 0, k: 0, short: 0 };

  let blinkCountdown = randomBetween(2.5, 6);
  let blinkRemaining = 0;

  let idleYaw = 0;
  let idleTilt = 0;
  let idleFromYaw = 0;
  let idleFromTilt = 0;
  let idleTargetYaw = 0;
  let idleTargetTilt = 0;
  let idleHoldRemaining = randomBetween(1, 3);
  let idleTransitionElapsed = 0;
  let idleTransitioning = false;

  function setHeadVisible(visible) {
    joints.headParts.visible = !!visible;
  }

  function update(dt, speed) {
    // Clamp before doing any arithmetic so invalid or very large frame times
    // cannot contaminate the animation state.
    const step = Number.isFinite(dt) ? clamp(dt, 0, MAX_DT) : 0;
    const targetSpeed = Number.isFinite(speed) ? Math.max(0, speed) : 0;
    const response = 1 - Math.exp(-step / SPEED_TIME_CONSTANT);
    smoothedSpeed += (targetSpeed - smoothedSpeed) * response;
    if (!Number.isFinite(smoothedSpeed)) smoothedSpeed = 0;

    const walkWeight = clamp(
      (smoothedSpeed - IDLE_SPEED) / (WALK_SPEED - IDLE_SPEED), 0, 1
    );
    const runWeight = clamp(
      (smoothedSpeed - WALK_SPEED) / (RUN_SPEED - WALK_SPEED), 0, 1
    );
    const idleWeight = 1 - walkWeight;

    gait(smoothedSpeed, gaitState);
    // Phase is measured in cycles. Reducing the step modulo one also keeps
    // extremely large, but finite, speeds harmless.
    const phaseStep = gaitState.rate * step;
    if (Number.isFinite(phaseStep)) {
      phase = (phase + (phaseStep % 1)) % 1;
    }

    const cosine = Math.cos(TAU * phase);
    leg(phase, gaitState, FLIGHT_HEIGHT, leftLegPose);
    leg(phase + LEG_PHASE_OFFSET, gaitState, FLIGHT_HEIGHT, rightLegPose);

    joints.left.hip.rotation.x = leftLegPose.h;
    joints.right.hip.rotation.x = rightLegPose.h;
    joints.left.knee.rotation.x = leftLegPose.k;
    joints.right.knee.rotation.x = rightLegPose.k;
    joints.left.ankle.rotation.x = -(leftLegPose.h + leftLegPose.k);
    joints.right.ankle.rotation.x = -(rightLegPose.h + rightLegPose.k);

    // The ankle is 0.05 m above the sole; flight is zero for this gait.
    joints.body.position.y = gaitState.drop + BODY_TO_ANKLE;

    const armAmplitude = blendPose(0, 0.4, 0.8, walkWeight, runWeight);
    const elbowAngle = blendPose(0.15, 0.25, 1.2, walkWeight, runWeight);
    const armSwing = armAmplitude * cosine;
    // Arms oppose the leg on the same side. The z rotation holds each arm
    // outward without changing the x-axis swing sign convention.
    joints.left.shoulder.rotation.x = -armSwing;
    joints.right.shoulder.rotation.x = armSwing;
    joints.left.shoulder.rotation.z = -0.12;
    joints.right.shoulder.rotation.z = 0.12;
    joints.left.elbow.rotation.x = elbowAngle;
    joints.right.elbow.rotation.x = elbowAngle;

    const chestLean = blendPose(0, 0.03, 0.2, walkWeight, runWeight);
    const chestTwistAmplitude = blendPose(0, 0.04, 0.08, walkWeight, runWeight);
    const chestTwist = chestTwistAmplitude * cosine;
    joints.chest.rotation.x = -chestLean;
    joints.chest.rotation.y = chestTwist;
    joints.chest.rotation.z = 0;

    // Counter the chest lean and twist so the head remains level and steady.
    // Idle yaw and tilt are applied separately and fade out with the gait.
    joints.head.rotation.x = chestLean;
    joints.head.rotation.y = clamp(
      idleYaw * idleWeight - chestTwist, -0.6, 0.6
    );
    joints.head.rotation.z = idleTilt * idleWeight;

    breathPhase = (breathPhase + step * TAU / 4) % TAU;
    const breathScale = 1 + 0.015 * Math.sin(breathPhase) * idleWeight;
    joints.chest.scale.set(breathScale, breathScale, breathScale);

    // Advance the idle state only while it is visible. This lets it resume
    // without a jump after a walk, while the idleWeight above fades it out.
    if (idleWeight > 0) {
      if (idleTransitioning) {
        idleTransitionElapsed += step;
        const transition = clamp(idleTransitionElapsed / IDLE_TURN_TIME, 0, 1);
        const eased = transition * transition * (3 - 2 * transition);
        idleYaw = idleFromYaw + (idleTargetYaw - idleFromYaw) * eased;
        idleTilt = idleFromTilt + (idleTargetTilt - idleFromTilt) * eased;
        if (transition >= 1) {
          idleTransitioning = false;
          idleHoldRemaining = randomBetween(1, 3);
        }
      } else {
        idleHoldRemaining -= step;
        if (idleHoldRemaining <= 0) {
          idleFromYaw = idleYaw;
          idleFromTilt = idleTilt;
          idleTargetYaw = randomBetween(-0.6, 0.6);
          idleTargetTilt = randomBetween(-0.2, 0.2);
          idleTransitionElapsed = 0;
          idleTransitioning = true;
        }
      }
    }

    // The countdown runs independently of speed. Scheduling the next blink
    // when this one starts keeps start-to-start intervals within 2.5--6 s.
    if (blinkRemaining > 0) {
      blinkRemaining -= step;
      if (blinkRemaining <= 0) {
        blinkRemaining = 0;
        joints.lids.visible = false;
      }
    }
    blinkCountdown -= step;
    if (blinkCountdown <= 0 && blinkRemaining === 0) {
      blinkRemaining = BLINK_TIME;
      blinkCountdown = randomBetween(2.5, 6);
      joints.lids.visible = true;
    }
  }

  // Establish the idle pose, including the outward arm hold, without advancing
  // any clocks.
  update(0, 0);

  return { group, eyeHeight, setHeadVisible, update };
}
