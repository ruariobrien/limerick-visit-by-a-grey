import * as THREE from 'three';
import {
  STONE_TILE_METRES, addBox, addFrustum, addMesh, addOrientedBox, addPanel,
  addQuad, addTriangle, newSink, panelPoint, ringOf, stoneMaterial
} from './stone-kit.js';
import { roofTexture } from './textures.js';
export { faceOf } from './church-kit.js';

const UP = [0, 1, 0];
const DOWN = [0, -1, 0];
const GLASS = new THREE.Color(0x41525e);
const DARK = new THREE.Color(0x14181a);
const CLAY = new THREE.Color(0x9a5b3c);

export function newSinks() {
  return {
    plain: newSink(), stone: newSink(), slate: newSink(),
    dark: newSink(), glass: newSink(), metal: newSink()
  };
}

export function addSlab(sink, face, { u, bottom, width, height, depth, colour }) {
  const point = panelPoint(face, u, 0, depth / 2);
  addOrientedBox(sink, point[0], point[2], face.tangent, face.normal,
    width, depth, bottom, bottom + height, colour);
}

export function addSash(sinks, face, { u, bottom, width, height, rows, trim, bars }) {
  for (const side of [-1, 1]) {
    addSlab(sinks.plain, face, {
      u: u + side * (width / 2 + 0.08), bottom, width: 0.16,
      height, depth: 0.08, colour: trim
    });
  }
  addSlab(sinks.plain, face, {
    u, bottom: bottom + height, width: width + 0.32, height: 0.16,
    depth: 0.08, colour: trim
  });
  addSlab(sinks.plain, face, {
    u, bottom: bottom - 0.14, width: width + 0.4, height: 0.14,
    depth: 0.16, colour: trim
  });
  const glass = [
    [u - width / 2, bottom], [u + width / 2, bottom],
    [u + width / 2, bottom + height], [u - width / 2, bottom + height]
  ];
  addPanel(sinks.glass, face, glass, 0.03, GLASS);
  const barFace = { ...face, origin: panelPoint(face, 0, 0, 0.03) };
  for (const side of [-1, 1]) {
    addSlab(sinks.metal, barFace, {
      u: u + side * width / 6, bottom, width: 0.04, height,
      depth: 0.03, colour: bars
    });
  }
  for (let i = 1; i < rows; i++) {
    const barHeight = i === rows / 2 ? 0.08 : 0.04;
    addSlab(sinks.metal, barFace, {
      u, bottom: bottom + height * i / rows - barHeight / 2,
      width, height: barHeight, depth: 0.03, colour: bars
    });
  }
}

function roundShape(u, bottom, width, height) {
  const radius = width / 2;
  const spring = bottom + height - radius;
  const points = [[u - radius, bottom], [u + radius, bottom]];
  for (let i = 0; i <= 14; i++) {
    const angle = Math.PI * i / 14;
    points.push([u + radius * Math.cos(angle), spring + radius * Math.sin(angle)]);
  }
  return points;
}

export function addRoundOpening(sinks, face, { u, bottom, width, height, trim, glass }) {
  addPanel(sinks.plain, face, roundShape(u, bottom, width + 0.44, height + 0.22), 0.05, trim);
  addPanel(glass ? sinks.glass : sinks.dark, face,
    roundShape(u, bottom, width, height), 0.09, glass ? GLASS : DARK);
  addSlab(sinks.plain, face, {
    u, bottom: bottom + height - 0.25, width: 0.35, height: 0.5,
    depth: 0.14, colour: trim
  });
}

export function addPilaster(sinks, face, { u, bottom, height, width, colour }) {
  const shaftBottom = bottom + 0.35;
  const capitalBottom = bottom + height - 0.8;
  addSlab(sinks.plain, face, {
    u, bottom, width: width + 0.2, height: 0.35, depth: 0.22, colour
  });
  addSlab(sinks.plain, face, {
    u, bottom: shaftBottom, width, height: capitalBottom - shaftBottom,
    depth: 0.14, colour
  });
  const fluteColour = colour.clone().multiplyScalar(0.8);
  for (let i = 0; i < 4; i++) {
    addSlab(sinks.plain, face, {
      u: u + (i - 1.5) * width / 4, bottom: shaftBottom, width: 0.04,
      height: capitalBottom - shaftBottom, depth: 0.16, colour: fluteColour
    });
  }
  addSlab(sinks.plain, face, {
    u, bottom: capitalBottom, width: width + 0.1, height: 0.4,
    depth: 0.2, colour
  });
  addSlab(sinks.plain, face, {
    u, bottom: capitalBottom + 0.4, width: width + 0.2, height: 0.4,
    depth: 0.28, colour
  });
}

export function addColumn(sinks, x, z, { y0, height, radius, colour, sides = 16 }) {
  const size = radius * 2.4;
  const shaftBottom = y0 + 0.25;
  const cushionBottom = y0 + height - 0.45;
  const plateBottom = y0 + height - 0.25;
  addBox(sinks.plain, x, z, size, size, y0, shaftBottom, colour);
  addFrustum(sinks.plain, x, z, ringOf(x, z, radius, sides),
    ringOf(x, z, radius * 0.85, sides), shaftBottom, cushionBottom, colour);
  addFrustum(sinks.plain, x, z, ringOf(x, z, radius * 0.85, sides),
    ringOf(x, z, radius * 1.1, sides), cushionBottom, plateBottom, colour);
  addBox(sinks.plain, x, z, size, size, plateBottom, y0 + height, colour);
}

function roofFace(sink, points, eave, rise, slope, colour) {
  const start = points[0];
  const length = Math.hypot(points[1][0] - start[0], points[1][2] - start[2]);
  const tangent = [(points[1][0] - start[0]) / length, 0,
    (points[1][2] - start[2]) / length];
  const uvs = points.map(point => [
    ((point[0] - start[0]) * tangent[0] + (point[2] - start[2]) * tangent[2])
      / STONE_TILE_METRES,
    (point[1] - eave) / rise * slope / STONE_TILE_METRES
  ]);
  const triangle = points.length === 3 ||
    (points[2][0] === points[3][0] && points[2][2] === points[3][2]);
  if (triangle) {
    addTriangle(sink, points[0], points[1], points[2], ...uvs.slice(0, 3), UP, colour);
  } else {
    addQuad(sink, ...points, ...uvs, UP, colour);
  }
}

export function addHippedRoof(sinks, { x0, x1, z0, z1, eave, ridge, overhang, colour }) {
  const a = x0 - overhang;
  const b = x1 + overhang;
  const c = z0 - overhang;
  const d = z1 + overhang;
  const cx = (a + b) / 2;
  const cz = (c + d) / 2;
  const width = b - a;
  const depth = d - c;
  const alongX = width >= depth;
  const half = Math.min(width, depth) / 2;
  const rise = ridge - eave;
  const slope = Math.hypot(half, rise);
  const A = [a, eave, c];
  const B = [b, eave, c];
  const C = [b, eave, d];
  const D = [a, eave, d];
  const r0 = alongX ? [a + half, ridge, cz] : [cx, ridge, c + half];
  const r1 = alongX ? [b - half, ridge, cz] : [cx, ridge, d - half];
  const faces = alongX
    ? [[A, B, r1, r0], [C, D, r0, r1], [D, A, r0], [B, C, r1]]
    : [[D, A, r0, r1], [B, C, r1, r0], [A, B, r0], [C, D, r1]];
  for (const points of faces) roofFace(sinks.slate, points, eave, rise, slope, colour);
  addQuad(sinks.slate, A, B, C, D,
    [a / STONE_TILE_METRES, c / STONE_TILE_METRES],
    [b / STONE_TILE_METRES, c / STONE_TILE_METRES],
    [b / STONE_TILE_METRES, d / STONE_TILE_METRES],
    [a / STONE_TILE_METRES, d / STONE_TILE_METRES], DOWN, colour);
}

export function addChimney(sinks, x, z, { width, depth, y0, y1, colour }) {
  addBox(sinks.plain, x, z, width, depth, y0, y1 - 0.25, colour);
  addBox(sinks.plain, x, z, width + 0.16, depth + 0.16, y1 - 0.25, y1, colour);
  const alongX = width >= depth;
  const length = alongX ? width : depth;
  const count = Math.max(2, Math.floor(length / 0.7) + 1);
  for (let i = 0; i < count; i++) {
    const offset = (i - (count - 1) / 2) * 0.7;
    const px = x + (alongX ? offset : 0);
    const pz = z + (alongX ? 0 : offset);
    addFrustum(sinks.plain, px, pz, ringOf(px, pz, 0.1, 8),
      ringOf(px, pz, 0.14, 8), y1, y1 + 0.5, CLAY);
  }
}

let sharedPlain = null;
let sharedSlate = null;
let sharedDark = null;
let sharedGlass = null;
let sharedMetal = null;

function plainMaterial() {
  if (sharedPlain === null) sharedPlain = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.85, metalness: 0,
    vertexColors: true, side: THREE.FrontSide
  });
  return sharedPlain;
}

function slateMaterial() {
  if (sharedSlate === null) {
    const textures = roofTexture();
    sharedSlate = new THREE.MeshStandardMaterial({
      map: textures.map, bumpMap: textures.bumpMap, roughnessMap: textures.roughnessMap,
      bumpScale: 0.025, roughness: 1, metalness: 0,
      vertexColors: true, side: THREE.FrontSide
    });
  }
  return sharedSlate;
}

function darkMaterial() {
  if (sharedDark === null) sharedDark = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.8, metalness: 0,
    vertexColors: true, side: THREE.FrontSide
  });
  return sharedDark;
}

function glassMaterial() {
  if (sharedGlass === null) sharedGlass = new THREE.MeshStandardMaterial({
    color: 0xffffff, transparent: false, roughness: 0.2, metalness: 0.25,
    vertexColors: true, side: THREE.FrontSide, depthWrite: true
  });
  return sharedGlass;
}

function metalMaterial() {
  if (sharedMetal === null) sharedMetal = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.45, metalness: 0.6,
    vertexColors: true, side: THREE.FrontSide
  });
  return sharedMetal;
}

export function finishClassic(sinks, name) {
  const group = new THREE.Group();
  group.name = name;
  const materials = {
    plain: plainMaterial, stone: stoneMaterial, slate: slateMaterial,
    dark: darkMaterial, glass: glassMaterial, metal: metalMaterial
  };
  for (const key of ['plain', 'stone', 'slate', 'dark', 'glass', 'metal']) {
    const sink = sinks[key];
    if (sink && sink.positions.length > 0) {
      addMesh(group, sink, materials[key](), `${name} ${key}`);
    }
  }
  return group;
}
