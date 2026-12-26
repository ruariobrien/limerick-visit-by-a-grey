import * as THREE from 'three';
import { finishClassic, newSinks } from './classic-kit.js';
import { oval, place, worldSolid } from './monuments.js';
import {
  addBox, addFrustum, addOrientedBox, addPrism, addQuad,
  octagonRing, ringOf, squareRing
} from './stone-kit.js';

const LIMESTONE = new THREE.Color().setRGB(0.40, 0.40, 0.37);
const PALE = new THREE.Color().setRGB(0.53, 0.53, 0.49);
const GRASS = new THREE.Color().setRGB(0.05, 0.12, 0.035);
const RED_IRON = new THREE.Color().setRGB(0.30, 0.03, 0.025);
const GREEN_IRON = new THREE.Color().setRGB(0.03, 0.12, 0.07);
const CREAM = new THREE.Color().setRGB(0.62, 0.58, 0.46);
const LEAD = new THREE.Color().setRGB(0.20, 0.22, 0.24);
const X = [1, 0, 0];
const Z = [0, 0, 1];
const DOWN = [0, -1, 0];

const RICE = { x: -163, z: 1294, angle: 0.8 };
const BANDSTAND = { x: -202, z: 1289, angle: 0.2 };
const FOUNTAIN = { x: -196, z: 1214, angle: 0.5 };
const GATE = { x: -186.3, z: 1168.5, angle: 0.306 };

function B(sinks, x, z, w, d, y0, y1, colour) {
  addBox(sinks.plain, x, z, w, d, y0, y1, colour);
}

function addRingBoxes(sink, ring, across, y0, y1, colour, skip = -1) {
  for (let i = 0; i < ring.length; i++) {
    if (i === skip) continue;
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    addOrientedBox(sink, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2,
      [dx / length, 0, dz / length], [dz / length, 0, -dx / length],
      length, across, y0, y1, colour);
  }
}

export const PARK_SOLIDS = [
  worldSolid(RICE, ringOf(0, 0, 3.2, 12)),
  worldSolid(BANDSTAND, octagonRing(0, 0, 4.4)),
  worldSolid(FOUNTAIN, octagonRing(0, 0, 1.5)),
  ...[-2.7, 2.7, -6, 6].map(x => worldSolid(GATE, squareRing(x, 0, 1.4))),
  ...[-1.95, 1.95].map(x => worldSolid(GATE, squareRing(x, 1.6, 0.1, 1.8)))
];

function buildSpringRice() {
  const sinks = newSinks();
  addFrustum(sinks.plain, 0, 0, ringOf(0, 0, 3.2, 24), ringOf(0, 0, 2.6, 24),
    0, 0.5, GRASS);
  for (const [radius, y0, y1] of [[2.4, 0.5, 0.75], [2.05, 0.75, 1], [1.7, 1, 1.25]]) {
    addPrism(sinks.plain, ringOf(0, 0, radius, 24), y0, y1, LIMESTONE);
  }
  addPrism(sinks.plain, octagonRing(0, 0, 1.45), 1.25, 3.4, LIMESTONE);
  addPrism(sinks.plain, octagonRing(0, 0, 1.6), 3.4, 3.65, PALE);
  addFrustum(sinks.plain, 0, 0, ringOf(0, 0, 0.95, 20), ringOf(0, 0, 0.78, 20),
    3.65, 18.4, LIMESTONE);
  addFrustum(sinks.plain, 0, 0, ringOf(0, 0, 0.8, 20), ringOf(0, 0, 1.15, 20),
    18.4, 19, PALE);
  B(sinks, 0, 0, 2.5, 2.5, 19, 19.4, PALE);
  addPrism(sinks.plain, ringOf(0, 0, 0.7, 12), 19.4, 20.6, PALE);

  const robe = [
    [0.55, 0.45, 20.6], [0.42, 0.34, 22], [0.52, 0.34, 22.9], [0.2, 0.19, 23.15]
  ];
  for (let i = 0; i < robe.length - 1; i++) {
    const a = robe[i];
    const b = robe[i + 1];
    addFrustum(sinks.plain, 0, 0, oval(0, 0, a[0], a[1]), oval(0, 0, b[0], b[1]),
      a[2], b[2], PALE);
  }
  const head = [[0.17, 0.19, 23.1], [0.22, 0.24, 23.35], [0.13, 0.15, 23.62]];
  for (let i = 0; i < head.length - 1; i++) {
    const a = head[i];
    const b = head[i + 1];
    addFrustum(sinks.plain, 0, 0, oval(0, 0, a[0], a[1]), oval(0, 0, b[0], b[1]),
      a[2], b[2], PALE);
  }
  B(sinks, 0.12, -0.36, 0.6, 0.18, 22.2, 22.42, PALE);
  return place(finishClassic(sinks, 'Spring Rice Column'), RICE);
}

function buildBandstand() {
  const sinks = newSinks();
  addPrism(sinks.plain, octagonRing(0, 0, 4.2), 0, 0.7, LIMESTONE);
  addPrism(sinks.plain, octagonRing(0, 0, 4.35), 0.7, 0.82, PALE);
  const columns = octagonRing(0, 0, 3.8);
  for (const [x, z] of columns) {
    addPrism(sinks.metal, ringOf(x, z, 0.07, 8), 0.82, 3.7, GREEN_IRON);
  }
  for (const y of [1.3, 1.75]) {
    addRingBoxes(sinks.metal, columns, 0.05, y - 0.025, y + 0.025, GREEN_IRON, 6);
  }
  addRingBoxes(sinks.plain, columns, 0.14, 3.55, 3.8, CREAM);
  addFrustum(sinks.plain, 0, 0, octagonRing(0, 0, 4.6), octagonRing(0, 0, 0.8),
    3.8, 5.6, LEAD);
  addPrism(sinks.plain, octagonRing(0, 0, 0.6), 5.6, 6.3, CREAM);
  addFrustum(sinks.plain, 0, 0, octagonRing(0, 0, 0.85), octagonRing(0, 0, 0.06),
    6.3, 7.3, LEAD);
  B(sinks, 0, -4.6, 1.8, 1.3, 0, 0.2, LIMESTONE);
  B(sinks, 0, -4.4, 1.8, 0.9, 0.2, 0.45, LIMESTONE);
  B(sinks, 0, -4.2, 1.8, 0.5, 0.45, 0.7, LIMESTONE);
  return place(finishClassic(sinks, 'Bandstand'), BANDSTAND);
}

function buildFountain() {
  const sinks = newSinks();
  addPrism(sinks.plain, octagonRing(0, 0, 1.5), 0, 0.2, LIMESTONE);
  const columns = ringOf(0, 0, 1.1, 8);
  for (const [x, z] of columns) {
    addPrism(sinks.metal, ringOf(x, z, 0.05, 8), 0.2, 2.5, RED_IRON);
  }
  addRingBoxes(sinks.metal, columns, 0.1, 2.5, 2.75, RED_IRON);
  const dome = [[1.3, 1.1, 2.75, 3.1], [1.1, 0.6, 3.1, 3.45],
    [0.6, 0.08, 3.45, 3.6], [0.08, 0.02, 3.6, 4.1]];
  for (const [r0, r1, y0, y1] of dome) {
    addFrustum(sinks.metal, 0, 0, ringOf(0, 0, r0, 16), ringOf(0, 0, r1, 16),
      y0, y1, RED_IRON);
  }
  addFrustum(sinks.plain, 0, 0, ringOf(0, 0, 0.22, 12), ringOf(0, 0, 0.18, 12),
    0.2, 0.85, LIMESTONE);
  addFrustum(sinks.plain, 0, 0, ringOf(0, 0, 0.2, 12), ringOf(0, 0, 0.5, 12),
    0.85, 1.1, LIMESTONE);
  addPrism(sinks.plain, ringOf(0, 0, 0.5, 12), 1.1, 1.18, LIMESTONE);
  return place(finishClassic(sinks, 'Drinking Fountain'), FOUNTAIN);
}

function addArch(sinks, centre, radius, spring, top) {
  const curve = Array.from({ length: 13 }, (_, i) => {
    const angle = Math.PI * (1 - i / 12);
    const sine = i === 0 || i === 12 ? 0 : Math.sin(angle);
    return [centre + radius * Math.cos(angle), spring + radius * sine];
  });
  for (let i = 0; i < 12; i++) {
    const a = curve[i];
    const b = curve[i + 1];
    for (const [z, hint] of [[-0.6, [0, 0, -1]], [0.6, [0, 0, 1]]]) {
      const points = [[a[0], a[1], z], [b[0], b[1], z],
        [b[0], top, z], [a[0], top, z]];
      const uvs = points.map(point => [point[0] / 4, point[1] / 4]);
      addQuad(sinks.plain, ...points, ...uvs, hint, LIMESTONE);
    }
    const points = [[a[0], a[1], -0.6], [a[0], a[1], 0.6],
      [b[0], b[1], 0.6], [b[0], b[1], -0.6]];
    const uvs = points.map(point => [point[0] / 4, point[2] / 4]);
    addQuad(sinks.plain, ...points, ...uvs, DOWN, LIMESTONE);
  }
}

function buildGate() {
  const sinks = newSinks();
  for (const [x, height] of [[-2.7, 4.4], [2.7, 4.4], [-6, 3.2], [6, 3.2]]) {
    B(sinks, x, 0, 1.4, 1.4, 0, height, LIMESTONE);
  }
  addArch(sinks, 0, 2, 3.4, 6.2);
  addArch(sinks, -4.35, 0.95, 2, 3.6);
  addArch(sinks, 4.35, 0.95, 2, 3.6);
  B(sinks, 0, 0, 6.8, 1.6, 6.2, 6.6, PALE);
  B(sinks, 0, 0, 4.6, 1.1, 6.6, 7.3, LIMESTONE);
  B(sinks, 0, 0, 5, 1.4, 7.3, 7.5, PALE);
  B(sinks, -2.7, 0, 1.4, 1.4, 4.4, 6.2, LIMESTONE);
  B(sinks, 2.7, 0, 1.4, 1.4, 4.4, 6.2, LIMESTONE);
  B(sinks, -5, 0, 3.6, 1.6, 3.6, 3.9, PALE);
  B(sinks, 5, 0, 3.6, 1.6, 3.6, 3.9, PALE);

  for (const x of [-1.95, 1.95]) {
    for (let z = 0.7; z <= 2.5; z += 0.16) {
      addBox(sinks.metal, x, z, 0.04, 0.04, 0.1, 2.6, GREEN_IRON);
    }
    for (const y of [0.2, 1.3, 2.5]) {
      addOrientedBox(sinks.metal, x, 1.6, Z, X, 1.8, 0.04,
        y - 0.02, y + 0.02, GREEN_IRON);
    }
  }
  return place(finishClassic(sinks, 'Main Gate of 1876'), GATE);
}

export function buildPeoplesPark() {
  const group = new THREE.Group();
  group.name = 'peoples-park';
  group.add(buildSpringRice(), buildBandstand(), buildFountain(), buildGate());
  return group;
}
