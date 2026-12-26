import * as THREE from 'three';
import { buildCity } from './city.js';
import { createEnvironment } from './environment.js';
import { createRain } from './rain.js';

const DEFAULT_CAMERA_POSITION = new THREE.Vector3(-8, 30, -120);
const DEFAULT_LOOK_AT = new THREE.Vector3(0, 0, 0);
const MAX_DELTA = 0.1;

function readView() {
  const query = new URLSearchParams(window.location.search).get('view');
  if (query === null) {
    return { position: DEFAULT_CAMERA_POSITION.clone(), target: DEFAULT_LOOK_AT.clone() };
  }

  const parts = query.split(',');
  if (parts.length !== 6 || parts.some((part) => part.trim() === '')) {
    throw new Error('The view query must contain six comma-separated numbers.');
  }

  const values = parts.map((part) => Number(part.trim()));
  if (!values.every(Number.isFinite)) {
    throw new Error('The view query contains a non-finite number.');
  }

  const position = new THREE.Vector3(values[0], values[1], values[2]);
  const target = new THREE.Vector3(values[3], values[4], values[5]);
  const separation = target.clone().sub(position);
  const distanceSquared = separation.lengthSq();
  if (!Number.isFinite(distanceSquared)) {
    throw new Error('The view position and look-at point must have a finite separation.');
  }
  if (distanceSquared <= 1e-12) {
    throw new Error('The view position and look-at point must be different.');
  }
  return { position, target };
}

function createPreviewControls(camera, element, initialTarget) {
  const keys = new Set();
  const target = initialTarget.clone();
  const localTarget = target.clone().sub(camera.position);
  const initialQuaternion = camera.quaternion.clone();
  localTarget.applyQuaternion(initialQuaternion.clone().invert());

  const initialEuler = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
  let yaw = initialEuler.y;
  let pitch = initialEuler.x;
  let dragging = false;
  let previousX = 0;
  let previousY = 0;

  const movement = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();

  function isMovementKey(code) {
    return code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD' ||
      code === 'KeyQ' || code === 'KeyE' || code === 'ArrowUp' || code === 'ArrowDown' ||
      code === 'ArrowLeft' || code === 'ArrowRight' || code === 'ShiftLeft' || code === 'ShiftRight';
  }

  function onKeyDown(event) {
    if (isMovementKey(event.code)) keys.add(event.code);
    if (typeof event.code === 'string' && event.code.startsWith('Arrow')) {
      event.preventDefault();
    }
  }

  function onKeyUp(event) {
    keys.delete(event.code);
  }

  function onPointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    dragging = true;
    previousX = event.clientX;
    previousY = event.clientY;
    if (typeof element.setPointerCapture === 'function') {
      element.setPointerCapture(event.pointerId);
    }
    event.preventDefault();
  }

  function onPointerMove(event) {
    if (!dragging) return;
    const deltaX = event.clientX - previousX;
    const deltaY = event.clientY - previousY;
    previousX = event.clientX;
    previousY = event.clientY;
    yaw -= deltaX * 0.002;
    pitch = THREE.MathUtils.clamp(pitch - deltaY * 0.002, -Math.PI / 2 + 0.01, Math.PI / 2 - 0.01);
  }

  function onPointerUp(event) {
    if (!dragging) return;
    dragging = false;
    if (typeof element.hasPointerCapture === 'function' &&
        typeof element.releasePointerCapture === 'function' &&
        element.hasPointerCapture(event.pointerId)) {
      element.releasePointerCapture(event.pointerId);
    }
  }

  function update(dt) {
    forward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    movement.set(0, 0, 0);

    if (keys.has('KeyW') || keys.has('ArrowUp')) movement.add(forward);
    if (keys.has('KeyS') || keys.has('ArrowDown')) movement.sub(forward);
    if (keys.has('KeyD') || keys.has('ArrowRight')) movement.add(right);
    if (keys.has('KeyA') || keys.has('ArrowLeft')) movement.sub(right);
    if (keys.has('KeyQ')) movement.y -= 1;
    if (keys.has('KeyE')) movement.y += 1;

    if (movement.lengthSq() > 0) {
      const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 40 : 20;
      movement.normalize().multiplyScalar(speed * dt);
      camera.position.add(movement);
    }

    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    target.copy(localTarget).applyQuaternion(camera.quaternion).add(camera.position);
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => keys.clear());
  element.addEventListener('pointerdown', onPointerDown);
  element.addEventListener('pointermove', onPointerMove);
  element.addEventListener('pointerup', onPointerUp);
  element.addEventListener('pointercancel', onPointerUp);

  return { target, update };
}

function setLoading(message) {
  const element = document.getElementById('loading-message');
  if (element) element.textContent = message;
}

function waitForTwoFrames() {
  return new Promise(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
}

function makeGroundWet(city) {
  const materials = new Set();
  city.traverse((object) => {
    if (!object.isMesh) return;
    const isPaving = object.name.startsWith('ground-paving');
    const isRoad = object.name.startsWith('roads-');
    if (!isPaving && !isRoad) return;

    const objectMaterials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of objectMaterials) {
      if (!material || materials.has(material)) continue;
      materials.add(material);
      material.color.multiplyScalar(0.72);
      material.roughness = 0.55;
      material.envMapIntensity = 1.3;
    }
  });
}

function reportError(error) {
  if (typeof window.__limerickShowError === 'function') {
    window.__limerickShowError(error);
    return;
  }
  const panel = document.getElementById('error');
  const message = document.getElementById('error-message');
  if (message) message.textContent = error instanceof Error ? error.message : String(error);
  if (panel) panel.hidden = false;
  const loading = document.getElementById('loading');
  if (loading) loading.hidden = true;
}

async function main() {
  const canvas = document.getElementById('scene');
  if (!canvas) throw new Error('The game canvas is missing.');

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  // PCFShadowMap is the supported soft-shadow path in this Three.js build.
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.25, 9000);
  const view = readView();
  camera.position.copy(view.position);
  camera.lookAt(view.target);

  window.__game = { renderer, scene, camera };
  const preview = createPreviewControls(camera, canvas, view.target);

  function resize() {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  window.addEventListener('resize', resize);
  resize();

  setLoading('Loading city data…');
  await waitForTwoFrames();
  const response = await fetch('./data/city.json');
  if (!response.ok) throw new Error(`City data could not be loaded (HTTP ${response.status}).`);
  const cityData = await response.json();
  if (cityData == null || typeof cityData !== 'object' || Array.isArray(cityData)) {
    throw new Error('City data is not a valid city object.');
  }

  setLoading('Building the city…');
  await waitForTwoFrames();
  const city = buildCity(cityData);
  scene.add(city);
  makeGroundWet(city);

  setLoading('Preparing sky, river and light…');
  await waitForTwoFrames();
  const environment = createEnvironment(scene, renderer, cityData);
  window.__game.environment = environment;
  const rain = createRain(scene);
  window.__game.rain = rain;

  const timer = new THREE.Timer();
  let firstFrame = true;
  renderer.setAnimationLoop(() => {
    try {
      timer.update();
      const elapsed = timer.getDelta();
      const dt = Number.isFinite(elapsed) ? Math.min(Math.max(elapsed, 0), MAX_DELTA) : 0;
      preview.update(dt);
      environment.update(dt, preview.target);
      rain.update(dt, camera.position);
      renderer.render(scene, camera);

      if (firstFrame) {
        firstFrame = false;
        const loading = document.getElementById('loading');
        if (loading) loading.hidden = true;
        window.__limerickReady = true;
      }
    } catch (error) {
      renderer.setAnimationLoop(null);
      reportError(error);
    }
  });
}

main().catch(reportError);
