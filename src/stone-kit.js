import * as THREE from 'three';
import { stoneTexture } from './textures.js';

// All geometry is emitted in world metres. The stone texture repeats every
// four metres, so the same UV convention works on walls, caps and spires.
export const STONE_TILE_METRES = 4;
const TAU = Math.PI * 2;
const UP = [0, 1, 0];
const DOWN = [0, -1, 0];

export const FRAME_OFFSET = 0.08;
const HOOD_INNER_OFFSET = FRAME_OFFSET;

let sharedStoneMaterial = null;

export function stoneMaterial() {
  if (sharedStoneMaterial === null) {
    const textures = stoneTexture();
    sharedStoneMaterial = new THREE.MeshStandardMaterial({
      map: textures.map,
      bumpMap: textures.bumpMap,
      roughnessMap: textures.roughnessMap,
      bumpScale: 0.06,
      roughness: 1,
      metalness: 0,
      vertexColors: true,
      side: THREE.FrontSide
    });
  }
  return sharedStoneMaterial;
}

export function newSink() {
  return { positions: [], normals: [], uvs: [], colours: [] };
}

export function signedArea(ring) {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area / 2;
}

export function normalisedRing(raw) {
  const ring = raw.map(point => [point[0], point[1]]);
  if (signedArea(ring) < 0) ring.reverse();
  return ring;
}

export function ringOf(x, z, radius, sides) {
  if (!Number.isInteger(sides) || sides < 3) {
    throw new Error('A regular ring needs at least three sides.');
  }
  if (![x, z, radius].every(value => Number.isFinite(value))) {
    throw new Error('A regular ring needs finite coordinates and radius.');
  }
  if (radius === 0) {
    throw new Error('A regular ring needs a non-zero radius.');
  }
  const ring = [];
  for (let i = 0; i < sides; i++) {
    const angle = TAU * i / sides;
    ring.push([x + radius * Math.cos(angle), z + radius * Math.sin(angle)]);
  }
  return normalisedRing(ring);
}

function distance3(a, b) {
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}

export function normalisedVector(vector) {
  const length = Math.hypot(vector[0], vector[1], vector[2]);
  if (!(length > 1e-10) || !Number.isFinite(length)) {
    throw new Error('Landmark geometry needs a non-zero finite direction.');
  }
  return vector.map(value => value / length);
}

export function addTriangle(sink, a, b, c, uvA, uvB, uvC, hint, colour) {
  for (const point of [a, b, c]) {
    if (point.some(value => !Number.isFinite(value))) {
      throw new Error('Landmark geometry contains a non-finite position.');
    }
  }
  for (const uv of [uvA, uvB, uvC]) {
    if (uv.some(value => !Number.isFinite(value))) {
      throw new Error('Landmark geometry contains a non-finite UV.');
    }
  }

  let ux = b[0] - a[0];
  let uy = b[1] - a[1];
  let uz = b[2] - a[2];
  let vx = c[0] - a[0];
  let vy = c[1] - a[1];
  let vz = c[2] - a[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const length = Math.hypot(nx, ny, nz);
  if (length < 1e-10) return;

  if (hint !== null && nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) {
    [b, c] = [c, b];
    [uvB, uvC] = [uvC, uvB];
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }

  const normal = [nx / length, ny / length, nz / length];
  const points = [a, b, c];
  const uvs = [uvA, uvB, uvC];
  for (let i = 0; i < 3; i++) {
    sink.positions.push(points[i][0], points[i][1], points[i][2]);
    sink.normals.push(normal[0], normal[1], normal[2]);
    sink.uvs.push(uvs[i][0], uvs[i][1]);
    sink.colours.push(colour.r, colour.g, colour.b);
  }
}

export function addQuad(sink, a, b, c, d, uvA, uvB, uvC, uvD, hint, colour) {
  addTriangle(sink, a, b, c, uvA, uvB, uvC, hint, colour);
  addTriangle(sink, a, c, d, uvA, uvC, uvD, hint, colour);
}

export function addWall(sink, a, b, y0, y1, colour) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const length = Math.hypot(dx, dz);
  if (length < 1e-8 || y1 <= y0) return;
  const outward = [dz / length, 0, -dx / length];
  const bottomA = [a[0], y0, a[1]];
  const bottomB = [b[0], y0, b[1]];
  const topA = [a[0], y1, a[1]];
  const topB = [b[0], y1, b[1]];
  const u1 = length / STONE_TILE_METRES;
  const v0 = y0 / STONE_TILE_METRES;
  const v1 = y1 / STONE_TILE_METRES;
  addQuad(sink, bottomA, topA, topB, bottomB,
    [0, v0], [0, v1], [u1, v1], [u1, v0], outward, colour);
}

function isConvexRing(ring) {
  let direction = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const c = ring[(i + 2) % ring.length];
    const cross = (b[0] - a[0]) * (c[1] - b[1])
      - (b[1] - a[1]) * (c[0] - b[0]);
    if (cross === 0) continue;
    const sign = cross > 0 ? 1 : -1;
    if (direction === 0) direction = sign;
    else if (sign !== direction) return false;
  }
  return true;
}

export function addCap(sink, ring, y, colour, upward) {
  const hint = upward ? UP : DOWN;
  if (!isConvexRing(ring)) {
    const contour = normalisedRing(ring).map(point => new THREE.Vector2(point[0], point[1]));
    const triangles = THREE.ShapeUtils.triangulateShape(contour, []);
    const vertices = contour.map(point => [point.x, point.y]);
    for (const triangle of triangles) {
      const points = triangle.map(index => vertices[index]);
      if (points.some(point => point === undefined)) {
        throw new Error('Landmark cap triangulation returned an invalid vertex.');
      }
      const a = [points[0][0], y, points[0][1]];
      const b = [points[1][0], y, points[1][1]];
      const c = [points[2][0], y, points[2][1]];
      const uvA = [a[0] / STONE_TILE_METRES, a[2] / STONE_TILE_METRES];
      const uvB = [b[0] / STONE_TILE_METRES, b[2] / STONE_TILE_METRES];
      const uvC = [c[0] / STONE_TILE_METRES, c[2] / STONE_TILE_METRES];
      addTriangle(sink, a, b, c, uvA, uvB, uvC, hint, colour);
    }
    return;
  }
  for (let i = 1; i < ring.length - 1; i++) {
    const a = [ring[0][0], y, ring[0][1]];
    const b = [ring[i][0], y, ring[i][1]];
    const c = [ring[i + 1][0], y, ring[i + 1][1]];
    const uvA = [a[0] / STONE_TILE_METRES, a[2] / STONE_TILE_METRES];
    const uvB = [b[0] / STONE_TILE_METRES, b[2] / STONE_TILE_METRES];
    const uvC = [c[0] / STONE_TILE_METRES, c[2] / STONE_TILE_METRES];
    addTriangle(sink, a, b, c, uvA, uvB, uvC, hint, colour);
  }
}

export function addPrism(sink, rawRing, y0, y1, colour) {
  if (y1 <= y0) return;
  const ring = normalisedRing(rawRing);
  for (let i = 0; i < ring.length; i++) {
    addWall(sink, ring[i], ring[(i + 1) % ring.length], y0, y1, colour);
  }
  addCap(sink, ring, y1, colour, true);
  addCap(sink, ring, y0, colour, false);
}

export function squareRing(x, z, width, depth = width) {
  const halfX = width / 2;
  const halfZ = depth / 2;
  return [
    [x - halfX, z - halfZ], [x + halfX, z - halfZ],
    [x + halfX, z + halfZ], [x - halfX, z + halfZ]
  ];
}

export function octagonRing(x, z, radius) {
  const ring = [];
  // The even-numbered edges face east, south, west and north.
  for (let i = 0; i < 8; i++) {
    const angle = TAU * i / 8 - Math.PI / 8;
    ring.push([x + radius * Math.cos(angle), z + radius * Math.sin(angle)]);
  }
  return ring;
}

export function addBox(sink, x, z, width, depth, y0, y1, colour) {
  addPrism(sink, squareRing(x, z, width, depth), y0, y1, colour);
}

export function addOrientedBox(sink, x, z, tangent, normal, along, across, y0, y1, colour) {
  const halfAlong = along / 2;
  const halfAcross = across / 2;
  const ring = [
    [x - tangent[0] * halfAlong - normal[0] * halfAcross,
      z - tangent[2] * halfAlong - normal[2] * halfAcross],
    [x + tangent[0] * halfAlong - normal[0] * halfAcross,
      z + tangent[2] * halfAlong - normal[2] * halfAcross],
    [x + tangent[0] * halfAlong + normal[0] * halfAcross,
      z + tangent[2] * halfAlong + normal[2] * halfAcross],
    [x - tangent[0] * halfAlong + normal[0] * halfAcross,
      z - tangent[2] * halfAlong + normal[2] * halfAcross]
  ];
  addPrism(sink, ring, y0, y1, colour);
}

export function addFrustum(sink, x, z, bottomRing, topRing, y0, y1, colour) {
  if (bottomRing.length !== topRing.length || y1 <= y0) return;
  const count = bottomRing.length;
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count;
    const a = bottomRing[i];
    const b = bottomRing[next];
    const c = topRing[next];
    const d = topRing[i];
    const bottomA = [a[0], y0, a[1]];
    const bottomB = [b[0], y0, b[1]];
    const topB = [c[0], y1, c[1]];
    const topA = [d[0], y1, d[1]];
    const baseLength = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const topLength = Math.hypot(c[0] - d[0], c[1] - d[1]);
    const bottomMidX = (a[0] + b[0]) / 2;
    const bottomMidZ = (a[1] + b[1]) / 2;
    const topMidX = (c[0] + d[0]) / 2;
    const topMidZ = (c[1] + d[1]) / 2;
    const inset = Math.hypot(topMidX - bottomMidX, topMidZ - bottomMidZ);
    const slope = Math.hypot(inset, y1 - y0);
    const v0 = y0 / STONE_TILE_METRES;
    const v1 = v0 + slope / STONE_TILE_METRES;
    const hint = [(a[0] + b[0]) / 2 - x, 0, (a[1] + b[1]) / 2 - z];
    addQuad(sink, bottomA, bottomB, topB, topA,
      [0, v0], [baseLength / STONE_TILE_METRES, v0],
      [topLength / STONE_TILE_METRES, v1], [0, v1], hint, colour);
  }
  addCap(sink, topRing, y1, colour, true);
  addCap(sink, bottomRing, y0, colour, false);
}

export function makeFace(origin, tangent, axis) {
  const unitTangent = normalisedVector(tangent);
  const unitAxis = normalisedVector(axis);
  // axis x tangent points out of the face for the ring orientation used here.
  const normal = normalisedVector([
    unitAxis[1] * unitTangent[2] - unitAxis[2] * unitTangent[1],
    unitAxis[2] * unitTangent[0] - unitAxis[0] * unitTangent[2],
    unitAxis[0] * unitTangent[1] - unitAxis[1] * unitTangent[0]
  ]);
  return {
    origin: origin.map(value => value),
    tangent: unitTangent,
    axis: unitAxis,
    normal
  };
}

export function verticalFace(x, z, halfWidth, side, y0 = 0) {
  const normals = [
    [0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]
  ];
  const normal = normals[side];
  const tangent = [-normal[2], 0, normal[0]];
  const origin = [x + normal[0] * halfWidth, y0, z + normal[2] * halfWidth];
  return makeFace(origin, tangent, UP);
}

export function panelPoint(face, u, v, offset) {
  return [
    face.origin[0] + face.tangent[0] * u + face.axis[0] * v + face.normal[0] * offset,
    face.origin[1] + face.tangent[1] * u + face.axis[1] * v + face.normal[1] * offset,
    face.origin[2] + face.tangent[2] * u + face.axis[2] * v + face.normal[2] * offset
  ];
}

export function lancetShape(width, bottom, spring, top, segments = 4) {
  if (!(width > 0 && bottom < spring && spring < top)) {
    throw new Error('A lancet needs a positive width and increasing heights.');
  }
  const half = width / 2;
  const rise = top - spring;
  const points = [[-half, bottom], [half, bottom], [half, spring]];
  // Two quadratic sides meet in a point, rather than a round Romanesque arch.
  for (let i = 1; i <= segments; i++) {
    const t = i / segments;
    points.push([
      half * (1 - t * t),
      spring + (1.1 * t - 0.1 * t * t) * rise
    ]);
  }
  for (let i = segments - 1; i >= 1; i--) {
    const t = i / segments;
    points.push([
      -half * (1 - t * t),
      spring + (1.1 * t - 0.1 * t * t) * rise
    ]);
  }
  points.push([-half, spring]);
  return points;
}

export function shiftedShape(shape, offset) {
  return shape.map(point => [point[0] + offset, point[1]]);
}

export function addPanel(sink, face, shape, offset, colour) {
  const contour = shape.map(point => new THREE.Vector2(point[0], point[1]));
  let area = 0;
  for (let i = 0; i < contour.length; i++) {
    const a = contour[i];
    const b = contour[(i + 1) % contour.length];
    area += a.x * b.y - b.x * a.y;
  }
  if (area < 0) contour.reverse();
  const triangles = THREE.ShapeUtils.triangulateShape(contour, []);
  const vertices = contour.map(point => [point.x, point.y]);
  for (const triangle of triangles) {
    const points = triangle.map(index => vertices[index]);
    if (points.some(point => point === undefined)) {
      throw new Error('Landmark panel triangulation returned an invalid vertex.');
    }
    const a = panelPoint(face, points[0][0], points[0][1], offset);
    const b = panelPoint(face, points[1][0], points[1][1], offset);
    const c = panelPoint(face, points[2][0], points[2][1], offset);
    const uvA = [points[0][0] / STONE_TILE_METRES, points[0][1] / STONE_TILE_METRES];
    const uvB = [points[1][0] / STONE_TILE_METRES, points[1][1] / STONE_TILE_METRES];
    const uvC = [points[2][0] / STONE_TILE_METRES, points[2][1] / STONE_TILE_METRES];
    addTriangle(sink, a, b, c, uvA, uvB, uvC, face.normal, colour);
  }
}

export function addGableHood(sink, face, width, eave, ridge, colour) {
  const half = width / 2;
  const leftInner = panelPoint(face, -half, eave, HOOD_INNER_OFFSET);
  const leftOuter = panelPoint(face, -half, eave, 0.38);
  const ridgeOuter = panelPoint(face, 0, ridge, 0.38);
  const ridgeInner = panelPoint(face, 0, ridge, HOOD_INNER_OFFSET);
  const rightInner = panelPoint(face, half, eave, HOOD_INNER_OFFSET);
  const rightOuter = panelPoint(face, half, eave, 0.38);

  const quadUV = (a, b, c, d) => {
    const u = distance3(a, b) / STONE_TILE_METRES;
    const v = distance3(b, c) / STONE_TILE_METRES;
    return [[0, 0], [u, 0], [u, v], [0, v]];
  };
  let uvs = quadUV(leftInner, leftOuter, ridgeOuter, ridgeInner);
  addQuad(sink, leftInner, leftOuter, ridgeOuter, ridgeInner,
    uvs[0], uvs[1], uvs[2], uvs[3], UP, colour);
  uvs = quadUV(rightOuter, rightInner, ridgeInner, ridgeOuter);
  addQuad(sink, rightOuter, rightInner, ridgeInner, ridgeOuter,
    uvs[0], uvs[1], uvs[2], uvs[3], UP, colour);
}

export function geometryFromSink(sink, name) {
  if (sink.positions.length === 0) return null;
  const attributes = {
    position: sink.positions,
    normal: sink.normals,
    uv: sink.uvs,
    color: sink.colours
  };
  for (const [attribute, values] of Object.entries(attributes)) {
    if (values.some(value => !Number.isFinite(value) || !Number.isFinite(Math.fround(value)))) {
      throw new Error(`Landmark mesh "${name}" has a non-finite ${attribute} value.`);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(sink.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(sink.normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(sink.uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(sink.colours, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

export function addMesh(group, sink, material, name) {
  const geometry = geometryFromSink(sink, name);
  if (geometry === null) return;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
}
