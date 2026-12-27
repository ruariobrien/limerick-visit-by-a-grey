import * as THREE from 'three';
import { asphaltTexture, pavingTexture, stoneTexture } from './textures.js';

const TILE_SIZE = 400;
const ROAD_UV_METRES = 8;
const STONE_UV_METRES = 4;
const METAL_UV_METRES = 1;
const EPSILON = 1e-9;

const SLAB_TOP = 0;
const SLAB_BOTTOM = -0.7;
const PARAPET_THICKNESS = 0.35;
const PARAPET_TOP = 1.05;
const COPING_THICKNESS = 0.12;
const COPING_OVERHANG = 0.06;
const CLEARANCE_OFFSET = 0.6;
const SAMPLE_STEP = 1;
const MINIMUM_RUN_LENGTH = 1;
const RAILING_WIDTH_LIMIT = 5;
const FOOTPATH_HEIGHT = 0.07;

// How wide each footpath of a bridge is; none on a bridge too narrow for cars.
export function footpathWidth(roadWidth) {
  if (!(roadWidth >= 6)) return 0;
  return roadWidth >= 9 ? 1.7 : 0.85;
}
const RAILING_POST_SPACING = 1.6;
const RAILING_HEIGHT = 1.1;
const RAILING_OFFSET = 0.25;
const RAILING_POST_SIZE = 0.12;
const RAILING_RAIL_SIZE = 0.08;

const INDEX_SIZE = 100;
const INDEX_OVERFLOW = '*';
const MAX_INDEX_CELLS = 10000;

const UP = [0, 1, 0];
const DOWN = [0, -1, 0];
const WHITE = new THREE.Color(0xffffff);
const PATH_COLOUR = new THREE.Color().setRGB(1.35, 1.35, 1.3);
const ASPHALT_COLOUR = new THREE.Color().setRGB(0.88, 0.94, 1.04);
const STONE_COLOUR = new THREE.Color(0xffffff);
const RAILING_COLOUR = new THREE.Color(0x173f2c);

const PATH_KINDS = new Set([
  'footway', 'pedestrian', 'path', 'steps', 'cycleway', 'track'
]);

const LAYER_SPECS = [
  {
    key: 'paths', texture: 'paving', y: 0.01,
    polygonOffsetFactor: -4, polygonOffsetUnits: -16, colour: PATH_COLOUR
  },
  {
    key: 'service', texture: 'asphalt', y: 0.01,
    polygonOffsetFactor: -5, polygonOffsetUnits: -20, colour: ASPHALT_COLOUR
  },
  {
    key: 'default', texture: 'asphalt', y: 0.01,
    polygonOffsetFactor: -6, polygonOffsetUnits: -24, colour: ASPHALT_COLOUR
  },
  {
    key: 'tertiary', texture: 'asphalt', y: 0.01,
    polygonOffsetFactor: -7, polygonOffsetUnits: -28, colour: ASPHALT_COLOUR
  },
  {
    key: 'major', texture: 'asphalt', y: 0.01,
    polygonOffsetFactor: -8, polygonOffsetUnits: -32, colour: ASPHALT_COLOUR
  }
];

function isPoint(point) {
  return Array.isArray(point) && point.length >= 2 &&
    Number.isFinite(point[0]) && Number.isFinite(point[1]);
}

function samePoint(a, b) {
  return a[0] === b[0] && a[1] === b[1];
}

function unit2(x, z) {
  const length = Math.hypot(x, z);
  if (!Number.isFinite(length)) throw new Error('Non-finite road direction');
  if (length <= EPSILON) return null;
  return [x / length, z / length];
}

function signedArea(ring) {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area * 0.5;
}

function offsetPoint(point, normal, distance) {
  return [point[0] + normal[0] * distance, point[1] + normal[1] * distance];
}

function atY(point, y) {
  return [point[0], y, point[1]];
}

function layerForKind(rawKind) {
  const kind = typeof rawKind === 'string' ?
    rawKind.trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
  if (PATH_KINDS.has(kind)) return LAYER_SPECS[0];
  if (kind === 'service') return LAYER_SPECS[1];
  if (kind === 'tertiary') return LAYER_SPECS[3];
  if (kind === 'secondary' || kind === 'primary' || kind === 'trunk' ||
      kind.endsWith('_link')) return LAYER_SPECS[4];
  return LAYER_SPECS[2];
}

function prepareRoad(raw) {
  if (raw == null || typeof raw !== 'object' || !Array.isArray(raw.p)) return null;
  const width = Number.isFinite(raw.w) ? raw.w : NaN;
  if (!(width > 0)) return null;

  const points = [];
  for (const rawPoint of raw.p) {
    if (!isPoint(rawPoint)) continue;
    const point = [rawPoint[0], rawPoint[1]];
    if (points.length > 0 && samePoint(points[points.length - 1], point)) continue;
    points.push(point);
  }
  if (points.length < 2) return null;

  const closed = points.length >= 3 && samePoint(points[0], points[points.length - 1]);
  const unique = closed ? points.slice(0, -1) : points.slice();
  if (unique.length < 2) return null;
  const distinct = new Set(unique.map(point => `${point[0]},${point[1]}`));
  if (distinct.size < 2) return null;

  const segments = [];
  const segmentCount = closed ? unique.length : unique.length - 1;
  for (let i = 0; i < segmentCount; i++) {
    const a = unique[i];
    const b = unique[(i + 1) % unique.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    if (!Number.isFinite(length) || length === 0) return null;
    const direction = [dx / length, dz / length];
    segments.push({
      a, b, dx, dz, length, u: direction,
      left: [-direction[1], direction[0]]
    });
  }
  if (segments.length === 0) return null;

  const joints = [];
  if (closed) {
    for (let i = 0; i < unique.length; i++) {
      joints.push({
        center: unique[i],
        incoming: segments[(i + segments.length - 1) % segments.length],
        outgoing: segments[i]
      });
    }
  } else {
    for (let i = 1; i < unique.length - 1; i++) {
      joints.push({
        center: unique[i],
        incoming: segments[i - 1],
        outgoing: segments[i]
      });
    }
  }

  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const point of unique) {
    minX = Math.min(minX, point[0]);
    minZ = Math.min(minZ, point[1]);
    maxX = Math.max(maxX, point[0]);
    maxZ = Math.max(maxZ, point[1]);
  }
  if (![minX, minZ, maxX, maxZ].every(Number.isFinite)) return null;

  const bridge = Boolean(raw.b);
  const halfWidth = bridge ? Math.max(width / 2, 0.75) : width / 2;
  const tileX = Math.floor(points[0][0] / TILE_SIZE);
  const tileZ = Math.floor(points[0][1] / TILE_SIZE);
  if (!Number.isFinite(tileX) || !Number.isFinite(tileZ)) return null;

  return {
    points: unique, closed, segments, joints, width, halfWidth, bridge,
    layer: layerForKind(raw.k), tileX, tileZ,
    minX, minZ, maxX, maxZ
  };
}

function newSink() {
  return { positions: [], normals: [], uvs: [], colours: [] };
}

function assertFiniteAttribute(values, label) {
  for (const value of values) {
    if (!Number.isFinite(value) || !Number.isFinite(Math.fround(value))) {
      throw new Error(`Non-finite ${label} in road geometry`);
    }
  }
}

function geometryFromSink(sink, name) {
  if (sink.positions.length === 0) return null;
  const vertexCount = sink.positions.length / 3;
  if (sink.normals.length !== vertexCount * 3 ||
      sink.uvs.length !== vertexCount * 2 ||
      sink.colours.length !== vertexCount * 3) {
    throw new Error(`Mismatched attributes in ${name}`);
  }
  assertFiniteAttribute(sink.positions, 'position');
  assertFiniteAttribute(sink.normals, 'normal');
  assertFiniteAttribute(sink.uvs, 'uv');
  assertFiniteAttribute(sink.colours, 'colour');

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(sink.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(sink.normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(sink.uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(sink.colours, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

function addTriangle(sink, a, b, c, uvA, uvB, uvC, colour = WHITE, hint = null) {
  const values = [...a, ...b, ...c, ...uvA, ...uvB, ...uvC];
  if (!values.every(Number.isFinite)) throw new Error('Non-finite road triangle');
  if (!Number.isFinite(colour.r) || !Number.isFinite(colour.g) || !Number.isFinite(colour.b)) {
    throw new Error('Non-finite road colour');
  }

  let pB = b;
  let pC = c;
  let tB = uvB;
  let tC = uvC;
  let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
  let ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
  let nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const length = Math.hypot(nx, ny, nz);
  if (!Number.isFinite(length)) throw new Error('Non-finite road normal');
  if (length === 0) return;

  if (hint != null) {
    if (!hint.every(Number.isFinite)) throw new Error('Non-finite road facing hint');
    const facing = nx * hint[0] + ny * hint[1] + nz * hint[2];
    if (facing < 0) {
      pB = c;
      pC = b;
      tB = uvC;
      tC = uvB;
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
  }

  sink.positions.push(...a, ...pB, ...pC);
  const normalX = nx / length;
  const normalY = ny / length;
  const normalZ = nz / length;
  sink.normals.push(normalX, normalY, normalZ,
    normalX, normalY, normalZ, normalX, normalY, normalZ);
  sink.uvs.push(...uvA, ...tB, ...tC);
  sink.colours.push(colour.r, colour.g, colour.b, colour.r, colour.g, colour.b,
    colour.r, colour.g, colour.b);
}

function addQuad(sink, a, b, c, d, uvs, hint, colour) {
  addTriangle(sink, a, b, c, uvs[0], uvs[1], uvs[2], colour, hint);
  addTriangle(sink, a, c, d, uvs[0], uvs[2], uvs[3], colour, hint);
}

function addFlatTriangle(sink, vertices, y, colour, upward, uvMetres) {
  if (!Number.isFinite(y) || !Number.isFinite(uvMetres) || uvMetres <= 0) {
    throw new Error('Invalid road surface height or UV scale');
  }
  const points = vertices.map(point => atY(point, y));
  const uvs = points.map(point => [point[0] / uvMetres, point[2] / uvMetres]);
  addTriangle(sink, points[0], points[1], points[2], uvs[0], uvs[1], uvs[2],
    colour, upward ? UP : DOWN);
}

function addFlatQuad(sink, vertices, y, colour, upward, uvMetres) {
  addFlatTriangle(sink, [vertices[0], vertices[1], vertices[2]], y, colour, upward, uvMetres);
  addFlatTriangle(sink, [vertices[0], vertices[2], vertices[3]], y, colour, upward, uvMetres);
}

function addVerticalQuad(sink, aBottom, aTop, bTop, bBottom, hint, colour, uvMetres) {
  if (!Number.isFinite(uvMetres) || uvMetres <= 0) {
    throw new Error('Invalid road wall UV scale');
  }
  const dx = bBottom[0] - aBottom[0];
  const dz = bBottom[2] - aBottom[2];
  const length = Math.hypot(dx, dz);
  if (!Number.isFinite(length)) throw new Error('Non-finite road wall');
  const uvFor = point => {
    const along = length > EPSILON ?
      ((point[0] - aBottom[0]) * dx + (point[2] - aBottom[2]) * dz) /
        (length * uvMetres) : 0;
    return [along, point[1] / uvMetres];
  };
  addQuad(sink, aBottom, aTop, bTop, bBottom,
    [uvFor(aBottom), uvFor(aTop), uvFor(bTop), uvFor(bBottom)], hint, colour);
}

function addPrism(sink, rawRing, y0, y1, colour, uvMetres) {
  if (!Number.isFinite(y0) || !Number.isFinite(y1) || y1 <= y0 ||
      !Number.isFinite(uvMetres) || uvMetres <= 0) return;
  if (!rawRing.every(isPoint)) throw new Error('Invalid prism ring');
  const ring = rawRing.map(point => [point[0], point[1]]);
  const area = signedArea(ring);
  if (!Number.isFinite(area)) throw new Error('Non-finite prism ring');
  if (Math.abs(area) <= EPSILON) return;
  if (area < 0) ring.reverse();

  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    if (!Number.isFinite(length)) throw new Error('Non-finite prism edge');
    if (length <= EPSILON) continue;
    const outward = [dz / length, 0, -dx / length];
    addVerticalQuad(sink, atY(a, y0), atY(a, y1), atY(b, y1), atY(b, y0),
      outward, colour, uvMetres);
  }
  for (let i = 1; i < ring.length - 1; i++) {
    addFlatTriangle(sink, [ring[0], ring[i], ring[i + 1]], y1, colour, true, uvMetres);
    addFlatTriangle(sink, [ring[0], ring[i], ring[i + 1]], y0, colour, false, uvMetres);
  }
}

function addOrientedBox(sink, center, tangent, along, across, y0, y1, colour) {
  const direction = unit2(tangent[0], tangent[1]);
  if (direction == null || !Number.isFinite(along) || !Number.isFinite(across) ||
      along <= 0 || across <= 0) return;
  const normal = [-direction[1], direction[0]];
  const halfAlong = along / 2;
  const halfAcross = across / 2;
  const point = (alongSign, acrossSign) => [
    center[0] + direction[0] * alongSign * halfAlong +
      normal[0] * acrossSign * halfAcross,
    center[1] + direction[1] * alongSign * halfAlong +
      normal[1] * acrossSign * halfAcross
  ];
  addPrism(sink, [point(-1, -1), point(1, -1), point(1, 1), point(-1, 1)],
    y0, y1, colour, METAL_UV_METRES);
}

function outerArc(joint, radius) {
  const incoming = joint.incoming.u;
  const outgoing = joint.outgoing.u;
  const turn = incoming[0] * outgoing[1] - incoming[1] * outgoing[0];
  const dot = incoming[0] * outgoing[0] + incoming[1] * outgoing[1];
  if (!Number.isFinite(turn) || !Number.isFinite(dot)) return [];
  // A straight joint needs no patch. An exact reversal still gets a
  // semicircle; its outer side is ambiguous, so choose the positive turn.
  if (turn === 0 && dot > 0) return [];
  const delta = turn === 0 && dot < 0 ? Math.PI : Math.atan2(turn, dot);
  if (!Number.isFinite(delta) || delta === 0) return [];
  const sign = turn === 0 ? 1 : (turn > 0 ? 1 : -1);
  const startX = sign * incoming[1];
  const startZ = -sign * incoming[0];
  const startAngle = Math.atan2(startZ, startX);
  const steps = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 12)));
  const arc = [];
  for (let i = 0; i <= steps; i++) {
    const angle = startAngle + delta * (i / steps);
    arc.push([
      joint.center[0] + radius * Math.cos(angle),
      joint.center[1] + radius * Math.sin(angle)
    ]);
  }
  return arc;
}

function addBridgeEnd(sink, center, left, direction, halfWidth) {
  const leftEdge = offsetPoint(center, left, halfWidth);
  const rightEdge = offsetPoint(center, left, -halfWidth);
  const hint = [direction[0], 0, direction[1]];
  addVerticalQuad(sink, atY(leftEdge, SLAB_BOTTOM), atY(leftEdge, SLAB_TOP),
    atY(rightEdge, SLAB_TOP), atY(rightEdge, SLAB_BOTTOM), hint,
    STONE_COLOUR, STONE_UV_METRES);
}

function addRoadGeometry(road, layerSink, stoneSink) {
  const halfWidth = road.halfWidth;
  for (const segment of road.segments) {
    const leftA = offsetPoint(segment.a, segment.left, halfWidth);
    const rightA = offsetPoint(segment.a, segment.left, -halfWidth);
    const leftB = offsetPoint(segment.b, segment.left, halfWidth);
    const rightB = offsetPoint(segment.b, segment.left, -halfWidth);
    const ribbon = [leftA, rightA, rightB, leftB];
    addFlatQuad(layerSink, ribbon, road.layer.y, road.layer.colour, true, ROAD_UV_METRES);

    if (stoneSink != null) {
      addVerticalQuad(stoneSink, atY(leftA, SLAB_BOTTOM), atY(leftA, SLAB_TOP),
        atY(leftB, SLAB_TOP), atY(leftB, SLAB_BOTTOM),
        [segment.left[0], 0, segment.left[1]], STONE_COLOUR, STONE_UV_METRES);
      addVerticalQuad(stoneSink, atY(rightA, SLAB_BOTTOM), atY(rightA, SLAB_TOP),
        atY(rightB, SLAB_TOP), atY(rightB, SLAB_BOTTOM),
        [-segment.left[0], 0, -segment.left[1]], STONE_COLOUR, STONE_UV_METRES);
      addFlatQuad(stoneSink, ribbon, SLAB_BOTTOM, STONE_COLOUR, false, STONE_UV_METRES);
    }
  }

  for (const joint of road.joints) {
    const arc = outerArc(joint, halfWidth);
    for (let i = 1; i < arc.length; i++) {
      const a = arc[i - 1];
      const b = arc[i];
      addFlatTriangle(layerSink, [joint.center, a, b], road.layer.y,
        road.layer.colour, true, ROAD_UV_METRES);
      if (stoneSink != null) {
        addFlatTriangle(stoneSink, [joint.center, a, b], SLAB_BOTTOM,
          STONE_COLOUR, false, STONE_UV_METRES);
        const middle = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const hint = [middle[0] - joint.center[0], 0, middle[1] - joint.center[1]];
        addVerticalQuad(stoneSink, atY(a, SLAB_BOTTOM), atY(a, SLAB_TOP),
          atY(b, SLAB_TOP), atY(b, SLAB_BOTTOM), hint,
          STONE_COLOUR, STONE_UV_METRES);
      }
    }
  }

  if (stoneSink != null && !road.closed) {
    const first = road.segments[0];
    const last = road.segments[road.segments.length - 1];
    addBridgeEnd(stoneSink, first.a, first.left,
      [-first.u[0], -first.u[1]], halfWidth);
    addBridgeEnd(stoneSink, last.b, last.left, last.u, halfWidth);
  }
}

// Raised footpaths along both sides of a bridge wide enough for cars.
function addBridgeFootpaths(road, pavingSink, stoneSink, paving) {
  const wide = footpathWidth(road.width);
  if (wide === 0) return;
  const top = road.layer.y + FOOTPATH_HEIGHT;
  const inner = road.halfWidth - wide;
  for (const segment of road.segments) {
    for (const side of [1, -1]) {
      const outerA = offsetPoint(segment.a, segment.left, side * road.halfWidth);
      const outerB = offsetPoint(segment.b, segment.left, side * road.halfWidth);
      const innerA = offsetPoint(segment.a, segment.left, side * inner);
      const innerB = offsetPoint(segment.b, segment.left, side * inner);
      addFlatQuad(pavingSink, side === 1 ? [outerA, innerA, innerB, outerB] : [innerA, outerA, outerB, innerB],
        top, paving.colour, true, ROAD_UV_METRES);
      // The kerb faces the traffic.
      addVerticalQuad(stoneSink, atY(innerA, road.layer.y), atY(innerA, top),
        atY(innerB, top), atY(innerB, road.layer.y),
        [-side * segment.left[0], 0, -side * segment.left[1]], STONE_COLOUR, STONE_UV_METRES);
    }
  }
}

function buildRoadIndex(roads) {
  const grid = new Map();
  const overflow = [];
  for (const road of roads) {
    const padding = road.halfWidth + CLEARANCE_OFFSET + 1;
    const minTileX = Math.floor((road.minX - padding) / INDEX_SIZE);
    const minTileZ = Math.floor((road.minZ - padding) / INDEX_SIZE);
    const maxTileX = Math.floor((road.maxX + padding) / INDEX_SIZE);
    const maxTileZ = Math.floor((road.maxZ + padding) / INDEX_SIZE);
    if (![minTileX, minTileZ, maxTileX, maxTileZ].every(Number.isFinite)) {
      overflow.push(road);
      continue;
    }
    const count = (maxTileX - minTileX + 1) * (maxTileZ - minTileZ + 1);
    if (!Number.isSafeInteger(count) || count <= 0 || count > MAX_INDEX_CELLS) {
      overflow.push(road);
      continue;
    }
    for (let x = minTileX; x <= maxTileX; x++) {
      for (let z = minTileZ; z <= maxTileZ; z++) {
        const key = `${x},${z}`;
        let list = grid.get(key);
        if (list == null) {
          list = [];
          grid.set(key, list);
        }
        list.push(road);
      }
    }
  }
  return { grid, overflow };
}

function distanceToSegment(point, segment) {
  const lengthSquared = segment.dx * segment.dx + segment.dz * segment.dz;
  if (!(lengthSquared > 0) || !Number.isFinite(lengthSquared)) {
    return Math.hypot(point[0] - segment.a[0], point[1] - segment.a[1]);
  }
  const t = Math.max(0, Math.min(1,
    ((point[0] - segment.a[0]) * segment.dx +
      (point[1] - segment.a[1]) * segment.dz) / lengthSquared));
  return Math.hypot(point[0] - (segment.a[0] + t * segment.dx),
    point[1] - (segment.a[1] + t * segment.dz));
}

function pointOnRoad(road, point) {
  for (const segment of road.segments) {
    if (distanceToSegment(point, segment) <= road.halfWidth + EPSILON) return true;
  }
  return false;
}

function listBlocks(list, current, point) {
  if (list == null) return false;
  for (const other of list) {
    if (other !== current && pointOnRoad(other, point)) return true;
  }
  return false;
}

function pointIsBlocked(point, current, index) {
  if (!isPoint(point)) throw new Error('Non-finite road clearance sample');
  const key = `${Math.floor(point[0] / INDEX_SIZE)},${Math.floor(point[1] / INDEX_SIZE)}`;
  return listBlocks(index.grid.get(key), current, point) ||
    listBlocks(index.overflow, current, point);
}

function makeStations(road) {
  const stations = [];
  const addNormal = (station, segment) => {
    station.normalX += segment.left[0];
    station.normalZ += segment.left[1];
  };

  for (let i = 0; i < road.segments.length; i++) {
    const segment = road.segments[i];
    const intervals = Math.max(1, Math.ceil(segment.length / SAMPLE_STEP));
    for (let j = 0; j <= intervals; j++) {
      if (j === 0 && i > 0) {
        addNormal(stations[stations.length - 1], segment);
        continue;
      }
      if (road.closed && i === road.segments.length - 1 && j === intervals) {
        addNormal(stations[0], segment);
        continue;
      }
      const t = j / intervals;
      const station = {
        center: [segment.a[0] + segment.dx * t, segment.a[1] + segment.dz * t],
        normalX: 0, normalZ: 0, fallback: segment.left
      };
      stations.push(station);
      addNormal(station, segment);
    }
  }

  for (const station of stations) {
    const length = Math.hypot(station.normalX, station.normalZ);
    station.normal = length > EPSILON ?
      [station.normalX / length, station.normalZ / length] : station.fallback;
  }
  return stations;
}

function stationsLength(stations, closed) {
  let length = 0;
  const count = closed ? stations.length : stations.length - 1;
  for (let i = 0; i < count; i++) {
    const a = stations[i].center;
    const b = stations[(i + 1) % stations.length].center;
    length += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return length;
}

function simplifyStations(stations, closed) {
  if (stations.length <= 2) return stations;
  const count = stations.length;
  const simplified = [];
  for (let i = 0; i < count; i++) {
    if (!closed && (i === 0 || i === count - 1)) {
      simplified.push(stations[i]);
      continue;
    }
    const previous = stations[(i + count - 1) % count];
    const current = stations[i];
    const next = stations[(i + 1) % count];
    const incoming = unit2(current.center[0] - previous.center[0],
      current.center[1] - previous.center[1]);
    const outgoing = unit2(next.center[0] - current.center[0],
      next.center[1] - current.center[1]);
    if (incoming != null && outgoing != null) {
      const cross = incoming[0] * outgoing[1] - incoming[1] * outgoing[0];
      const dot = incoming[0] * outgoing[0] + incoming[1] * outgoing[1];
      if (dot > 0 && Math.abs(cross) <= 1e-10) continue;
    }
    simplified.push(current);
  }
  return simplified.length >= 2 ? simplified : stations;
}

function makeClearRuns(stations, blocked, closed) {
  if (stations.length < 2) return [];
  if (closed && blocked.every(value => !value)) {
    const run = { stations, closed: true };
    return stationsLength(stations, true) >= MINIMUM_RUN_LENGTH - EPSILON ? [run] : [];
  }

  const runs = [];
  let current = [];
  const flush = () => {
    if (current.length >= 2 &&
        stationsLength(current, false) >= MINIMUM_RUN_LENGTH - EPSILON) {
      runs.push({ stations: current, closed: false });
    }
    current = [];
  };

  if (!closed) {
    for (let i = 0; i < stations.length; i++) {
      if (blocked[i]) flush();
      else current.push(stations[i]);
    }
    flush();
    return runs;
  }

  const firstBlocked = blocked.findIndex(Boolean);
  if (firstBlocked < 0) return runs;
  for (let step = 1; step <= stations.length; step++) {
    const index = (firstBlocked + step) % stations.length;
    if (blocked[index]) flush();
    else current.push(stations[index]);
  }
  flush();
  return runs;
}

function makeParapetSections(road, run, side) {
  return run.stations.map(station => {
    const outward = unit2(side * station.normal[0], side * station.normal[1]);
    if (outward == null) return null;
    const point = distance => offsetPoint(station.center, outward, distance);
    const h = road.halfWidth;
    return {
      outward,
      inner: point(h),
      outer: point(h + PARAPET_THICKNESS),
      copingInner: point(h - COPING_OVERHANG),
      copingOuter: point(h + PARAPET_THICKNESS + COPING_OVERHANG)
    };
  });
}

function addParapetEnd(sink, section, tangent, start) {
  const hint = start ? [-tangent[0], 0, -tangent[1]] : [tangent[0], 0, tangent[1]];
  addVerticalQuad(sink, atY(section.inner, SLAB_BOTTOM), atY(section.inner, PARAPET_TOP),
    atY(section.outer, PARAPET_TOP), atY(section.outer, SLAB_BOTTOM), hint,
    STONE_COLOUR, STONE_UV_METRES);
  addVerticalQuad(sink, atY(section.copingInner, PARAPET_TOP),
    atY(section.copingInner, PARAPET_TOP + COPING_THICKNESS),
    atY(section.copingOuter, PARAPET_TOP + COPING_THICKNESS),
    atY(section.copingOuter, PARAPET_TOP), hint, STONE_COLOUR, STONE_UV_METRES);
}

function addParapetInterval(sink, a, b) {
  const middle = unit2(a.outward[0] + b.outward[0], a.outward[1] + b.outward[1]) || a.outward;
  const inwardHint = [-middle[0], 0, -middle[1]];
  const outwardHint = [middle[0], 0, middle[1]];

  addVerticalQuad(sink, atY(a.inner, SLAB_BOTTOM), atY(a.inner, PARAPET_TOP),
    atY(b.inner, PARAPET_TOP), atY(b.inner, SLAB_BOTTOM), inwardHint,
    STONE_COLOUR, STONE_UV_METRES);
  addVerticalQuad(sink, atY(a.outer, SLAB_BOTTOM), atY(a.outer, PARAPET_TOP),
    atY(b.outer, PARAPET_TOP), atY(b.outer, SLAB_BOTTOM), outwardHint,
    STONE_COLOUR, STONE_UV_METRES);
  addFlatQuad(sink, [a.inner, a.outer, b.outer, b.inner], SLAB_BOTTOM,
    STONE_COLOUR, false, STONE_UV_METRES);

  addVerticalQuad(sink, atY(a.copingInner, PARAPET_TOP),
    atY(a.copingInner, PARAPET_TOP + COPING_THICKNESS),
    atY(b.copingInner, PARAPET_TOP + COPING_THICKNESS),
    atY(b.copingInner, PARAPET_TOP), inwardHint, STONE_COLOUR, STONE_UV_METRES);
  addVerticalQuad(sink, atY(a.copingOuter, PARAPET_TOP),
    atY(a.copingOuter, PARAPET_TOP + COPING_THICKNESS),
    atY(b.copingOuter, PARAPET_TOP + COPING_THICKNESS),
    atY(b.copingOuter, PARAPET_TOP), outwardHint, STONE_COLOUR, STONE_UV_METRES);
  addFlatQuad(sink, [a.copingInner, a.copingOuter, b.copingOuter, b.copingInner],
    PARAPET_TOP + COPING_THICKNESS, STONE_COLOUR, true, STONE_UV_METRES);
  addFlatQuad(sink, [a.copingInner, a.inner, b.inner, b.copingInner], PARAPET_TOP,
    STONE_COLOUR, false, STONE_UV_METRES);
  addFlatQuad(sink, [a.outer, a.copingOuter, b.copingOuter, b.outer], PARAPET_TOP,
    STONE_COLOUR, false, STONE_UV_METRES);
}

function addParapet(sink, road, run, side) {
  const sections = makeParapetSections(road, run, side);
  if (sections.some(section => section == null)) return;
  const intervalCount = run.closed ? sections.length : sections.length - 1;
  for (let i = 0; i < intervalCount; i++) {
    addParapetInterval(sink, sections[i], sections[(i + 1) % sections.length]);
  }
  if (run.closed || sections.length < 2) return;

  const first = run.stations[0].center;
  const second = run.stations[1].center;
  const firstTangent = unit2(second[0] - first[0], second[1] - first[1]);
  if (firstTangent != null) addParapetEnd(sink, sections[0], firstTangent, true);

  const last = run.stations[run.stations.length - 1].center;
  const previous = run.stations[run.stations.length - 2].center;
  const lastTangent = unit2(last[0] - previous[0], last[1] - previous[1]);
  if (lastTangent != null) {
    addParapetEnd(sink, sections[sections.length - 1], lastTangent, false);
  }
}

function makeRailingPath(road, run, side) {
  const points = [];
  for (const station of run.stations) {
    const outward = unit2(side * station.normal[0], side * station.normal[1]);
    if (outward == null) return null;
    points.push(offsetPoint(station.center, outward, road.halfWidth + RAILING_OFFSET));
  }
  const intervals = [];
  let total = 0;
  const count = run.closed ? points.length : points.length - 1;
  for (let i = 0; i < count; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const tangent = unit2(b[0] - a[0], b[1] - a[1]);
    if (length <= EPSILON || tangent == null) continue;
    intervals.push({ a, b, length, start: total, tangent });
    total += length;
  }
  return { intervals, total, closed: run.closed };
}

function sampleRailingPath(path, distance) {
  if (path.intervals.length === 0) return null;
  const d = Math.max(0, Math.min(path.total, distance));
  let interval = path.intervals[path.intervals.length - 1];
  for (const candidate of path.intervals) {
    if (d <= candidate.start + candidate.length + EPSILON) {
      interval = candidate;
      break;
    }
  }
  const t = Math.max(0, Math.min(1, (d - interval.start) / interval.length));
  return {
    center: [interval.a[0] + (interval.b[0] - interval.a[0]) * t,
      interval.a[1] + (interval.b[1] - interval.a[1]) * t],
    tangent: interval.tangent
  };
}

function addRailing(sink, road, run, side) {
  const path = makeRailingPath(road, run, side);
  if (path == null || path.total < MINIMUM_RUN_LENGTH - EPSILON) return;
  const base = road.layer.y;
  const top = base + RAILING_HEIGHT;

  for (const interval of path.intervals) {
    const center = [(interval.a[0] + interval.b[0]) / 2,
      (interval.a[1] + interval.b[1]) / 2];
    const lowerCenter = base + 0.55;
    const upperCenter = top - RAILING_RAIL_SIZE / 2;
    for (const railCenter of [lowerCenter, upperCenter]) {
      addOrientedBox(sink, center, interval.tangent, interval.length,
        RAILING_RAIL_SIZE, railCenter - RAILING_RAIL_SIZE / 2,
        railCenter + RAILING_RAIL_SIZE / 2, RAILING_COLOUR);
    }
  }

  const postDistances = [];
  if (path.closed) {
    const count = Math.max(1, Math.ceil(path.total / RAILING_POST_SPACING));
    for (let i = 0; i < count; i++) postDistances.push(path.total * i / count);
  } else {
    for (let d = 0; d < path.total; d += RAILING_POST_SPACING) postDistances.push(d);
    postDistances.push(path.total);
  }
  for (const distance of postDistances) {
    const sample = sampleRailingPath(path, distance);
    if (sample == null) continue;
    addOrientedBox(sink, sample.center, sample.tangent, RAILING_POST_SIZE,
      RAILING_POST_SIZE, base, top, RAILING_COLOUR);
  }
}

function texturedMaterial(textures, bumpScale) {
  return new THREE.MeshStandardMaterial({
    map: textures.map,
    bumpMap: textures.bumpMap,
    roughnessMap: textures.roughnessMap,
    bumpScale,
    roughness: 1,
    metalness: 0,
    vertexColors: true,
    side: THREE.FrontSide
  });
}

function getMaterials() {
  const paving = pavingTexture();
  const asphalt = asphaltTexture();
  const stone = stoneTexture();
  const layers = {};
  for (const spec of LAYER_SPECS) {
    const material = texturedMaterial(spec.texture === 'paving' ? paving : asphalt, 0.035);
    material.polygonOffset = true;
    material.polygonOffsetFactor = spec.polygonOffsetFactor;
    material.polygonOffsetUnits = spec.polygonOffsetUnits;
    layers[spec.key] = material;
  }
  return {
    layers,
    // Raised above the road, so it is drawn as an ordinary surface, not a painted ground layer.
    footpath: texturedMaterial(paving, 0.035),
    limestone: texturedMaterial(stone, 0.04),
    railing: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.45,
      metalness: 0.55,
      vertexColors: true,
      side: THREE.FrontSide
    })
  };
}

function bucketFor(buckets, key, material, name, castShadow) {
  let bucket = buckets.get(key);
  if (bucket == null) {
    bucket = { sink: newSink(), material, name, castShadow };
    buckets.set(key, bucket);
  }
  return bucket.sink;
}

export function buildRoads(city) {
  const group = new THREE.Group();
  group.name = 'roads';
  const rawRoads = city != null && Array.isArray(city.roads) ? city.roads : [];
  const roads = [];
  for (const raw of rawRoads) {
    const road = prepareRoad(raw);
    if (road != null) roads.push(road);
  }
  if (roads.length === 0) return group;

  const materials = getMaterials();
  const buckets = new Map();
  const index = buildRoadIndex(roads);

  for (const road of roads) {
    const tile = `${road.tileX},${road.tileZ}`;
    const layerSink = bucketFor(buckets, `road:${road.layer.key}:${tile}`,
      materials.layers[road.layer.key], `roads-${road.layer.key}-tile-${tile}`, false);
    const stoneSink = road.bridge ? bucketFor(buckets, `limestone:${tile}`,
      materials.limestone, `bridge-limestone-tile-${tile}`, true) : null;
    addRoadGeometry(road, layerSink, stoneSink);

    if (!road.bridge) continue;
    const paving = LAYER_SPECS.find(spec => spec.key === 'paths');
    if (paving) {
      addBridgeFootpaths(road, bucketFor(buckets, `footpath:${tile}`, materials.footpath,
        `bridge-footpath-tile-${tile}`, false), stoneSink, paving);
    }
    const railing = road.width < RAILING_WIDTH_LIMIT;
    const railingSink = railing ? bucketFor(buckets, `railing:${tile}`,
      materials.railing, `bridge-railing-tile-${tile}`, true) : null;
    const stations = makeStations(road);

    for (const side of [1, -1]) {
      const blocked = stations.map(station => {
        const outward = unit2(side * station.normal[0], side * station.normal[1]);
        if (outward == null) return true;
        const point = offsetPoint(station.center, outward,
          road.halfWidth + CLEARANCE_OFFSET);
        return pointIsBlocked(point, road, index);
      });
      const runs = makeClearRuns(stations, blocked, road.closed);
      for (const run of runs) {
        const geometryRun = {
          ...run, stations: simplifyStations(run.stations, run.closed)
        };
        if (railing) addRailing(railingSink, road, geometryRun, side);
        else addParapet(stoneSink, road, geometryRun, side);
      }
    }
  }

  for (const bucket of buckets.values()) {
    const geometry = geometryFromSink(bucket.sink, bucket.name);
    if (geometry == null) continue;
    const mesh = new THREE.Mesh(geometry, bucket.material);
    mesh.name = bucket.name;
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
