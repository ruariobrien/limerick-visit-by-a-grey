import * as THREE from 'three';
import { stoneTexture } from './textures.js';

// All geometry is emitted in world metres. The stone texture repeats every
// four metres, so the same UV convention works on walls, caps and spires.
const STONE_TILE_METRES = 4;
const TAU = Math.PI * 2;
const UP = [0, 1, 0];
const DOWN = [0, -1, 0];

const JOHN_STONE = new THREE.Color().setRGB(2.0, 2.1, 2.25);
const JOHN_TRIM = new THREE.Color().setRGB(2.3, 2.4, 2.5);
const MARY_STONE = new THREE.Color().setRGB(1.2, 1.27, 1.35);
const MARY_TRIM = new THREE.Color().setRGB(1.4, 1.47, 1.55);
const OPENING = new THREE.Color(0x17232a);
const CROSS = new THREE.Color(0xd8dcd6);
const FRAME_OFFSET = 0.08;
const OPENING_OFFSET = 0.14;
const HOOD_INNER_OFFSET = FRAME_OFFSET;

function newSink() {
  return { positions: [], normals: [], uvs: [], colours: [] };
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

function normalisedRing(raw) {
  const ring = raw.map(point => [point[0], point[1]]);
  if (signedArea(ring) < 0) ring.reverse();
  return ring;
}

function distance3(a, b) {
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}

function normalisedVector(vector) {
  const length = Math.hypot(vector[0], vector[1], vector[2]);
  if (!(length > 1e-10) || !Number.isFinite(length)) {
    throw new Error('Landmark geometry needs a non-zero finite direction.');
  }
  return vector.map(value => value / length);
}

function addTriangle(sink, a, b, c, uvA, uvB, uvC, hint, colour) {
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

function addQuad(sink, a, b, c, d, uvA, uvB, uvC, uvD, hint, colour) {
  addTriangle(sink, a, b, c, uvA, uvB, uvC, hint, colour);
  addTriangle(sink, a, c, d, uvA, uvC, uvD, hint, colour);
}

function addWall(sink, a, b, y0, y1, colour) {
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

function addCap(sink, ring, y, colour, upward) {
  const hint = upward ? UP : DOWN;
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

function addPrism(sink, rawRing, y0, y1, colour) {
  if (y1 <= y0) return;
  const ring = normalisedRing(rawRing);
  for (let i = 0; i < ring.length; i++) {
    addWall(sink, ring[i], ring[(i + 1) % ring.length], y0, y1, colour);
  }
  addCap(sink, ring, y1, colour, true);
  addCap(sink, ring, y0, colour, false);
}

function squareRing(x, z, width, depth = width) {
  const halfX = width / 2;
  const halfZ = depth / 2;
  return [
    [x - halfX, z - halfZ], [x + halfX, z - halfZ],
    [x + halfX, z + halfZ], [x - halfX, z + halfZ]
  ];
}

function octagonRing(x, z, radius) {
  const ring = [];
  // The even-numbered edges face east, south, west and north.
  for (let i = 0; i < 8; i++) {
    const angle = TAU * i / 8 - Math.PI / 8;
    ring.push([x + radius * Math.cos(angle), z + radius * Math.sin(angle)]);
  }
  return ring;
}

function addBox(sink, x, z, width, depth, y0, y1, colour) {
  addPrism(sink, squareRing(x, z, width, depth), y0, y1, colour);
}

function addOrientedBox(sink, x, z, tangent, normal, along, across, y0, y1, colour) {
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

function addFrustum(sink, x, z, bottomRing, topRing, y0, y1, colour) {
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

function makeFace(origin, tangent, axis) {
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

function verticalFace(x, z, halfWidth, side, y0 = 0) {
  const normals = [
    [0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]
  ];
  const normal = normals[side];
  const tangent = [-normal[2], 0, normal[0]];
  const origin = [x + normal[0] * halfWidth, y0, z + normal[2] * halfWidth];
  return makeFace(origin, tangent, UP);
}

function panelPoint(face, u, v, offset) {
  return [
    face.origin[0] + face.tangent[0] * u + face.axis[0] * v + face.normal[0] * offset,
    face.origin[1] + face.tangent[1] * u + face.axis[1] * v + face.normal[1] * offset,
    face.origin[2] + face.tangent[2] * u + face.axis[2] * v + face.normal[2] * offset
  ];
}

function lancetShape(width, bottom, spring, top, segments = 4) {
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

function shiftedShape(shape, offset) {
  return shape.map(point => [point[0] + offset, point[1]]);
}

function addPanel(sink, face, shape, offset, colour) {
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

function addGableHood(sink, face, width, eave, ridge, colour) {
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

function addJohnLancets(sinkStone, sinkOpenings) {
  for (let side = 0; side < 4; side++) {
    const face = verticalFace(568, 790, 5.25, side);
    for (const u of [-1.35, 1.35]) {
      const frame = shiftedShape(lancetShape(1.65, 27.0, 33.4, 36.0), u);
      const opening = shiftedShape(lancetShape(1.12, 27.45, 33.25, 35.25), u);
      addPanel(sinkStone, face, frame, FRAME_OFFSET, JOHN_TRIM);
      addPanel(sinkOpenings, face, opening, OPENING_OFFSET, OPENING);
    }
  }
}

function addSpireLights(sinkStone, sinkOpenings) {
  const baseY = 38;
  const topY = 79.2;
  const baseRadius = 5.65;
  const topRadius = 0.18;
  const radiusAt = y => baseRadius + (topRadius - baseRadius) * (y - baseY) / (topY - baseY);

  // Only the cardinal edges receive lights; the diagonal edges stay plain.
  for (let side = 0; side < 8; side += 2) {
    const lowY = 40.5;
    const highY = 50;
    const lowRing = octagonRing(568, 790, radiusAt(lowY));
    const highRing = octagonRing(568, 790, radiusAt(highY));
    const next = (side + 1) % 8;
    const a = lowRing[side];
    const b = lowRing[next];
    const c = highRing[side];
    const d = highRing[next];
    const lowMid = [(a[0] + b[0]) / 2, lowY, (a[1] + b[1]) / 2];
    const highMid = [(c[0] + d[0]) / 2, highY, (c[1] + d[1]) / 2];
    const tangent = normalisedVector([b[0] - a[0], 0, b[1] - a[1]]);
    const axis = normalisedVector([
      highMid[0] - lowMid[0], highMid[1] - lowMid[1], highMid[2] - lowMid[2]
    ]);
    const face = makeFace(lowMid, tangent, axis);
    const frame = lancetShape(1.5, 1.0, 5.0, 6.7);
    const opening = lancetShape(1.0, 1.3, 4.8, 6.1);
    addPanel(sinkStone, face, frame, FRAME_OFFSET, JOHN_TRIM);
    addPanel(sinkOpenings, face, opening, OPENING_OFFSET, OPENING);
    addGableHood(sinkStone, face, 1.75, 5.0, 7.0, JOHN_TRIM);
  }
}

function buildSaintJohn(sinks) {
  const { stone, openings, metal } = sinks;
  addBox(stone, 568, 790, 10.5, 10.5, 0, 38, JOHN_STONE);

  // Three set-backs make the corner buttresses read as masonry, not poles.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = 568 + sx * 5.25;
      const z = 790 + sz * 5.25;
      addBox(stone, x, z, 1.55, 1.55, 0, 22, JOHN_STONE);
      addBox(stone, x, z, 1.25, 1.25, 22, 31, JOHN_STONE);
      addBox(stone, x, z, 0.95, 0.95, 31, 38, JOHN_STONE);
    }
  }
  addJohnLancets(stone, openings);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = 568 + sx * 4.65;
      const z = 790 + sz * 4.65;
      addBox(stone, x, z, 1.45, 1.45, 38, 38.45, JOHN_TRIM);
      addBox(stone, x, z, 1.1, 1.1, 38.45, 41.2, JOHN_STONE);
      addFrustum(stone, x, z, octagonRing(x, z, 0.82), octagonRing(x, z, 0.055),
        41.2, 46.4, JOHN_TRIM);
    }
  }

  addFrustum(stone, 568, 790, octagonRing(568, 790, 5.65), octagonRing(568, 790, 0.18),
    38, 79.2, JOHN_STONE);
  addSpireLights(stone, openings);

  // The cross finishes at 81 m, keeping the complete landmark at the stated height.
  addBox(metal, 568, 790, 0.22, 0.22, 79.0, 81.0, CROSS);
  addBox(metal, 568, 790, 1.15, 0.18, 80.05, 80.28, CROSS);
  addBox(metal, 568, 790, 0.18, 1.15, 80.05, 80.28, CROSS);
}

function addMaryBattlements(sink) {
  for (let side = 0; side < 4; side++) {
    const face = verticalFace(120, 160, 4, side);
    const offset = 0.05;
    const centre = [
      face.origin[0] + face.normal[0] * offset,
      face.origin[2] + face.normal[2] * offset
    ];
    addOrientedBox(sink, centre[0], centre[1], face.tangent, face.normal,
      8.35, 0.55, 36, 36.5, MARY_STONE);
    for (const u of [-3.2, -1.6, 0, 1.6, 3.2]) {
      const x = face.origin[0] + face.tangent[0] * u + face.normal[0] * offset;
      const z = face.origin[2] + face.tangent[2] * u + face.normal[2] * offset;
      // Each merlon has a broad lower step and a narrower upper step.
      addOrientedBox(sink, x, z, face.tangent, face.normal,
        0.9, 0.62, 36.45, 37.05, MARY_STONE);
      addOrientedBox(sink, x, z, face.tangent, face.normal,
        0.62, 0.48, 37.05, 37.55, MARY_STONE);
    }
  }
}

function addMaryOpenings(sinkStone, sinkOpenings) {
  for (let side = 0; side < 4; side++) {
    const face = verticalFace(120, 160, 4, side);
    for (const u of [-1.45, 1.45]) {
      const frame = shiftedShape(lancetShape(0.62, 18.5, 27.2, 28.6), u);
      const opening = shiftedShape(lancetShape(0.32, 19.0, 27.0, 28.0), u);
      addPanel(sinkStone, face, frame, FRAME_OFFSET, MARY_TRIM);
      addPanel(sinkOpenings, face, opening, OPENING_OFFSET, OPENING);
    }
  }
}

function buildSaintMary(sinks) {
  const { stone, openings } = sinks;
  addBox(stone, 120, 160, 8, 8, 0, 36, MARY_STONE);
  addMaryOpenings(stone, openings);
  addMaryBattlements(stone);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = 120 + sx * 4;
      const z = 160 + sz * 4;
      addBox(stone, x, z, 1.55, 1.55, 0, 38.2, MARY_STONE);
      addBox(stone, x, z, 1.85, 1.85, 38.2, 38.55, MARY_TRIM);
      // Small stepped blocks give the turrets their own crenellated tops.
      for (const ox of [-0.65, 0.65]) {
        for (const oz of [-0.65, 0.65]) {
          addBox(stone, x + ox, z + oz, 0.38, 0.38, 38.55, 39.25, MARY_STONE);
        }
      }
    }
  }
}

function geometryFromSink(sink, name) {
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

function addMesh(group, sink, material, name) {
  const geometry = geometryFromSink(sink, name);
  if (geometry === null) return;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
}

export function buildLandmarks() {
  const textures = stoneTexture();
  const stoneMaterial = new THREE.MeshStandardMaterial({
    map: textures.map,
    bumpMap: textures.bumpMap,
    roughnessMap: textures.roughnessMap,
    bumpScale: 0.06,
    roughness: 1,
    metalness: 0,
    vertexColors: true,
    side: THREE.FrontSide
  });
  const openingMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.05,
    vertexColors: true,
    side: THREE.FrontSide
  });
  const crossMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.35,
    metalness: 0.65,
    vertexColors: true,
    side: THREE.FrontSide
  });

  // Accumulating each material into one non-indexed geometry performs the
  // final merge without mixing attribute layouts between primitive types.
  const sinks = { stone: newSink(), openings: newSink(), metal: newSink() };
  buildSaintJohn(sinks);
  buildSaintMary(sinks);

  const group = new THREE.Group();
  group.name = 'landmarks';
  addMesh(group, sinks.stone, stoneMaterial, 'cathedral limestone');
  addMesh(group, sinks.openings, openingMaterial, 'cathedral openings');
  addMesh(group, sinks.metal, crossMaterial, 'cathedral crosses');
  return group;
}
