import { pointInRing, distToSegment } from './collision.js';

const SAMPLE_SPACING = 0.25;
const MIN_SEGMENT_LENGTH = 0.01;
const MIN_PIECE_LENGTH = 1;
const HALF_WIDTH = 0.7;
const WATER_PROBE = 0.7;
const CORNER_EXTENSION = 0.7;

function isPoint(point) {
  return point != null && point.length >= 2 &&
    Number.isFinite(point[0]) && Number.isFinite(point[1]);
}

function copyPoint(point) {
  return [point[0], point[1]];
}

function samePoint(a, b) {
  return a[0] === b[0] && a[1] === b[1];
}

function makeBox(points) {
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

function prepareRoad(raw) {
  if (raw == null || !Array.isArray(raw.p)) return null;
  const box = makeBox(raw.p);
  if (box === null) return null;
  const width = Number.isFinite(raw.w) ? Math.max(0, raw.w) : 0;
  const clearance = width / 2 + 1.5;
  const segments = [];
  for (let i = 0; i + 1 < raw.p.length; i++) {
    const a = raw.p[i];
    const b = raw.p[i + 1];
    if (!isPoint(a) || !isPoint(b)) continue;
    segments.push({ a: copyPoint(a), b: copyPoint(b) });
  }
  if (segments.length === 0 && raw.p.length === 1 && isPoint(raw.p[0])) {
    const a = copyPoint(raw.p[0]);
    segments.push({ a, b: copyPoint(a) });
  }
  return { segments, clearance, box: growBox(box, clearance) };
}

function preparePolygon(raw, margin = 0) {
  if (raw == null || !Array.isArray(raw.p)) return null;
  const box = makeBox(raw.p);
  if (box === null) return null;
  return {
    outer: raw.p,
    holes: Array.isArray(raw.holes) ? raw.holes : [],
    box: growBox(box, margin)
  };
}

function inPolygon(x, z, polygon) {
  if (!pointInRing(x, z, polygon.outer)) return false;
  for (const hole of polygon.holes) {
    if (pointInRing(x, z, hole)) return false;
  }
  return true;
}

function clearAt(point, info, roads, buildings, waters) {
  const x = point[0];
  const z = point[1];
  for (const road of roads) {
    for (const line of road.segments) {
      const distance = distToSegment(
        x, z, line.a[0], line.a[1], line.b[0], line.b[1]
      );
      if (!(distance >= road.clearance)) return false;
    }
  }
  for (const building of buildings) {
    if (inPolygon(x, z, building)) return false;
  }

  const ux = info.dx / info.length;
  const uz = info.dz / info.length;
  const probes = [
    [x, z],
    [x + uz * WATER_PROBE, z - ux * WATER_PROBE],
    [x - uz * WATER_PROBE, z + ux * WATER_PROBE]
  ];
  for (const probe of probes) {
    if (!isPoint(probe)) return false;
    for (const water of waters) {
      if (inPolygon(probe[0], probe[1], water)) return false;
    }
  }
  return true;
}

function makePieces(info, roads, buildings, waters) {
  const intervalCount = Math.ceil(info.length / SAMPLE_SPACING);
  if (!Number.isFinite(intervalCount)) return [];
  const intervals = Math.max(1, intervalCount);
  const samples = [];
  for (let i = 0; i <= intervals; i++) {
    let point;
    if (i === 0) {
      point = info.a;
    } else if (i === intervals) {
      point = info.b;
    } else {
      const t = i / intervals;
      point = [info.a[0] + info.dx * t, info.a[1] + info.dz * t];
    }
    if (!isPoint(point)) {
      samples.push(null);
      continue;
    }
    const clean = copyPoint(point);
    samples.push({ point: clean, clear: clearAt(clean, info, roads, buildings, waters) });
  }

  const pieces = [];
  let runStart = -1;
  for (let i = 0; i <= samples.length; i++) {
    const clear = i < samples.length && samples[i] !== null && samples[i].clear;
    if (clear) {
      if (runStart === -1) runStart = i;
      continue;
    }
    if (runStart === -1) continue;

    const first = samples[runStart].point;
    const last = samples[i - 1].point;
    const length = Math.hypot(last[0] - first[0], last[1] - first[1]);
    if (length >= MIN_PIECE_LENGTH) {
      pieces.push({
        a: first,
        b: last,
        ux: info.dx / info.length,
        uz: info.dz / info.length,
        atStart: runStart === 0,
        atEnd: i - 1 === samples.length - 1,
        extendStart: false,
        extendEnd: false
      });
    }
    runStart = -1;
  }
  return pieces;
}

function connectPieces(before, after) {
  if (!samePoint(before.b, after.a)) return;
  const ending = before.pieces.find(piece => piece.atEnd);
  const starting = after.pieces.find(piece => piece.atStart);
  if (ending == null || starting == null || !samePoint(ending.b, starting.a)) return;
  ending.extendEnd = true;
  starting.extendStart = true;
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

function makeFootprint(a, b) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const length = Math.hypot(dx, dz);
  if (!(length > 0) || !Number.isFinite(length)) return null;
  const nx = dz / length * HALF_WIDTH;
  const nz = -dx / length * HALF_WIDTH;
  const footprint = [
    [a[0] + nx, a[1] + nz],
    [b[0] + nx, b[1] + nz],
    [b[0] - nx, b[1] - nz],
    [a[0] - nx, a[1] - nz]
  ];
  if (!footprint.every(isPoint)) return null;
  if (signedArea(footprint) < 0) footprint.reverse();
  return footprint;
}

export function cityWallPieces(city) {
  if (city == null || typeof city !== 'object') return [];
  const roads = (Array.isArray(city.roads) ? city.roads : [])
    .map(prepareRoad).filter(road => road !== null);
  const buildings = (Array.isArray(city.buildings) ? city.buildings : [])
    .map(raw => preparePolygon(raw)).filter(polygon => polygon !== null);
  const waters = (Array.isArray(city.water) ? city.water : [])
    .map(raw => preparePolygon(raw, WATER_PROBE)).filter(polygon => polygon !== null);
  const pieces = [];
  const walls = Array.isArray(city.walls) ? city.walls : [];

  for (const wall of walls) {
    if (wall == null || !Array.isArray(wall.p)) continue;
    const raw = wall.p;
    const closed = raw.length >= 3 && isPoint(raw[0]) &&
      isPoint(raw[raw.length - 1]) && samePoint(raw[0], raw[raw.length - 1]);
    const infos = new Map();

    for (let i = 0; i + 1 < raw.length; i++) {
      const a = raw[i];
      const b = raw[i + 1];
      if (!isPoint(a) || !isPoint(b)) continue;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const length = Math.hypot(dx, dz);
      if (!Number.isFinite(length) || length < MIN_SEGMENT_LENGTH) continue;
      infos.set(i, {
        a: copyPoint(a),
        b: copyPoint(b),
        dx,
        dz,
        length,
        pieces: [],
        box: {
          minX: Math.min(a[0], b[0]),
          minZ: Math.min(a[1], b[1]),
          maxX: Math.max(a[0], b[0]),
          maxZ: Math.max(a[1], b[1])
        }
      });
    }

    for (const info of infos.values()) {
      const nearbyRoads = roads.filter(road => boxesTouch(road.box, info.box));
      const nearbyBuildings = buildings.filter(building => boxesTouch(building.box, info.box));
      const nearbyWaters = waters.filter(water => boxesTouch(water.box, info.box));
      info.pieces = makePieces(info, nearbyRoads, nearbyBuildings, nearbyWaters);
      for (const piece of info.pieces) pieces.push(piece);
    }

    const ordered = Array.from(infos.values());
    for (let i = 0; i + 1 < ordered.length; i++) {
      connectPieces(ordered[i], ordered[i + 1]);
    }
    if (closed && ordered.length > 0) {
      connectPieces(ordered[ordered.length - 1], ordered[0]);
    }
  }

  const output = [];
  for (const piece of pieces) {
    const a = copyPoint(piece.a);
    const b = copyPoint(piece.b);
    if (piece.extendStart) {
      a[0] -= piece.ux * CORNER_EXTENSION;
      a[1] -= piece.uz * CORNER_EXTENSION;
    }
    if (piece.extendEnd) {
      b[0] += piece.ux * CORNER_EXTENSION;
      b[1] += piece.uz * CORNER_EXTENSION;
    }
    if (!isPoint(a) || !isPoint(b)) continue;
    const footprint = makeFootprint(a, b);
    if (footprint !== null) output.push({ a, b, p: footprint });
  }
  return output;
}
