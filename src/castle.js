import * as THREE from 'three';
import {
  addBox,
  addCap,
  addMesh,
  addOrientedBox,
  addPrism,
  addQuad,
  addTriangle,
  addWall,
  geometryFromSink,
  newSink,
  normalisedRing,
  ringOf,
  stoneMaterial
} from './stone-kit.js';
import { CASTLE_RING, addCastleWalls } from './castle-walls.js';
import { addCastleGate } from './castle-gate.js';
import { orderGroundLayers } from './ground-layers.js';
import { grassTexture, pavingTexture } from './textures.js';

const UP = [0, 1, 0];
const DOWN = [0, -1, 0];
const PAVING_Y = 0.005;
const GRASS_Y = 0.01;
const PAVING_SCALE = 8;
const GRASS_SCALE = 4;

const COURTYARD_OUTLINE = [
  [16.6, -30.7], [11.6, -37.9], [3.9, -40.7],
  [-8.7, -37.2], [-36.6, -26.7], [-37.8, -23.1],
  [-39.8, -21], [-35.7, -7.9], [-15.6, 37.9],
  [-12.3, 37.3], [-8.8, 38.6], [22.7, 11.5],
  [18.4, 0.1], [13, 2.4], [10.8, -2.4],
  [21.8, -7.1], [15, -23.4], [17.8, -24.4]
];

const GATE_PASSAGE = [
  [-10.34, -42.04],
  [-7.06, -42.96],
  [-5.7, -38.06],
  [-8.96, -37.09]
];

const GROUND_TINT = new THREE.Color().setRGB(1.12, 1.12, 1.12);
const BARREL = new THREE.Color(0x8b5a2b);
const BARREL_DARK = new THREE.Color(0x4b3020);
const CRATE = new THREE.Color(0xa87942);
const CRATE_DARK = new THREE.Color(0x6b4528);
const TIMBER = new THREE.Color(0x76502f);
const TIMBER_DARK = new THREE.Color(0x4c3522);
const ROOF = new THREE.Color(0x59616a);
const ROOF_DARK = new THREE.Color(0x363e46);
const POLE = new THREE.Color(0x303840);
// The Irish tricolour: green at the pole, white, orange. Twice as wide as it is high.
const FLAG_GREEN = new THREE.Color(0x169b62);
const FLAG_ORANGE = new THREE.Color(0xff883e);
const FLAG_WHITE = new THREE.Color(0xffffff);

const FLAG_X = -3;
const FLAG_Z = -43;
const FLAG_WIDTH = 3.6;
const FLAG_HEIGHT = 1.8;
const FLAG_TOP = 19.5;
const FLAG_SEGMENTS_X = 12;
const FLAG_SEGMENTS_Y = 6;

const LEAN_TO_WIDTH = 2.4;
const LEAN_TO_DEPTH = 1.6;
const LEAN_TO_CLEARANCE = 0.65;

function addPavingPolygon(sink, rawRing, y, scale, colour) {
  const ring = normalisedRing(rawRing);
  const contour = ring.map(point => new THREE.Vector2(point[0], point[1]));
  const triangles = THREE.ShapeUtils.triangulateShape(contour, []);
  for (const triangle of triangles) {
    const points = triangle.map(index => ring[index]);
    if (points.some(point => point === undefined)) {
      throw new Error('Castle paving triangulation returned an invalid vertex.');
    }
    const a = [points[0][0], y, points[0][1]];
    const b = [points[1][0], y, points[1][1]];
    const c = [points[2][0], y, points[2][1]];
    addTriangle(sink, a, b, c,
      [a[0] / scale, a[2] / scale],
      [b[0] / scale, b[2] / scale],
      [c[0] / scale, c[2] / scale], UP, colour);
  }
}

function addGroundMesh(group, sink, material, name) {
  const geometry = geometryFromSink(sink, name);
  if (geometry === null) return;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  group.add(mesh);
}

function addBarrel(sink, x, z, radius, height) {
  const rings = [
    ringOf(x, z, radius * 0.78, 12),
    ringOf(x, z, radius, 12),
    ringOf(x, z, radius * 0.78, 12)
  ];
  const levels = [PAVING_Y, PAVING_Y + height * 0.45, PAVING_Y + height];

  // Only the outside and the two end caps are emitted; the belly is not capped.
  for (let level = 0; level < 2; level++) {
    const lower = rings[level];
    const upper = rings[level + 1];
    for (let i = 0; i < lower.length; i++) {
      const next = (i + 1) % lower.length;
      const a = lower[i];
      const b = lower[next];
      const c = upper[next];
      const d = upper[i];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const hint = [(a[0] + b[0]) / 2 - x, 0, (a[1] + b[1]) / 2 - z];
      addQuad(sink,
        [a[0], levels[level], a[1]],
        [b[0], levels[level], b[1]],
        [c[0], levels[level + 1], c[1]],
        [d[0], levels[level + 1], d[1]],
        [0, levels[level] / GRASS_SCALE],
        [length / GRASS_SCALE, levels[level] / GRASS_SCALE],
        [length / GRASS_SCALE, levels[level + 1] / GRASS_SCALE],
        [0, levels[level + 1] / GRASS_SCALE], hint, BARREL);
    }
  }
  addCap(sink, rings[0], levels[0], BARREL, false);
  addCap(sink, rings[2], levels[2], BARREL, true);

  for (const fraction of [0.2, 0.72]) {
    const y = PAVING_Y + height * fraction;
    const profile = fraction < 0.45
      ? 0.78 + 0.22 * fraction / 0.45
      : 1 - 0.22 * (fraction - 0.45) / 0.55;
    const hoop = ringOf(x, z, radius * profile + 0.015, 12);
    for (let i = 0; i < hoop.length; i++) {
      addWall(sink, hoop[i], hoop[(i + 1) % hoop.length], y, y + 0.055, BARREL_DARK);
    }
  }

  return ringOf(x, z, radius, 8);
}

function addCrate(sink, x, z, width, depth, height) {
  addBox(sink, x, z, width, depth, PAVING_Y, PAVING_Y + height, CRATE);
  const bandY = PAVING_Y + height * 0.48;
  addBox(sink, x, z, width + 0.035, depth + 0.035,
    bandY, bandY + 0.07, CRATE_DARK);
  addBox(sink, x - width / 2 - 0.018, z, 0.036, depth + 0.04,
    PAVING_Y + 0.08, PAVING_Y + height - 0.08, CRATE_DARK);
  addBox(sink, x + width / 2 + 0.018, z, 0.036, depth + 0.04,
    PAVING_Y + 0.08, PAVING_Y + height - 0.08, CRATE_DARK);
  return normalisedRing([
    [x - width / 2, z - depth / 2],
    [x + width / 2, z - depth / 2],
    [x + width / 2, z + depth / 2],
    [x - width / 2, z + depth / 2]
  ]);
}

// Put the shelter parallel to the nearby inner wall.  Its back edge is a
// measured 0.65 m into the courtyard, rather than merely near the wall centre.
function makeLeanToFrame() {
  const wallA = [22.7, 11.5];
  const wallB = [18.4, 0.1];
  const dx = wallA[0] - wallB[0];
  const dz = wallA[1] - wallB[1];
  const length = Math.hypot(dx, dz);
  const tangent = [dx / length, 0, dz / length];
  const normal = [-tangent[2], 0, tangent[0]];
  const target = [22, 8];
  const along = (target[0] - wallB[0]) * tangent[0]
    + (target[1] - wallB[1]) * tangent[2];
  const offset = LEAN_TO_CLEARANCE + LEAN_TO_DEPTH / 2;
  return {
    x: wallB[0] + tangent[0] * along + normal[0] * offset,
    z: wallB[1] + tangent[2] * along + normal[2] * offset,
    tangent,
    normal
  };
}

function leanToPoint(frame, along, across, y) {
  return [
    frame.x + frame.tangent[0] * along + frame.normal[0] * across,
    y,
    frame.z + frame.tangent[2] * along + frame.normal[2] * across
  ];
}

function addLeanTo(sink) {
  const frame = makeLeanToFrame();
  const halfWidth = LEAN_TO_WIDTH / 2;
  const halfDepth = LEAN_TO_DEPTH / 2;
  const high = 2.9;
  const low = 2.1;
  const thickness = 0.12;
  const top = [
    leanToPoint(frame, -halfWidth, -halfDepth, high),
    leanToPoint(frame, halfWidth, -halfDepth, high),
    leanToPoint(frame, halfWidth, halfDepth, low),
    leanToPoint(frame, -halfWidth, halfDepth, low)
  ];
  const bottom = top.map(point => [point[0], point[1] - thickness, point[2]]);
  const roofUV = [
    [0, 0], [LEAN_TO_WIDTH / GRASS_SCALE, 0],
    [LEAN_TO_WIDTH / GRASS_SCALE, LEAN_TO_DEPTH / GRASS_SCALE],
    [0, LEAN_TO_DEPTH / GRASS_SCALE]
  ];

  addQuad(sink, top[0], top[1], top[2], top[3],
    roofUV[0], roofUV[1], roofUV[2], roofUV[3], UP, ROOF);
  addQuad(sink, bottom[0], bottom[1], bottom[2], bottom[3],
    roofUV[0], roofUV[1], roofUV[2], roofUV[3], DOWN, ROOF_DARK);
  for (let i = 0; i < 4; i++) {
    const next = (i + 1) % 4;
    const hint = [
      (top[i][0] + top[next][0]) / 2 - frame.x,
      0,
      (top[i][2] + top[next][2]) / 2 - frame.z
    ];
    addQuad(sink, top[i], top[next], bottom[next], bottom[i],
      [0, 0], [1, 0], [1, 1], [0, 1], hint, ROOF_DARK);
  }

  for (const along of [-halfWidth + 0.12, halfWidth - 0.12]) {
    for (const across of [-halfDepth + 0.12, halfDepth - 0.12]) {
      const point = leanToPoint(frame, along, across, 0);
      const roofY = across < 0 ? high : low;
      addOrientedBox(sink, point[0], point[2], frame.tangent, frame.normal,
        0.14, 0.14, PAVING_Y, roofY - 0.12, TIMBER_DARK);
    }
  }

  const back = leanToPoint(frame, 0, -halfDepth + 0.08, 0);
  addOrientedBox(sink, back[0], back[2], frame.tangent, frame.normal,
    LEAN_TO_WIDTH - 0.24, 0.1, PAVING_Y, 2.35, TIMBER);
  const front = leanToPoint(frame, 0, halfDepth - 0.08, 0);
  addOrientedBox(sink, front[0], front[2], frame.tangent, frame.normal,
    LEAN_TO_WIDTH - 0.24, 0.12, 1.85, 1.98, TIMBER_DARK);
  return normalisedRing(top.map(point => [point[0], point[2]]));
}

function addProps(sink) {
  const rings = [];
  const barrels = [
    [11.5, 3.2, 0.36, 0.78],
    [12.8, 4.0, 0.4, 0.86],
    [11.7, 5.4, 0.34, 0.72],
    [13.0, 6.4, 0.38, 0.82]
  ];
  for (const [x, z, radius, height] of barrels) {
    rings.push(addBarrel(sink, x, z, radius, height));
  }

  const crates = [
    [15.0, 3.0, 1.2, 1.0, 1.0],
    [16.2, 4.5, 0.9, 0.8, 0.75],
    [14.8, 5.8, 1.4, 1.1, 1.25]
  ];
  for (const [x, z, width, depth, height] of crates) {
    rings.push(addCrate(sink, x, z, width, depth, height));
  }
  rings.push(addLeanTo(sink));

  // The task specifies a 14 m tower top and a six-metre pole above it.
  addPrism(sink, ringOf(FLAG_X, FLAG_Z, 0.11, 12), 14, 20, POLE);
  return rings;
}

function flagPoint(u, v) {
  return [
    FLAG_X + FLAG_WIDTH * u,
    FLAG_TOP - FLAG_HEIGHT * v,
    FLAG_Z
  ];
}

function createFlag(group) {
  const sink = newSink();
  for (let x = 0; x < FLAG_SEGMENTS_X; x++) {
    for (let y = 0; y < FLAG_SEGMENTS_Y; y++) {
      const u0 = x / FLAG_SEGMENTS_X;
      const u1 = (x + 1) / FLAG_SEGMENTS_X;
      const v0 = y / FLAG_SEGMENTS_Y;
      const v1 = (y + 1) / FLAG_SEGMENTS_Y;
      const a = flagPoint(u0, v0);
      const b = flagPoint(u1, v0);
      const c = flagPoint(u1, v1);
      const d = flagPoint(u0, v1);
      const uvA = [u0, 1 - v0];
      const uvB = [u1, 1 - v0];
      const uvC = [u1, 1 - v1];
      const uvD = [u0, 1 - v1];
      const third = Math.floor(x * 3 / FLAG_SEGMENTS_X);
      const colour = third === 0 ? FLAG_GREEN : third === 1 ? FLAG_WHITE : FLAG_ORANGE;
      addTriangle(sink, a, b, c, uvA, uvB, uvC, [0, 0, -1], colour);
      addTriangle(sink, a, c, d, uvA, uvC, uvD, [0, 0, -1], colour);
    }
  }

  const geometry = geometryFromSink(sink, 'castle-flag');
  if (geometry === null) throw new Error('Castle flag geometry is empty.');
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.8,
    metalness: 0,
    side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'castle-flag';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  // The animated cloth can extend beyond its initial bounding sphere.
  mesh.frustumCulled = false;
  group.add(mesh);

  const position = geometry.getAttribute('position');
  const base = new Float32Array(position.array);
  const uValues = new Float32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    uValues[i] = (base[i * 3] - FLAG_X) / FLAG_WIDTH;
  }

  return time => {
    if (!Number.isFinite(time)) return;
    const positions = position.array;
    for (let i = 0; i < position.count; i++) {
      const offset = i * 3;
      const u = uValues[i];
      const wave = Math.sin(time * 2.4 + u * 5.5) * 0.24 * u;
      positions[offset + 2] = base[offset + 2] + wave;
    }
    position.needsUpdate = true;
  };
}

export function buildCastle() {
  const group = new THREE.Group();
  group.name = 'castle';

  const stoneSink = newSink();
  const darkSink = newSink();
  const woodSink = newSink();
  addCastleWalls(stoneSink, darkSink);
  addCastleGate(stoneSink, darkSink, woodSink);

  const masonryMaterial = stoneMaterial();
  const timberMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
    metalness: 0,
    side: THREE.FrontSide
  });
  addMesh(group, stoneSink, masonryMaterial, 'castle-masonry');
  addMesh(group, darkSink, masonryMaterial, 'castle-dark-details');
  addMesh(group, woodSink, timberMaterial, 'castle-gate-timber');

  const pavingSink = newSink();
  addPavingPolygon(pavingSink, COURTYARD_OUTLINE, PAVING_Y, PAVING_SCALE, GROUND_TINT);
  addPavingPolygon(pavingSink, GATE_PASSAGE, PAVING_Y, PAVING_SCALE, GROUND_TINT);
  const pavingTextures = pavingTexture();
  const pavingMaterial = new THREE.MeshStandardMaterial({
    map: pavingTextures.map,
    bumpMap: pavingTextures.bumpMap,
    roughnessMap: pavingTextures.roughnessMap,
    bumpScale: 0.035,
    roughness: 1,
    metalness: 0,
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: -10,
    polygonOffsetUnits: -40,
    side: THREE.FrontSide
  });
  addGroundMesh(group, pavingSink, pavingMaterial, 'castle-paving');

  const grassSink = newSink();
  addCap(grassSink, ringOf(-10, -5, 13, 64), GRASS_Y, GROUND_TINT, true);
  const grassTextures = grassTexture();
  const grassMaterial = new THREE.MeshStandardMaterial({
    map: grassTextures.map,
    bumpMap: grassTextures.bumpMap,
    roughnessMap: grassTextures.roughnessMap,
    bumpScale: 0.05,
    roughness: 1,
    metalness: 0,
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: -12,
    polygonOffsetUnits: -48,
    side: THREE.FrontSide
  });
  addGroundMesh(group, grassSink, grassMaterial, 'castle-grass');

  const propsSink = newSink();
  const propRings = addProps(propsSink);
  addMesh(group, propsSink, timberMaterial, 'castle-props');

  const update = createFlag(group);

  orderGroundLayers(group);

  return {
    group,
    solids: [
      { p: CASTLE_RING },
      ...propRings.map(ring => ({ p: ring }))
    ],
    gate: { x: -10.3, z: -48.3 },
    courtyard: { x: -10, z: -5 },
    update
  };
}
