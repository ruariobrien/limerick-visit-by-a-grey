import * as THREE from 'three';
import { addColumn, finishClassic, newSinks } from './classic-kit.js';
import {
  addBox, addFrustum, addOrientedBox, addPanel, addPrism,
  octagonRing, squareRing, verticalFace
} from './stone-kit.js';

const LIMESTONE = new THREE.Color().setRGB(0.40, 0.40, 0.37);
const PALE = new THREE.Color().setRGB(0.53, 0.53, 0.49);
const GRANITE = new THREE.Color().setRGB(0.46, 0.45, 0.42);
const RUBBLE = new THREE.Color().setRGB(1.2, 1.27, 1.35);
const BRONZE = new THREE.Color().setRGB(0.17, 0.22, 0.18);
const OLD_STONE = new THREE.Color().setRGB(0.28, 0.28, 0.25);
const WATER = new THREE.Color(0x2c3a40);
const X = [1, 0, 0];
const Z = [0, 0, 1];
const TAU = Math.PI * 2;

const TREATY = { x: -174.9, z: 6.6, angle: 1.3 };
const EXCHANGE = { x: 172.8, z: 164.1, angle: -0.873 };
const OCONNELL = { x: -424.1, z: 1199.1, angle: 0 };

export function oval(x, z, rx, rz) {
  return Array.from({ length: 10 }, (_, i) => {
    const angle = TAU * i / 10;
    return [x + rx * Math.cos(angle), z + rz * Math.sin(angle)];
  });
}

export function place(group, { x, z, angle }) {
  group.position.set(x, 0, z);
  group.rotation.y = angle;
  return group;
}

export function worldSolid({ x, z, angle }, ring) {
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  return {
    p: ring.map(point => [
      x + point[0] * cosine + point[1] * sine,
      z - point[0] * sine + point[1] * cosine
    ])
  };
}

export const MONUMENT_SOLIDS = [
  worldSolid(TREATY, squareRing(0, 0, 4.4)),
  worldSolid(EXCHANGE, [
    [-12.3, -0.9], [12.3, -0.9], [12.3, 0.55], [-12.3, 0.55]
  ]),
  worldSolid(OCONNELL, octagonRing(0, 0, 3.4))
];

function buildTreatyStone() {
  const sinks = newSinks();
  for (const [width, y0, y1] of [[4.4, 0, 0.26], [3.5, 0.26, 0.52], [2.7, 0.52, 0.78]]) {
    addBox(sinks.plain, 0, 0, width, width, y0, y1, LIMESTONE);
  }
  addBox(sinks.plain, 0, 0, 1.9, 1.9, 0.78, 1.3, LIMESTONE);
  addFrustum(sinks.plain, 0, 0, squareRing(0, 0, 1.9), squareRing(0, 0, 1.4),
    1.3, 1.5, LIMESTONE);
  addBox(sinks.plain, 0, 0, 1.4, 1.4, 1.5, 2.5, LIMESTONE);
  addBox(sinks.plain, 0, 0, 1.7, 1.7, 2.5, 2.62, PALE);
  addBox(sinks.plain, 0, 0, 1.9, 1.9, 2.62, 2.74, PALE);

  const shield = [
    [-0.3, 2.35], [-0.3, 1.95], [0, 1.65], [0.3, 1.95], [0.3, 2.35]
  ];
  for (let side = 0; side < 4; side++) {
    addPanel(sinks.plain, verticalFace(0, 0, 0.7, side), shield, 0.03, PALE);
  }

  const bottom = [
    [-0.55, -0.34], [0.1, -0.42], [0.6, -0.22],
    [0.52, 0.36], [-0.08, 0.42], [-0.6, 0.24]
  ];
  const top = [
    [-0.44, -0.2], [0.02, -0.3], [0.42, -0.2],
    [0.4, 0.2], [0, 0.32], [-0.4, 0.2]
  ];
  const cap = [
    [-0.2, -0.1], [0.05, -0.16], [0.25, -0.08],
    [0.2, 0.1], [0, 0.16], [-0.22, 0.1]
  ];
  addFrustum(sinks.plain, 0, 0, bottom, top, 2.74, 3.45, OLD_STONE);
  addFrustum(sinks.plain, 0, 0, top, cap, 3.45, 3.6, OLD_STONE);
  return place(finishClassic(sinks, 'Treaty Stone'), TREATY);
}

function buildExchange() {
  const sinks = newSinks();
  addBox(sinks.stone, 0, 0, 23, 0.8, 0, 3.9, RUBBLE);
  addBox(sinks.plain, -11.6, 0, 1.2, 1.1, 0, 3.9, LIMESTONE);
  addBox(sinks.plain, 11.6, 0, 1.2, 1.1, 0, 3.9, LIMESTONE);
  for (const x of [-9, -6, -3, 0, 3, 6, 9]) {
    addColumn(sinks, x, -0.42, { y0: 0, height: 3.9, radius: 0.36, colour: PALE });
  }
  addBox(sinks.plain, 0, -0.15, 24.6, 1.3, 3.9, 4.35, PALE);
  addBox(sinks.plain, 0, -0.15, 25, 1.6, 4.35, 4.55, LIMESTONE);
  return place(finishClassic(sinks, 'The Exchange'), EXCHANGE);
}

function buildOConnell() {
  const sinks = newSinks();
  addPrism(sinks.plain, octagonRing(0, 0, 3.4), 0, 0.55, LIMESTONE);
  addPrism(sinks.glass, octagonRing(0, 0, 3), 0.55, 0.57, WATER);
  addBox(sinks.plain, 0, 0, 3, 3, 0.55, 0.95, GRANITE);
  addBox(sinks.plain, 0, 0, 2.4, 2.4, 0.95, 1.35, GRANITE);
  addBox(sinks.plain, 0, 0, 1.6, 1.6, 1.35, 3.5, GRANITE);
  addBox(sinks.plain, 0, 0, 1.9, 1.9, 3.5, 3.65, PALE);
  addBox(sinks.plain, 0, 0, 2.1, 2.1, 3.65, 3.8, PALE);

  const metal = sinks.metal;
  addBox(metal, 0, 0, 1.1, 1, 3.8, 3.92, BRONZE);
  addFrustum(metal, 0, 0, oval(0, 0, 0.42, 0.32), oval(0, 0, 0.34, 0.25),
    3.92, 5.0, BRONZE);
  addFrustum(metal, 0, 0, oval(0, 0, 0.34, 0.25), oval(0, 0, 0.42, 0.27),
    5.0, 5.75, BRONZE);
  addFrustum(metal, 0, 0, oval(0, 0, 0.42, 0.27), oval(0, 0, 0.16, 0.15),
    5.75, 5.95, BRONZE);
  addFrustum(metal, 0, 0, oval(0, 0, 0.13, 0.15), oval(0, 0, 0.17, 0.19),
    5.92, 6.1, BRONZE);
  addFrustum(metal, 0, 0, oval(0, 0, 0.17, 0.19), oval(0, 0, 0.1, 0.12),
    6.1, 6.32, BRONZE);
  addFrustum(metal, 0, 0, oval(0.1, 0.2, 0.5, 0.24), oval(0.05, 0.12, 0.42, 0.2),
    4.0, 5.8, BRONZE);

  const arm = (x, z, along, across, y0, y1) => {
    addOrientedBox(metal, x, z, X, Z, along, across, y0, y1, BRONZE);
  };
  arm(0.44, -0.02, 0.17, 0.19, 5.15, 5.72);
  arm(0.42, -0.24, 0.15, 0.5, 5.1, 5.25);
  arm(0.42, -0.5, 0.34, 0.1, 5.12, 5.24);
  arm(-0.45, 0, 0.17, 0.19, 4.75, 5.7);
  return place(finishClassic(sinks, "O'Connell Monument"), OCONNELL);
}

export function buildMonuments() {
  const group = new THREE.Group();
  group.name = 'monuments';
  group.add(buildTreatyStone(), buildExchange(), buildOConnell());
  return group;
}
