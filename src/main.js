import * as THREE from 'three';
import { buildCity } from './city.js';
import { buildCastle } from './castle.js';
import { createEnvironment } from './environment.js';
import { createRain } from './rain.js';
import { createSaucer } from './saucer.js';
import { createAlien } from './alien.js';
import { createCollision } from './collision.js';
import { cityWallPieces } from './city-walls.js';
import { createGame } from './game.js';
import { createSoundPlayer } from './sound-player.js';
import { MONUMENT_SOLIDS } from './monuments.js';
import { MARKET_SOLIDS } from './milk-market.js';
import { PARK_SOLIDS } from './peoples-park.js';
import { heightAt, stepRoads, stepRailings } from './river-steps-logic.js';
import { createTerrain } from './terrain-logic.js';
import { drape } from './drape.js';
import { PUB_SOLIDS } from './pub-logic.js';
import { buildStreetSigns } from './street-signs.js';

const DEFAULT_CAMERA_POSITION = new THREE.Vector3(-8, 30, -120);
const DEFAULT_LOOK_AT = new THREE.Vector3(0, 0, 0);
const MAX_DELTA = 0.1;

function readView() {
  const query = new URLSearchParams(window.location.search).get('view');
  if (query === null) return null;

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
    const isPaving = object.name.startsWith('ground-paving') ||
      object.name.startsWith('castle-paving');
    const isRoad = object.name.startsWith('roads-');
    if (!isPaving && !isRoad) return;

    const objectMaterials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of objectMaterials) {
      if (!material || materials.has(material)) continue;
      materials.add(material);
      material.color.multiplyScalar(0.72);
      material.roughness = 0.8;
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
  if (view) {
    camera.position.copy(view.position);
    camera.lookAt(view.target);
  } else {
    camera.position.copy(DEFAULT_CAMERA_POSITION);
    camera.lookAt(DEFAULT_LOOK_AT);
  }

  window.__game = { renderer, scene, camera };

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

  setLoading('Loading site data…');
  const sitesResponse = await fetch('./data/sites.json');
  if (!sitesResponse.ok) throw new Error(`Site data could not be loaded (HTTP ${sitesResponse.status}).`);
  const sites = await sitesResponse.json();
  if (!Array.isArray(sites)) throw new Error('Site data is not a valid site list.');

  setLoading('Loading dialogue…');
  const linesResponse = await fetch('./data/lines.json');
  if (!linesResponse.ok) throw new Error(`Dialogue data could not be loaded (HTTP ${linesResponse.status}).`);
  const lines = await linesResponse.json();
  if (lines == null || typeof lines !== 'object' || Array.isArray(lines) ||
      !Array.isArray(lines.greet) || !Array.isArray(lines.chat)) {
    throw new Error('Dialogue data is not a valid lines object.');
  }

  setLoading('Loading the pub…');
  const pubResponse = await fetch('./data/pub.json');
  if (!pubResponse.ok) throw new Error(`Pub data could not be loaded (HTTP ${pubResponse.status}).`);
  const pubData = await pubResponse.json();
  if (pubData == null || !Array.isArray(pubData.banter) || !Array.isArray(pubData.chats)) {
    throw new Error('Pub data is not a valid pub object.');
  }

  const roomResponse = await fetch('./data/rooms.json');
  if (!roomResponse.ok) throw new Error(`Site rooms could not be loaded (HTTP ${roomResponse.status}).`);
  const roomData = await roomResponse.json();

  setLoading('Loading shop and street names…');
  const shopsResponse = await fetch('./data/shops.json');
  if (!shopsResponse.ok) throw new Error(`Shop names could not be loaded (HTTP ${shopsResponse.status}).`);
  const shops = await shopsResponse.json();
  const namesResponse = await fetch('./data/street-names.json');
  if (!namesResponse.ok) throw new Error(`Street names could not be loaded (HTTP ${namesResponse.status}).`);
  const streetNames = await namesResponse.json();

  setLoading('Loading the hills…');
  const terrainResponse = await fetch('./data/terrain.json');
  if (!terrainResponse.ok) throw new Error(`Terrain data could not be loaded (HTTP ${terrainResponse.status}).`);
  const terrain = createTerrain(await terrainResponse.json());

  function groundAt(x, z) {
    return heightAt(x, z) + terrain.heightAt(x, z);
  }

  setLoading('Building the city…');
  await waitForTwoFrames();
  const city = buildCity(cityData, shops);
  scene.add(city);
  makeGroundWet(city);
  window.__game.drape = drape(city, terrain);

  const castle = buildCastle();
  scene.add(castle.group);
  makeGroundWet(castle.group);

  setLoading('Preparing sky, river and light…');
  await waitForTwoFrames();
  const environment = createEnvironment(scene, renderer, cityData);
  window.__game.environment = environment;
  const rain = createRain(scene);
  window.__game.rain = rain;

  const saucer = createSaucer(castle.courtyard);
  scene.add(saucer.group);
  const alien = createAlien();
  scene.add(alien.group);
  alien.group.visible = false;

  const world = createCollision({
    ...cityData,
    roads: [...cityData.roads, ...stepRoads()]
  }, [
    ...stepRailings(),
    ...castle.solids,
    ...MONUMENT_SOLIDS,
    ...MARKET_SOLIDS,
    ...PARK_SOLIDS,
    ...PUB_SOLIDS,
    ...saucer.solids,
    ...cityWallPieces(cityData)
  ]);

  const signs = buildStreetSigns(cityData.roads, streetNames, world, groundAt);
  scene.add(signs);

  let game = null, sound = null;
  if (view === null) {
    let storage = null;
    try { storage = window.localStorage; } catch {}
    const soundState = document.getElementById('sound-state');
    function showSoundState() {
      if (soundState && sound) soundState.textContent = sound.on ? 'on' : 'off';
    }
    sound = createSoundPlayer({ water: cityData.water, storage, onChange: showSoundState });
    game = createGame({
      camera,
      scene,
      element: canvas,
      world,
      castle,
      saucer,
      alien,
      sites,
      bounds: cityData.bounds,
      groundAt,
      lines,
      roads: cityData.roads,
      pubData,
      roomData,
      soundOn: () => sound.on,
      onSoundKey() {
        sound.toggle();
      }
    });
    Object.assign(window.__game, {
      world,
      player: game.player,
      alien,
      castle,
      saucer,
      cameras: game.cameras,
      game
    });
    window.__game.sound = sound;
    showSoundState();
  } else {
    Object.assign(window.__game, { world, alien, castle, saucer });
  }

  const timer = new THREE.Timer();
  let time = 0;
  let firstFrame = true;
  renderer.setAnimationLoop(() => {
    try {
      timer.update();
      const elapsed = timer.getDelta();
      const dt = Number.isFinite(elapsed) ? Math.min(Math.max(elapsed, 0), MAX_DELTA) : 0;
      time += dt;
      castle.update(time);
      if (game) game.update(dt);
      else saucer.update(dt);
      environment.update(dt, game ? game.focus : view.target);
      if (!(game && game.indoors)) rain.update(dt, camera.position, terrain.heightAt, game ? groundAt(game.player.position.x, game.player.position.z) : 0);
      if (sound) sound.update(dt, game.sound, game.indoors ? 0 : rain.intensity);
      const shot = game ? game.view : null;
      if (shot) renderer.render(shot.scene, shot.camera);
      else renderer.render(scene, camera);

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
