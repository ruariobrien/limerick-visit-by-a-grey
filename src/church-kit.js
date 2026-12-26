import * as THREE from 'three';
import {
  FRAME_OFFSET, STONE_TILE_METRES, addBox, addMesh, addOrientedBox,
  addPanel, addQuad, addTriangle, addWall, lancetShape, makeFace, panelPoint,
  signedArea, shiftedShape, stoneMaterial
} from './stone-kit.js';
import { roofTexture } from './textures.js';

const UP = [0, 1, 0];
const OVERHANG = 0.25;
const ROOF_THICKNESS = 0.15;
const OPENING_OFFSET = 0.14;
const GLASS_OFFSET = 0.16;
const DARK = new THREE.Color(0x17232a);
const GLASS = new THREE.Color(0x3a4c5a);

function distance(a, b) {
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}

function addFace(sink, a, b, c, d, hint, colour, upright = false) {
  const profileLength = distance(a, b) / STONE_TILE_METRES;
  const axisLength = distance(b, c) / STONE_TILE_METRES;
  const uvs = upright
    ? [[0, 0], [0, profileLength], [axisLength, profileLength], [axisLength, 0]]
    : [[0, 0], [profileLength, 0], [profileLength, axisLength], [0, axisLength]];
  addQuad(sink, a, b, c, d, ...uvs, hint, colour);
}

// Extrude a (across, height) profile along a horizontal axis. Normalising the
// profile makes the right-hand edge normal point out of the solid.
function extrudeProfile(sink, profile, origin, across, axis, t0, t1, colour) {
  const ring = profile.map(point => [point[0], point[1]]);
  if (signedArea(ring) < 0) ring.reverse();
  const point = (s, y, t) => [
    origin[0] + across[0] * s + axis[0] * t,
    origin[1] + y + axis[1] * t,
    origin[2] + across[2] * s + axis[2] * t
  ];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const ds = b[0] - a[0];
    const dy = b[1] - a[1];
    const hint = [across[0] * dy, -ds, across[2] * dy];
    addFace(sink, point(a[0], a[1], t0), point(b[0], b[1], t0),
      point(b[0], b[1], t1), point(a[0], a[1], t1), hint, colour,
      Math.abs(dy) > Math.abs(ds));
  }
  const contour = ring.map(point => new THREE.Vector2(point[0], point[1]));
  const uv = point => [point[0] / STONE_TILE_METRES, point[1] / STONE_TILE_METRES];
  for (const triangle of THREE.ShapeUtils.triangulateShape(contour, [])) {
    const [a, b, c] = triangle.map(index => ring[index]);
    for (const [t, hint] of [[t0, axis.map(value => -value)], [t1, axis]]) {
      addTriangle(sink, point(a[0], a[1], t), point(b[0], b[1], t),
        point(c[0], c[1], t), uv(a), uv(b), uv(c), hint, colour);
    }
  }
}

function roofY(s, half, eave, ridge) {
  return ridge - (ridge - eave) * Math.abs(s) / half;
}

function addCopings(sinks, along, x0, x1, z0, z1, eave, ridge, stone) {
  const alongX = along === 'x';
  const half = (alongX ? z1 - z0 : x1 - x0) / 2;
  const xc = (x0 + x1) / 2;
  const zc = (z0 + z1) / 2;
  const count = Math.max(1, Math.ceil(2 * half / 0.8));
  const step = 2 * half / count;
  const across = alongX ? [0, 0, 1] : [1, 0, 0];
  for (const side of [-1, 1]) {
    const axis = alongX ? [side, 0, 0] : [0, 0, side];
    const origin = alongX ? [side < 0 ? x0 : x1, 0, zc] : [xc, 0, side < 0 ? z0 : z1];
    for (let i = 0; i < count; i++) {
      const s0 = -half + i * step;
      const s1 = s0 + step;
      const y0 = roofY(s0, half, eave, ridge);
      const y1 = roofY(s1, half, eave, ridge);
      const top = Math.max(y0, y1) + 0.45;
      extrudeProfile(sinks.stone, [[s0, y0 - 0.2], [s1, y1 - 0.2], [s1, top], [s0, top]],
        origin, across, axis, -0.42, 0.08, stone);
    }
  }
}

export function faceOf(a, b, y0) {
  const origin = [(a[0] + b[0]) / 2, y0, (a[1] + b[1]) / 2];
  return makeFace(origin, [b[0] - a[0], 0, b[1] - a[1]], UP);
}

export function addHall(sinks, options) {
  const { x0, x1, z0, z1, y0, eave, ridge, along, stone, slate, copings } = options;
  const ring = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  for (let i = 0; i < 4; i++) addWall(sinks.stone, ring[i], ring[(i + 1) % 4], y0, eave, stone);
  const xc = (x0 + x1) / 2;
  const zc = (z0 + z1) / 2;
  const alongX = along === 'x';
  const half = (alongX ? z1 - z0 : x1 - x0) / 2;
  for (const side of [-1, 1]) {
    if (alongX) {
      const x = side < 0 ? x0 : x1;
      addTriangle(sinks.stone, [x, eave, z0], [x, eave, z1], [x, ridge, zc],
        [z0 / 4, eave / 4], [z1 / 4, eave / 4], [zc / 4, ridge / 4], [side, 0, 0], stone);
    } else {
      const z = side < 0 ? z0 : z1;
      addTriangle(sinks.stone, [x0, eave, z], [x1, eave, z], [xc, ridge, z],
        [x0 / 4, eave / 4], [x1 / 4, eave / 4], [xc / 4, ridge / 4], [0, 0, side], stone);
    }
  }
  const outerHalf = half + OVERHANG;
  const outerEave = eave - (ridge - eave) * OVERHANG / half;
  const profile = [
    [-outerHalf, outerEave - ROOF_THICKNESS], [-outerHalf, outerEave],
    [0, ridge], [outerHalf, outerEave], [outerHalf, outerEave - ROOF_THICKNESS],
    [0, ridge - ROOF_THICKNESS]
  ];
  if (alongX) {
    extrudeProfile(sinks.slate, profile, [0, 0, zc], [0, 0, 1], [1, 0, 0],
      copings ? x0 : x0 - OVERHANG, copings ? x1 : x1 + OVERHANG, slate);
  } else {
    extrudeProfile(sinks.slate, profile, [xc, 0, 0], [1, 0, 0], [0, 0, 1],
      copings ? z0 : z0 - OVERHANG, copings ? z1 : z1 + OVERHANG, slate);
  }
  if (copings) addCopings(sinks, along, x0, x1, z0, z1, eave, ridge, stone);
}

export function addBattlements(sinks, a, b, y, colour) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const face = faceOf(a, b, y);
  addOrientedBox(sinks.stone, face.origin[0], face.origin[2], face.tangent, face.normal,
    length, 0.45, y, y + 0.5, colour);
  if (length < 1.5) return;
  const span = Math.max(0, length - 1.2);
  const count = Math.min(Math.max(1, Math.round(span / 1.8) + 1), Math.floor(span) + 1);
  for (let i = 0; i < count; i++) {
    const u = count === 1 ? 0 : -span / 2 + i * span / (count - 1);
    const x = face.origin[0] + face.tangent[0] * u;
    const z = face.origin[2] + face.tangent[2] * u;
    addOrientedBox(sinks.stone, x, z, face.tangent, face.normal, 1, 0.45, y + 0.5, y + 1.05, colour);
    addOrientedBox(sinks.stone, x, z, face.tangent, face.normal, 0.6, 0.45, y + 1.05, y + 1.55, colour);
  }
}

export function addWindow(sinks, face, options) {
  const { u, bottom, width, height, lights, trim } = options;
  const frame = shiftedShape(lancetShape(width, bottom, bottom + height * 0.62, bottom + height), u);
  addPanel(sinks.stone, face, frame, FRAME_OFFSET, trim);
  const opening = shiftedShape(lancetShape(width * 0.86, bottom + 0.1,
    bottom + height * 0.62, bottom + height - 0.1), u);
  addPanel(sinks.dark, face, opening, OPENING_OFFSET, DARK);
  const available = width * 0.78;
  const gap = 0.12;
  const lightWidth = (available - gap * (lights - 1)) / lights;
  const step = lightWidth + gap;
  const middle = (lights - 1) / 2;
  const tops = [];
  for (let i = 0; i < lights; i++) {
    const factor = 1 - Math.abs(i - middle) / Math.max(1, middle);
    const lightBottom = bottom + 0.16;
    const lightTop = bottom + height * (0.78 + 0.14 * factor);
    const spring = lightBottom + (lightTop - lightBottom) * 0.58;
    const centre = u + (i - middle) * step;
    const shape = shiftedShape(lancetShape(lightWidth, lightBottom, spring, lightTop), centre);
    addPanel(sinks.glass, face, shape, GLASS_OFFSET, GLASS);
    tops.push(lightTop);
  }
  for (let i = 0; i < lights - 1; i++) {
    const barU = u + (i - (lights - 2) / 2) * step;
    const point = panelPoint(face, barU, 0, 0.18);
    addOrientedBox(sinks.stone, point[0], point[2], face.tangent, face.normal,
      0.08, 0.08, bottom + 0.16, Math.min(tops[i], tops[i + 1]), trim);
  }
  const h = width / 2 + 0.12;
  const low = bottom + height * 0.62;
  const tip = bottom + height + 0.12;
  extrudeProfile(sinks.stone, [
    [u - h, low], [u, tip], [u + h, low],
    [u + h, low + 0.22], [u, tip + 0.28], [u - h, low + 0.22]
  ], face.origin, face.tangent, face.normal, 0, 0.22, trim);
}

export function addButtress(sinks, face, options) {
  const { u, width, depth, height, colour } = options;
  const base = face.origin[1];
  const origin = [face.origin[0] + face.tangent[0] * u, 0,
    face.origin[2] + face.tangent[2] * u];
  const lowerBack = base + height * 0.62;
  const lowerFront = base + height * 0.48;
  extrudeProfile(sinks.stone, [[0, base], [depth, base], [depth, lowerFront], [0, lowerBack]],
    origin, face.normal, face.tangent, -width / 2, width / 2, colour);
  const upperDepth = depth * 0.62;
  const upperWidth = width * 0.72;
  const upperBottom = lowerBack - (lowerBack - lowerFront) * upperDepth / depth;
  extrudeProfile(sinks.stone, [
    [0, lowerBack], [upperDepth, upperBottom],
    [upperDepth, base + height * 0.82], [0, base + height]
  ], origin, face.normal, face.tangent, -upperWidth / 2, upperWidth / 2, colour);
}

export function addTurret(sinks, x, z, options) {
  const { width, y0, y1, colour, trim } = options;
  addBox(sinks.stone, x, z, width, width, y0, y1, colour);
  addBox(sinks.stone, x, z, width + 0.3, width + 0.3, y1, y1 + 0.35, trim);
  const offset = width / 2 - 0.18;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    addBox(sinks.stone, x + sx * offset, z + sz * offset, 0.38, 0.38,
      y1 + 0.35, y1 + 0.95, colour);
  }
}

let sharedSlate = null;
let sharedDark = null;
let sharedGlass = null;

function slateMaterial() {
  if (sharedSlate === null) {
    const textures = roofTexture();
    sharedSlate = new THREE.MeshStandardMaterial({
      map: textures.map, bumpMap: textures.bumpMap, roughnessMap: textures.roughnessMap,
      bumpScale: 0.025, roughness: 1, metalness: 0, vertexColors: true
    });
  }
  return sharedSlate;
}

function darkMaterial() {
  if (sharedDark === null) sharedDark = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.82, metalness: 0.05, vertexColors: true, side: THREE.FrontSide
  });
  return sharedDark;
}

function glassMaterial() {
  if (sharedGlass === null) sharedGlass = new THREE.MeshStandardMaterial({
    color: 0xffffff, transparent: false, roughness: 0.25, metalness: 0.2,
    vertexColors: true, side: THREE.FrontSide, depthWrite: true
  });
  return sharedGlass;
}

export function finishChurch(sinks, name) {
  const group = new THREE.Group();
  group.name = name;
  const materials = { stone: stoneMaterial, slate: slateMaterial, dark: darkMaterial, glass: glassMaterial };
  for (const key of ['stone', 'slate', 'dark', 'glass']) {
    const sink = sinks[key];
    if (sink && sink.positions.length > 0) addMesh(group, sink, materials[key](), `${name} ${key}`);
  }
  return group;
}
