import * as THREE from 'three';
import { createInput } from './input.js';
import { createPlayer } from './player.js';
import { createCameras } from './cameras.js';
import { createSitePanel } from './site-panel.js';
import { createCompass } from './compass.js';
import { createSiteMarkers } from './site-markers.js';
import { createDiscoveries, createVisit, pickSite } from './sites-logic.js';
import { createLocals } from './locals.js';
import { createPub } from './pub.js';
import { createPubMusic } from './pub-music.js';
import { nearDoor, earshot, leavePoint, doorPoint } from './pub-logic.js';
import { createFarewell } from './farewell.js';
import { createTraffic } from './traffic.js';
import { createInteriors } from './interiors.js';
import { createSpace } from './space.js';
import { wrapAngle } from './motion.js';
import { LIFT_SECONDS, TOUR_SECONDS, SPACE_FAREWELL, TOUR, tourProgress, departureStage } from './departure-logic.js';
import { footfall } from './sound-logic.js';

const MAX_DELTA = 0.1;
const TITLE_RADIUS = 80;
const TITLE_HEIGHT = 45;
const TITLE_SPEED = 0.08;
const LANDING_LOOK_RATE = 4;

function readStart(exit) {
  if (typeof window === 'undefined' || !window.location) return null;
  const query = new URLSearchParams(window.location.search);
  const at = query.get('at');
  if (query.has('room') && at === null) return { x: exit.x, z: exit.z, yaw: 0 };
  if (query.has('pub')) {
    const door = doorPoint();
    return { x: door.x, z: door.z, yaw: 0, pub: true };
  }
  if (at === null && !query.has('skip')) return null;
  if (at === null) return { x: exit.x, z: exit.z, yaw: 0 };

  const parts = at.split(',');
  if (parts.length !== 3 || parts.some(part => part.trim() === '')) {
    throw new Error('The at query must contain three comma-separated numbers.');
  }
  const values = parts.map(part => Number(part.trim()));
  if (!values.every(Number.isFinite)) {
    throw new Error('The at query contains a non-finite number.');
  }
  return {
    x: values[0],
    z: values[1],
    yaw: -values[2] * Math.PI / 180
  };
}

export function createGame({ camera, scene, element, world, castle, saucer, alien, sites, bounds, groundAt, lines, roads, pubData, roomData, onSoundKey, soundOn }) {
  const titlePanel = document.getElementById('title');
  const helpPanel = document.getElementById('help');
  const heightPanel = document.getElementById('height');
  const skipPanel = document.getElementById('skip');
  const startButton = document.getElementById('land-button');

  const start = readStart(saucer.exit);
  const input = createInput(element);
  let locals = null, traffic = null;
  // The alien walks round people as well as walls.
  const playerWorld = {
    ...world,
    move(x, z, dx, dz, r) {
      const to = world.move(x, z, dx, dz, r);
      const clear = locals === null ? to : locals.keepApart({ x, z }, to, r);
      return traffic === null ? clear : traffic.keepApart({ x, z }, clear);
    }
  };
  const player = createPlayer({
    world: playerWorld,
    input,
    x: start ? start.x : saucer.exit.x,
    z: start ? start.z : saucer.exit.z,
    yaw: start ? start.yaw : 0,
    groundAt
  });
  const cameras = createCameras({ camera, scene, world, input, bounds, groundAt });
  const saucerCraft = saucer.group.getObjectByName('saucer-craft');

  const courtyardTarget = new THREE.Vector3(castle.courtyard.x, 0, castle.courtyard.z);
  const focus = courtyardTarget.clone();
  const landingLook = courtyardTarget.clone();
  const saucerPosition = new THREE.Vector3();
  let state = 'title';
  let helpVisible = true;
  let titleAngle = 0;
  const sound = { playing: false, x: 0, z: 0, foot: 0, run: 0, hum: 0, height: 0, voice: null, found: 0 };

  const sitePanel = createSitePanel(document.getElementById('site-panel'));
  let storage = null;
  try {
    storage = window.localStorage;
  } catch {
    storage = null;
  }
  const discoveries = createDiscoveries(sites.map(site => site.id), storage);
  const visit = createVisit();

  function isNarrow() {
    return window.innerWidth <= 44 * 16;
  }

  function isCardVisible() {
    return state === 'playing' && cameras.mode !== 'world' && visit.open && visit.site !== null;
  }

  let pendingNewId = null;
  const compassElement = document.getElementById('compass');
  const compass = createCompass(compassElement, sites, discoveries);
  const markerSites = sites.map(site => site.id === 'castle'
    ? { ...site, x: castle.gate.x, z: castle.gate.z, diamondHeight: 14 }
    : site);
  const markers = createSiteMarkers(markerSites, groundAt);
  markers.group.visible = false;
  scene.add(markers.group);
  locals = createLocals({ scene, camera, world, roads, lines, groundAt });

  traffic = createTraffic({ scene, roads, groundAt });
  const music = createPubMusic();
  // Browsers only let sound start from a key press or a click.
  for (const type of ['keydown', 'pointerdown']) window.addEventListener(type, () => music.unlock());
  const pub = createPub({ scene, camera, groundAt, data: pubData, music });
  const interiors = createInteriors({ scene, camera, data: roomData || {}, sites });
  const pubHint = document.getElementById('pub-hint');
  let roomReturn = null;

  // The historical site the alien could walk into from here, or null.
  function siteToEnter() {
    if (state !== 'playing' || cameras.mode === 'world' || visit.site === null) return null;
    return interiors.near(visit.site.id, alien.group.position.x, alien.group.position.z);
  }

  function goIntoSite(site) {
    roomReturn = { x: player.position.x, z: player.position.z, yaw: player.bodyYaw };
    state = 'room';
    player.enabled = false;
    input.releaseKeys();
    input.takeLook();
    interiors.enter(site.id, alien);
    updatePanels(true);
  }

  function comeOutOfSite() {
    interiors.leave();
    state = 'playing';
    player.teleport(roomReturn.x, roomReturn.z, roomReturn.yaw);
    player.enabled = true;
    alien.group.position.copy(player.position);
    alien.group.rotation.y = player.bodyYaw;
    input.takeLook();
    updateVisit();
    updatePanels(true);
  }

  const fade = document.getElementById('fade');
  const leaveButton = document.getElementById('leave-button');
  const farewell = createFarewell(document.getElementById('farewell'));
  let switching = false, leaveArmed = 0, leavingTime = 0, songs = 0;
  // The way home: a lap of the city, then the Earth from space.
  let tour = null, space = null, spaceView = null;
  const tourAt = new THREE.Vector3(), tourAhead = new THREE.Vector3(), tourLocal = new THREE.Vector3();
  const chase = new THREE.Vector3(), chaseLook = new THREE.Vector3();
  const tourNote = document.getElementById('tour-note');
  let tourYaw = 0, tourBank = 0;

  function beginTour() {
    saucerCraft.getWorldPosition(saucerPosition);
    tour = new THREE.CatmullRomCurve3(
      [saucerPosition.clone(), ...TOUR.map(([x, y, z]) => new THREE.Vector3(x, y, z))], false, 'centripetal');
    tour.arcLengthDivisions = 600;
    chase.copy(camera.position);
    chaseLook.copy(saucerPosition);
  }

  function updateTour(step, seconds) {
    if (tour === null) beginTour();
    const u = tourProgress(seconds);
    tour.getPointAt(u, tourAt);
    tour.getPointAt(Math.min(1, u + 0.012), tourAhead);
    const heading = Math.atan2(-(tourAhead.x - tourAt.x), -(tourAhead.z - tourAt.z));
    const turn = wrapAngle(heading - tourYaw);
    tourBank += (Math.max(-0.5, Math.min(0.5, -turn * 4)) - tourBank) * Math.min(1, step * 2.5);
    tourYaw = heading;
    tourLocal.copy(tourAt);
    saucer.group.worldToLocal(tourLocal);
    saucer.flyTo(tourLocal.x, tourLocal.y, tourLocal.z, seconds * 0.9, tourBank);
    saucer.update(step);
    // The camera follows behind and above, looking past the saucer at what is coming.
    const fx = -Math.sin(heading), fz = -Math.cos(heading);
    const ease = 1 - Math.exp(-step * 4);
    chase.x += (tourAt.x - fx * 20 - chase.x) * ease;
    chase.y += (tourAt.y + 8 - chase.y) * ease;
    chase.z += (tourAt.z - fz * 20 - chase.z) * ease;
    chaseLook.x += (tourAt.x + fx * 45 - chaseLook.x) * ease;
    chaseLook.y += (tourAt.y - 14 - chaseLook.y) * ease;
    chaseLook.z += (tourAt.z + fz * 45 - chaseLook.z) * ease;
    camera.position.copy(chase);
    camera.lookAt(chaseLook);
    focus.set(tourAt.x, 0, tourAt.z);
    saucerPosition.copy(tourAt);
    // Name what is passing below.
    let below = null, nearest = 150;
    for (const [x, , z, name] of TOUR) {
      const distance = Math.hypot(x - tourAt.x, z - tourAt.z);
      if (name !== null && distance < nearest) { nearest = distance; below = name; }
    }
    if (tourNote) {
      tourNote.hidden = below === null;
      if (below !== null) tourNote.textContent = `One last look: ${below}`;
    }
  }

  function beginSpace() {
    if (space !== null || switching) return;
    behindFade(() => {
      space = createSpace();
      space.begin(saucer);
      spaceView = { scene: space.scene, camera: space.camera };
      if (tourNote) tourNote.hidden = true;
      document.getElementById('farewell').classList.add('over-earth');
      leavingTime = Math.max(leavingTime, LIFT_SECONDS + TOUR_SECONDS);
    });
  }


  // Darkens the picture, makes the change behind it, and lights it again.
  function behindFade(change) {
    if (switching) return;
    switching = true;
    fade.classList.add('is-dark');
    window.setTimeout(() => {
      change();
      switching = false;
      fade.classList.remove('is-dark');
    }, 330);
  }

  function goIntoPub() {
    state = 'pub';
    player.enabled = false;
    input.releaseKeys();
    input.takeLook();
    pub.enter(alien);
    updatePanels(true);
  }

  function comeOutOfPub() {
    pub.leave();
    const out = leavePoint();
    state = 'playing';
    player.teleport(out.x, out.z, out.yaw);
    player.enabled = true;
    alien.group.position.copy(player.position);
    alien.group.rotation.y = player.bodyYaw;
    input.takeLook();
    updateVisit();
    updatePanels(true);
  }

  function atPubDoor() {
    return state === 'playing' && cameras.mode !== 'world' &&
      nearDoor(alien.group.position.x, alien.group.position.z);
  }

  // Back to the saucer and away. Asked twice, so that nobody leaves by accident.
  function askToLeave() {
    if (state !== 'playing' || switching) return;
    if (leaveArmed <= 0) {
      leaveArmed = 5;
      leaveButton.textContent = 'Sure? Press L again to fly home';
      return;
    }
    leaveArmed = 0;
    behindFade(() => {
      if (cameras.mode === 'world') cameras.toggleWorld(player);
      state = 'leaving';
      leavingTime = 0;
      player.enabled = false;
      input.capture(false);
      if (document.exitPointerLock) document.exitPointerLock();
      alien.group.visible = false;
      saucer.depart();
      camera.position.set(-24, 1.8, -21);
      landingLook.copy(courtyardTarget);
      camera.lookAt(landingLook);
      updatePanels(true);
    });
  }

  function updateGuidance(dt) {
    const playing = state === 'playing';
    const inWorld = playing && cameras.mode === 'world';
    if (playing) {
      compass.update(player, inWorld);
      markers.update(dt, alien.group.position, discoveries.has, inWorld);
    }
    compassElement.hidden = !playing || inWorld;
    markers.group.visible = playing;
  }

  function updatePanels(immediate = false, dt = 0) {
    titlePanel.hidden = state !== 'title';
    skipPanel.hidden = state !== 'landing';
    const enterable = atPubDoor() ? null : siteToEnter();
    pubHint.hidden = (!atPubDoor() && enterable === null) || switching;
    const hintText = enterable === null ? 'Enter · go in for a pint' : `Enter · go inside ${enterable.name}`;
    if (!pubHint.hidden && pubHint.dataset.text !== hintText) {
      pubHint.dataset.text = hintText;
      pubHint.innerHTML = `<strong>Enter</strong>${hintText.slice(5)}`;
    }
    leaveButton.hidden = state !== 'playing';
    if (leaveArmed <= 0 && leaveButton.textContent !== 'Fly home (L)') leaveButton.textContent = 'Fly home (L)';
    const inWorld = state === 'playing' && cameras.mode === 'world';
    const cardVisible = isCardVisible();
    const hintVisible = state === 'playing' && !inWorld && !visit.open && visit.site !== null;
    const narrow = isNarrow();
    helpPanel.hidden = state !== 'playing' || !helpVisible || (narrow && cardVisible);

    const showHeight = inWorld;
    heightPanel.hidden = !showHeight;
    if (showHeight) {
      const text = `Height ${Math.round(cameras.height)} m · E up · Q down · M back to the alien`;
      if (heightPanel.textContent !== text) heightPanel.textContent = text;
    }

    if (cardVisible) {
      const isNew = pendingNewId === visit.site.id;
      sitePanel.show(visit.site, { isNew, count: discoveries.count, total: discoveries.total });
      if (isNew) pendingNewId = null;
    } else {
      sitePanel.hide(immediate || state !== 'playing' || inWorld);
    }
    sitePanel.showHint(hintVisible ? visit.site : null);
    updateGuidance(dt);
  }

  function updateVisit() {
    const previousId = visit.site === null ? null : visit.site.id;
    const position = alien.group.position;
    const next = pickSite(sites, position.x, position.z, previousId);
    const nextId = next === null ? null : next.id;
    visit.update(next);
    if (nextId === previousId) return;
    if (pendingNewId !== null && pendingNewId !== nextId) pendingNewId = null;
    if (next !== null && discoveries.add(next.id)) pendingNewId = next.id;
  }

  function closeVisit() {
    if (state !== 'playing' || cameras.mode === 'world' || visit.site === null) return;
    visit.close();
    pendingNewId = null;
    updatePanels(cameras.mode === 'world');
  }

  function openVisit() {
    if (state !== 'playing' || cameras.mode === 'world' || visit.site === null) return;
    visit.reopen();
    updatePanels();
  }

  sitePanel.onClose(closeVisit);

  function updateTitleCamera() {
    camera.position.set(
      castle.courtyard.x + Math.sin(titleAngle) * TITLE_RADIUS,
      TITLE_HEIGHT,
      castle.courtyard.z + Math.cos(titleAngle) * TITLE_RADIUS
    );
    camera.lookAt(courtyardTarget);
    focus.copy(courtyardTarget);
  }

  function startLanding() {
    if (state !== 'title') return;
    state = 'landing';
    startButton.blur();
    input.lock();
    input.capture(false);
    player.enabled = false;
    alien.group.visible = false;
    camera.position.set(-24, 1.8, -21);
    landingLook.copy(courtyardTarget);
    camera.lookAt(landingLook);
    updatePanels(true);
  }

  function showPlayer(x, z, yaw, glide) {
    player.teleport(x, z, yaw);
    // Discard mouse input gathered while the landing camera had control.
    input.takeLook();
    input.takeWheel();
    state = 'playing';
    player.enabled = true;
    alien.group.visible = true;
    alien.group.position.copy(player.position);
    alien.group.rotation.y = player.bodyYaw;
    if (glide) cameras.blendFrom(1);
    input.capture(true);
    updateVisit();
    updatePanels(true);
  }

  function finishLanding() {
    showPlayer(saucer.exit.x, saucer.exit.z, 0, true);
  }

  function skipLanding() {
    if (state !== 'landing') return;
    saucer.skip();
    finishLanding();
  }

  function updateLanding(dt) {
    saucer.update(dt);
    saucerCraft.getWorldPosition(saucerPosition);
    const factor = 1 - Math.exp(-LANDING_LOOK_RATE * dt);
    landingLook.lerp(saucerPosition, factor);
    camera.position.set(-24, 1.8, -21);
    camera.lookAt(landingLook);
  }

  input.onPress('Enter', () => {
    music.unlock();
    if (state === 'title') startLanding();
    else if (state === 'landing') skipLanding();
    else if (state === 'pub') behindFade(comeOutOfPub);
    else if (state === 'room') behindFade(comeOutOfSite);
    // Enter cuts the lap of the city short.
    else if (state === 'leaving') { if (leavingTime > LIFT_SECONDS) beginSpace(); }
    else if (atPubDoor()) behindFade(goIntoPub);
    else {
      const site = siteToEnter();
      if (site !== null) behindFade(() => goIntoSite(site));
    }
  });
  input.onPress('KeyP', () => { if (state === 'pub' && !switching) pub.pint(); });
  input.onPress('KeyO', () => { if (state === 'pub' && !switching) pub.food(); });
  input.onPress('KeyG', () => {
    if (state !== 'pub' || switching) return;
    const before = music.singing;
    pub.sing();
    if (!before && music.singing) songs++;
  });
  ['Digit1', 'Digit2', 'Digit3'].forEach((code, index) => {
    input.onPress(code, () => { if (state === 'pub' && !switching) pub.answer(index); });
  });
  input.onPress('KeyL', askToLeave);
  leaveButton.addEventListener('click', () => {
    leaveButton.blur();
    askToLeave();
  });
  input.onPress('Space', () => {
    if (state === 'landing') skipLanding();
  });
  input.onPress('KeyV', () => {
    if (state === 'playing') {
      cameras.toggleView();
      updatePanels();
    }
  });
  input.onPress('KeyM', () => {
    if (state === 'playing') {
      input.releaseKeys();
      cameras.toggleWorld(player);
      updatePanels(true);
    }
  });
  input.onPress('KeyH', () => {
    if (state === 'playing') {
      if (isNarrow() && isCardVisible() && helpVisible) {
        closeVisit();
        helpVisible = true;
      } else {
        helpVisible = !helpVisible;
      }
      updatePanels();
    }
  });
  input.onPress('KeyX', closeVisit);
  input.onPress('KeyE', openVisit);
  input.onPress('KeyF', () => {
    if (state === 'pub') { if (!switching) pub.chat(); }
    else if (state === 'room') { if (!switching) interiors.ask(); }
    else if (state === 'playing' && cameras.mode !== 'world') locals.ask();
  });
  if (typeof onSoundKey === 'function') input.onPress('KeyN', onSoundKey);
  input.onPress('KeyR', () => {
    if (state === 'playing') {
      player.teleport(castle.gate.x, castle.gate.z - 3, Math.PI);
      alien.group.position.copy(player.position);
      if (cameras.mode === 'world') cameras.toggleWorld(player);
      updateVisit();
      updatePanels(true);
    }
  });

  startButton.addEventListener('click', () => {
    music.unlock();
    if (state === 'title') startLanding();
  });
  element.addEventListener('click', () => {
    if (state === 'landing') skipLanding();
  });

  alien.group.visible = false;
  player.enabled = false;
  input.capture(false);

  if (start) {
    saucer.skip();
    showPlayer(start.x, start.z, start.yaw, false);
    // For looking at the pub without the walk: ?pub starts at the bar.
    if (start.pub) goIntoPub();
    // And ?room=st-marys starts inside a site.
    const room = new URLSearchParams(window.location.search).get('room');
    const roomSite = room === null ? null : sites.find(site => site.id === room);
    if (roomSite && roomData && roomData[room]) goIntoSite(roomSite);
  } else {
    updateTitleCamera();
    updatePanels(true);
  }

  function update(dt) {
    const step = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), MAX_DELTA) : 0;
    const phaseBefore = alien.phase;

    if (state === 'title') {
      titleAngle += step * TITLE_SPEED;
      updateTitleCamera();
    } else if (state === 'landing') {
      updateLanding(step);
      if (saucer.done) finishLanding();
    } else if (state === 'pub') {
      pub.update(step, input, alien);
      focus.copy(pub.focus);
    } else if (state === 'room') {
      interiors.update(step, input, alien);
      focus.copy(interiors.focus);
    } else if (state === 'leaving') {
      leavingTime += step;
      const stage = departureStage(leavingTime);
      if (space !== null) {
        space.update(step, camera.aspect);
        saucerPosition.set(0, 400, 0);
        if (space.time > SPACE_FAREWELL) {
          farewell.show({
            found: discoveries.count, total: discoveries.total,
            pints: pub.tab.pints, dishes: pub.tab.dishes, songs
          });
        }
      } else if (stage === 'lift') {
        saucer.update(step);
        saucerCraft.getWorldPosition(saucerPosition);
        landingLook.lerp(saucerPosition, 1 - Math.exp(-LANDING_LOOK_RATE * step));
        camera.position.set(-24, 1.8, -21);
        camera.lookAt(landingLook);
        focus.copy(courtyardTarget);
      } else {
        updateTour(step, Math.min(TOUR_SECONDS, leavingTime - LIFT_SECONDS));
        if (stage === 'space') beginSpace();
      }
    } else {
      player.enabled = cameras.mode !== 'world';
      player.update(step);
      alien.group.position.copy(player.position);
      alien.group.rotation.y = player.bodyYaw;
      updateVisit();
      alien.update(step, player.speed);
      alien.setHeadVisible(!cameras.headHidden);
      cameras.update(step, player, alien.eyeHeight);
      saucer.update(step);
      focus.copy(cameras.focus);
    }

    if (leaveArmed > 0) leaveArmed -= step;
    // N turns the pub's music off along with every other sound.
    const loud = typeof soundOn === 'function' && !soundOn() ? 0 : 1;
    if (state === 'pub') music.update(loud, true);
    else if (state === 'playing') music.update(loud * earshot(alien.group.position.x, alien.group.position.z), false);
    else music.update(0, false);
    updatePanels(false, step);
    const position = alien.group.position;
    traffic.update(step, position.x, position.z, state === 'playing');
    locals.update(step, position.x, position.z,
      visit.site === null ? null : visit.site.id,
      state === 'playing', state === 'playing' && cameras.mode === 'world');

    sound.playing = state === 'playing';
    sound.x = position.x;
    sound.z = position.z;
    sound.foot = state === 'playing' ? footfall(phaseBefore, alien.phase, player.speed) : 0;
    sound.run = Math.max(0, Math.min(1, (player.speed - 1.8) / 3.2));
    sound.hum = state === 'landing' || state === 'leaving' ? 1 : 0;
    sound.height = state === 'landing' || state === 'leaving' ? saucerPosition.y : 0;
    sound.voice = locals.speaking;
    if (sound.voice && cameras.mode === 'world') sound.voice.distance = Infinity;
    sound.found = discoveries.count;
  }

  return {
    update,
    focus,
    player,
    cameras,
    pub,
    music,
    traffic,
    sound,
    get state() {
      return state;
    },
    get indoors() {
      return state === 'pub' || state === 'room' || space !== null;
    },
    // The scene and camera to draw in place of the city, once the saucer is in space.
    get view() {
      return spaceView;
    }
  };
}
