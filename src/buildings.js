import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { facadeTexture, roofTexture, stoneTexture } from './textures.js';

const TILE_SIZE = 200;
const BAY_METRES = 3.2;
const FACADE_METRES = 12.8;
const ROOF_UV_METRES = 4;
const UP = [0, 1, 0];
const DOWN = [0, -1, 0];
const TAU = Math.PI * 2;

const RENDER_COLOURS = [
  0xf2e6c9, // cream
  0xb7c5a5, // sage
  0xb9cdd0, // pale blue
  0xd7b77a, // ochre
  0xd79a8c, // terracotta pink
  0xf4f1e8  // white
];

let materialLibrary = null;

function isPoint(point) {
  return Array.isArray(point) && point.length >= 2 &&
    Number.isFinite(point[0]) && Number.isFinite(point[1]);
}

function samePoint(a, b) {
  return Math.abs(a[0] - b[0]) < 1e-8 && Math.abs(a[1] - b[1]) < 1e-8;
}

function finiteNumber(value, fallback) {
  try {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  } catch {
    return fallback;
  }
}

function cleanRing(raw) {
  if (!Array.isArray(raw)) return null;
  const points = [];
  for (const point of raw) {
    if (!isPoint(point)) continue;
    const cleaned = [point[0], point[1]];
    if (points.length === 0 || !samePoint(points[points.length - 1], cleaned)) points.push(cleaned);
  }
  if (points.length > 1 && samePoint(points[0], points[points.length - 1])) points.pop();
  return points.length >= 3 ? points : null;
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

function normalisedRing(raw, outer) {
  const ring = cleanRing(raw);
  if (ring === null) return null;
  const area = signedArea(ring);
  if (!Number.isFinite(area) || Math.abs(area) < 1e-7) return null;
  if ((outer && area < 0) || (!outer && area > 0)) ring.reverse();
  return ring;
}

function prepareFootprint(raw) {
  if (raw == null || !Array.isArray(raw.p)) return null;
  const outer = normalisedRing(raw.p, true);
  if (outer === null) return null;
  const holes = [];
  if (Array.isArray(raw.holes)) {
    for (const hole of raw.holes) {
      const cleaned = normalisedRing(hole, false);
      if (cleaned !== null) holes.push(cleaned);
    }
  }
  return { outer, holes };
}

function distance(a, b) {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

function midpoint(a, b) {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

function ringCentre(ring) {
  let x = 0;
  let z = 0;
  for (const point of ring) {
    x += point[0];
    z += point[1];
  }
  return [x / ring.length, z / ring.length];
}

function tileForRing(ring) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const point of ring) {
    minX = Math.min(minX, point[0]);
    maxX = Math.max(maxX, point[0]);
    minZ = Math.min(minZ, point[1]);
    maxZ = Math.max(maxZ, point[1]);
  }
  const tileX = Math.floor((minX + maxX) / (2 * TILE_SIZE));
  const tileZ = Math.floor((minZ + maxZ) / (2 * TILE_SIZE));
  return `${tileX},${tileZ}`;
}

function buildingSeed(raw, index) {
  if (raw.id != null) {
    const numeric = finiteNumber(raw.id, NaN);
    if (!Number.isNaN(numeric)) return Math.trunc(numeric) >>> 0;
    let hash = 2166136261;
    for (let i = 0; i < String(raw.id).length; i++) {
      hash = Math.imul(hash ^ String(raw.id).charCodeAt(i), 16777619);
    }
    return hash >>> 0;
  }
  return (index + 1) >>> 0;
}

function mixSeed(seed, salt) {
  let value = (seed ^ salt) >>> 0;
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return (value ^ (value >>> 16)) >>> 0;
}

function seededRemainder(seed, salt, modulus) {
  return mixSeed(seed, salt) % modulus;
}

function styleForBuilding(raw, seed) {
  const kind = String(raw.k || '').toLowerCase();
  if (['church', 'cathedral', 'chapel'].includes(kind)) return 'limestone';
  if (['retail', 'commercial', 'office', 'hotel', 'apartments'].includes(kind)) {
    return ['brick', 'render', 'modern'][seededRemainder(seed, 0x9e3779b9, 3)];
  }
  if (kind.includes('house') || ['terrace', 'bungalow', 'residential', 'detached', 'semi', 'semidetached'].includes(kind)) {
    return seededRemainder(seed, 0x85ebca6b, 2) === 0 ? 'brick' : 'render';
  }
  return ['brick', 'limestone', 'render'][seededRemainder(seed, 0xc2b2ae35, 3)];
}

function buildingColour(seed, style) {
  if (style === 'render') {
    const colour = seededRemainder(seed, 0x27d4eb2f, RENDER_COLOURS.length);
    return new THREE.Color(RENDER_COLOURS[colour]);
  }
  const brightness = 0.88 + seededRemainder(seed, 0x165667b1, 13) / 13 * 0.12;
  return new THREE.Color(0xffffff).multiplyScalar(brightness);
}

function roofColour(seed) {
  const brightness = 0.88 + seededRemainder(seed, 0xd3a2646c, 11) / 11 * 0.12;
  return new THREE.Color(0xffffff).multiplyScalar(brightness);
}

function newSink() {
  return { positions: [], normals: [], uvs: [], colours: [] };
}

function addTriangle(sink, a, b, c, uvA, uvB, uvC, colour, hint = null, normals = null) {
  let ux = b[0] - a[0];
  let uy = b[1] - a[1];
  let uz = b[2] - a[2];
  let vx = c[0] - a[0];
  let vy = c[1] - a[1];
  let vz = c[2] - a[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  let length = Math.hypot(nx, ny, nz);
  if (length < 1e-10) return;

  if (hint !== null && nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) {
    [b, c] = [c, b];
    [uvB, uvC] = [uvC, uvB];
    if (normals !== null) [normals[1], normals[2]] = [normals[2], normals[1]];
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }
  const faceNormal = [nx / length, ny / length, nz / length];
  const points = [a, b, c];
  const uvs = [uvA, uvB, uvC];
  const vertexNormals = normals === null ? [faceNormal, faceNormal, faceNormal] : normals;
  for (let i = 0; i < 3; i++) {
    sink.positions.push(points[i][0], points[i][1], points[i][2]);
    sink.normals.push(vertexNormals[i][0], vertexNormals[i][1], vertexNormals[i][2]);
    sink.uvs.push(uvs[i][0], uvs[i][1]);
    sink.colours.push(colour.r, colour.g, colour.b);
  }
}

function addFacadeWall(sink, a, b, height, colour) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const length = Math.hypot(dx, dz);
  if (length < 1e-8 || height <= 0) return;
  const outward = [dz / length, 0, -dx / length];
  let u0;
  let u1;
  if (length < 2) {
    // This part of every facade is a blank vertical strip between window bays.
    u0 = 0.002;
    u1 = 0.028;
  } else {
    const bays = Math.max(1, Math.round(length / BAY_METRES));
    u0 = 0;
    u1 = bays * BAY_METRES / FACADE_METRES;
  }
  const storeys = Math.max(1, Math.round(height / BAY_METRES));
  const v1 = storeys * BAY_METRES / FACADE_METRES;
  const bottomA = [a[0], 0, a[1]];
  const bottomB = [b[0], 0, b[1]];
  const topA = [a[0], height, a[1]];
  const topB = [b[0], height, b[1]];
  addTriangle(sink, bottomA, topA, topB, [u0, 0], [u0, v1], [u1, v1], colour, outward);
  addTriangle(sink, bottomA, topB, bottomB, [u0, 0], [u1, v1], [u1, 0], colour, outward);
}

function addTexturedWall(sink, a, b, y0, y1, colour, uvMetres) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const length = Math.hypot(dx, dz);
  if (length < 1e-8 || y1 <= y0) return;
  const outward = [dz / length, 0, -dx / length];
  const bottomA = [a[0], y0, a[1]];
  const bottomB = [b[0], y0, b[1]];
  const topA = [a[0], y1, a[1]];
  const topB = [b[0], y1, b[1]];
  const u1 = length / uvMetres;
  const v0 = y0 / uvMetres;
  const v1 = y1 / uvMetres;
  addTriangle(sink, bottomA, topA, topB, [0, v0], [0, v1], [u1, v1], colour, outward);
  addTriangle(sink, bottomA, topB, bottomB, [0, v0], [u1, v1], [u1, v0], colour, outward);
}

function addFlatTriangle(sink, vertices, y, colour, upward = true, uvMetres = ROOF_UV_METRES) {
  const points = vertices.map(point => [point[0], y, point[1]]);
  const uvs = vertices.map(point => [point[0] / uvMetres, point[1] / uvMetres]);
  addTriangle(sink, points[0], points[1], points[2], uvs[0], uvs[1], uvs[2], colour, upward ? UP : DOWN);
}

function triangulateFootprint(footprint) {
  const contour = footprint.outer.map(point => new THREE.Vector2(point[0], point[1]));
  const holes = footprint.holes.map(hole => hole.map(point => new THREE.Vector2(point[0], point[1])));
  let faces;
  try {
    faces = THREE.ShapeUtils.triangulateShape(contour, holes);
  } catch {
    return null;
  }
  // ShapeUtils may remove a repeated endpoint in place. Build the public
  // vertex array only after triangulation so its indices match these arrays.
  const vertices = contour.map(point => [point.x, point.y]);
  for (const hole of holes) {
    vertices.push(...hole.map(point => [point.x, point.y]));
  }
  return { vertices, faces };
}

function addFlatRoof(sink, footprint, height, colour, thickness = 0) {
  const triangulation = triangulateFootprint(footprint);
  if (triangulation === null) return false;
  for (const face of triangulation.faces) {
    const vertices = face.map(index => triangulation.vertices[index]);
    if (vertices.some(vertex => vertex === undefined)) continue;
    addFlatTriangle(sink, vertices, height, colour, true);
    if (thickness > 0) addFlatTriangle(sink, vertices, height - thickness, colour, false);
  }
  if (thickness > 0) {
    for (const ring of [footprint.outer, ...footprint.holes]) {
      for (let i = 0; i < ring.length; i++) {
        addTexturedWall(sink, ring[i], ring[(i + 1) % ring.length], height - thickness, height, colour, ROOF_UV_METRES);
      }
    }
  }
  return true;
}

function isConvexQuadrilateral(ring) {
  for (let i = 0; i < 4; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % 4];
    const c = ring[(i + 2) % 4];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (cross <= 1e-7) return false;
  }
  return true;
}

function addPitchedRoof(wallSink, roofSink, footprint, height, wallColour, slateColour) {
  const ring = footprint.outer;
  if (footprint.holes.length !== 0 || ring.length !== 4 || height >= 16 || !isConvexQuadrilateral(ring)) return false;
  const lengths = ring.map((point, i) => distance(point, ring[(i + 1) % 4]));
  if (lengths.some(length => length < 1e-6)) return false;
  const ridgeAlongZero = lengths[0] + lengths[2] >= lengths[1] + lengths[3];
  const longEdges = ridgeAlongZero ? [0, 2] : [1, 3];
  const shortEdges = ridgeAlongZero ? [1, 3] : [0, 2];
  const halfSpan = (lengths[shortEdges[0]] + lengths[shortEdges[1]]) / 4;
  if (halfSpan < 0.1) return false;
  const rise = Math.tan(32 * Math.PI / 180) * halfSpan;
  const slopeLength = Math.hypot(halfSpan, rise);

  for (const edgeIndex of longEdges) {
    const a = ring[edgeIndex];
    const b = ring[(edgeIndex + 1) % 4];
    // The ridge endpoints are the midpoints of the two short edges.
    const previousMid = midpoint(ring[(edgeIndex + 3) % 4], ring[edgeIndex]);
    const nextMid = midpoint(ring[(edgeIndex + 1) % 4], ring[(edgeIndex + 2) % 4]);
    const eaveA = [a[0], height, a[1]];
    const eaveB = [b[0], height, b[1]];
    const topA = [previousMid[0], height + rise, previousMid[1]];
    const topB = [nextMid[0], height + rise, nextMid[1]];
    const u1 = lengths[edgeIndex] / ROOF_UV_METRES;
    const v1 = slopeLength / ROOF_UV_METRES;
    addTriangle(roofSink, eaveA, eaveB, topB, [0, 0], [u1, 0], [u1, v1], slateColour, UP);
    addTriangle(roofSink, eaveA, topB, topA, [0, 0], [u1, v1], [0, v1], slateColour, UP);
  }

  for (const edgeIndex of shortEdges) {
    const a = ring[edgeIndex];
    const b = ring[(edgeIndex + 1) % 4];
    const length = lengths[edgeIndex];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const outward = [dz / length, 0, -dx / length];
    const apex = midpoint(a, b);
    const baseA = [a[0], height, a[1]];
    const baseB = [b[0], height, b[1]];
    const top = [apex[0], height + rise, apex[1]];
    addTriangle(wallSink, baseA, baseB, top,
      [0.01, height / FACADE_METRES], [0.01, height / FACADE_METRES], [0.01, (height + rise) / FACADE_METRES],
      wallColour, outward);
  }
  return true;
}

function pointInRing(x, z, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j];
    const b = ring[i];
    if ((a[1] > z) !== (b[1] > z)) {
      const crossingX = a[0] + (z - a[1]) * (b[0] - a[0]) / (b[1] - a[1]);
      if (x < crossingX) inside = !inside;
    }
  }
  return inside;
}

function distanceToSegment(x, z, a, b) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const lengthSquared = dx * dx + dz * dz;
  if (lengthSquared < 1e-12) return Math.hypot(x - a[0], z - a[1]);
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / lengthSquared));
  return Math.hypot(x - (a[0] + t * dx), z - (a[1] + t * dz));
}

function distanceToRing(x, z, ring) {
  let minimum = Infinity;
  for (let i = 0; i < ring.length; i++) {
    minimum = Math.min(minimum, distanceToSegment(x, z, ring[i], ring[(i + 1) % ring.length]));
  }
  return minimum;
}

function ringPostPositions(ring, spacing, inset) {
  const positions = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    if (length < 1e-8) continue;
    const count = Math.max(1, Math.round(length / spacing));
    const inwardX = -dz / length;
    const inwardZ = dx / length;
    for (let j = 0; j < count; j++) {
      const t = (j + 0.5) / count;
      positions.push([
        a[0] + dx * t + inwardX * inset,
        a[1] + dz * t + inwardZ * inset
      ]);
    }
  }
  return positions;
}

function addCylinder(sink, x, z, radius, y0, y1, colour, segments = 8) {
  if (y1 <= y0 || radius <= 0) return;
  const bottom = [];
  const top = [];
  const normals = [];
  for (let i = 0; i < segments; i++) {
    const angle = TAU * i / segments;
    const nx = Math.cos(angle);
    const nz = Math.sin(angle);
    bottom.push([x + radius * nx, y0, z + radius * nz]);
    top.push([x + radius * nx, y1, z + radius * nz]);
    normals.push([nx, 0, nz]);
  }
  for (let i = 0; i < segments; i++) {
    const next = (i + 1) % segments;
    const angle = TAU * (i + 0.5) / segments;
    const hint = [Math.cos(angle), 0, Math.sin(angle)];
    const sideNormals = [normals[i], normals[i], normals[next], normals[next]];
    addTriangle(sink, bottom[i], top[i], top[next],
      [i / segments, y0], [i / segments, y1], [(i + 1) / segments, y1], colour, hint,
      [sideNormals[0], sideNormals[1], sideNormals[2]]);
    addTriangle(sink, bottom[i], top[next], bottom[next],
      [i / segments, y0], [(i + 1) / segments, y1], [(i + 1) / segments, y0], colour, hint,
      [sideNormals[0], sideNormals[2], sideNormals[3]]);
  }
  const centreBottom = [x, y0, z];
  const centreTop = [x, y1, z];
  for (let i = 0; i < segments; i++) {
    const next = (i + 1) % segments;
    addTriangle(sink, centreTop, top[i], top[next], [0.5, 0.5], [0, 0], [1, 0], colour, UP);
    addTriangle(sink, centreBottom, bottom[next], bottom[i], [0.5, 0.5], [1, 0], [0, 0], colour, DOWN);
  }
}

function addSquarePier(sink, x, z, size, height, colour) {
  const half = size / 2;
  const ring = [
    [x - half, z - half], [x + half, z - half],
    [x + half, z + half], [x - half, z + half]
  ];
  for (let i = 0; i < 4; i++) {
    addTexturedWall(sink, ring[i], ring[(i + 1) % 4], 0, height, colour, 2);
  }
  addFlatTriangle(sink, [ring[0], ring[1], ring[2]], height, colour, true, 2);
  addFlatTriangle(sink, [ring[0], ring[2], ring[3]], height, colour, true, 2);
}

function addOpenCanopy(wallBuckets, roofBuckets, tile, footprint, rawHeight, seed) {
  const height = Math.max(3.2, rawHeight);
  const steel = new THREE.Color(0x87919a);
  const slate = roofColour(seed);
  const roofSink = getRoofSink(roofBuckets, tile, 'slate');
  addFlatRoof(roofSink, footprint, height, slate, 0.25);
  const steelSink = getWallSink(wallBuckets, tile, 'steel');
  for (const ring of [footprint.outer, ...footprint.holes]) {
    for (const [x, z] of ringPostPositions(ring, 6, 0.35)) {
      addCylinder(steelSink, x, z, 0.09, 0, height - 0.25, steel);
    }
  }
}

function addArcade(wallBuckets, roofBuckets, tile, footprint, seed) {
  const height = 4.5;
  const stone = new THREE.Color(0xffffff).multiplyScalar(0.9 + seededRemainder(seed, 0x6a09e667, 7) / 7 * 0.1);
  const stoneSink = getWallSink(wallBuckets, tile, 'stone');
  for (const ring of [footprint.outer, ...footprint.holes]) {
    for (const [x, z] of ringPostPositions(ring, 5, 0.4)) {
      addSquarePier(stoneSink, x, z, 0.8, height - 0.25, stone);
    }
  }
  const roofSink = getRoofSink(roofBuckets, tile, 'slate');
  addFlatRoof(roofSink, footprint, height, roofColour(seed), 0.25);
}

function addTent(wallBuckets, roofBuckets, tile, footprint, seed) {
  const ring = footprint.outer;
  const triangulation = triangulateFootprint({ outer: ring, holes: [] });
  if (triangulation === null) return;
  const centre = ringCentre(ring);
  const centreDistance = Math.max(0.5, distanceToRing(centre[0], centre[1], ring));
  const heightAt = (x, z) => {
    const t = Math.min(1, distanceToRing(x, z, ring) / centreDistance);
    const smooth = t * t * (3 - 2 * t);
    return 7 + 6 * smooth;
  };
  const fabric = new THREE.Color(0xe9e2d2).multiplyScalar(0.96 + seededRemainder(seed, 0xbb67ae85, 5) / 5 * 0.04);
  const roofSink = getRoofSink(roofBuckets, tile, 'fabric');

  function emit(a, b, c) {
    const points = [a, b, c].map(point => [point[0], heightAt(point[0], point[1]), point[1]]);
    const underside = points.map(point => [point[0], point[1] - 0.08, point[2]]);
    const uvs = [a, b, c].map(point => [point[0] / ROOF_UV_METRES, point[1] / ROOF_UV_METRES]);
    addTriangle(roofSink, points[0], points[1], points[2], uvs[0], uvs[1], uvs[2], fabric, UP);
    addTriangle(roofSink, underside[0], underside[1], underside[2], uvs[0], uvs[1], uvs[2], fabric, DOWN);
  }

  function subdivide(a, b, c, depth) {
    if (depth === 0) {
      emit(a, b, c);
      return;
    }
    const ab = midpoint(a, b);
    const bc = midpoint(b, c);
    const ca = midpoint(c, a);
    subdivide(a, ab, ca, depth - 1);
    subdivide(ab, b, bc, depth - 1);
    subdivide(ca, bc, c, depth - 1);
    subdivide(ab, bc, ca, depth - 1);
  }

  for (const face of triangulation.faces) {
    const vertices = face.map(index => triangulation.vertices[index]);
    if (vertices.some(vertex => vertex === undefined)) continue;
    subdivide(vertices[0], vertices[1], vertices[2], 4);
  }
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    addTexturedWall(roofSink, a, b, 6.92, 7, fabric, ROOF_UV_METRES);
  }

  const white = new THREE.Color(0xf4f3ed);
  const mastSink = getWallSink(wallBuckets, tile, 'white');
  const candidates = [centre];
  for (const index of [0, Math.floor(ring.length / 2)]) {
    const point = ring[index];
    const candidate = [centre[0] + (point[0] - centre[0]) * 0.45, centre[1] + (point[1] - centre[1]) * 0.45];
    if (pointInRing(candidate[0], candidate[1], ring)) candidates.push(candidate);
  }
  const used = [];
  for (const [x, z] of candidates) {
    if (used.some(point => Math.hypot(point[0] - x, point[1] - z) < 1)) continue;
    used.push([x, z]);
    addCylinder(mastSink, x, z, 0.12, 0, heightAt(x, z) + 0.65, white, 10);
    if (used.length === 3) break;
  }
}

function getWallSink(wallBuckets, tile, style) {
  const key = `${tile}|${style}`;
  let sink = wallBuckets.get(key);
  if (sink === undefined) {
    sink = newSink();
    wallBuckets.set(key, sink);
  }
  return sink;
}

function getRoofSink(roofBuckets, tile, material) {
  let parts = roofBuckets.get(tile);
  if (parts === undefined) {
    parts = new Map();
    roofBuckets.set(tile, parts);
  }
  let sink = parts.get(material);
  if (sink === undefined) {
    sink = newSink();
    parts.set(material, sink);
  }
  return sink;
}

function geometryFromSink(sink, name) {
  if (sink.positions.length === 0) return null;
  if (sink.positions.some(value => !Number.isFinite(value) || !Number.isFinite(Math.fround(value)))) {
    throw new Error(`Mesh "${name}" has a non-finite position.`);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(sink.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(sink.normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(sink.uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(sink.colours, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

function texturedMaterial(textures, bumpScale) {
  return new THREE.MeshStandardMaterial({
    map: textures.map,
    bumpMap: textures.bumpMap,
    roughnessMap: textures.roughnessMap,
    bumpScale,
    roughness: 1,
    metalness: 0,
    vertexColors: true
  });
}

function getMaterialLibrary() {
  if (materialLibrary !== null) return materialLibrary;
  const facades = {
    brick: facadeTexture('brick'),
    limestone: facadeTexture('limestone'),
    render: facadeTexture('render'),
    modern: facadeTexture('modern')
  };
  const roof = roofTexture();
  const stone = stoneTexture();
  materialLibrary = {
    brick: texturedMaterial(facades.brick, 0.035),
    limestone: texturedMaterial(facades.limestone, 0.045),
    render: texturedMaterial(facades.render, 0.018),
    modern: texturedMaterial(facades.modern, 0.025),
    slate: texturedMaterial(roof, 0.025),
    stone: texturedMaterial(stone, 0.06),
    steel: new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, metalness: 0.72, roughness: 0.3 }),
    white: new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, metalness: 0.2, roughness: 0.45 }),
    fabric: new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, metalness: 0, roughness: 0.82 })
  };
  return materialLibrary;
}

function addMesh(group, geometry, material, name) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
}

export function buildBuildings(city, skip = new Set()) {
  const group = new THREE.Group();
  group.name = 'buildings';
  const source = city != null && typeof city === 'object' ? city : {};
  const buildings = Array.isArray(source.buildings) ? source.buildings : [];
  const wallBuckets = new Map();
  const roofBuckets = new Map();

  for (let index = 0; index < buildings.length; index++) {
    const raw = buildings[index];
    if (raw == null || typeof raw !== 'object') continue;
    if (skip.has(raw.id)) continue;
    const footprint = prepareFootprint(raw);
    if (footprint === null) continue;
    const seed = buildingSeed(raw, index);
    const tile = tileForRing(footprint.outer);
    const rawHeight = finiteNumber(raw.h, NaN);
    const height = Number.isFinite(rawHeight) ? Math.max(0.1, rawHeight) : 8.5;

    if (raw.n === 'Milk Market') {
      if (footprint.holes.length > 0) addArcade(wallBuckets, roofBuckets, tile, footprint, seed);
      else addTent(wallBuckets, roofBuckets, tile, footprint, seed);
      continue;
    }
    if (raw.k === 'roof') {
      const canopyHeight = Number.isFinite(rawHeight) ? rawHeight : 3.2;
      addOpenCanopy(wallBuckets, roofBuckets, tile, footprint, canopyHeight, seed);
      continue;
    }

    const style = styleForBuilding(raw, seed);
    const wallColour = buildingColour(seed, style);
    const slate = roofColour(seed);
    const wallSink = getWallSink(wallBuckets, tile, style);
    for (const ring of [footprint.outer, ...footprint.holes]) {
      for (let i = 0; i < ring.length; i++) addFacadeWall(wallSink, ring[i], ring[(i + 1) % ring.length], height, wallColour);
    }
    const roofSink = getRoofSink(roofBuckets, tile, 'slate');
    if (!addPitchedRoof(wallSink, roofSink, footprint, height, wallColour, slate)) {
      addFlatRoof(roofSink, footprint, height, slate);
    }
  }

  const library = wallBuckets.size > 0 || roofBuckets.size > 0 ? getMaterialLibrary() : null;
  for (const key of Array.from(wallBuckets.keys()).sort()) {
    const separator = key.lastIndexOf('|');
    const tile = key.slice(0, separator);
    const style = key.slice(separator + 1);
    const name = `walls ${style} ${tile}`;
    const geometry = geometryFromSink(wallBuckets.get(key), name);
    if (geometry === null) continue;
    addMesh(group, geometry, library[style], name);
  }
  for (const tile of Array.from(roofBuckets.keys()).sort()) {
    const parts = roofBuckets.get(tile);
    const geometries = [];
    const materials = [];
    for (const material of Array.from(parts.keys()).sort()) {
      const geometry = geometryFromSink(parts.get(material), `roofs ${tile}`);
      if (geometry === null) continue;
      geometries.push(geometry);
      materials.push(library[material]);
    }
    if (geometries.length === 0) continue;
    const geometry = geometries.length === 1 ? geometries[0] : mergeGeometries(geometries, true);
    if (geometry === null) continue;
    addMesh(group, geometry, materials.length === 1 ? materials[0] : materials, `roofs ${tile}`);
  }
  return group;
}
