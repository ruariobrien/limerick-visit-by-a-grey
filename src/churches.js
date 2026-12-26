import * as THREE from 'three';
import { addHall, addWindow, addButtress, faceOf, finishChurch } from './church-kit.js';
import {
  addBox, addCap, addFrustum, addOrientedBox, addPanel, addPrism,
  lancetShape, newSink, normalisedRing, panelPoint, shiftedShape, squareRing
} from './stone-kit.js';

const STONE = new THREE.Color().setRGB(1.6, 1.7, 1.85);
const TRIM = new THREE.Color().setRGB(2.0, 2.1, 2.25);
const SLATE = new THREE.Color().setRGB(1.25, 1.35, 1.45);
const LEAD = new THREE.Color().setRGB(1.1, 1.2, 1.3);
const DARK = new THREE.Color().setRGB(0.09, 0.025, 0.02);
const GLASS = new THREE.Color(0x3a4c5a);

const CHURCHES = [
  { id: 87706083, x: 343.8, z: 50.2, turn: -1.2414, length: 45.1, width: 13.6, eave: 10.5, ridge: 17.5, windows: 'pointed' },
  { id: 87818952, x: 104.0, z: 639.6, turn: -0.7619, length: 31.1, width: 13.6, eave: 10.5, ridge: 17.5, windows: 'round' },
  { id: 87827461, x: -9.7, z: -123.2, turn: -2.8527, length: 21.6, width: 9.1, eave: 9.0, ridge: 13.8, windows: 'pointed' },
  { id: 87989236, x: -464.9, z: 1001.6, turn: 2.6054, length: 24.1, width: 12.6, eave: 10.5, ridge: 17.0, windows: 'pointed' },
  { id: 87989263, x: -113.1, z: 1046.0, turn: -2.1759, length: 30.1, width: 13.6, eave: 10.5, ridge: 17.5, windows: 'pointed' },
  { id: 87991704, x: -123.7, z: 784.8, turn: 2.5799, length: 50.6, width: 13.6, eave: 10.5, ridge: 17.5, windows: 'round' },
  { id: 88141681, x: -956.8, z: -577.0, turn: 3.1134, length: 28.1, width: 12.1, eave: 10.5, ridge: 16.8, windows: 'pointed' },
  { id: 88213894, x: -221.6, z: -9.4, turn: 0.2896, length: 32.1, width: 13.1, eave: 10.5, ridge: 17.2, windows: 'pointed' },
  { id: 90794544, x: -446.7, z: 1317.9, turn: 2.6799, length: 40.6, width: 13.6, eave: 10.5, ridge: 17.5, windows: 'round' },
  { id: 107382396, x: 1029.7, z: 468.1, turn: 1.3540, length: 26.1, width: 9.1, eave: 9.0, ridge: 13.8, windows: 'pointed' },
  { id: 127732317, x: -307.3, z: 1336.8, turn: -2.1090, length: 37.6, width: 13.6, eave: 10.5, ridge: 17.5, windows: 'round' },
  { id: 207505446, x: -244.3, z: 967.0, turn: 2.5536, length: 16.6, width: 12.6, eave: 10.5, ridge: 17.0, windows: 'pointed' },
  { id: 315579754, x: -460.8, z: 1183.3, turn: 2.7185, length: 44.1, width: 13.1, eave: 10.5, ridge: 17.2, windows: 'round' },
  { id: 361353176, x: 489.9, z: 702.2, turn: 0.2470, length: 23.1, width: 13.1, eave: 10.5, ridge: 17.2, windows: 'pointed' },
  { id: 399335813, x: -178.1, z: 1099.8, turn: -2.1338, length: 26.1, width: 13.6, eave: 10.5, ridge: 17.5, windows: 'pointed' },
  { id: 456226883, x: -228.2, z: 618.6, turn: 2.5646, length: 39.6, width: 13.1, eave: 10.5, ridge: 17.2, windows: 'round' },
  { id: 3817678, x: -729.4, z: 1518.7, turn: 1.2635, length: 63.1, width: 13.6, eave: 10.5, ridge: 17.5, windows: 'pointed' }
];

export const CHURCH_IDS = new Set(CHURCHES.map(church => church.id));

function newSinks() {
  return { stone: newSink(), slate: newSink(), dark: newSink(), glass: newSink() };
}

function spread(length, count) {
  return Array.from({ length: count }, (_, i) => -length / 2 + (i + 0.5) * length / count);
}

function roundShape(u, bottom, width, height) {
  const radius = width / 2;
  const spring = bottom + height - radius;
  const points = [[u - radius, bottom], [u + radius, bottom]];
  for (let i = 0; i <= 8; i++) {
    const angle = Math.PI * i / 8;
    points.push([u + radius * Math.cos(angle), spring + radius * Math.sin(angle)]);
  }
  return points;
}

function addRoundWindow(sinks, face, { u, bottom, width, height, trim }) {
  addPanel(sinks.stone, face, roundShape(u, bottom, width, height), 0.08, trim);
  addPanel(sinks.glass, face, roundShape(u, bottom + 0.12, width - 0.24, height - 0.24), 0.14, GLASS);
  const point = panelPoint(face, u, 0, 0.18);
  const bottomInset = bottom + 0.12;
  const glassHeight = height - 0.24;
  addOrientedBox(sinks.stone, point[0], point[2], face.tangent, face.normal,
    0.08, 0.08, bottomInset, bottomInset + glassHeight, trim);
  for (const fraction of [1 / 3, 2 / 3]) {
    const y = bottomInset + glassHeight * fraction;
    addOrientedBox(sinks.stone, point[0], point[2], face.tangent, face.normal,
      width - 0.24, 0.08, y - 0.04, y + 0.04, trim);
  }
}

function addOpening(sinks, face, options, round) {
  if (round) addRoundWindow(sinks, face, { ...options, trim: TRIM });
  else addWindow(sinks, face, { ...options, trim: TRIM });
}

function addDoor(sinks, face, u, round) {
  if (round) {
    addPanel(sinks.stone, face, roundShape(u, 0, 2.8, 3.8), 0.08, TRIM);
    addPanel(sinks.dark, face, roundShape(u, 0, 2.2, 3.4), 0.14, DARK);
    return;
  }
  addPanel(sinks.stone, face, shiftedShape(lancetShape(2.8, 0, 3.8 * 0.62, 3.8), u), 0.08, TRIM);
  addPanel(sinks.dark, face, shiftedShape(lancetShape(2.2, 0, 3.4 * 0.62, 3.4), u), 0.14, DARK);
}

function streetDoor(church, ring) {
  const direction = [-Math.cos(church.turn), Math.sin(church.turn)];
  const centre = [church.x, church.z];
  let crossing = null;
  let fallback = null;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 3.2) continue;
    const face = faceOf(a, b, 0);
    if (face.normal[0] * direction[0] + face.normal[2] * direction[1] <= 0.5) continue;
    const edge = { index: i, a, b, face, length };
    if (!fallback || length > fallback.length) fallback = edge;
    const ex = b[0] - a[0], ez = b[1] - a[1];
    const denominator = direction[0] * ez - direction[1] * ex;
    if (denominator === 0) continue;
    const qx = a[0] - centre[0], qz = a[1] - centre[1];
    const distance = (qx * ez - qz * ex) / denominator;
    const along = (qx * direction[1] - qz * direction[0]) / denominator;
    if (distance < 0 || along < 0 || along > 1) continue;
    if (!crossing || distance > crossing.distance) crossing = { ...edge, distance, u: along * length - length / 2 };
  }
  const edge = crossing || fallback;
  if (!edge) return null;
  const limit = edge.length / 2 - 1.6;
  const u = Math.max(-limit, Math.min(limit, crossing ? crossing.u : 0));
  return { index: edge.index, face: edge.face, u };
}

function addPinnacle(sinks, x, z, width, y0, y1, spire) {
  addBox(sinks.stone, x, z, width, width, y0, y1, STONE);
  addFrustum(sinks.stone, x, z, squareRing(x, z, width + 0.1), squareRing(x, z, 0.08),
    y1, y1 + spire, TRIM);
}

function outlineGroup(church, building) {
  const sinks = newSinks();
  const ring = normalisedRing(building.p);
  const first = ring[0], last = ring[ring.length - 1];
  if (ring.length > 1 && first[0] === last[0] && first[1] === last[1]) ring.pop();
  addPrism(sinks.stone, ring, 0, 6.2, STONE);
  const round = church.windows === 'round';
  const door = streetDoor(church, ring);
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const face = faceOf(a, b, 0);
    const doorHere = door && door.index === i;
    if (length >= 1) {
      addOrientedBox(sinks.stone, face.origin[0], face.origin[2], face.tangent, face.normal,
        length, 0.3, 5.9, 6.2, TRIM);
    }
    if (doorHere) addDoor(sinks, face, door.u, round);
    if (length < 5) continue;
    const count = Math.floor(length / 4.6);
    for (const u of spread(length, count)) {
      if (doorHere && Math.abs(u - door.u) < 2.4) continue;
      addOpening(sinks, face, { u, bottom: 1.5, width: 1.3, height: 3.4, lights: 2 }, round);
    }
    if (round) continue;
    const buttresses = [];
    for (let j = 1; j < count; j++) buttresses.push(-length / 2 + j * length / count);
    buttresses.push(-length / 2 + 0.6, length / 2 - 0.6);
    for (const u of buttresses) {
      if (doorHere && Math.abs(u - door.u) < 1.9) continue;
      addButtress(sinks, face, { u, width: 0.7, depth: 0.55, height: 5.4, colour: STONE });
    }
  }
  addCap(sinks.slate, ring, 6.25, LEAD, true);
  return finishChurch(sinks, `${church.id} outline`);
}

function naveGroup(church) {
  const sinks = newSinks();
  const { length, width, eave, ridge } = church;
  const x0 = -length / 2, x1 = length / 2, z0 = -width / 2, z1 = width / 2;
  addHall(sinks, { x0, x1, z0, z1, y0: 0, eave, ridge, along: 'x', copings: true, stone: STONE, slate: SLATE });
  const faces = {
    north: faceOf([x0, z0], [x1, z0], 0),
    south: faceOf([x1, z1], [x0, z1], 0),
    street: faceOf([x0, z1], [x0, z0], 0),
    far: faceOf([x1, z0], [x1, z1], 0)
  };
  const round = church.windows === 'round';
  const count = Math.floor(length / 4.6);
  for (const face of [faces.north, faces.south]) {
    for (const u of spread(length, count)) {
      addOpening(sinks, face, { u, bottom: 6.9, width: 1.5, height: eave - 7.4, lights: 2 }, round);
    }
  }
  const greatHeight = Math.min(7.5, ridge - 7.4);
  addOpening(sinks, faces.street, { u: 0, bottom: 4.6, width: width / 3, height: greatHeight, lights: 4 }, round);
  addOpening(sinks, faces.far, { u: 0, bottom: 4.6, width: width / 3, height: greatHeight, lights: 3 }, round);
  if (round) {
    for (const face of [faces.north, faces.south]) {
      addOrientedBox(sinks.stone, face.origin[0], face.origin[2], face.tangent, face.normal,
        length, 0.35, eave - 0.4, eave, TRIM);
    }
  } else {
    for (const z of [z0, z1]) addPinnacle(sinks, x0, z, 0.9, 0, eave + 1.6, 2.4);
  }
  addBox(sinks.stone, x0, 0, 0.25, 0.25, ridge, ridge + 1.8, TRIM);
  addBox(sinks.stone, x0, 0, 0.25, 1.1, ridge + 1.1, ridge + 1.35, TRIM);
  if (church.id === 3817678) addTower(sinks, x0 + 4, z0 - 4.2);
  const group = finishChurch(sinks, `${church.id} nave`);
  group.position.set(church.x, 0, church.z);
  group.rotation.y = church.turn;
  return group;
}

function addTower(sinks, x, z) {
  addBox(sinks.stone, x, z, 7.5, 7.5, 0, 30, STONE);
  for (const y of [10, 20, 29.6]) addBox(sinks.stone, x, z, 8.1, 8.1, y, y + 0.35, TRIM);
  const ring = squareRing(x, z, 7.5);
  for (let i = 0; i < 4; i++) {
    addWindow(sinks, faceOf(ring[i], ring[(i + 1) % 4], 0), {
      u: 0, bottom: 21.5, width: 2.4, height: 6.5, lights: 2, trim: TRIM
    });
  }
  for (const dx of [-3.75, 3.75]) for (const dz of [-3.75, 3.75]) {
    addPinnacle(sinks, x + dx, z + dz, 1.2, 30, 32, 3.5);
  }
}

export function buildChurches(city) {
  const group = new THREE.Group();
  group.name = 'churches';
  if (!city || !Array.isArray(city.buildings)) return group;
  for (const church of CHURCHES) {
    const building = city.buildings.find(raw => raw && raw.id === church.id && Array.isArray(raw.p));
    if (!building) continue;
    group.add(outlineGroup(church, building), naveGroup(church));
  }
  return group;
}
