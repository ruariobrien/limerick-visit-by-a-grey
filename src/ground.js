import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pavingTexture, grassTexture, stoneTexture } from './textures.js';
import { createWaterCut } from './water-cut.js';
import { cityWallPieces } from './city-walls.js';
import { distToSegment } from './collision.js';
import { stepEntrances } from './river-steps-logic.js';

const PAVING_UV_METRES = 8;
const GRASS_UV_METRES = 4;
const STONE_UV_METRES = 4;
const SURROUND_WIDTH = 1500;
const TREE_TILE_SIZE = 400;
const QUAY_DEPTH = 6;
const KERB_WIDTH = 0.5;
const KERB_HEIGHT = 0.12;
const KERB_SAMPLE_SPACING = 0.5;
const KERB_MIN_LENGTH = 0.5;
const KERB_ROAD_MARGIN = 0.3;
const KERB_TEST_OFFSET = KERB_WIDTH / 2;
const WALL_HEIGHT = 4.5;
const BATTLEMENT_HEIGHT = 0.75;
const BATTLEMENT_PITCH = 1.2;
const TAU = Math.PI * 2;
const UP = [0, 1, 0];
const DOWN = [0, -1, 0];
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const QUAY_WALL_TINT = new THREE.Color().setRGB(1.35, 1.42, 1.5);
const QUAY_KERB_TINT = new THREE.Color().setRGB(1.9, 1.95, 2.0);
const MEDIEVAL_WALL_TINT = new THREE.Color().setRGB(1.15, 1.2, 1.25);

const CROWN_BOTTOM = 0.43;
const CROWN_LAYOUTS = [
  [
    [0, 0.72, 0, 0.28],
    [-0.18, 0.66, 0.04, 0.22],
    [0.17, 0.67, -0.06, 0.23],
    [0.02, 0.58, 0.17, 0.21],
    [-0.03, 0.82, -0.12, 0.20]
  ],
  [
    [0, 0.76, 0, 0.25],
    [-0.15, 0.68, -0.08, 0.21],
    [0.16, 0.70, 0.07, 0.22],
    [-0.04, 0.60, 0.16, 0.20],
    [0.08, 0.86, -0.10, 0.19],
    [-0.12, 0.82, 0.10, 0.18]
  ],
  [
    [0, 0.70, 0, 0.26],
    [-0.22, 0.68, 0.02, 0.20],
    [0.22, 0.68, -0.02, 0.20],
    [-0.08, 0.62, 0.19, 0.19],
    [0.10, 0.62, -0.19, 0.19],
    [0.02, 0.84, 0.08, 0.18],
    [-0.04, 0.80, -0.13, 0.17]
  ]
];

const GREEN_TINTS = {
  wood: 0.72,
  woods: 0.72,
  forest: 0.72,
  cemetery: 0.86,
  garden: 0.90,
  grass: 0.88,
  grassland: 1.04,
  recreation_ground: 0.96,
  scrub: 0.78,
  park: 0.96,
  pitch: 1.12,
  pitches: 1.12
};

let materialLibrary = null;
let treeGeometryLibrary = null;

function isPoint(point) {
  return Array.isArray(point) && point.length >= 2 &&
    Number.isFinite(point[0]) && Number.isFinite(point[1]);
}

function samePoint(a, b) {
  return a[0] === b[0] && a[1] === b[1];
}

function signedArea(ring) {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area / 2;
}

function cleanRing(raw) {
  if (!Array.isArray(raw)) return null;
  const points = [];
  for (const point of raw) {
    if (!isPoint(point)) return null;
    const clean = [point[0], point[1]];
    if (points.length > 0 && samePoint(points[points.length - 1], clean)) continue;
    points.push(clean);
  }
  if (points.length > 1 && samePoint(points[0], points[points.length - 1])) points.pop();
  return points.length >= 3 ? points : null;
}

function readBounds(raw) {
  if (!Array.isArray(raw) || raw.length < 4 || !raw.slice(0, 4).every(Number.isFinite)) return null;
  let [xmin, zmin, xmax, zmax] = raw;
  if (xmin > xmax) [xmin, xmax] = [xmax, xmin];
  if (zmin > zmax) [zmin, zmax] = [zmax, zmin];
  const width = xmax - xmin;
  const depth = zmax - zmin;
  if (!Number.isFinite(width) || !Number.isFinite(depth) || width <= 0 || depth <= 0) return null;
  return [xmin, zmin, xmax, zmax];
}

function boundsRing(bounds) {
  const [xmin, zmin, xmax, zmax] = bounds;
  return [
    [xmin, zmin], [xmax, zmin], [xmax, zmax], [xmin, zmax]
  ];
}

function randomGenerator(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function hashSeed(value) {
  let x = value >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

function treeSeed(x, z, index) {
  const xi = Math.round(x * 1000) | 0;
  const zi = Math.round(z * 1000) | 0;
  return hashSeed((Math.imul(xi, 0x1f123bb5) ^
    Math.imul(zi, 0x5f356495) ^
    Math.imul(index + 1, 0x9e3779b1)) >>> 0);
}

function choiceRandom(seed, salt) {
  return randomGenerator(hashSeed((seed ^ Math.imul(salt, 0x9e3779b1)) >>> 0));
}

function unitNormal(normal) {
  if (!Array.isArray(normal) || normal.length < 3 || !normal.slice(0, 3).every(Number.isFinite)) return null;
  const length = Math.hypot(normal[0], normal[1], normal[2]);
  if (!(length > 0) || !Number.isFinite(length)) return null;
  return [normal[0] / length, normal[1] / length, normal[2] / length];
}

function makeBuilder() {
  return { positions: [], normals: [], uvs: [], colors: [] };
}

function addTriangle(builder, a, b, c, normal, ua, ub, uc, colour) {
  const values = [...a, ...b, ...c, ...ua, ...ub, ...uc];
  if (!values.every(Number.isFinite)) return;
  const n = unitNormal(normal);
  if (n === null) return;

  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const abz = b[2] - a[2];
  const acx = c[0] - a[0];
  const acy = c[1] - a[1];
  const acz = c[2] - a[2];
  const crossX = aby * acz - abz * acy;
  const crossY = abz * acx - abx * acz;
  const crossZ = abx * acy - aby * acx;
  const crossLength = Math.hypot(crossX, crossY, crossZ);
  if (!(crossLength > 0) || !Number.isFinite(crossLength)) return;
  const facing = crossX * n[0] + crossY * n[1] + crossZ * n[2];
  if (!Number.isFinite(facing) || facing === 0) return;
  if (facing < 0) {
    [b, c] = [c, b];
    [ub, uc] = [uc, ub];
  }

  builder.positions.push(
    a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]
  );
  builder.normals.push(
    n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]
  );
  builder.uvs.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
  const rgb = colour && Number.isFinite(colour.r) && Number.isFinite(colour.g) && Number.isFinite(colour.b)
    ? [colour.r, colour.g, colour.b]
    : [1, 1, 1];
  for (let i = 0; i < 3; i++) builder.colors.push(rgb[0], rgb[1], rgb[2]);
}

function float32Attribute(values, itemSize) {
  const attribute = new THREE.Float32BufferAttribute(values, itemSize);
  if (!attribute.array.every(Number.isFinite)) {
    throw new Error('Ground geometry contains non-finite values.');
  }
  return attribute;
}

function finishGeometry(builder) {
  if (builder.positions.length === 0) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', float32Attribute(builder.positions, 3));
  geometry.setAttribute('normal', float32Attribute(builder.normals, 3));
  geometry.setAttribute('uv', float32Attribute(builder.uvs, 2));
  geometry.setAttribute('color', float32Attribute(builder.colors, 3));
  return geometry;
}

function worldUV(point, scale) {
  return [point[0] / scale, point[2] / scale];
}

function addFlatPieces(builder, pieces, y, uvMetres, colour) {
  if (!Array.isArray(pieces)) return;
  for (const piece of pieces) {
    const ring = cleanRing(piece);
    if (ring === null) continue;
    const area = signedArea(ring);
    if (!Number.isFinite(area) || area === 0) continue;
    if (area > 0) ring.reverse();
    const a = [ring[0][0], y, ring[0][1]];
    for (let i = 1; i + 1 < ring.length; i++) {
      const b = [ring[i][0], y, ring[i][1]];
      const c = [ring[i + 1][0], y, ring[i + 1][1]];
      addTriangle(builder, a, b, c, UP,
        worldUV(a, uvMetres), worldUV(b, uvMetres), worldUV(c, uvMetres), colour);
    }
  }
}

function addWallQuad(builder, a, b, bottom, top, normal, uvMetres, colour) {
  if (!isPoint(a) || !isPoint(b) || !Number.isFinite(bottom) || !Number.isFinite(top) || top <= bottom) return;
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const length = Math.hypot(dx, dz);
  if (!(length > 0) || !Number.isFinite(length)) return;
  const n = unitNormal(normal);
  if (n === null) return;

  const aBottom = [a[0], bottom, a[1]];
  const aTop = [a[0], top, a[1]];
  const bTop = [b[0], top, b[1]];
  const bBottom = [b[0], bottom, b[1]];
  const aBottomUV = [0, bottom / uvMetres];
  const aTopUV = [0, top / uvMetres];
  const bTopUV = [length / uvMetres, top / uvMetres];
  const bBottomUV = [length / uvMetres, bottom / uvMetres];
  addTriangle(builder, aBottom, aTop, bTop, n, aBottomUV, aTopUV, bTopUV, colour);
  addTriangle(builder, aBottom, bTop, bBottom, n, aBottomUV, bTopUV, bBottomUV, colour);
}

function addPrism(builder, rawRing, bottom, top, uvMetres, colour) {
  const ring = cleanRing(rawRing);
  if (ring === null || !Number.isFinite(bottom) || !Number.isFinite(top) || top <= bottom) return;
  const area = signedArea(ring);
  if (!Number.isFinite(area) || area === 0) return;
  if (area < 0) ring.reverse();

  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    if (!(length > 0) || !Number.isFinite(length)) continue;
    addWallQuad(builder, a, b, bottom, top, [dz / length, 0, -dx / length], uvMetres, colour);
  }

  const first = [ring[0][0], top, ring[0][1]];
  const firstBottom = [ring[0][0], bottom, ring[0][1]];
  for (let i = 1; i + 1 < ring.length; i++) {
    const second = [ring[i][0], top, ring[i][1]];
    const third = [ring[i + 1][0], top, ring[i + 1][1]];
    addTriangle(builder, first, second, third, UP,
      worldUV(first, uvMetres), worldUV(second, uvMetres), worldUV(third, uvMetres), colour);
    const secondBottom = [ring[i][0], bottom, ring[i][1]];
    const thirdBottom = [ring[i + 1][0], bottom, ring[i + 1][1]];
    addTriangle(builder, firstBottom, secondBottom, thirdBottom, DOWN,
      worldUV(firstBottom, uvMetres), worldUV(secondBottom, uvMetres), worldUV(thirdBottom, uvMetres), colour);
  }
}

function texturedMaterial(textures, colour, bumpScale) {
  return new THREE.MeshStandardMaterial({
    color: colour,
    map: textures.map,
    bumpMap: textures.bumpMap,
    roughnessMap: textures.roughnessMap,
    bumpScale,
    roughness: 1,
    metalness: 0,
    vertexColors: true,
    flatShading: false,
    side: THREE.FrontSide
  });
}

function getMaterials() {
  if (materialLibrary !== null) return materialLibrary;
  const paving = pavingTexture();
  const grass = grassTexture();
  const stone = stoneTexture();
  const greens = texturedMaterial(grass, 0xffffff, 0.06);
  greens.polygonOffset = true;
  greens.polygonOffsetFactor = -2;
  greens.polygonOffsetUnits = -8;
  materialLibrary = {
    paving: texturedMaterial(paving, 0xffffff, 0.035),
    grass: texturedMaterial(grass, 0xffffff, 0.06),
    greens,
    quay: texturedMaterial(stone, 0xffffff, 0.035),
    medieval: texturedMaterial(stone, 0xffffff, 0.04)
  };
  return materialLibrary;
}

function greenTint(kind) {
  const key = typeof kind === 'string' ? kind.toLowerCase() : '';
  const factor = GREEN_TINTS[key] ?? 1;
  return new THREE.Color(0xffffff).multiplyScalar(factor);
}

function pointBox(points) {
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const point of points) {
    if (!isPoint(point)) continue;
    minX = Math.min(minX, point[0]);
    maxX = Math.max(maxX, point[0]);
    minZ = Math.min(minZ, point[1]);
    maxZ = Math.max(maxZ, point[1]);
  }
  if (minX === Infinity) return null;
  return { minX, minZ, maxX, maxZ };
}

function growBox(box, amount) {
  return {
    minX: box.minX - amount,
    minZ: box.minZ - amount,
    maxX: box.maxX + amount,
    maxZ: box.maxZ + amount
  };
}

function boxesTouch(a, b) {
  return a.minX <= b.maxX && a.maxX >= b.minX &&
    a.minZ <= b.maxZ && a.maxZ >= b.minZ;
}

function prepareRoads(rawRoads) {
  const roads = [];
  const source = Array.isArray(rawRoads) ? rawRoads : [];
  for (const raw of source) {
    if (raw == null || !Array.isArray(raw.p)) continue;
    const box = pointBox(raw.p);
    if (box === null) continue;
    const width = Number.isFinite(raw.w) ? Math.max(0, raw.w) : 0;
    const clearance = width / 2 + KERB_ROAD_MARGIN;
    const segments = [];
    for (let i = 0; i + 1 < raw.p.length; i++) {
      const a = raw.p[i];
      const b = raw.p[i + 1];
      if (!isPoint(a) || !isPoint(b)) continue;
      segments.push({ a: [a[0], a[1]], b: [b[0], b[1]] });
    }
    if (segments.length === 0 && raw.p.length === 1 && isPoint(raw.p[0])) {
      const point = raw.p[0];
      segments.push({ a: [point[0], point[1]], b: [point[0], point[1]] });
    }
    if (segments.length === 0) continue;
    roads.push({ segments, clearance, box: growBox(box, clearance) });
  }
  return roads;
}

function kerbPointClear(point, roads) {
  for (const road of roads) {
    for (const segment of road.segments) {
      const distance = distToSegment(
        point[0], point[1], segment.a[0], segment.a[1], segment.b[0], segment.b[1]
      );
      if (!(distance >= road.clearance)) return false;
    }
  }
  return true;
}

function addKerbRuns(builder, a, b, landNormal, length, roads) {
  const intervals = Math.max(1, Math.ceil(length / KERB_SAMPLE_SPACING));
  if (!Number.isFinite(intervals)) return;
  const edgeBox = growBox(pointBox([a, b]), KERB_TEST_OFFSET);
  const nearbyRoads = roads.filter(road => boxesTouch(road.box, edgeBox));
  const samples = [];
  for (let i = 0; i <= intervals; i++) {
    let point;
    if (i === 0) {
      point = a;
    } else if (i === intervals) {
      point = b;
    } else {
      const t = i / intervals;
      point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    const middle = [
      point[0] + landNormal[0] * KERB_TEST_OFFSET,
      point[1] + landNormal[2] * KERB_TEST_OFFSET
    ];
    samples.push({ point, clear: kerbPointClear(middle, nearbyRoads) });
  }

  let runStart = -1;
  for (let i = 0; i <= samples.length; i++) {
    const clear = i < samples.length && samples[i].clear;
    if (clear) {
      if (runStart === -1) runStart = i;
      continue;
    }
    if (runStart === -1) continue;

    const first = samples[runStart].point;
    const last = samples[i - 1].point;
    const runLength = Math.hypot(last[0] - first[0], last[1] - first[1]);
    if (Number.isFinite(runLength) && runLength >= KERB_MIN_LENGTH) {
      const kerb = [
        first,
        last,
        [last[0] + landNormal[0] * KERB_WIDTH, last[1] + landNormal[2] * KERB_WIDTH],
        [first[0] + landNormal[0] * KERB_WIDTH, first[1] + landNormal[2] * KERB_WIDTH]
      ];
      addPrism(builder, kerb, 0, KERB_HEIGHT, STONE_UV_METRES, QUAY_KERB_TINT);
    }
    runStart = -1;
  }
}

function addQuay(builder, edge, roads = []) {
  if (edge == null || !isPoint(edge.a) || !isPoint(edge.b)) return;
  const a = edge.a;
  const b = edge.b;
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const length = Math.hypot(dx, dz);
  if (!(length > 0) || !Number.isFinite(length)) return;

  // Water rings are normalised with positive area, so this normal points
  // into the water rather than away from it.
  const waterNormal = [-dz / length, 0, dx / length];
  const landNormal = [dz / length, 0, -dx / length];
  addWallQuad(builder, a, b, -QUAY_DEPTH, 0, waterNormal, STONE_UV_METRES, QUAY_WALL_TINT);
  addKerbRuns(builder, a, b, landNormal, length, Array.isArray(roads) ? roads : []);
}

function addMedievalPiece(builder, piece) {
  if (piece == null || !isPoint(piece.a) || !isPoint(piece.b) || !Array.isArray(piece.p)) return;
  const ring = cleanRing(piece.p);
  if (ring === null) return;
  const a = piece.a;
  const b = piece.b;
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const length = Math.hypot(dx, dz);
  if (!(length > 0) || !Number.isFinite(length)) return;
  const ux = dx / length;
  const uz = dz / length;
  const nx = dz / length;
  const nz = -dx / length;
  const across = ring.map(point => (point[0] - a[0]) * nx + (point[1] - a[1]) * nz);
  const minAcross = Math.min(...across);
  const maxAcross = Math.max(...across);
  const width = maxAcross - minAcross;
  if (!(width > 0) || !Number.isFinite(width)) return;

  // The walkway is the top of the solid 4.5 m block. Merlons leave the
  // central strip open between the two long sides.
  addPrism(builder, ring, 0, WALL_HEIGHT, STONE_UV_METRES, MEDIEVAL_WALL_TINT);

  const count = Math.max(1, Math.floor(length / BATTLEMENT_PITCH));
  const pitch = length / count;
  const merlonLength = Math.min(0.65, pitch * 0.62);
  const merlonWidth = Math.min(0.32, width * 0.24);
  const halfLength = merlonLength / 2;
  const halfWidth = merlonWidth / 2;
  const pointAt = (along, acrossPosition) => [
    a[0] + ux * along + nx * acrossPosition,
    a[1] + uz * along + nz * acrossPosition
  ];

  for (const side of [minAcross + halfWidth, maxAcross - halfWidth]) {
    for (let i = 0; i < count; i++) {
      const centre = (i + 0.5) * pitch;
      const footprint = [
        pointAt(centre - halfLength, side - halfWidth),
        pointAt(centre + halfLength, side - halfWidth),
        pointAt(centre + halfLength, side + halfWidth),
        pointAt(centre - halfLength, side + halfWidth)
      ];
      addPrism(builder, footprint, WALL_HEIGHT, WALL_HEIGHT + BATTLEMENT_HEIGHT, STONE_UV_METRES, MEDIEVAL_WALL_TINT);
    }
  }
}

function makeCrown(layout, shapeIndex) {
  const lobes = layout.map((spec, lobeIndex) => {
    const [x, y, z, radius] = spec;
    const lobe = new THREE.IcosahedronGeometry(radius, 1);
    const position = lobe.getAttribute('position');
    const normal = lobe.getAttribute('normal');
    for (let i = 0; i < position.count; i++) {
      const px = position.getX(i);
      const py = position.getY(i);
      const pz = position.getZ(i);
      const deformation = 1 +
        0.065 * Math.sin(px * 37 + py * 23 + shapeIndex * 1.7 + lobeIndex) +
        0.035 * Math.cos(pz * 41 - py * 19 + lobeIndex * 2.3);
      const dx = px * deformation;
      const dy = py * deformation;
      const dz = pz * deformation;
      position.setXYZ(i, dx, dy, dz);
      const length = Math.hypot(dx, dy, dz);
      normal.setXYZ(i, dx / length, dy / length, dz / length);
    }
    lobe.translate(x, y, z);
    return lobe;
  });

  const crown = mergeGeometries(lobes, false);
  if (crown === null) throw new Error('Could not merge tree crown geometry.');
  crown.computeBoundingBox();
  const box = crown.boundingBox;
  const height = box.max.y - box.min.y;
  if (!(height > 1e-6) || !Number.isFinite(height)) throw new Error('Invalid tree crown bounds.');
  const scale = (1 - CROWN_BOTTOM) / height;
  crown.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
  crown.scale(scale, scale, scale);
  crown.translate(0, CROWN_BOTTOM, 0);
  crown.normalizeNormals();
  return crown;
}

function getTreeGeometries() {
  if (treeGeometryLibrary !== null) return treeGeometryLibrary;
  const trunk = new THREE.CylinderGeometry(0.025, 0.04, 0.52, 7, 1, false);
  trunk.translate(0, 0.26, 0);
  treeGeometryLibrary = {
    trunk,
    crowns: CROWN_LAYOUTS.map((layout, index) => makeCrown(layout, index))
  };
  return treeGeometryLibrary;
}

function makeTreeTiles(rawTrees) {
  const tiles = new Map();
  for (let index = 0; index < rawTrees.length; index++) {
    const point = rawTrees[index];
    if (!isPoint(point)) continue;
    const x = point[0];
    const z = point[1];
    const seed = treeSeed(x, z, index);
    const height = 6 + choiceRandom(seed, 0x13579bdf)() * 5;
    const width = 0.82 + choiceRandom(seed, 0x2468ace0)() * 0.36;
    const rotation = choiceRandom(seed, 0x31415926)() * TAU;
    const tintMix = choiceRandom(seed, 0x27182818)();
    const shape = Math.floor(choiceRandom(seed, 0x6a09e667)() * CROWN_LAYOUTS.length);
    const colour = new THREE.Color(0x2f6b32).lerp(new THREE.Color(0x6b9b45), tintMix);
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(x, 0, z),
      new THREE.Quaternion().setFromAxisAngle(Y_AXIS, rotation),
      new THREE.Vector3(height * width, height, height * width)
    );
    const tileX = Math.floor(x / TREE_TILE_SIZE);
    const tileZ = Math.floor(z / TREE_TILE_SIZE);
    const key = `${tileX},${tileZ}`;
    if (!tiles.has(key)) tiles.set(key, { x: tileX, z: tileZ, records: [] });
    tiles.get(key).records.push({ matrix, colour, shape });
  }
  return Array.from(tiles.values());
}

function prepareInstancedMesh(mesh) {
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (typeof mesh.computeBoundingSphere === 'function') mesh.computeBoundingSphere();
  return mesh;
}

function addTrees(group, tiles) {
  const geometries = getTreeGeometries();
  const trunkMaterial = new THREE.MeshStandardMaterial({
    color: 0x5a4630,
    roughness: 1,
    metalness: 0,
    flatShading: false,
    side: THREE.FrontSide
  });
  const crownMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0,
    flatShading: false,
    side: THREE.FrontSide
  });

  for (const tile of tiles) {
    const tileGroup = new THREE.Group();
    tileGroup.name = `trees-tile-${tile.x}-${tile.z}`;
    const trunk = new THREE.InstancedMesh(
      geometries.trunk, trunkMaterial, tile.records.length
    );
    trunk.name = `trees-tile-${tile.x}-${tile.z}-trunks`;
    for (let i = 0; i < tile.records.length; i++) trunk.setMatrixAt(i, tile.records[i].matrix);
    prepareInstancedMesh(trunk);
    tileGroup.add(trunk);

    for (let shape = 0; shape < geometries.crowns.length; shape++) {
      const records = tile.records.filter(record => record.shape === shape);
      if (records.length === 0) continue;
      const crown = new THREE.InstancedMesh(geometries.crowns[shape], crownMaterial, records.length);
      crown.name = `trees-tile-${tile.x}-${tile.z}-crown-${shape}`;
      for (let i = 0; i < records.length; i++) {
        crown.setMatrixAt(i, records[i].matrix);
        crown.setColorAt(i, records[i].colour);
      }
      prepareInstancedMesh(crown);
      tileGroup.add(crown);
    }
    group.add(tileGroup);
  }
}

function addStaticMesh(group, name, geometry, material, castShadow = false) {
  if (geometry === null) return;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  group.add(mesh);
}

export function buildGround(city) {
  const source = city !== null && typeof city === 'object' ? city : {};
  const group = new THREE.Group();
  group.name = 'ground';
  const bounds = readBounds(source.bounds);
  const waterCut = createWaterCut(source.water, bounds || []);

  const groundPieces = bounds === null ? [] : waterCut.cut(boundsRing(bounds));
  const groundBuilder = makeBuilder();
  addFlatPieces(groundBuilder, groundPieces, 0, PAVING_UV_METRES);
  const groundGeometry = finishGeometry(groundBuilder);

  const surroundBuilder = makeBuilder();
  if (bounds !== null) {
    const [xmin, zmin, xmax, zmax] = bounds;
    const rectangles = [
      [
        [xmin - SURROUND_WIDTH, zmin - SURROUND_WIDTH],
        [xmin, zmin - SURROUND_WIDTH],
        [xmin, zmax + SURROUND_WIDTH],
        [xmin - SURROUND_WIDTH, zmax + SURROUND_WIDTH]
      ],
      [
        [xmax, zmin - SURROUND_WIDTH],
        [xmax + SURROUND_WIDTH, zmin - SURROUND_WIDTH],
        [xmax + SURROUND_WIDTH, zmax + SURROUND_WIDTH],
        [xmax, zmax + SURROUND_WIDTH]
      ],
      [
        [xmin, zmin - SURROUND_WIDTH],
        [xmax, zmin - SURROUND_WIDTH],
        [xmax, zmin],
        [xmin, zmin]
      ],
      [
        [xmin, zmax],
        [xmax, zmax],
        [xmax, zmax + SURROUND_WIDTH],
        [xmin, zmax + SURROUND_WIDTH]
      ]
    ];
    for (const rectangle of rectangles) addFlatPieces(surroundBuilder, [rectangle], 0, GRASS_UV_METRES);
  }
  const surroundGeometry = finishGeometry(surroundBuilder);

  const greensBuilder = makeBuilder();
  const greens = Array.isArray(source.greens) ? source.greens : [];
  for (const green of greens) {
    if (green == null || !Array.isArray(green.p)) continue;
    addFlatPieces(greensBuilder, waterCut.cut(green.p), 0.005, GRASS_UV_METRES, greenTint(green.k));
  }
  const greensGeometry = finishGeometry(greensBuilder);

  const quayBuilder = makeBuilder();
  const roads = prepareRoads([
    ...(Array.isArray(source.roads) ? source.roads : []),
    ...stepEntrances()
  ]);
  for (const edge of waterCut.quayEdges()) addQuay(quayBuilder, edge, roads);
  const quayGeometry = finishGeometry(quayBuilder);

  const medievalBuilder = makeBuilder();
  for (const piece of cityWallPieces(source)) addMedievalPiece(medievalBuilder, piece);
  const medievalGeometry = finishGeometry(medievalBuilder);

  const needsMaterials = groundGeometry !== null || surroundGeometry !== null ||
    greensGeometry !== null || quayGeometry !== null || medievalGeometry !== null;
  const materials = needsMaterials ? getMaterials() : null;
  addStaticMesh(group, 'ground-paving', groundGeometry, materials?.paving);
  addStaticMesh(group, 'surrounding-grass', surroundGeometry, materials?.grass);
  addStaticMesh(group, 'quay-walls-and-kerbs', quayGeometry, materials?.quay, true);
  addStaticMesh(group, 'greens', greensGeometry, materials?.greens);
  addStaticMesh(group, 'medieval-walls', medievalGeometry, materials?.medieval, true);

  const rawTrees = Array.isArray(source.trees) ? source.trees : [];
  const tiles = makeTreeTiles(rawTrees);
  if (tiles.length > 0) addTrees(group, tiles);
  return group;
}
