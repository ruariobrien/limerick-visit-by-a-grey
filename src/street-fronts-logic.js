const EPS = 1e-9;
const GEOMETRY_EPS = 1e-10;
const CELL = 20;
const MAX_LANE_CLEARANCE = 5 / 2 + 0.6;
const EXCLUDED = new Set([
  'roof', 'shed', 'garage', 'church', 'cathedral', 'chapel', 'ruins',
  'parking', 'greenhouse'
]);
const SHOP_KINDS = new Set(['retail', 'commercial', 'bank', 'restaurant', 'pub']);
const PATH_KINDS = new Set(['footway', 'path', 'cycleway', 'steps', 'track']);

function pointsOf(raw, ring = false) {
  if (!Array.isArray(raw)) return [];
  const points = [];
  for (const point of raw) {
    if (!Array.isArray(point) || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) continue;
    const p = [point[0], point[1]];
    const previous = points[points.length - 1];
    if (!previous || previous[0] !== p[0] || previous[1] !== p[1]) points.push(p);
  }
  if (ring && points.length > 1) {
    const first = points[0], last = points[points.length - 1];
    if (first[0] === last[0] && first[1] === last[1]) points.pop();
  }
  return points;
}

function areaOf(ring) {
  let area = 0;
  const x0 = ring[0][0], z0 = ring[0][1];
  for (let i = 1; i < ring.length - 1; i++) {
    const a = ring[i], b = ring[i + 1];
    area += (a[0] - x0) * (b[1] - z0) - (b[0] - x0) * (a[1] - z0);
  }
  return area / 2;
}

function canonicalRing(raw) {
  let ring = pointsOf(raw, true);
  if (ring.length < 3) return null;
  const area = areaOf(ring);
  if (!Number.isFinite(area) || Math.abs(area) < GEOMETRY_EPS) return null;
  if (area < 0) ring.reverse();
  // A canonical start makes reversing or closing a ring produce the same edges.
  let start = 0;
  for (let i = 1; i < ring.length; i++) {
    const p = ring[i], q = ring[start];
    if (p[0] < q[0] || (p[0] === q[0] && p[1] < q[1])) start = i;
  }
  if (start) ring = ring.slice(start).concat(ring.slice(0, start));
  return ring;
}

function inside(ring, x, z) {
  let result = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const cross = (x - a[0]) * dz - (z - a[1]) * dx;
    const tolerance = GEOMETRY_EPS * Math.max(1, Math.abs(dx), Math.abs(dz));
    if (Math.abs(cross) <= tolerance &&
        x >= Math.min(a[0], b[0]) - GEOMETRY_EPS &&
        x <= Math.max(a[0], b[0]) + GEOMETRY_EPS &&
        z >= Math.min(a[1], b[1]) - GEOMETRY_EPS &&
        z <= Math.max(a[1], b[1]) + GEOMETRY_EPS) return true;
    if ((a[1] > z) !== (b[1] > z) &&
        x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) result = !result;
  }
  return result;
}

function makeBuilding(raw, index) {
  const ring = canonicalRing(raw.p);
  if (ring === null) return null;
  const edges = [];
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const p of ring) {
    minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
    minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]);
  }
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    if (!Number.isFinite(length) || length <= EPS) continue;
    edges.push({ a, b, dx, dz, length, nx: dz / length, nz: -dx / length,
      minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]),
      minZ: Math.min(a[1], b[1]), maxZ: Math.max(a[1], b[1]) });
  }
  if (edges.length < 3) return null;
  return { raw, index, ring, edges, minX, minZ, maxX, maxZ };
}

function piecesOf(raw) {
  const points = pointsOf(raw.p), pieces = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    if (!Number.isFinite(length) || length <= EPS) continue;
    pieces.push({ a, b, dx, dz, length, length2: length * length,
      minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]),
      minZ: Math.min(a[1], b[1]), maxZ: Math.max(a[1], b[1]) });
  }
  return pieces;
}

function makeGrid(items, padding = 0) {
  const cells = new Map(), overflow = [];
  for (const item of items) {
    const x0 = Math.floor((item.minX - padding) / CELL);
    const x1 = Math.floor((item.maxX + padding) / CELL);
    const z0 = Math.floor((item.minZ - padding) / CELL);
    const z1 = Math.floor((item.maxZ + padding) / CELL);
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > 256) {
      overflow.push(item);
      continue;
    }
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const key = `${x},${z}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(item);
    }
  }
  return { cells, overflow };
}

function nearby(grid, minX, minZ, maxX, maxZ) {
  const result = new Set(grid.overflow);
  const x0 = Math.floor(minX / CELL), x1 = Math.floor(maxX / CELL);
  const z0 = Math.floor(minZ / CELL), z1 = Math.floor(maxZ / CELL);
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
    const list = grid.cells.get(`${x},${z}`);
    if (list) for (const item of list) result.add(item);
  }
  return result;
}

function pointDistance(point, piece) {
  const t = Math.max(0, Math.min(1,
    ((point[0] - piece.a[0]) * piece.dx + (point[1] - piece.a[1]) * piece.dz) / piece.length2));
  const x = piece.a[0] + t * piece.dx, z = piece.a[1] + t * piece.dz;
  return { distance: Math.hypot(point[0] - x, point[1] - z), x, z };
}

function cross(a, b, c) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function onSegment(a, b, p) {
  return p[0] >= Math.min(a[0], b[0]) - GEOMETRY_EPS &&
    p[0] <= Math.max(a[0], b[0]) + GEOMETRY_EPS &&
    p[1] >= Math.min(a[1], b[1]) - GEOMETRY_EPS &&
    p[1] <= Math.max(a[1], b[1]) + GEOMETRY_EPS;
}

function segmentsIntersect(a, b, c, d) {
  const ab1 = cross(a, b, c), ab2 = cross(a, b, d);
  const cd1 = cross(c, d, a), cd2 = cross(c, d, b);
  if (((ab1 > GEOMETRY_EPS && ab2 < -GEOMETRY_EPS) ||
       (ab1 < -GEOMETRY_EPS && ab2 > GEOMETRY_EPS)) &&
      ((cd1 > GEOMETRY_EPS && cd2 < -GEOMETRY_EPS) ||
       (cd1 < -GEOMETRY_EPS && cd2 > GEOMETRY_EPS))) return true;
  return (Math.abs(ab1) <= GEOMETRY_EPS && onSegment(a, b, c)) ||
    (Math.abs(ab2) <= GEOMETRY_EPS && onSegment(a, b, d)) ||
    (Math.abs(cd1) <= GEOMETRY_EPS && onSegment(c, d, a)) ||
    (Math.abs(cd2) <= GEOMETRY_EPS && onSegment(c, d, b));
}

function segmentDistance(a, b, piece) {
  if (segmentsIntersect(a, b, piece.a, piece.b)) return 0;
  return Math.min(
    pointDistance(a, piece).distance, pointDistance(b, piece).distance,
    pointDistance(piece.a, { a, b, dx: b[0] - a[0], dz: b[1] - a[1],
      length2: (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 }).distance,
    pointDistance(piece.b, { a, b, dx: b[0] - a[0], dz: b[1] - a[1],
      length2: (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 }).distance
  );
}

function laneClearance(lane) {
  const width = Number.isFinite(lane.raw.w) ? lane.raw.w : 2.4;
  return Math.max(2.4, Math.min(5, width)) / 2 + 0.6;
}

function bayPiece(edge, index, bays) {
  const a = [edge.a[0] + edge.dx * index / bays,
    edge.a[1] + edge.dz * index / bays];
  const b = [edge.a[0] + edge.dx * (index + 1) / bays,
    edge.a[1] + edge.dz * (index + 1) / bays];
  const dx = b[0] - a[0], dz = b[1] - a[1];
  return { a, b, dx, dz, length2: dx * dx + dz * dz };
}

function longestFreeRun(taken) {
  let first = 0, count = 0, start = 0, current = 0;
  for (let i = 0; i <= taken.length; i++) {
    if (i < taken.length && !taken[i]) {
      if (current === 0) start = i;
      current++;
    } else {
      if (current > count) {
        first = start;
        count = current;
      }
      current = 0;
    }
  }
  return { first, count };
}

function freeEdges(building, buildingGrid, laneGrid) {
  const result = [];
  for (const edge of building.edges) {
    if (edge.length < 2) continue;
    const mx = (edge.a[0] + edge.b[0]) / 2, mz = (edge.a[1] + edge.b[1]) / 2;
    const px = mx + edge.nx * 0.8, pz = mz + edge.nz * 0.8;
    let blocked = false;
    for (const other of nearby(buildingGrid, px, pz, px, pz)) {
      if (other !== building && inside(other.ring, px, pz)) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;
    const bays = Math.max(1, Math.round(edge.length / 3.2));
    const lanes = nearby(laneGrid, edge.minX - MAX_LANE_CLEARANCE,
      edge.minZ - MAX_LANE_CLEARANCE, edge.maxX + MAX_LANE_CLEARANCE,
      edge.maxZ + MAX_LANE_CLEARANCE);
    const taken = new Array(bays).fill(false);
    for (let i = 0; i < bays; i++) {
      const piece = bayPiece(edge, i, bays);
      for (const lane of lanes) {
        const clearance = laneClearance(lane);
        for (const lanePiece of lane.pieces) {
          if (segmentDistance(piece.a, piece.b, lanePiece) < clearance) {
            taken[i] = true;
            break;
          }
        }
        if (taken[i]) break;
      }
    }
    const run = longestFreeRun(taken);
    if (run.count > 0) result.push({ ...edge, mx, mz, bays,
      runFirst: run.first, runCount: run.count });
  }
  return result;
}

function roadDistances(edge, roadGrid) {
  const point = [edge.mx, edge.mz];
  let any = null, front = null;
  // The grid already pads road bounds by 40 m, so only the midpoint's cell
  // is needed. Compare complete roads, not individual pieces: a farther
  // piece in front must not hide the nearest piece behind the wall.
  for (const road of nearby(roadGrid, edge.mx, edge.mz, edge.mx, edge.mz)) {
    let nearest = null;
    for (const piece of road.pieces) {
      const candidate = pointDistance(point, piece);
      if (!nearest || candidate.distance < nearest.distance) nearest = candidate;
    }
    if (!nearest || nearest.distance > 40 + EPS) continue;
    if (!any || nearest.distance < any.distance) any = nearest;
    const dot = (nearest.x - edge.mx) * edge.nx + (nearest.z - edge.mz) * edge.nz;
    if (dot > 0 && (!front || nearest.distance < front.distance)) front = nearest;
  }
  return { any, front };
}

function idSeed(id, index) {
  if (id != null) {
    let numeric = NaN;
    try { numeric = Number(id); } catch { /* Use the string hash below. */ }
    if (Number.isFinite(numeric)) return Math.trunc(numeric) >>> 0;
    const text = String(id);
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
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

function chooseBay(bays, seed) {
  if (bays <= 2) return 0;
  const middle = Math.floor(bays / 2), choices = [middle];
  if (middle > 0) choices.push(middle - 1);
  if (middle + 1 < bays) choices.push(middle + 1);
  return choices[mixSeed(seed, 0x9e3779b9) % choices.length];
}

function longest(edges) {
  let best = edges[0];
  for (let i = 1; i < edges.length; i++) {
    if (edges[i].length > best.length + EPS) best = edges[i];
  }
  return best;
}

function makeRecord(building, edge, kind) {
  const raw = building.raw, seed = idSeed(raw.id, building.index);
  const bays = edge.bays;
  const storeys = Math.max(1, Math.round(raw.h / 3.2));
  let first = edge.runFirst, count = edge.runCount;
  if (kind === 'shop' && count > 6) {
    first += Math.floor((count - 6) / 2);
    count = 6;
  }
  return { id: raw.id, kind, ax: edge.a[0], az: edge.a[1], bx: edge.b[0], bz: edge.b[1],
    bays, first, count, bay: first + chooseBay(count, seed),
    height: raw.h / storeys, seed };
}

// `named` holds the ids of buildings known to house a shop, pub or café.
export function chooseFronts(city, skip = new Set(), named = new Set()) {
  if (!city || !Array.isArray(city.buildings)) return [];
  const skipped = skip instanceof Set ? skip : new Set(skip || []);
  const all = [];
  for (let i = 0; i < city.buildings.length; i++) {
    const raw = city.buildings[i];
    if (!raw || !Array.isArray(raw.p)) continue;
    const building = makeBuilding(raw, i);
    if (building) all.push(building);
  }
  const buildings = all.filter(building => {
    const raw = building.raw;
    return !skipped.has(raw.id) && Number.isFinite(raw.h) && raw.h >= 3.5 && !EXCLUDED.has(raw.k);
  });
  if (!buildings.length) return [];
  const buildingGrid = makeGrid(all), roads = [], lanes = [];
  for (const raw of Array.isArray(city.roads) ? city.roads : []) {
    if (!raw || !Array.isArray(raw.p)) continue;
    const pieces = piecesOf(raw);
    if (!pieces.length) continue;
    const item = { raw, pieces, minX: Math.min(...pieces.map(p => p.minX)),
      maxX: Math.max(...pieces.map(p => p.maxX)), minZ: Math.min(...pieces.map(p => p.minZ)),
      maxZ: Math.max(...pieces.map(p => p.maxZ)) };
    if (raw.t) lanes.push(item);
    else if (!PATH_KINDS.has(raw.k)) roads.push(item);
  }
  const roadGrid = makeGrid(roads, 40), laneGrid = makeGrid(lanes, MAX_LANE_CLEARANCE);
  const result = [];
  for (const building of buildings) {
    const edges = freeEdges(building, buildingGrid, laneGrid);
    if (!edges.length) continue;
    const directed = [];
    let roadNearby = false;
    for (const edge of edges) {
      const distances = roadDistances(edge, roadGrid);
      if (distances.any) roadNearby = true;
      if (distances.front) directed.push({ edge, distance: distances.front.distance });
    }
    if (directed.length) {
      const nearest = Math.min(...directed.map(candidate => candidate.distance));
      const tied = directed.filter(candidate => candidate.distance <= nearest + 2 + EPS);
      result.push(makeRecord(building, longest(tied.map(candidate => candidate.edge)),
        SHOP_KINDS.has(building.raw.k) || named.has(building.raw.id) ? 'shop' : 'door'));
    } else if (!roadNearby) {
      result.push(makeRecord(building, longest(edges),
        SHOP_KINDS.has(building.raw.k) || named.has(building.raw.id) ? 'shop' : 'door'));
    }
  }
  return result;
}
