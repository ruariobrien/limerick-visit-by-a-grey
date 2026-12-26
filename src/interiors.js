import * as THREE from 'three';
import { PUB, lineSeconds } from './pub-logic.js';
import { standard, glow, box, tube, seeded, faceYaw, createDaylight } from './pub.js';
import { createPerson, randomLook } from './person.js';
import { createSpeechBubble } from './speech-bubble.js';
import { wrapAngle } from './motion.js';

// The insides of four historical sites. Each is one room, built the first time it is
// entered, far below the street like the pub. A guide tells what is known about the place.
// The rooms give the feel of each building; they are not surveys of the real interiors.

const ROOM_Y = -90;
const LOOK_SPEED = 0.0025;
const ROOMS = {
  castle: { kind: 'hall', width: 10, length: 15, height: 6, ambient: 0.3, light: 34 },
  'st-marys': { kind: 'church', width: 13, length: 27, height: 10, ambient: 0.4, light: 60,
    stone: 0x8f8a7e, glass: ['#274a8f', '#8f2a2a', '#d9a53a', '#2f6b4a', '#d8d2c0'], round: true },
  'st-johns': { kind: 'church', width: 14, length: 30, height: 14, ambient: 0.5, light: 90,
    stone: 0xb4b2aa, glass: ['#2a5fb0', '#b02a3a', '#e0c060', '#7a3a8f', '#e8e4d8'], round: false },
  'hunt-museum': { kind: 'gallery', width: 14, length: 13, height: 4.4, ambient: 1.0, light: 26 }
};
// How near the middle of the site the alien must stand to go in.
const REACH = { castle: 32, 'st-marys': 40, 'st-johns': 46, 'hunt-museum': 32 };

function texture(size, draw, repeat) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const result = new THREE.CanvasTexture(canvas);
  result.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    result.wrapS = result.wrapT = THREE.RepeatWrapping;
    result.repeat.set(repeat, repeat);
  }
  return result;
}

function stoneTexture(tint, repeat) {
  const random = seeded(11);
  return texture(256, (context, size) => {
    context.fillStyle = '#5a5850';
    context.fillRect(0, 0, size, size);
    for (let row = 0; row < 8; row++) {
      for (let column = -1; column < 4; column++) {
        const shade = 150 + Math.floor(random() * 60);
        context.fillStyle = `rgb(${shade}, ${shade}, ${shade - 8})`;
        context.fillRect(column * 64 + (row % 2) * 32 + 1, row * 32 + 1, 62, 30);
      }
    }
  }, repeat);
}

// Small bright panes in lead, as a window full of colour.
function glassTexture(colours) {
  const random = seeded(colours.length * 97 + colours[0].charCodeAt(1));
  return texture(128, (context, size) => {
    context.fillStyle = '#15130f';
    context.fillRect(0, 0, size, size);
    for (let row = 0; row < 16; row++) {
      for (let column = 0; column < 8; column++) {
        context.fillStyle = colours[Math.floor(random() * colours.length)];
        context.fillRect(column * 16 + 1, row * 8 + 1, 14, 6);
      }
    }
  });
}

function paintingTexture(seed) {
  const random = seeded(seed);
  return texture(128, (context, size) => {
    context.fillStyle = `hsl(${Math.floor(random() * 360)}, 30%, ${30 + random() * 30}%)`;
    context.fillRect(0, 0, size, size);
    for (let i = 0; i < 14; i++) {
      context.fillStyle = `hsla(${Math.floor(random() * 360)}, ${40 + random() * 40}%, ${25 + random() * 50}%, 0.85)`;
      context.beginPath();
      context.ellipse(random() * size, random() * size, 8 + random() * 34, 6 + random() * 28, random() * 3, 0, 7);
      context.fill();
    }
  });
}

function shellOf(group, width, length, height, wall, floor, ceiling) {
  box(group, floor, width + 0.6, 0.3, length + 0.6, 0, -0.15, 0);
  box(group, ceiling, width + 0.6, 0.3, length + 0.6, 0, height + 0.15, 0);
  box(group, wall, width + 0.6, height, 0.3, 0, height / 2, -length / 2 - 0.15);
  box(group, wall, width + 0.6, height, 0.3, 0, height / 2, length / 2 + 0.15);
  box(group, wall, 0.3, height, length, -width / 2 - 0.15, height / 2, 0);
  box(group, wall, 0.3, height, length, width / 2 + 0.15, height / 2, 0);
}

function buildChurch(group, room) {
  const { width, length, height } = room;
  const stone = new THREE.MeshStandardMaterial({ map: stoneTexture(room.stone, 1), color: room.stone, roughness: 0.95 });
  stone.map.repeat.set(6, 3);
  const flags = new THREE.MeshStandardMaterial({ map: stoneTexture(room.stone, 8), color: 0x77736a, roughness: 0.9 });
  const oak = standard(0x3a2415, 0.6), timber = standard(0x2a1a10, 0.8);
  const gold = standard(0xc9a44a, 0.3, { metalness: 0.9 }), cloth = standard(0xece6d6, 0.9);
  const glass = new THREE.MeshStandardMaterial({ map: glassTexture(room.glass), emissive: 0xffffff,
    emissiveMap: glassTexture(room.glass), emissiveIntensity: 1.1, roughness: 0.4 });
  shellOf(group, width, length, height, stone, flags, timber);
  const aisle = width / 2 - 2.6, arcade = height * 0.55;
  // Two rows of pillars carry a wall with a row of small windows; beams cross the roof.
  for (const side of [-1, 1]) {
    for (let z = -length / 2 + 4; z < length / 2 - 2; z += 4) {
      tube(group, stone, 0.42, 0.48, arcade, side * aisle, arcade / 2, z, room.round ? 14 : 8);
      box(group, stone, 1.1, 0.25, 1.1, side * aisle, arcade + 0.12, z);
      // Windows of the side aisle, between the pillars.
      const lancet = box(group, glass, 0.06, arcade * 0.6, 1.0, side * (width / 2 - 0.02), arcade * 0.55, z + 2);
      lancet.rotation.y = 0;
      if (!room.round) box(group, glass, 0.06, 0.9, 0.9, side * (width / 2 - 0.02), arcade * 0.55 + arcade * 0.3 + 0.2, z + 2).rotation.x = Math.PI / 4;
    }
    box(group, stone, 0.6, height - arcade - 0.25, length, side * aisle, (height + arcade + 0.25) / 2, 0);
    // Pews.
    for (let z = -length / 2 + 9; z < length / 2 - 5; z += 1.5) {
      box(group, oak, aisle - 1.1, 0.08, 0.45, side * (aisle / 2 + 0.25), 0.45, z);
      box(group, oak, aisle - 1.1, 0.9, 0.07, side * (aisle / 2 + 0.25), 0.5, z + 0.25);
    }
    // The choir stalls by the altar, with their carved seats.
    box(group, oak, 0.7, 1.5, 4.2, side * (aisle - 1.0), 0.75, -length / 2 + 5.4);
    for (let z = -length / 2 + 3.6; z < -length / 2 + 7.4; z += 0.7) {
      box(group, timber, 0.5, 0.5, 0.08, side * (aisle - 1.45), 0.75, z);
    }
  }
  for (let z = -length / 2 + 2; z < length / 2; z += 4) box(group, timber, aisle * 2, 0.3, 0.3, 0, height - 0.5, z);
  // The east window, three tall lights, and the altar beneath it.
  for (const [x, tall] of [[-1.5, 0.52], [0, 0.66], [1.5, 0.52]]) {
    box(group, glass, 1.1, height * tall, 0.06, x, height * 0.28 + height * tall / 2, -length / 2 + 0.03);
  }
  box(group, stone, width * 0.5, 0.3, 3.2, 0, 0.15, -length / 2 + 2);
  box(group, cloth, 2.6, 1.0, 0.9, 0, 0.8, -length / 2 + 1.5);
  box(group, gold, 0.07, 0.8, 0.07, 0, 1.7, -length / 2 + 1.4);
  box(group, gold, 0.45, 0.07, 0.07, 0, 1.85, -length / 2 + 1.4);
  const flames = [];
  for (const x of [-0.9, 0.9]) {
    tube(group, cloth, 0.03, 0.03, 0.4, x, 1.5, -length / 2 + 1.5, 8);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.1, 6), new THREE.MeshBasicMaterial({ color: 0xffc86a }));
    flame.position.set(x, 1.76, -length / 2 + 1.5);
    group.add(flame);
    flames.push(flame);
  }
  // A pulpit, and the font near the door.
  tube(group, oak, 0.7, 0.5, 1.5, -aisle + 1.3, 0.75, -length / 2 + 8.4, 8);
  tube(group, stone, 0.5, 0.3, 0.9, aisle - 1.4, 0.45, length / 2 - 3, 8);
  box(group, oak, 2.2, 3.2, 0.15, 0, 1.6, length / 2 - 0.08);
  return { flames, lights: [[0, height * 0.75, length / 2 - 5], [0, height * 0.75, -1], [0, height * 0.6, -length / 2 + 4]] };
}

function buildGallery(group, room) {
  const { width, length, height } = room;
  const white = standard(0xe9e6de, 0.95), boards = standard(0x8a6a44, 0.6), dark = standard(0x2a2622, 0.6);
  const bronze = standard(0x7a5a2c, 0.35, { metalness: 0.8 }), silver = standard(0xc8ccd0, 0.25, { metalness: 0.9 });
  const gold = standard(0xc9a44a, 0.3, { metalness: 0.9 }), clay = standard(0xa5633c, 0.9);
  const glass = new THREE.MeshStandardMaterial({ color: 0xdfeee8, roughness: 0.05, transparent: true, opacity: 0.18, depthWrite: false });
  shellOf(group, width, length, height, white, boards, white);
  box(group, dark, width, 0.12, 0.05, 0, 0.06, -length / 2 + 0.03);
  // Things in glass cases: an axe head, a cross, a small horse, a chalice, a jar, coins.
  const cases = [[-4, -2.5], [0, -3.2], [4, -2.5], [-4, 1.5], [4, 1.5], [0, 0.6]];
  cases.forEach(([x, z], index) => {
    box(group, white, 0.8, 1.0, 0.8, x, 0.5, z);
    box(group, glass, 0.76, 0.6, 0.76, x, 1.3, z);
    const y = 1.0;
    if (index === 0) {
      const axe = box(group, bronze, 0.3, 0.05, 0.14, x, y + 0.12, z);
      axe.rotation.z = 0.3;
    } else if (index === 1) {
      box(group, gold, 0.05, 0.36, 0.04, x, y + 0.2, z);
      box(group, gold, 0.22, 0.05, 0.04, x, y + 0.27, z);
    } else if (index === 2) {
      // The little bronze horse.
      box(group, bronze, 0.1, 0.1, 0.26, x, y + 0.2, z);
      box(group, bronze, 0.07, 0.16, 0.08, x, y + 0.32, z - 0.14).rotation.x = -0.5;
      for (const [dx, dz] of [[-0.03, -0.1], [0.03, -0.1], [-0.03, 0.1], [0.03, 0.1]]) box(group, bronze, 0.025, 0.16, 0.025, x + dx, y + 0.08, z + dz);
    } else if (index === 3) {
      tube(group, silver, 0.09, 0.03, 0.14, x, y + 0.22, z, 12);
      tube(group, silver, 0.02, 0.02, 0.1, x, y + 0.1, z, 8);
      tube(group, silver, 0.07, 0.08, 0.03, x, y + 0.02, z, 12);
    } else if (index === 4) {
      tube(group, clay, 0.08, 0.13, 0.3, x, y + 0.15, z, 12);
      tube(group, clay, 0.06, 0.08, 0.08, x, y + 0.34, z, 12);
    } else {
      for (const [dx, dz] of [[-0.15, 0], [0, 0.1], [0.14, -0.08], [0.02, -0.14]]) tube(group, silver, 0.035, 0.035, 0.008, x + dx, y + 0.01, z + dz, 12);
    }
  });
  // Pictures round the walls.
  const hang = (x, z, wide, tall, turn, seed) => {
    const frame = new THREE.Group();
    frame.position.set(x, 2.1, z);
    frame.rotation.y = turn;
    box(frame, gold, wide + 0.16, tall + 0.16, 0.05, 0, 0, 0);
    const picture = new THREE.Mesh(new THREE.PlaneGeometry(wide, tall),
      new THREE.MeshStandardMaterial({ map: paintingTexture(seed), roughness: 0.8 }));
    picture.position.z = 0.03;
    frame.add(picture);
    group.add(frame);
  };
  [-4.5, -1.5, 1.5, 4.5].forEach((x, index) => hang(x, -length / 2 + 0.04, 1.4, 1.1, 0, 5 + index));
  [-3.5, 0.5].forEach((z, index) => {
    hang(-width / 2 + 0.04, z, 1.2, 1.5, Math.PI / 2, 21 + index);
    hang(width / 2 - 0.04, z, 1.2, 1.5, -Math.PI / 2, 31 + index);
  });
  // Tall Georgian windows on the river side, and a bench to sit and look.
  const daylight = glow(0xb9c6cc, 0.9);
  for (const x of [-4.5, 0, 4.5]) {
    box(group, daylight, 1.3, 2.6, 0.05, x, 2.2, length / 2 - 0.02);
    box(group, white, 0.05, 2.6, 0.08, x, 2.2, length / 2 - 0.05);
    for (const y of [1.55, 2.2, 2.85]) box(group, white, 1.3, 0.05, 0.08, x, y, length / 2 - 0.05);
  }
  box(group, dark, 2.2, 0.08, 0.5, 0, 0.45, 3.2);
  for (const x of [-0.9, 0.9]) box(group, dark, 0.08, 0.45, 0.45, x, 0.225, 3.2);
  return { flames: [], lights: [[-3.5, height - 0.5, 0], [3.5, height - 0.5, 0], [0, height - 0.5, -3.5]] };
}

function buildHall(group, room) {
  const { width, length, height } = room;
  const stone = new THREE.MeshStandardMaterial({ map: stoneTexture(0, 1), color: 0x8a877d, roughness: 0.95 });
  stone.map.repeat.set(5, 3);
  const flags = new THREE.MeshStandardMaterial({ map: stoneTexture(0, 6), color: 0x6d6a62, roughness: 0.9 });
  const timber = standard(0x3a2415, 0.8), iron = standard(0x8d9296, 0.35, { metalness: 0.85 });
  const red = standard(0x8c1c1c, 0.9), gold = standard(0xc9a44a, 0.4, { metalness: 0.7 });
  shellOf(group, width, length, height, stone, flags, timber);
  for (let z = -length / 2 + 1.5; z < length / 2; z += 3) box(group, timber, width, 0.35, 0.35, 0, height - 0.4, z);
  // Arrow slits, deep in the wall, letting in a little grey light.
  const daylight = glow(0x9fb0b8, 1.2);
  for (const side of [-1, 1]) {
    for (const z of [-4, 0, 4]) {
      box(group, daylight, 0.05, 1.5, 0.22, side * (width / 2 - 0.02), 2.6, z);
      // Banners: three gold lions would be the king's; here, three gold bars.
      box(group, timber, 0.08, 0.08, 1.3, side * (width / 2 - 0.3), 4.5, z + 2);
      const banner = box(group, red, 0.04, 2.0, 1.1, side * (width / 2 - 0.3), 3.45, z + 2);
      banner.rotation.z = side * 0.03;
      for (const y of [3.0, 3.45, 3.9]) box(group, gold, 0.05, 0.16, 0.7, side * (width / 2 - 0.31), y, z + 2);
    }
  }
  // The long table, with a model of the castle on it.
  box(group, timber, 1.5, 0.1, 6, 0, 0.85, -1.5);
  for (const [x, z] of [[-0.6, -4.2], [0.6, -4.2], [-0.6, 1.2], [0.6, 1.2]]) box(group, timber, 0.14, 0.85, 0.14, x, 0.425, z);
  for (const side of [-1, 1]) box(group, timber, 0.4, 0.08, 5.4, side * 1.3, 0.48, -1.5);
  const model = standard(0xb9b6ac, 0.9);
  box(group, model, 0.9, 0.12, 1.0, 0, 0.96, -1.5);
  for (const [x, z] of [[-0.45, -2.0], [0.45, -2.0], [-0.45, -1.0], [0.45, -1.0], [-0.12, -1.0], [0.12, -1.0]]) tube(group, model, 0.08, 0.08, 0.28, x, 1.04, z, 10);
  // Two suits of armour stand guard at the far end, either side of the fire.
  for (const side of [-1, 1]) {
    const x = side * 2.4, z = -length / 2 + 0.9;
    tube(group, iron, 0.2, 0.16, 0.7, x, 1.15, z, 10);
    tube(group, iron, 0.09, 0.11, 0.75, x - 0.1, 0.4, z, 8);
    tube(group, iron, 0.09, 0.11, 0.75, x + 0.1, 0.4, z, 8);
    tube(group, iron, 0.13, 0.15, 0.3, x, 1.68, z, 10);
    box(group, timber, 0.04, 2.1, 0.04, x + side * 0.32, 1.05, z + 0.1);
    box(group, iron, 0.05, 0.3, 0.1, x + side * 0.32, 2.2, z + 0.1);
  }
  box(group, stone, 2.6, 2.2, 0.6, 0, 1.1, -length / 2 + 0.3);
  box(group, standard(0x0d0d0d, 0.9), 1.6, 1.3, 0.5, 0, 0.65, -length / 2 + 0.4);
  const flames = [];
  for (const x of [-0.3, 0, 0.3]) {
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.5, 6), new THREE.MeshBasicMaterial({ color: 0xff8a2a }));
    flame.position.set(x, 0.35, -length / 2 + 0.75);
    group.add(flame);
    flames.push(flame);
  }
  box(group, timber, 1.8, 2.6, 0.15, 0, 1.3, length / 2 - 0.08);
  return { flames, lights: [[0, height - 1.2, 3], [0, height - 1.2, -2.5], [0, 1.2, -length / 2 + 1.6]], warm: 2 };
}

export function createInteriors({ scene, camera, data, sites }) {
  const group = new THREE.Group();
  group.name = 'interiors';
  group.position.set(PUB.x + 80, ROOM_Y, PUB.z);
  scene.add(group);
  const lights = [0, 1, 2].map(() => {
    const light = new THREE.PointLight(0xffe2b8, 0, 40, 1.6);
    group.add(light);
    return light;
  });
  const dimDaylight = createDaylight(scene);
  const bubble = createSpeechBubble();
  const built = new Map();
  const random = seeded(77);
  const byId = new Map(sites.map(site => [site.id, site]));

  const panel = document.createElement('section');
  panel.id = 'room-panel';
  panel.hidden = true;
  const heading = document.createElement('h2');
  const log = document.createElement('p');
  log.className = 'pub-log';
  const keys = document.createElement('p');
  keys.className = 'pub-keys';
  keys.innerHTML = '<strong>F</strong> ask the guide · mouse to look round · <strong>Enter</strong> back outside';
  panel.append(heading, log, keys);
  document.body.appendChild(panel);

  const focus = new THREE.Vector3();
  const look = { x: 0, y: 0 };
  let current = null, id = null, lookYaw = 0, lookPitch = 0, time = 0;
  let speech = null, speechLeft = 0, factIndex = 0, alienYaw = 0;

  function build(siteId) {
    const room = ROOMS[siteId];
    const holder = new THREE.Group();
    const made = room.kind === 'church' ? buildChurch(holder, room)
      : room.kind === 'gallery' ? buildGallery(holder, room) : buildHall(holder, room);
    const z = room.length / 2 - 6.5;
    const model = createPerson({ ...randomLook(random), bag: false, headwear: 'none', top: 'jacket' });
    model.group.position.set(-1.7, 0, z);
    const yaw = faceYaw(-1.7, z, 0, room.length / 2 - 3.6);
    model.group.rotation.y = yaw;
    holder.add(model.group);
    holder.traverse(object => { if (object.isMesh) object.castShadow = false; });
    group.add(holder);
    const guide = { id: `guide-${siteId}`, model, headHeight: model.headHeight,
      x: group.position.x - 1.7, y: ROOM_Y, z: group.position.z + z, localX: -1.7, localZ: z };
    return { room, holder, guide, ...made };
  }

  function say(text) {
    speech = text;
    speechLeft = lineSeconds(text) + 1.5;
  }

  return {
    focus,
    get inside() { return current !== null; },
    // The site that can be entered from where the alien stands, or null.
    near(siteId, x, z) {
      if (siteId === null || !ROOMS[siteId] || !data[siteId]) return null;
      const site = byId.get(siteId);
      return site && Math.hypot(site.x - x, site.z - z) <= REACH[siteId] ? site : null;
    },
    enter(siteId, alien) {
      if (current !== null || !ROOMS[siteId]) return;
      if (!built.has(siteId)) built.set(siteId, build(siteId));
      for (const [key, value] of built) value.holder.visible = key === siteId;
      current = built.get(siteId);
      id = siteId;
      const { room } = current;
      dimDaylight(true, room.ambient);
      current.lights.forEach((at, index) => {
        lights[index].position.set(at[0], at[1], at[2]);
        lights[index].intensity = room.light;
        lights[index].color.setHex(current.warm === index ? 0xff8a3a : 0xffe2b8);
      });
      lookYaw = lookPitch = 0;
      alienYaw = 0;
      factIndex = 0;
      heading.textContent = data[siteId].title;
      log.textContent = `Alien log: ${data[siteId].log}`;
      panel.hidden = false;
      say(data[siteId].welcome);
      this.update(0, null, alien);
    },
    leave() {
      if (current === null) return;
      dimDaylight(false);
      for (const light of lights) light.intensity = 0;
      current.holder.visible = false;
      current = id = null;
      speech = null;
      panel.hidden = true;
      bubble.reset();
    },
    // F: the next thing the guide knows.
    ask() {
      if (current === null) return;
      const facts = data[id].facts;
      say(facts[factIndex % facts.length]);
      factIndex++;
    },
    update(dt, input, alien) {
      if (current === null) {
        bubble.update(dt, null, null, camera, false);
        return;
      }
      time += dt;
      const { room, guide } = current;
      if (input) {
        input.takeWheel();
        input.takeLook(look);
        lookYaw = Math.max(-1.5, Math.min(1.5, lookYaw - look.x * LOOK_SPEED));
        lookPitch = Math.max(-0.5, Math.min(1.0, lookPitch - look.y * LOOK_SPEED));
      }
      const ox = group.position.x, oz = group.position.z;
      camera.position.set(ox + 1.3, ROOM_Y + 1.7, oz + room.length / 2 - 1.3);
      camera.rotation.set(0.04 + lookPitch, 0.1 + lookYaw, 0, 'YXZ');
      camera.updateMatrixWorld();
      const alienZ = room.length / 2 - 4.8;
      const wanted = speech !== null ? faceYaw(0, alienZ, guide.localX, guide.localZ) : 0;
      alienYaw = wrapAngle(alienYaw + Math.max(-3 * dt, Math.min(3 * dt, wrapAngle(wanted - alienYaw))));
      alien.group.position.set(ox, ROOM_Y, oz + alienZ);
      alien.group.rotation.y = alienYaw;
      alien.setHeadVisible(true);
      alien.update(dt, 0);
      guide.model.update(dt, 0, null, 0);
      if (speech !== null && (speechLeft -= dt) <= 0) speech = null;
      bubble.update(dt, speech === null ? null : guide, speech, camera, true);
      current.flames.forEach((flame, index) => {
        flame.scale.y = 0.8 + 0.3 * Math.sin(time * (9 + index * 2.3) + index);
      });
      if (current.warm !== undefined) {
        lights[current.warm].intensity = room.light * 0.5 * (0.8 + 0.15 * Math.sin(time * 11) + 0.1 * Math.sin(time * 17.3));
      }
      focus.set(ox, ROOM_Y + 1.5, oz);
    }
  };
}
