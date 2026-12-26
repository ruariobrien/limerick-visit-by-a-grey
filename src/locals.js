import * as THREE from 'three';
import { createStreets, placeOn, sideOffset, createTalk } from './npc-logic.js';
import { randomLook, createPerson } from './person.js';
import { wrapAngle } from './motion.js';
import { createSpeechBubble } from './speech-bubble.js';

const COUNT = 30, RADIUS = 0.3, MAX_STEP = 0.1;
const APART = 0.6, FAR = 95, TOO_FAR = 170;
const GESTURES = ['startle', 'wave', 'scratch'];

function turnToward(current, target, amount) {
  const delta = wrapAngle(target - current);
  return wrapAngle(current + Math.max(-amount, Math.min(amount, delta)));
}

function alienBlocks(x1, z1, x2, z2, ax, az) {
  const dx = x2 - x1, dz = z2 - z1;
  const lengthSquared = dx * dx + dz * dz;
  let t = lengthSquared === 0 ? 0 : ((ax - x1) * dx + (az - z1) * dz) / lengthSquared;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(x1 + dx * t - ax, z1 + dz * t - az) < 1.2;
}

function setShadows(person, on) {
  if (person.shadowsOn === on) return;
  person.shadowsOn = on;
  for (let i = 0; i < person.shadows.length; i++) person.shadows[i].castShadow = on;
}

export function createLocals({ scene, camera, world, roads, lines, groundAt, random = Math.random }) {
  const streets = createStreets(roads), talk = createTalk(lines, random);
  const group = new THREE.Group();
  group.name = 'locals';
  scene.add(group);
  const bubble = createSpeechBubble();
  const hint = document.createElement('div');
  hint.className = 'local-hint';
  hint.textContent = 'F · say hello';
  hint.hidden = true;
  document.body.appendChild(hint);

  const people = [];
  for (let i = 0; i < COUNT; i++) {
    const model = createPerson(randomLook(random));
    const person = {
      id: `local-${i}`, model, group: model.group, headHeight: model.headHeight,
      speed: 1 + random() * 0.4, x: 0, y: 0, z: 0, yaw: 0, placed: false,
      walk: null, target: { x: 0, z: 0, yaw: 0 }, gesture: null, gestureTime: 0,
      waiting: false, stuckTime: 0, stuckX: 0, stuckZ: 0, vx: 0, vz: 0, aside: 0, lastStuck: -1, shadowsOn: true, shadows: []
    };
    model.group.visible = false;
    model.group.traverse(object => { if (object.isMesh) person.shadows.push(object); });
    people.push(person);
    group.add(model.group);
  }
  const talkPeople = people.slice(), emptyPeople = [];
  const candidate = { x: 0, z: 0, yaw: 0 };
  const isFree = (x, z) => world.canStand(x, z, RADIUS);
  const viewMatrix = new THREE.Matrix4(), viewFrustum = new THREE.Frustum();
  const viewSphere = new THREE.Sphere(), projection = new THREE.Vector3();
  let now = 0, initialized = false, placementCursor = 0;
  let currentX = 0, currentZ = 0, currentSite = null, active = false, worldView = false;
  let lastX = 0, lastZ = 0, speaker = null;
  const speaking = { id: null, text: null, distance: 0 };
  let hintWidth = 0, hintHeight = 0;
  window.addEventListener('resize', () => { hintWidth = hintHeight = 0; });

  function unplace(person) {
    person.placed = false;
    person.walk = null;
    person.group.visible = false;
    person.gesture = null;
    person.waiting = false;
    person.stuckTime = person.vx = person.vz = person.aside = 0;
  }

  function aimView() {
    camera.updateMatrixWorld();
    viewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    viewFrustum.setFromProjectionMatrix(viewMatrix);
  }

  // In the picture, and no building in between.
  function canSee(x, y, z, height) {
    viewSphere.center.set(x, y + height * 0.5, z);
    viewSphere.radius = height * 0.5 + 0.75;
    if (!viewFrustum.intersectsSphere(viewSphere)) return false;
    const dx = x - camera.position.x, dz = z - camera.position.z;
    const steps = Math.ceil(Math.hypot(dx, dz) / 1.5);
    for (let i = 1; i < steps; i++) {
      if (world.inSolid(camera.position.x + dx * i / steps, camera.position.z + dz * i / steps)) return false;
    }
    return true;
  }

  function refreshTalkPeople() {
    talkPeople.length = 0;
    for (let i = 0; i < people.length; i++) {
      const person = people[i];
      if (!person.placed) continue;
      person.seen = Math.hypot(person.x - currentX, person.z - currentZ) <= 12 &&
        canSee(person.x, person.y, person.z, person.headHeight);
      talkPeople.push(person);
    }
  }

  function place(person, allowVisible) {
    unplace(person);
    for (let attempt = 0; attempt < 5; attempt++) {
      const walk = streets.near(currentX, currentZ, allowVisible ? 12 : 25, allowVisible ? 80 : 110, random);
      if (walk === null) return false;
      placeOn(streets, walk, candidate);
      const towardX = currentX - candidate.x;
      const towardZ = currentZ - candidate.z;
      const walkingX = -Math.sin(candidate.yaw);
      const walkingZ = -Math.cos(candidate.yaw);
      if (towardX * walkingX + towardZ * walkingZ <= 0 && random() < 0.8) {
        walk.direction *= -1;
        walk.side *= -1;
        placeOn(streets, walk, candidate);
      }
      const distance = Math.hypot(candidate.x - currentX, candidate.z - currentZ);
      if (!world.canStand(candidate.x, candidate.z, RADIUS) || distance < 1.2) continue;
      const groundY = groundAt(candidate.x, candidate.z);
      let clear = true;
      for (let i = 0; i < people.length; i++) {
        const other = people[i];
        if (other !== person && other.placed &&
            Math.hypot(candidate.x - other.x, candidate.z - other.z) < 3) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;
      if (!allowVisible && canSee(candidate.x, groundY, candidate.z, person.headHeight)) continue;
      person.walk = walk;
      person.x = candidate.x;
      person.y = groundY;
      person.z = candidate.z;
      person.yaw = candidate.yaw;
      person.target.x = candidate.x;
      person.target.z = candidate.z;
      person.target.yaw = candidate.yaw;
      person.placed = true;
      person.group.visible = true;
      person.group.position.set(person.x, person.y, person.z);
      person.group.rotation.y = person.yaw;
      person.lastStuck = -1;
      setShadows(person, distance <= 45);
      return true;
    }
    return false;
  }

  function markFarPeople() {
    for (let i = 0; i < people.length; i++) {
      const person = people[i];
      if (!person.placed) continue;
      const distance = Math.hypot(person.x - currentX, person.z - currentZ);
      if (distance > TOO_FAR ||
          (distance > FAR && !canSee(person.x, person.y, person.z, person.headHeight))) unplace(person);
    }
  }

  function placeOne() {
    for (let i = 0; i < people.length; i++) {
      const index = (placementCursor + i) % people.length;
      const person = people[index];
      if (person.placed) continue;
      if (place(person, false)) placementCursor = (index + 1) % people.length;
      return;
    }
  }

  function updateHint(person) {
    if (person === null || !active || worldView) { hint.hidden = true; return; }
    camera.updateMatrixWorld();
    projection.set(person.x, person.y + person.headHeight + 0.25, person.z);
    projection.applyMatrix4(camera.matrixWorldInverse);
    if (projection.z >= -camera.near) { hint.hidden = true; return; }
    projection.applyMatrix4(camera.projectionMatrix);
    const x = (projection.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-projection.y * 0.5 + 0.5) * window.innerHeight;
    if (!Number.isFinite(x) || !Number.isFinite(y)) { hint.hidden = true; return; }
    hint.hidden = false;
    if (hintWidth === 0 || hintHeight === 0) {
      hintWidth = hint.offsetWidth;
      hintHeight = hint.offsetHeight;
    }
    const room = bubble.room;
    const right = Math.floor(room.right - hintWidth), bottom = Math.floor(room.bottom - hintHeight);
    if (right < room.left || bottom < room.top) { hint.hidden = true; return; }
    const left = Math.min(Math.max(Math.round(x - hintWidth / 2), room.left), right);
    const top = Math.min(Math.max(Math.round(y - hintHeight - 8), room.top), bottom);
    hint.style.transform = `translate(${left}px, ${top}px)`;
  }

  function ask() {
    if (!active || worldView) return false;
    aimView();
    refreshTalkPeople();
    const result = talk.ask(talkPeople, currentX, currentZ, currentSite);
    if (result) {
      if (speaker !== null) { speaker.gesture = null; speaker.gestureTime = 0; }
      speaker = null;
      bubble.reset();
    }
    return result;
  }

  function update(dt, x, z, siteId, isActive, inWorld) {
    now += dt;
    currentX = x; currentZ = z; currentSite = siteId;
    const becameActive = isActive && !active;
    active = isActive; worldView = inWorld;
    group.visible = active;
    if (!active) {
      speaker = null;
      talk.update(0, emptyPeople, x, z, null);
      bubble.update(dt, null, null, camera, false);
      hint.hidden = true;
      lastX = x; lastZ = z;
      return;
    }
    const teleported = initialized && Math.hypot(x - lastX, z - lastZ) > 2;
    aimView();
    const bulk = !initialized || teleported || becameActive;
    if (bulk) {
      for (let i = 0; i < people.length; i++) unplace(people[i]);
      for (let i = 0; i < people.length; i++) place(people[i], true);
      speaker = null;
      initialized = true;
    } else { markFarPeople(); placeOne(); }
    lastX = x; lastZ = z;

    refreshTalkPeople();
    talk.update(dt, active ? talkPeople : emptyPeople, x, z, active ? siteId : null);
    let nextSpeaker = null;
    if (talk.speaker !== null) {
      for (let i = 0; i < talkPeople.length; i++) {
        if (talkPeople[i].id === talk.speaker) { nextSpeaker = talkPeople[i]; break; }
      }
    }
    if (speaker !== nextSpeaker) {
      if (speaker !== null) { speaker.gesture = null; speaker.gestureTime = 0; }
      speaker = nextSpeaker;
      if (speaker !== null) {
        const index = Math.min(GESTURES.length - 1, Math.floor(random() * GESTURES.length));
        speaker.gesture = GESTURES[index];
        speaker.gestureTime = 1.4;
      }
    }
    if (speaker !== null && (speaker.gestureTime -= dt) <= 0) speaker.gesture = null;

    for (let i = 0; i < people.length; i++) {
      const person = people[i];
      if (!person.placed) continue;
      let alienDistance = Math.hypot(person.x - currentX, person.z - currentZ);
      const isSpeaker = person === speaker;
      let movedDistance = 0, wantsToWalk = false;
      const startX = person.x, startZ = person.z;
      if (!isSpeaker && alienDistance >= 1.2 && person.walk !== null) {
        let dx = person.target.x - person.x, dz = person.target.z - person.z;
        let distance = Math.hypot(dx, dz);
        let behind = dx * -Math.sin(person.yaw) + dz * -Math.cos(person.yaw) < 0;
        if (person.waiting) { if (distance <= 3) person.waiting = false; }
        else if (distance > 3 && behind) person.waiting = true;
        if (!person.waiting && dt > 0) {
          person.walk.along += person.walk.direction * person.speed * dt;
          person.walk = streets.next(person.walk, random);
          placeOn(streets, person.walk, person.target);
          dx = person.target.x - person.x; dz = person.target.z - person.z;
          distance = Math.hypot(dx, dz);
          behind = dx * -Math.sin(person.yaw) + dz * -Math.cos(person.yaw) < 0;
          if (distance > 3 && behind) person.waiting = true;
        }
        if (dt > 0) {
          person.aside = sideOffset(person, people, dt, isFree);
          dx += Math.cos(person.target.yaw) * person.aside;
          dz -= Math.sin(person.target.yaw) * person.aside;
          distance = Math.hypot(dx, dz);
        }
        if (distance > 0 && dt > 0) {
          wantsToWalk = true;
          const amount = Math.min(distance, person.speed * 1.6 * dt, MAX_STEP);
          const oldX = person.x, oldZ = person.z;
          const moved = world.move(oldX, oldZ, dx / distance * amount, dz / distance * amount, RADIUS);
          if (!alienBlocks(oldX, oldZ, moved.x, moved.z, currentX, currentZ)) {
            person.x = moved.x; person.z = moved.z;
            movedDistance = Math.hypot(person.x - oldX, person.z - oldZ);
            if (movedDistance > 0.000001) {
              const travelYaw = Math.atan2(-(person.x - oldX), -(person.z - oldZ));
              person.yaw = turnToward(person.yaw, travelYaw, 5 * dt);
            }
          }
        }
      }
      if (isSpeaker) {
        const lookYaw = Math.atan2(-(currentX - person.x), -(currentZ - person.z));
        person.yaw = turnToward(person.yaw, lookYaw, 5 * dt);
      }

      if (!isSpeaker && wantsToWalk && person.placed) {
        if (person.stuckTime === 0) { person.stuckX = startX; person.stuckZ = startZ; }
        person.stuckTime += dt;
        if (person.stuckTime >= 2) {
          if (Math.hypot(person.x - person.stuckX, person.z - person.stuckZ) < 0.3) {
            if (person.lastStuck >= 0 && now - person.lastStuck <= 10 &&
                !canSee(person.x, person.y, person.z, person.headHeight)) {
              unplace(person);
              place(person, false);
              continue;
            }
            person.lastStuck = now;
            person.walk.direction *= -1;
            person.walk.side *= -1;
            placeOn(streets, person.walk, person.target);
            person.waiting = false;
          }
          person.stuckTime = 0;
        }
      } else person.stuckTime = 0;
      if (dt > 0) { person.vx = (person.x - startX) / dt; person.vz = (person.z - startZ) / dt; }

      const groundY = groundAt(person.x, person.z);
      const maxHeight = Math.min(0.1, person.speed * 1.6 * dt);
      person.y += Math.max(-maxHeight, Math.min(maxHeight, groundY - person.y));
      person.group.position.set(person.x, person.y, person.z);
      person.group.rotation.y = person.yaw;
      setShadows(person, alienDistance <= 45);
      let headYaw = 0;
      if (isSpeaker || alienDistance <= 6) {
        const lookYaw = Math.atan2(-(currentX - person.x), -(currentZ - person.z));
        headYaw = wrapAngle(lookYaw - person.yaw);
      }
      person.model.update(dt, dt > 0 ? movedDistance / dt : 0, person.gesture, headYaw);
    }

    bubble.update(dt, speaker, speaker === null ? null : talk.text, camera, active && !worldView);
    let nearest = null, nearestDistance = Infinity;
    if (active && !worldView && speaker === null) {
      for (let i = 0; i < people.length; i++) {
        const person = people[i];
        if (!person.placed || !person.seen) continue;
        const distance = Math.hypot(person.x - currentX, person.z - currentZ);
        if (distance <= 4.5 && distance < nearestDistance) { nearest = person; nearestDistance = distance; }
      }
    }
    updateHint(nearest);
  }

  // Slides the alien round people. `from` is where it stood, `to` where it wants to go.
  function keepApart(from, to, radius) {
    if (!active) return to;
    let result = to;
    for (let i = 0; i < people.length; i++) {
      const person = people[i];
      if (!person.placed) continue;
      const dx = result.x - person.x, dz = result.z - person.z;
      const distance = Math.hypot(dx, dz);
      if (distance >= APART) continue;
      const before = Math.hypot(from.x - person.x, from.z - person.z);
      if (distance > 0) {
        const push = (APART - distance) / distance;
        result = world.move(result.x, result.z, dx * push, dz * push, radius);
      }
      const after = Math.hypot(result.x - person.x, result.z - person.z);
      if (after < APART - 0.01 && after < before) return from;
    }
    return result;
  }

  return {
    group,
    people,
    talk,
    bubble,
    hint,
    update,
    ask,
    keepApart,
    get speaking() {
      if (!active || speaker === null) return null;
      speaking.id = speaker.id;
      speaking.text = talk.text;
      speaking.distance = Math.hypot(speaker.x - currentX, speaker.z - currentZ);
      return speaking;
    }
  };
}
