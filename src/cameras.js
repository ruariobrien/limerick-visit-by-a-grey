import * as THREE from 'three';
import { createFollowCamera } from './follow-camera.js';
import { createWorldView } from './world-view.js';
import { smoothstep01 } from './motion.js';

const WORLD_NEAR = 1;
const WORLD_GLIDE_SECONDS = 1.5;
const VIEW_GLIDE_SECONDS = 0.35;
const COLUMN_RADIUS = 1.5;
const COLUMN_HEIGHT = 250;
const COLUMN_FADE_SECONDS = 0.5;
const FOG_BLEND_MIN = 20;
const FOG_BLEND_MAX = 60;

function finiteOr(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

function groundHeight(groundAt, x, z, fallback) {
  const safeFallback = finiteOr(fallback, 0);
  if (typeof groundAt !== 'function' || !Number.isFinite(x) || !Number.isFinite(z)) {
    return safeFallback;
  }
  return finiteOr(groundAt(x, z), safeFallback);
}

function createLightColumn() {
  const geometry = new THREE.CylinderGeometry(
    COLUMN_RADIUS, COLUMN_RADIUS, COLUMN_HEIGHT, 32, 1, true
  );
  // Put the origin at the bottom, so the mesh position is the ground point.
  geometry.translate(0, COLUMN_HEIGHT / 2, 0);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      color: { value: new THREE.Color(0x7dff9a) },
      strength: { value: 0.22 },
      opacity: { value: 0 }
    },
    vertexShader: `
      varying float vHeight;
      void main() {
        vHeight = position.y / ${COLUMN_HEIGHT.toFixed(1)};
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 color;
      uniform float strength;
      uniform float opacity;
      varying float vHeight;
      void main() {
        float fade = 1.0 - clamp(vHeight, 0.0, 1.0);
        gl_FragColor = vec4(color, strength * fade * opacity);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false
  });
  const column = new THREE.Mesh(geometry, material);
  column.name = 'player-light-column';
  column.visible = false;
  return column;
}

export function createCameras(options = {}) {
  const { camera, scene, world, input, bounds, groundAt } = options || {};
  const follow = createFollowCamera({ world, input, groundAt });
  const overhead = createWorldView({ input, bounds, groundAt });

  const focus = new THREE.Vector3();
  const targetPosition = new THREE.Vector3();
  const targetEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const targetQuaternion = new THREE.Quaternion();
  const glidePosition = new THREE.Vector3();
  const glideQuaternion = new THREE.Quaternion();
  const column = createLightColumn();

  const fog = scene != null && scene.fog != null ? scene.fog : null;
  const normalNear = fog != null ? finiteOr(fog.near, 0) : 0;
  const normalFar = fog != null ? finiteOr(fog.far, 1000) : 1000;
  if (scene != null && typeof scene.add === 'function') scene.add(column);

  let mode = 'third';
  let gliding = false;
  let blendDuration = 0;
  let blendElapsed = 0;
  let progress = 1;
  let columnOpacity = 0;

  const result = {
    mode,
    height: 0,
    focus,
    headHidden: Boolean(follow.headHidden),
    toggleView,
    toggleWorld,
    blendFrom,
    update
  };

  function setNear(value) {
    if (camera == null) return;
    const next = finiteOr(value, finiteOr(follow.near, 0.25));
    if (camera.near !== next) {
      camera.near = next;
      if (typeof camera.updateProjectionMatrix === 'function') {
        camera.updateProjectionMatrix();
      }
    }
  }

  function placeTarget() {
    if (camera == null) return;
    if (camera.position != null) {
      if (typeof camera.position.copy === 'function') {
        camera.position.copy(targetPosition);
      } else if (typeof camera.position.set === 'function') {
        camera.position.set(targetPosition.x, targetPosition.y, targetPosition.z);
      }
    }
    if (camera.rotation != null) camera.rotation.order = 'YXZ';
    if (camera.rotation != null && typeof camera.rotation.set === 'function') {
      camera.rotation.set(targetEuler.x, targetEuler.y, 0, 'YXZ');
    } else if (camera.quaternion != null && typeof camera.quaternion.copy === 'function') {
      camera.quaternion.copy(targetQuaternion);
    }
  }

  function blendFrom(seconds) {
    const pose = mode === 'world' ? overhead.pose : follow.pose;
    const fallbackX = finiteOr(pose != null ? pose.x : 0, 0);
    const fallbackY = finiteOr(pose != null ? pose.y : 0, 0);
    const fallbackZ = finiteOr(pose != null ? pose.z : 0, 0);

    if (camera != null && camera.position != null) {
      glidePosition.set(
        finiteOr(camera.position.x, fallbackX),
        finiteOr(camera.position.y, fallbackY),
        finiteOr(camera.position.z, fallbackZ)
      );
    } else {
      glidePosition.set(fallbackX, fallbackY, fallbackZ);
    }

    if (camera != null && camera.quaternion != null) {
      const qx = camera.quaternion.x;
      const qy = camera.quaternion.y;
      const qz = camera.quaternion.z;
      const qw = camera.quaternion.w;
      if (Number.isFinite(qx) && Number.isFinite(qy) &&
          Number.isFinite(qz) && Number.isFinite(qw)) {
        glideQuaternion.set(qx, qy, qz, qw);
        const lengthSquared = glideQuaternion.lengthSq();
        if (lengthSquared === 0 || !Number.isFinite(lengthSquared)) {
          glideQuaternion.identity();
        }
      } else {
        glideQuaternion.identity();
      }
    } else {
      glideQuaternion.identity();
    }

    if (camera != null && camera.rotation != null) camera.rotation.order = 'YXZ';
    blendDuration = Math.max(0, finiteOr(seconds, 0));
    blendElapsed = 0;
    progress = blendDuration > 0 ? 0 : 1;
    gliding = blendDuration > 0;
    if (gliding || mode === 'world') result.headHidden = false;
    else result.headHidden = Boolean(follow.headHidden);
  }

  function toggleView() {
    if (mode === 'world') return;
    follow.toggle();
    mode = follow.view === 'first' ? 'first' : 'third';
    result.mode = mode;
    blendFrom(VIEW_GLIDE_SECONDS);
  }

  function toggleWorld(player) {
    if (mode === 'world') {
      blendFrom(WORLD_GLIDE_SECONDS);
      mode = follow.view === 'first' ? 'first' : 'third';
      column.visible = columnOpacity > 0;
    } else {
      blendFrom(WORLD_GLIDE_SECONDS);
      mode = 'world';
      overhead.enter(player);
      column.visible = true;
    }
    result.mode = mode;
    result.headHidden = false;
  }

  function update(dt, player, eyeHeight) {
    const step = Math.max(0, finiteOr(dt, 0));
    const source = player != null && typeof player === 'object' ? player : null;
    const position = source != null && source.position != null &&
      typeof source.position === 'object' ? source.position : null;
    const oldFocusX = finiteOr(focus.x, 0);
    const oldFocusY = finiteOr(focus.y, 0);
    const oldFocusZ = finiteOr(focus.z, 0);
    const playerX = finiteOr(position != null ? position.x : oldFocusX, oldFocusX);
    const playerY = finiteOr(position != null ? position.y : oldFocusY, oldFocusY);
    const playerZ = finiteOr(position != null ? position.z : oldFocusZ, oldFocusZ);

    // Only the active view consumes its input and advances its pose.
    if (mode === 'world') overhead.update(step);
    else follow.update(step, player, eyeHeight);

    const activePose = mode === 'world' ? overhead.pose : follow.pose;
    const poseX = finiteOr(activePose != null ? activePose.x : 0, 0);
    const poseY = finiteOr(activePose != null ? activePose.y : 0, 0);
    const poseZ = finiteOr(activePose != null ? activePose.z : 0, 0);
    const pitch = finiteOr(activePose != null ? activePose.pitch : 0, 0);
    const yaw = finiteOr(activePose != null ? activePose.yaw : 0, 0);
    targetPosition.set(poseX, poseY, poseZ);
    targetEuler.set(pitch, yaw, 0, 'YXZ');
    targetQuaternion.setFromEuler(targetEuler);

    if (camera != null && camera.rotation != null) camera.rotation.order = 'YXZ';
    let direct = !gliding;
    if (gliding) {
      blendElapsed += step;
      progress = blendElapsed / blendDuration;
      const eased = smoothstep01(progress);
      if (camera != null) {
        if (camera.position != null && typeof camera.position.lerpVectors === 'function') {
          camera.position.lerpVectors(glidePosition, targetPosition, eased);
        }
        if (camera.quaternion != null &&
            typeof camera.quaternion.slerpQuaternions === 'function') {
          camera.quaternion.slerpQuaternions(glideQuaternion, targetQuaternion, eased);
        }
      }
      if (progress >= 1 || !Number.isFinite(progress)) {
        gliding = false;
        progress = 1;
        direct = true;
      }
    }
    if (direct) placeTarget();

    if (mode === 'world') {
      const worldFocus = overhead.focus;
      focus.set(
        finiteOr(worldFocus != null ? worldFocus.x : oldFocusX, oldFocusX),
        finiteOr(worldFocus != null ? worldFocus.y : oldFocusY, oldFocusY),
        finiteOr(worldFocus != null ? worldFocus.z : oldFocusZ, oldFocusZ)
      );
    } else {
      focus.set(playerX, playerY, playerZ);
    }

    const cameraPosition = camera != null && camera.position != null
      ? camera.position : targetPosition;
    const cameraX = finiteOr(cameraPosition.x, targetPosition.x);
    const cameraY = finiteOr(cameraPosition.y, targetPosition.y);
    const cameraZ = finiteOr(cameraPosition.z, targetPosition.z);
    const cameraGround = groundHeight(groundAt, cameraX, cameraZ, 0);
    const rawHeight = cameraY - cameraGround;
    const cameraHeight = Number.isFinite(rawHeight) ? Math.max(0, rawHeight) : 0;
    result.height = cameraHeight;

    if (fog != null) {
      let nextNear = normalNear;
      let nextFar = normalFar;
      if (mode === 'world' || gliding) {
        const blend = smoothstep01(
          (cameraHeight - FOG_BLEND_MIN) / (FOG_BLEND_MAX - FOG_BLEND_MIN)
        );
        if (blend > 0) {
          const wantedNear = Math.max(
            normalNear, finiteOr(1.5 * cameraHeight, normalNear)
          );
          const wantedFar = Math.max(
            normalFar, finiteOr(12 * cameraHeight, normalFar)
          );
          if (blend >= 1) {
            nextNear = wantedNear;
            nextFar = wantedFar;
          } else {
            nextNear = finiteOr(
              normalNear + (wantedNear - normalNear) * blend, normalNear
            );
            nextFar = finiteOr(
              normalFar + (wantedFar - normalFar) * blend, normalFar
            );
          }
        }
      }
      fog.near = nextNear;
      fog.far = nextFar;
    }

    const followNear = finiteOr(follow.near, 0.25);
    setNear(gliding
      ? Math.min(followNear, WORLD_NEAR)
      : mode === 'world' ? WORLD_NEAR : followNear);

    if (mode === 'world') result.headHidden = false;
    else if (gliding && progress < 0.5) result.headHidden = false;
    else result.headHidden = Boolean(follow.headHidden);
    result.mode = mode;

    const columnGround = groundHeight(groundAt, playerX, playerZ, playerY);
    column.position.set(playerX, columnGround, playerZ);
    const radiusScale = Math.max(1, cameraHeight / 120);
    column.scale.set(radiusScale, 1, radiusScale);

    const targetOpacity = mode === 'world' ? 1 : 0;
    const fadeStep = step / COLUMN_FADE_SECONDS;
    if (columnOpacity < targetOpacity) {
      columnOpacity = Math.min(targetOpacity, columnOpacity + fadeStep);
    } else if (columnOpacity > targetOpacity) {
      columnOpacity = Math.max(targetOpacity, columnOpacity - fadeStep);
    }
    column.material.uniforms.opacity.value = columnOpacity;
    // Keep the mesh alive during the fade-out after leaving the world view.
    column.visible = mode === 'world' || columnOpacity > 0;
  }

  if (camera != null && camera.rotation != null) camera.rotation.order = 'YXZ';
  setNear(follow.near);
  if (fog != null) {
    fog.near = normalNear;
    fog.far = normalFar;
  }
  return result;
}
