import * as THREE from 'three';
import { PUB, FRONT, DEPTH, createTab, createPubTalk, createChats, lineSeconds } from './pub-logic.js';
import { createPerson, randomLook } from './person.js';
import { createSpeechBubble } from './speech-bubble.js';
import { wrapAngle } from './motion.js';

// The Curragower, outside and in. The outside stands on Clancy's Strand.
// The room inside is built far below the street, where nothing else is in view.

const ROOM_Y = -40;
const ROOM_W = 9, ROOM_D = 7, ROOM_H = 2.9;
const COUNTER_TOP = 1.1;
const CRATE = 0.3;
const ALIEN_AT = { x: -0.6, z: -1.42 };
const GLASS_AT = new THREE.Vector3(-0.32, COUNTER_TOP, -2.12);
const PLATE_AT = new THREE.Vector3(-0.9, COUNTER_TOP, -2.14);
const CAMERA_AT = new THREE.Vector3(1.1, 1.55, 1.9);
const CAMERA_YAW = 0.5, CAMERA_PITCH = -0.1;
const LOOK_SPEED = 0.0025;
const SIP_SECONDS = 1.7;

export function standard(colour, roughness = 0.85, extra = {}) {
  return new THREE.MeshStandardMaterial({ color: colour, roughness, metalness: 0, ...extra });
}

export function glow(colour, strength) {
  return new THREE.MeshStandardMaterial({
    color: colour, emissive: colour, emissiveIntensity: strength, roughness: 0.6
  });
}

export function box(parent, material, width, height, depth, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

export function tube(parent, material, radiusTop, radiusBottom, height, x, y, z, sides = 14) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, sides), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

export function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function faceYaw(fromX, fromZ, toX, toZ) {
  return Math.atan2(-(toX - fromX), -(toZ - fromZ));
}

function signTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  context.fillStyle = '#12201c';
  context.fillRect(0, 0, 1024, 128);
  context.strokeStyle = '#c9a44a';
  context.lineWidth = 4;
  context.strokeRect(10, 10, 1004, 108);
  context.fillStyle = '#e2bd62';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = '600 62px Georgia, "Times New Roman", serif';
  context.fillText('THE CURRAGOWER', 512, 58);
  context.font = '500 20px Georgia, "Times New Roman", serif';
  context.fillText('BAR  \u00b7  FOOD  \u00b7  MUSIC', 512, 102);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function plankTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d');
  const random = seeded(7);
  for (let i = 0; i < 8; i++) {
    const shade = 62 + Math.floor(random() * 26);
    context.fillStyle = `rgb(${shade + 28}, ${shade}, ${Math.floor(shade * 0.62)})`;
    context.fillRect(i * 32, 0, 31, 256);
    context.fillStyle = 'rgb(30, 20, 12)';
    context.fillRect(i * 32 + 31, 0, 1, 256);
    context.fillRect(i * 32, Math.floor(random() * 256), 31, 1);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);
  return texture;
}

// A window that glows from within, with dark glazing bars in front of it.
function litWindow(parent, frame, pane, width, height, x, y, z, columns, rows) {
  box(parent, frame, width + 0.16, height + 0.16, 0.1, x, y, z);
  box(parent, pane, width, height, 0.04, x, y, z + 0.05);
  for (let i = 1; i < columns; i++) {
    box(parent, frame, 0.04, height, 0.03, x - width / 2 + width * i / columns, y, z + 0.08);
  }
  for (let i = 1; i < rows; i++) {
    box(parent, frame, width, 0.04, 0.03, x, y - height / 2 + height * i / rows, z + 0.08);
  }
}

function buildOutside() {
  const group = new THREE.Group();
  group.name = 'curragower';
  const render = standard(0xe9e4d6, 0.92);
  const dark = standard(0x16231f, 0.6);
  const slate = standard(0x3a4047, 0.8);
  const timber = standard(0x4b3524, 0.8);
  const hedge = standard(0x2f5a36, 0.95);
  const brass = standard(0xc9a44a, 0.35, { metalness: 0.8 });
  const warm = glow(0xffc27a, 1.5);
  const dim = glow(0xc79a62, 0.5);
  const half = FRONT / 2;
  const eave = 6.0, ridge = 8.4;

  const body = box(group, render, FRONT, eave, DEPTH, 0, eave / 2, -DEPTH / 2);
  body.castShadow = body.receiveShadow = true;
  // A dark plinth along the foot of the walls.
  box(group, dark, FRONT, 0.5, 0.06, 0, 0.25, 0.03);
  for (const side of [-1, 1]) box(group, dark, 0.06, 0.5, DEPTH, side * (half + 0.03), 0.25, -DEPTH / 2);

  // The roof runs back from the river, so the front is a gable.
  const roof = new THREE.BufferGeometry();
  const over = 0.2;
  const a = [-half - over, eave, over], b = [half + over, eave, over];
  const c = [-half - over, eave, -DEPTH - over], d = [half + over, eave, -DEPTH - over];
  const e = [0, ridge, over], f = [0, ridge, -DEPTH - over];
  roof.setAttribute('position', new THREE.Float32BufferAttribute([
    ...a, ...e, ...f, ...a, ...f, ...c,
    ...b, ...d, ...f, ...b, ...f, ...e
  ], 3));
  roof.computeVertexNormals();
  const roofMesh = new THREE.Mesh(roof, slate);
  roofMesh.castShadow = true;
  group.add(roofMesh);
  const gable = new THREE.BufferGeometry();
  gable.setAttribute('position', new THREE.Float32BufferAttribute([
    -half, eave, 0, half, eave, 0, 0, ridge - 0.08, 0,
    half, eave, -DEPTH, -half, eave, -DEPTH, 0, ridge - 0.08, -DEPTH
  ], 3));
  gable.computeVertexNormals();
  group.add(new THREE.Mesh(gable, render));
  for (const z of [-3, -DEPTH + 3]) {
    box(group, render, 0.7, 1.5, 0.9, 0, ridge + 0.3, z).castShadow = true;
    tube(group, standard(0x9a5a3c), 0.11, 0.13, 0.35, 0, ridge + 1.2, z, 8);
  }

  // The pub front: a dark fascia with the name in gold, a red door and two windows.
  box(group, dark, FRONT, 0.78, 0.16, 0, 3.02, 0.08);
  box(group, dark, FRONT + 0.1, 0.1, 0.3, 0, 3.44, 0.12);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 0.6),
    new THREE.MeshStandardMaterial({ map: signTexture(), roughness: 0.55 }));
  sign.position.set(0, 3.02, 0.17);
  group.add(sign);
  for (const x of [-half + 0.14, -0.95, 0.95, half - 0.14]) box(group, dark, 0.22, 2.65, 0.1, x, 1.33, 0.05);

  const door = standard(0x7c1f1c, 0.5);
  box(group, dark, 1.4, 2.5, 0.1, 0, 1.25, 0.04);
  box(group, door, 1.1, 2.0, 0.08, 0, 1.0, 0.08);
  for (const y of [0.55, 1.4]) box(group, standard(0x651816, 0.5), 0.7, 0.6, 0.03, 0, y, 0.13);
  box(group, warm, 1.1, 0.36, 0.05, 0, 2.24, 0.08);
  tube(group, brass, 0.035, 0.035, 0.04, 0.4, 1.02, 0.14, 10).rotation.x = Math.PI / 2;
  box(group, standard(0x8a8a84, 0.9), 1.5, 0.12, 0.5, 0, 0.06, 0.3);

  for (const side of [-1, 1]) {
    litWindow(group, dark, warm, 1.75, 1.5, side * 2.2, 1.75, 0.02, 2, 2);
    // A lantern beside the door.
    box(group, dark, 0.05, 0.05, 0.3, side * 0.95, 2.45, 0.2);
    box(group, warm, 0.16, 0.24, 0.16, side * 0.95, 2.3, 0.34);
    box(group, dark, 0.2, 0.04, 0.2, side * 0.95, 2.44, 0.34);
  }
  for (const x of [-1.9, 1.9]) litWindow(group, standard(0xf4f1e8, 0.8), dim, 1.05, 1.5, x, 4.75, 0.0, 2, 2);

  // Windows down both long sides: lit below, dimmer above.
  for (const side of [-1, 1]) {
    for (let z = -2.6; z > -DEPTH + 1; z -= 3.7) {
      for (const [y, pane, height] of [[1.75, warm, 1.4], [4.6, dim, 1.3]]) {
        const frame = box(group, dark, 0.1, height + 0.16, 1.26, side * half, y, z);
        frame.position.x += side * 0.01;
        box(group, pane, 0.04, height, 1.1, side * (half + 0.05), y, z);
        box(group, dark, 0.03, height, 0.04, side * (half + 0.08), y, z);
        box(group, dark, 0.03, 0.04, 1.1, side * (half + 0.08), y, z);
      }
    }
  }

  // The hanging sign.
  box(group, dark, 0.05, 0.05, 0.95, half - 0.5, 4.2, 0.5);
  const board = box(group, dark, 0.06, 0.7, 0.7, half - 0.5, 3.8, 0.62);
  board.castShadow = true;
  for (const x of [-0.04, 0.04]) tube(group, brass, 0.2, 0.2, 0.01, half - 0.5 + x, 3.8, 0.62, 20).rotation.z = Math.PI / 2;

  const lamp = new THREE.PointLight(0xffb060, 9, 9, 2);
  lamp.position.set(0, 2.3, 1.3);
  group.add(lamp);

  // The terrace, on the side away from the lane: planters round two barrels, under a parasol.
  const planters = [[2.35, 0.4, -2.47, 2.9], [0.4, 2.75, -3.45, 1.72], [0.4, 1.7, -1.5, 2.25]];
  for (const [width, depth, x, z] of planters) {
    box(group, timber, width, 0.5, depth, x, 0.25, z).castShadow = true;
    box(group, hedge, width - 0.08, 0.34, depth - 0.08, x, 0.66, z);
  }
  for (const [x, z] of [[-2.1, 1.1], [-2.8, 2.0]]) {
    const barrel = tube(group, timber, 0.3, 0.3, 0.95, x, 0.475, z, 14);
    barrel.castShadow = true;
    tube(group, timber, 0.36, 0.36, 0.05, x, 0.975, z, 14);
    for (const y of [0.22, 0.72]) tube(group, dark, 0.31, 0.31, 0.05, x, y, z, 14);
    tube(group, dark, 0.15, 0.12, 0.55, x + 0.55, 0.275, z + 0.25, 10);
    // Somebody left a glass out in the rain.
    tube(group, standard(0x1a1210, 0.3), 0.04, 0.035, 0.1, x + 0.1, 1.05, z - 0.05, 10);
  }
  tube(group, dark, 0.03, 0.03, 2.7, -2.45, 1.35, 1.55, 8);
  const parasol = new THREE.Mesh(new THREE.ConeGeometry(1.35, 0.5, 8), standard(0x1f4a3a, 0.9));
  parasol.position.set(-2.45, 2.75, 1.55);
  parasol.castShadow = true;
  group.add(parasol);
  // A bench under the other window, tight to the wall.
  box(group, timber, 1.6, 0.08, 0.36, 2.3, 0.45, 0.28);
  for (const x of [1.6, 3.0]) box(group, dark, 0.08, 0.45, 0.34, x, 0.225, 0.28);
  return group;
}

function buildRoom() {
  const group = new THREE.Group();
  group.name = 'curragower-room';
  const halfW = ROOM_W / 2, halfD = ROOM_D / 2;
  const cream = standard(0xd8caa8, 0.95);
  const green = standard(0x1f3a30, 0.7);
  const mahogany = standard(0x5a2a1a, 0.45);
  const darkWood = standard(0x2e1a11, 0.5);
  const brass = standard(0xc9a44a, 0.3, { metalness: 0.85 });
  const stone = standard(0x77736a, 0.95);
  const black = standard(0x0d0d0d, 0.7);

  box(group, new THREE.MeshStandardMaterial({ map: plankTexture(), roughness: 0.7 }),
    ROOM_W + 0.4, 0.2, ROOM_D + 0.4, 0, -0.1, 0);
  box(group, standard(0x9c8a68, 0.95), ROOM_W + 0.4, 0.2, ROOM_D + 0.4, 0, ROOM_H + 0.1, 0);
  for (const z of [-2.1, -0.7, 0.7, 2.1]) box(group, darkWood, ROOM_W, 0.16, 0.2, 0, ROOM_H - 0.08, z);

  // Walls: cream above, green panelling below, a rail between.
  const walls = [
    [ROOM_W + 0.4, 0.2, 0, -halfD - 0.1], [ROOM_W + 0.4, 0.2, 0, halfD + 0.1],
    [0.2, ROOM_D, -halfW - 0.1, 0], [0.2, ROOM_D, halfW + 0.1, 0]
  ];
  for (const [width, depth, x, z] of walls) {
    box(group, cream, width, ROOM_H, depth, x, ROOM_H / 2, z);
    const inX = x === 0 ? 0 : Math.sign(x) * 0.04, inZ = z === 0 ? 0 : Math.sign(z) * 0.04;
    box(group, green, width, 1.05, depth, x - inX, 0.525, z - inZ);
    box(group, darkWood, width, 0.07, depth, x - inX * 1.6, 1.08, z - inZ * 1.6);
  }

  // The front wall, behind the camera: the door back to the street and two windows.
  const daylight = glow(0x9fb0b8, 0.9);
  box(group, darkWood, 1.3, 2.3, 0.08, 0, 1.15, halfD - 0.03);
  box(group, standard(0x7c1f1c, 0.5), 1.05, 2.05, 0.06, 0, 1.05, halfD - 0.06);
  for (const x of [-2.8, 2.8]) {
    box(group, darkWood, 2.5, 1.5, 0.06, x, 1.85, halfD - 0.03);
    box(group, daylight, 2.3, 1.3, 0.04, x, 1.85, halfD - 0.06);
    box(group, darkWood, 0.05, 1.3, 0.04, x, 1.85, halfD - 0.09);
  }

  // The bar: counter, foot rail, taps, and the shelves behind.
  const counter = box(group, mahogany, 5.6, COUNTER_TOP - 0.06, 0.6, -1.5, (COUNTER_TOP - 0.06) / 2, -2.2);
  counter.receiveShadow = true;
  box(group, darkWood, 5.8, 0.06, 0.78, -1.5, COUNTER_TOP - 0.03, -2.2);
  box(group, mahogany, 0.6, COUNTER_TOP - 0.06, 1.0, 1.0, (COUNTER_TOP - 0.06) / 2, -3.0);
  box(group, darkWood, 0.78, 0.06, 1.1, 1.0, COUNTER_TOP - 0.03, -3.0);
  for (let x = -4.0; x <= 1.01; x += 0.5) box(group, darkWood, 0.04, COUNTER_TOP - 0.2, 0.02, x, 0.5, -1.89);
  const rail = tube(group, brass, 0.025, 0.025, 5.4, -1.5, 0.2, -1.8, 10);
  rail.rotation.z = Math.PI / 2;
  for (const x of [-2.25, -1.95, -1.65]) {
    tube(group, black, 0.03, 0.04, 0.34, x, COUNTER_TOP + 0.17, -2.32, 10);
    box(group, brass, 0.05, 0.05, 0.14, x, COUNTER_TOP + 0.3, -2.25);
    box(group, black, 0.035, 0.16, 0.035, x, COUNTER_TOP + 0.42, -2.3);
  }
  box(group, darkWood, 5.2, 2.0, 0.12, -1.7, 1.6, -halfD + 0.06);
  box(group, new THREE.MeshStandardMaterial({ color: 0x9aa39f, roughness: 0.12, metalness: 1 }),
    2.2, 0.9, 0.02, -1.7, 1.85, -halfD + 0.13);
  for (const y of [1.2, 1.75, 2.3]) box(group, mahogany, 5.2, 0.05, 0.26, -1.7, y, -halfD + 0.2);
  const random = seeded(31);
  const colours = [0x2f6b3a, 0x7a3d16, 0xc9a23f, 0x263a66, 0x8d1f1f, 0xd9d2bd, 0x3a2412];
  const bottles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.04, 0.26, 8),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 }), 60);
  const matrix = new THREE.Matrix4(), colour = new THREE.Color();
  let count = 0;
  for (const y of [1.2, 1.75, 2.3]) {
    for (let x = -4.15; x <= 0.76 && count < 60; x += 0.16 + random() * 0.2) {
      // The mirror keeps its middle shelf clear.
      if (y === 1.75 && x > -2.85 && x < -0.55) continue;
      const tall = 0.8 + random() * 0.45;
      matrix.makeScale(1, tall, 1).setPosition(x, y + 0.025 + 0.13 * tall, -halfD + 0.2);
      bottles.setMatrixAt(count, matrix);
      bottles.setColorAt(count, colour.setHex(colours[Math.floor(random() * colours.length)]));
      count++;
    }
  }
  bottles.count = count;
  group.add(bottles);

  // The fire on the left wall.
  box(group, stone, 0.5, 1.5, 1.9, -halfW + 0.25, 0.75, 0.5);
  box(group, darkWood, 0.62, 0.1, 2.1, -halfW + 0.31, 1.55, 0.5);
  box(group, black, 0.3, 0.85, 1.0, -halfW + 0.38, 0.45, 0.5);
  box(group, stone, 0.9, 0.06, 2.1, -halfW + 0.45, 0.03, 0.5);
  const flames = [];
  const fire = new THREE.MeshBasicMaterial({ color: 0xff8a2a });
  for (const [z, size] of [[0.25, 0.9], [0.5, 1.2], [0.75, 0.8]]) {
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 6), fire);
    flame.position.set(-halfW + 0.56, 0.3, z);
    flame.userData.size = size;
    group.add(flame);
    flames.push(flame);
  }
  for (const z of [0.3, 0.7]) {
    const sod = box(group, standard(0x24170f, 1), 0.16, 0.12, 0.32, -halfW + 0.56, 0.1, z);
    sod.rotation.y = z;
  }
  const fireLight = new THREE.PointLight(0xff7a2a, 7, 7, 2);
  fireLight.position.set(-halfW + 0.95, 0.55, 0.5);
  group.add(fireLight);

  // Pictures and a clock that is, as always, ten minutes fast.
  const frames = [
    [-halfW + 0.03, 1.95, -1.6, 0.6, 0.45, 0x47734f, true], [-halfW + 0.03, 1.9, 2.3, 0.5, 0.7, 0x8c6a3a, true],
    [halfW - 0.03, 1.95, 0.4, 0.9, 0.6, 0x35506b, true], [halfW - 0.03, 1.9, 1.9, 0.5, 0.65, 0x9a4c46, true],
    [2.6, 2.0, -halfD + 0.03, 0.8, 0.55, 0x6b5a35, false], [3.7, 1.95, -halfD + 0.03, 0.5, 0.6, 0x47734f, false]
  ];
  for (const [x, y, z, width, height, tone, onSide] of frames) {
    box(group, darkWood, onSide ? 0.04 : width + 0.1, height + 0.1, onSide ? width + 0.1 : 0.04, x, y, z);
    const inner = onSide ? -Math.sign(x) * 0.02 : 0;
    box(group, standard(tone, 0.9), onSide ? 0.03 : width, height, onSide ? width : 0.03,
      x + inner, y, z + (onSide ? 0 : 0.02));
  }
  const clock = tube(group, standard(0xf1ead8, 0.6), 0.2, 0.2, 0.04, 1.9, 2.3, -halfD + 0.04, 20);
  clock.rotation.x = Math.PI / 2;

  // The musicians' corner: a bench, a small table, three pints going flat.
  box(group, green, 0.45, 0.45, 2.6, halfW - 0.25, 0.225, -2.1);
  box(group, green, 1.8, 0.45, 0.45, halfW - 0.9, 0.225, -halfD + 0.25);
  tube(group, darkWood, 0.36, 0.36, 0.05, 2.75, 0.72, -1.55, 16);
  tube(group, black, 0.04, 0.16, 0.7, 2.75, 0.35, -1.55, 10);

  // A barrel to stand at, nearer the fire.
  tube(group, mahogany, 0.34, 0.34, 0.98, -2.9, 0.49, 1.0, 14);
  tube(group, darkWood, 0.42, 0.42, 0.05, -2.9, 1.0, 1.0, 14);
  for (const y of [0.24, 0.74]) tube(group, black, 0.35, 0.35, 0.05, -2.9, y, 1.0, 14);

  // Lamps hang over the bar and the tables.
  const shade = standard(0x1f3a30, 0.6);
  const bulb = glow(0xffd9a0, 2.2);
  for (const [x, z, power] of [[-2.6, -1.3, 14], [0.2, -1.2, 14], [2.9, -1.5, 12], [-2.2, 1.4, 10]]) {
    tube(group, black, 0.008, 0.008, 0.45, x, ROOM_H - 0.3, z, 6);
    tube(group, shade, 0.05, 0.2, 0.16, x, ROOM_H - 0.58, z, 14);
    tube(group, bulb, 0.05, 0.05, 0.06, x, ROOM_H - 0.66, z, 10);
    if (power > 10) {
      const light = new THREE.PointLight(0xffc98a, power, 9, 2);
      light.position.set(x, ROOM_H - 0.75, z);
      group.add(light);
    }
  }

  // A crate, for customers who cannot see over the counter.
  box(group, standard(0x8a6a3e, 0.9), 0.5, CRATE, 0.42, ALIEN_AT.x, CRATE / 2, ALIEN_AT.z);

  return { group, flames, fireLight };
}

function makeGlass(level) {
  const group = new THREE.Group();
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.036, 0.165, 14, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xdfeee8, roughness: 0.08, transparent: true, opacity: 0.3,
      depthWrite: false, side: THREE.DoubleSide }));
  glass.position.y = 0.0825;
  const stout = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.034, 0.15, 14), standard(0x120b08, 0.25));
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.018, 14), standard(0xf0e3c4, 0.9));
  group.add(stout, head, glass);
  function set(amount) {
    const fill = Math.max(0, Math.min(1, amount));
    stout.visible = head.visible = fill > 0;
    stout.scale.y = Math.max(0.001, fill * 0.88);
    stout.position.y = 0.006 + 0.075 * fill * 0.88;
    head.position.y = 0.006 + 0.15 * fill * 0.88 + 0.009;
  }
  set(level);
  return { group, set };
}

// What is on the plate, as lumps that vanish bite by bite.
function makePlate() {
  const group = new THREE.Group();
  const china = standard(0xf2efe6, 0.4);
  const plate = tube(group, china, 0.15, 0.1, 0.02, 0, 0.01, 0, 20);
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.07, 0.07, 18, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.4, side: THREE.DoubleSide }));
  bowl.position.y = 0.055;
  group.add(bowl);
  const soup = tube(group, standard(0xeadcb4, 0.5), 0.1, 0.1, 0.01, 0, 0.08, 0, 18);
  const pieces = { chowder: [], chips: [], bacon: [] };
  const bread = standard(0x7a5230, 0.9), batter = standard(0xd9a441, 0.8), chip = standard(0xe7c860, 0.85);
  const ham = standard(0xd98a86, 0.7), cabbage = standard(0x7fa65a, 0.9), spud = standard(0xe9dfb8, 0.9);
  for (const [x, z, turn] of [[0.2, 0.02, 0.3], [0.21, -0.07, -0.2], [0.19, 0.1, 0.5]]) {
    const slice = box(group, bread, 0.1, 0.018, 0.07, x, 0.012 + pieces.chowder.length * 0.018, z);
    slice.rotation.y = turn;
    pieces.chowder.push(slice);
  }
  pieces.chips.push(box(group, batter, 0.17, 0.035, 0.07, -0.02, 0.04, -0.04));
  for (const [x, z, turn] of [[0.02, 0.06, 0.2], [-0.05, 0.07, -0.5], [0.07, 0.03, 1.1], [-0.01, 0.09, 0.8]]) {
    const one = box(group, chip, 0.08, 0.015, 0.015, x, 0.03, z);
    one.rotation.y = turn;
    pieces.chips.push(one);
  }
  for (const [x, z] of [[-0.05, -0.03], [0.0, -0.05]]) pieces.bacon.push(box(group, ham, 0.09, 0.02, 0.06, x, 0.032, z));
  pieces.bacon.push(tube(group, cabbage, 0.045, 0.05, 0.03, 0.05, 0.035, 0.04, 9));
  for (const [x, z] of [[-0.05, 0.06], [0.0, 0.08]]) pieces.bacon.push(tube(group, spud, 0.028, 0.03, 0.035, x, 0.037, z, 9));
  const kinds = { 'seafood chowder with brown bread': 'chowder', 'fish and chips': 'chips', 'bacon and cabbage': 'bacon' };

  function set(dish, bites) {
    const kind = dish === null ? null : kinds[dish.name];
    group.visible = dish !== null;
    bowl.visible = soup.visible = kind === 'chowder';
    plate.scale.setScalar(kind === 'chowder' ? 0.9 : 1);
    const share = dish === null ? 0 : bites / dish.bites;
    soup.visible = kind === 'chowder' && share > 0;
    soup.position.y = 0.03 + 0.05 * share;
    soup.scale.setScalar(0.72 + 0.28 * share);
    for (const [name, list] of Object.entries(pieces)) {
      const shown = name === kind ? Math.ceil(list.length * share) : 0;
      list.forEach((piece, index) => { piece.visible = index < shown; });
    }
  }
  set(null, 0);
  return { group, set };
}

function addInstrument(person, kind) {
  const wood = standard(0x7a4a22, 0.5), dark = standard(0x1a120c, 0.6);
  const holder = new THREE.Group();
  person.model.group.add(holder);
  let moving = null;
  if (kind === 'fiddle') {
    const body = box(holder, wood, 0.11, 0.035, 0.24, -0.06, 1.0, -0.2);
    body.rotation.set(0.15, 0.5, 0.25);
    const neck = box(holder, dark, 0.025, 0.02, 0.2, -0.15, 1.02, -0.38);
    neck.rotation.copy(body.rotation);
    moving = box(holder, standard(0xd8caa8, 0.6), 0.012, 0.012, 0.5, 0.02, 1.05, -0.3);
    moving.rotation.set(0.1, -0.9, 0);
  } else if (kind === 'whistle') {
    moving = tube(holder, standard(0xc9c9c2, 0.3, { metalness: 0.8 }), 0.009, 0.009, 0.3, 0, 0.98, -0.2, 8);
    moving.rotation.x = -0.9;
  } else {
    const drum = tube(holder, standard(0xe6d8b8, 0.8), 0.2, 0.2, 0.07, -0.1, 0.78, -0.2, 18);
    drum.rotation.z = Math.PI / 2;
    drum.rotation.y = 0.3;
    tube(holder, wood, 0.205, 0.205, 0.06, -0.1, 0.78, -0.2, 18).rotation.copy(drum.rotation);
    moving = box(holder, dark, 0.015, 0.2, 0.015, 0.03, 0.8, -0.22);
  }
  person.instrument = kind;
  person.moving = moving;
}

// Indoors the sun and the sky are turned down and the rain is hidden;
// `ambient` is how much sky light the room keeps.
export function createDaylight(scene) {
  let saved = null;
  return function dimDaylight(on, ambient = 0.22) {
    const sun = scene.getObjectByName('sun'), sky = scene.getObjectByName('sky-fill');
    if (on) {
      if (saved === null) {
        saved = {
          sun: sun ? sun.intensity : 0, sky: sky ? sky.intensity : 0,
          environment: scene.environmentIntensity
        };
      }
      if (sun) sun.intensity = 0;
      if (sky) sky.intensity = ambient;
      scene.environmentIntensity = 0.12;
    } else if (saved !== null) {
      if (sun) sun.intensity = saved.sun;
      if (sky) sky.intensity = saved.sky;
      scene.environmentIntensity = saved.environment;
      saved = null;
    }
    for (const name of ['rain', 'rain-splashes']) {
      const object = scene.getObjectByName(name);
      if (object && on) object.visible = false;
    }
  };
}

export function createPub({ scene, camera, groundAt, data, music }) {
  const outside = buildOutside();
  outside.position.set(PUB.x, groundAt(PUB.x, PUB.z), PUB.z);
  outside.rotation.y = PUB.angle;
  scene.add(outside);

  const room = buildRoom();
  room.group.position.set(PUB.x, ROOM_Y, PUB.z);
  scene.add(room.group);

  const random = seeded(2026);
  const people = [];
  function addPerson(id, x, z, yaw, tweak = {}) {
    const look = { ...randomLook(random), bag: false, ...tweak };
    const model = createPerson(look);
    model.group.position.set(x, 0, z);
    model.group.rotation.y = yaw;
    room.group.add(model.group);
    const person = {
      id, model, yaw, homeYaw: yaw, headHeight: model.headHeight,
      x: PUB.x + x, y: ROOM_Y, z: PUB.z + z, localX: x, localZ: z,
      gesture: null, gestureTime: 0, instrument: null, moving: null
    };
    people.push(person);
    return person;
  }
  const indoors = { headwear: 'none', top: 'jumper' };
  const barman = addPerson('barman', -1.9, -2.95, Math.PI,
    { headwear: 'none', top: 'jumper', topColour: 0x1f3a30, hairStyle: 'short', bottom: 'trousers' });
  const patrons = [
    addPerson('pub-1', -2.6, -1.45, faceYaw(-2.6, -1.45, -1.6, -2.4), indoors),
    addPerson('pub-2', -3.55, -1.4, faceYaw(-3.55, -1.4, -2.2, -2.2), { headwear: 'flat cap' }),
    addPerson('pub-3', 0.55, -1.45, faceYaw(0.55, -1.45, -0.3, -2.3)),
    addPerson('pub-4', -3.5, 0.75, faceYaw(-3.5, 0.75, -2.9, 1.0), indoors),
    addPerson('pub-5', -2.35, 1.3, faceYaw(-2.35, 1.3, -2.9, 1.0), { top: 'jersey' })
  ];
  const players = [
    addPerson('fiddler', 2.75, -2.75, faceYaw(2.75, -2.75, 0.4, 1.2), indoors),
    addPerson('whistler', 3.7, -1.9, faceYaw(3.7, -1.9, 0.4, 1.2), { headwear: 'flat cap' }),
    addPerson('drummer', 3.65, -0.75, faceYaw(3.65, -0.75, 0.4, 0.6), indoors)
  ];
  addInstrument(players[0], 'fiddle');
  addInstrument(players[1], 'whistle');
  addInstrument(players[2], 'bodhran');
  room.group.traverse(object => { if (object.isMesh) object.castShadow = false; });

  // Everybody has a glass somewhere.
  for (const [x, y, z, level] of [
    [-2.35, COUNTER_TOP, -2.1, 0.7], [-3.3, COUNTER_TOP, -2.1, 0.35], [0.35, COUNTER_TOP, -2.1, 0.9],
    [-3.05, 1.025, 0.95, 0.5], [-2.75, 1.025, 1.12, 0.8],
    [2.6, 0.745, -1.6, 0.6], [2.9, 0.745, -1.45, 0.3], [2.75, 0.745, -1.75, 0.95]
  ]) {
    const glass = makeGlass(level);
    glass.group.position.set(x, y, z);
    room.group.add(glass.group);
  }
  const pintGlass = makeGlass(0);
  pintGlass.group.position.copy(GLASS_AT);
  pintGlass.group.visible = false;
  room.group.add(pintGlass.group);
  const plate = makePlate();
  plate.group.position.copy(PLATE_AT);
  room.group.add(plate.group);

  const tab = createTab();
  const list = value => Array.isArray(value) ? value : [];
  const talk = createPubTalk(list(data && data.banter));
  const cheers = createPubTalk(list(data && data.cheers));
  const chats = createChats(list(data && data.chats));
  const singer = patrons[1];
  const bubble = createSpeechBubble();

  const panel = document.createElement('section');
  panel.id = 'pub-panel';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'In the pub');
  const heading = document.createElement('h2');
  heading.textContent = 'The Curragower';
  const tune = document.createElement('p');
  tune.className = 'pub-tune';
  const status = document.createElement('p');
  status.className = 'pub-status';
  const log = document.createElement('p');
  log.className = 'pub-log';
  log.setAttribute('role', 'status');
  const keys = document.createElement('p');
  keys.className = 'pub-keys';
  keys.innerHTML = '<strong>P</strong> pint · <strong>O</strong> order food · <strong>F</strong> chat · ' +
    '<strong>G</strong> ask for a song · mouse to look round · <strong>Enter</strong> back to the street';
  const answers = document.createElement('ol');
  answers.className = 'pub-answers';
  answers.hidden = true;
  panel.append(heading, tune, status, log, answers, keys);
  document.body.appendChild(panel);

  const focus = new THREE.Vector3(PUB.x, ROOM_Y + 1.2, PUB.z);
  const look = { x: 0, y: 0 };
  const mouth = new THREE.Vector3(), glassFrom = new THREE.Vector3();
  let inside = false;
  let lookYaw = 0, lookPitch = 0;
  let speaker = null, speech = null, speechLeft = 0, quiet = 4, lastPatron = null;
  let sip = 0, alienYaw = 1.2, time = 0, lastTune = null, lastStatus = null;
  let partner = null, pendingReply = null, replyIn = 0, cheerDue = false, wasSinging = false, lastLyric = null;

  function setLog(text, who) {
    const label = who === 'alien' ? 'Alien log' : who === 'you' ? 'You' : 'Barman';
    log.textContent = text === null ? '' : `${label}: ${text}`;
  }

  function showAnswers() {
    const options = chats.options;
    answers.hidden = options.length === 0;
    answers.replaceChildren(...options.map(text => {
      const item = document.createElement('li');
      item.textContent = text;
      return item;
    }));
  }

  function endChat() {
    chats.drop();
    partner = pendingReply = null;
    showAnswers();
  }

  function busy() {
    return chats.stage !== 'idle' || (music && music.singing);
  }

  function say(person, text) {
    // The barman does not talk over a chat or a song; his words go in the log.
    if (person === barman && busy()) {
      setLog(text, 'barman');
      return;
    }
    if (speaker !== null) { speaker.gesture = null; speaker.gestureTime = 0; }
    speaker = person;
    speech = text;
    speechLeft = lineSeconds(text);
    if (person !== barman && !person.instrument) {
      person.gesture = random() < 0.5 ? 'wave' : 'scratch';
      person.gestureTime = 1.4;
    }
  }

  const dimDaylight = createDaylight(scene);

  function enter(alien) {
    if (inside) return;
    inside = true;
    dimDaylight(true);
    lookYaw = lookPitch = 0;
    alienYaw = 1.2;
    alien.group.position.set(PUB.x + ALIEN_AT.x, ROOM_Y + CRATE, PUB.z + ALIEN_AT.z);
    alien.group.rotation.y = alienYaw;
    panel.hidden = false;
    quiet = 2.5;
    setLog('A warm room, a fire, and nobody has run away. Promising.', 'alien');
    say(barman, tab.pints === 0
      ? 'Well! Mind the step. What\u2019ll it be? P for a pint, O if you\u2019re hungry.'
      : 'Back again? The crate is still warm.');
    lastStatus = null;
  }

  function leave() {
    if (!inside) return;
    inside = false;
    dimDaylight(false);
    panel.hidden = true;
    speaker = speech = null;
    endChat();
    cheerDue = false;
    bubble.reset();
  }

  function pint() {
    if (!inside || sip > 0) return;
    const result = tab.pint();
    if (result.kind === 'poured') {
      pintGlass.group.visible = true;
      pintGlass.set(1);
      setLog('One pint acquired. Commencing analysis.', 'alien');
      say(barman, result.text);
      // The whole bar lifts a hand to a fresh pint.
      for (const person of patrons) { person.gesture = 'wave'; person.gestureTime = 1.6; }
      cheerDue = !busy();
    } else {
      sip = SIP_SECONDS;
      setLog(result.text, 'alien');
    }
  }

  function food() {
    if (!inside) return;
    const result = tab.food();
    plate.set(tab.dish, tab.bites);
    if (result.kind === 'served') {
      setLog(`Ordered: ${tab.dish.name}.`, 'alien');
      say(barman, result.text);
    } else setLog(result.text, 'alien');
  }

  function pickPatron() {
    const choices = patrons.filter(person => person !== lastPatron);
    lastPatron = choices[Math.min(choices.length - 1, Math.floor(random() * choices.length))];
    return lastPatron;
  }

  // A regular says something to the room.
  function banter() {
    const line = talk.next();
    if (line !== null) say(pickPatron(), line);
    quiet = 9 + random() * 6;
  }

  // F: one of the regulars turns round with a question.
  function chat() {
    if (!inside || busy()) return;
    const ask = chats.start();
    if (ask === null) { banter(); return; }
    partner = pickPatron();
    cheerDue = false;
    say(partner, ask);
    showAnswers();
  }

  // 1, 2, 3: the alien answers.
  function answer(index) {
    if (!inside || partner === null) return;
    const result = chats.choose(index);
    if (result === null) return;
    setLog(result.say, 'you');
    pendingReply = result.reply;
    replyIn = 1.1;
    speaker.gesture = null;
    speaker = speech = null;
    showAnswers();
  }

  // G: the man in the cap gives a song and the room joins the chorus.
  function sing() {
    if (!inside || (music && music.singing)) return;
    if (!music || !music.sing()) {
      setLog('The singer says his throat is not right tonight. (No sound in this browser.)', 'alien');
      return;
    }
    endChat();
    cheerDue = false;
    if (speaker !== null) speaker.gesture = null;
    speaker = singer;
    speech = '\u266a Ahem. Whisht now, lads\u2026';
    lastLyric = null;
    setLog('The one in the cap is going to sing. Everyone has gone quiet. This must be important.', 'alien');
  }

  function updateSong() {
    const singing = Boolean(music && music.singing);
    if (singing) {
      const lyric = music.lyric;
      if (lyric !== null && lyric !== lastLyric) {
        lastLyric = lyric;
        speaker = singer;
        speech = `\u266a ${lyric.text}`;
        if (lyric.crowd) setLog('Everybody knows this part. I am clapping. Four times, after \u201cnever\u201d.', 'alien');
      }
      if (music.clapping) for (const person of patrons) { person.gesture = 'wave'; person.gestureTime = 0.3; }
    } else if (wasSinging) {
      speaker = speech = null;
      say(pickPatron(), 'Good man yourself! And fair play to the small fella, he had every clap.');
      setLog('I have sung with humans. Requesting permanent posting to this planet.', 'alien');
      quiet = 10;
    }
    wasSinging = singing;
    return singing;
  }

  function updateGlass(dt, alien) {
    if (sip <= 0) {
      pintGlass.group.position.copy(GLASS_AT);
      pintGlass.group.rotation.set(0, 0, 0);
      return;
    }
    sip = Math.max(0, sip - dt);
    const t = 1 - sip / SIP_SECONDS;
    // Up to the mouth, a good swallow, and down again.
    const lift = t < 0.35 ? t / 0.35 : t > 0.7 ? (1 - t) / 0.3 : 1;
    const ease = lift * lift * (3 - 2 * lift);
    mouth.set(ALIEN_AT.x - Math.sin(alienYaw) * 0.17, CRATE + alien.eyeHeight - 0.13,
      ALIEN_AT.z - Math.cos(alienYaw) * 0.17);
    glassFrom.copy(GLASS_AT);
    pintGlass.group.position.lerpVectors(glassFrom, mouth, ease);
    pintGlass.group.position.y += Math.sin(Math.PI * ease) * 0.12;
    pintGlass.group.rotation.set(-Math.cos(alienYaw) * 0.9 * ease, 0, Math.sin(alienYaw) * 0.9 * ease);
    if (t > 0.5) pintGlass.set(tab.level / 6);
  }

  function update(dt, input, alien) {
    if (!inside) {
      bubble.update(dt, null, null, camera, false);
      return;
    }
    time += dt;
    input.takeWheel();
    input.takeLook(look);
    lookYaw = Math.max(-1.25, Math.min(1.25, lookYaw - look.x * LOOK_SPEED));
    lookPitch = Math.max(-0.45, Math.min(0.4, lookPitch - look.y * LOOK_SPEED));
    camera.position.set(PUB.x + CAMERA_AT.x, ROOM_Y + CAMERA_AT.y, PUB.z + CAMERA_AT.z);
    camera.rotation.set(CAMERA_PITCH + lookPitch, CAMERA_YAW + lookYaw, 0, 'YXZ');
    camera.updateMatrixWorld();

    // Talk: a song first, then a chat in progress, then whatever the regulars feel like saying.
    if (updateSong()) {
      // The singer holds the floor.
    } else if (pendingReply !== null) {
      if ((replyIn -= dt) <= 0) {
        say(partner, pendingReply);
        pendingReply = null;
      }
    } else if (speaker !== null) {
      // A question waits for its answer for as long as it takes.
      if (chats.stage !== 'ask') speechLeft -= dt;
      if (speechLeft <= 0) {
        speaker.gesture = null;
        const was = speaker;
        speaker = speech = null;
        quiet = Math.max(quiet, 3);
        if (chats.stage === 'reply') {
          const ask = chats.next();
          if (ask !== null) say(partner, ask);
          else { partner = null; quiet = 8; }
          showAnswers();
        } else if (was === barman && cheerDue) {
          cheerDue = false;
          const cheer = cheers.next();
          if (cheer !== null) say(pickPatron(), cheer);
        }
      }
    } else if ((quiet -= dt) <= 0) banter();

    // The alien turns to whoever is talking, and to the room for a sup.
    let wanted = 1.2;
    if (sip > 0) wanted = 2.5;
    else if (partner !== null) wanted = faceYaw(ALIEN_AT.x, ALIEN_AT.z, partner.localX, partner.localZ);
    else if (speaker !== null) wanted = faceYaw(ALIEN_AT.x, ALIEN_AT.z, speaker.localX, speaker.localZ);
    alienYaw = wrapAngle(alienYaw + Math.max(-3 * dt, Math.min(3 * dt, wrapAngle(wanted - alienYaw))));
    alien.group.position.set(PUB.x + ALIEN_AT.x, ROOM_Y + CRATE, PUB.z + ALIEN_AT.z);
    alien.group.rotation.y = alienYaw;
    alien.setHeadVisible(true);
    alien.update(dt, 0);
    updateGlass(dt, alien);

    const beat = music ? music.beat : time * 2;
    const live = music ? music.title !== null : false;
    for (const person of people) {
      let headYaw = 0;
      if (person === speaker || person === partner || (person.instrument === null && person !== barman && speaker === null && sip > 0)) {
        headYaw = wrapAngle(faceYaw(person.localX, person.localZ, ALIEN_AT.x, ALIEN_AT.z) - person.yaw);
      }
      if (person.gestureTime > 0 && (person.gestureTime -= dt) <= 0) person.gesture = null;
      person.model.update(dt, 0, person.gesture, headYaw);
      if (person.instrument !== null) {
        // The players dip on the beat; bow, fingers and tipper keep the notes.
        const dip = live ? Math.abs(Math.sin(Math.PI * beat)) : 0;
        person.model.group.position.y = -0.025 * dip;
        person.model.group.rotation.z = live ? 0.03 * Math.sin(Math.PI * beat) : 0;
        const fast = live ? Math.sin(Math.PI * beat * 3) : 0;
        if (person.instrument === 'fiddle') person.moving.position.x = 0.02 + 0.09 * fast;
        else if (person.instrument === 'whistle') person.moving.rotation.z = 0.05 * fast;
        else person.moving.rotation.x = 0.7 * fast;
      } else if (person !== barman && live) {
        person.model.group.position.y = -0.008 * Math.abs(Math.sin(Math.PI * beat));
      }
    }

    // The fire never burns the same way twice.
    const flicker = 0.75 + 0.15 * Math.sin(time * 11) + 0.1 * Math.sin(time * 17.3 + 1);
    room.fireLight.intensity = 7 * flicker;
    room.flames.forEach((flame, index) => {
      const size = flame.userData.size * (0.8 + 0.3 * Math.sin(time * (9 + index * 2.3) + index));
      flame.scale.set(1, size, 1);
      flame.position.y = 0.12 + 0.21 * size;
    });

    bubble.update(dt, speaker, speech, camera, true);
    const title = music ? (music.singing ? `sing:${music.song}` : music.title) : null;
    if (title !== lastTune) {
      lastTune = title;
      tune.textContent = music && music.singing
        ? `\u266a The whole pub is singing \u201c${music.song}\u201d (trad.)`
        : title === null
        ? (music && music.available ? 'The musicians are taking a sup.' : 'The musicians are miming. (No sound in this browser.)')
        : `\u266a The session is playing \u201c${title}\u201d (trad.)`;
    }
    const text = tab.status();
    if (text !== lastStatus) {
      lastStatus = text;
      status.textContent = text;
    }
    focus.set(PUB.x, ROOM_Y + 1.2, PUB.z);
  }

  return {
    outside, room: room.group, focus, tab, people,
    enter, leave, update, pint, food, chat, answer, sing,
    get inside() { return inside; }
  };
}
