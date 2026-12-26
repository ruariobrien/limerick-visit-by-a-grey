const CELL_SIZE = 20;
const CELL_PADDING = 2;
const MAX_SUBSTEP = 0.25;
const FREE_SEARCH_STEP = 0.5;
const FREE_SEARCH_RADIUS = 60;
const FREE_SEARCH_DIRECTIONS = 24;
const EXTENSION_STEPS = 30;
const EXTENSION_CLEARANCE = 0.36;
// The search includes d = 3.0; grid padding covers the final d + 0.1 allowance.
const MAX_EXTENSION = 3;
const DRY_CIRCLE_POINTS = 8;

function isPoint(point) {
  return point != null && point.length >= 2 &&
    Number.isFinite(point[0]) && Number.isFinite(point[1]);
}

function isRadius(r) {
  return Number.isFinite(r) && r >= 0;
}

export function pointInRing(x, z, ring) {
  if (!Number.isFinite(x) || !Number.isFinite(z) ||
      !Array.isArray(ring) || ring.length < 3) {
    return false;
  }

  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j];
    const b = ring[i];
    if (!isPoint(a) || !isPoint(b)) continue;

    const ax = a[0];
    const az = a[1];
    const bx = b[0];
    const bz = b[1];
    const minX = Math.min(ax, bx);
    const maxX = Math.max(ax, bx);
    const minZ = Math.min(az, bz);
    const maxZ = Math.max(az, bz);

    // Including the boundary prevents zero-radius checks from leaking through an edge.
    if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) {
      const cross = (x - ax) * (bz - az) - (z - az) * (bx - ax);
      if (cross === 0) return true;
    }

    if ((az > z) !== (bz > z)) {
      const crossingX = ax + (z - az) * (bx - ax) / (bz - az);
      if (x < crossingX) inside = !inside;
    }
  }
  return inside;
}

export function distToSegment(x, z, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const lengthSquared = dx * dx + dz * dz;
  if (lengthSquared === 0) return Math.hypot(x - ax, z - az);

  let t = ((x - ax) * dx + (z - az) * dz) / lengthSquared;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(x - (ax + t * dx), z - (az + t * dz));
}

function pointInStrip(segment, x, z, limit) {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !isRadius(limit)) return false;
  if (segment.length === 0) {
    const radius = segment.disc ? segment.halfWidth : limit;
    return Math.hypot(x - segment.ax, z - segment.az) <= radius;
  }

  const offsetX = x - segment.ax;
  const offsetZ = z - segment.az;
  const along = (offsetX * segment.dx + offsetZ * segment.dz) / segment.length;
  const sideways = Math.abs(offsetX * segment.dz - offsetZ * segment.dx) / segment.length;
  if (along >= 0 && along <= segment.length) return sideways <= limit;

  if (along < 0) {
    if (!segment.startOpen) return Math.hypot(offsetX, offsetZ) <= limit;
    return -along <= segment.startExtension && sideways <= limit;
  }

  const endOffsetX = x - segment.bx;
  const endOffsetZ = z - segment.bz;
  if (!segment.endOpen) return Math.hypot(endOffsetX, endOffsetZ) <= limit;
  return along - segment.length <= segment.endExtension && sideways <= limit;
}

function addRingEdges(ring, edges) {
  if (!Array.isArray(ring) || ring.length === 0) return;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    if (!isPoint(a) || !isPoint(b)) continue;
    edges.push({
      ax: a[0], az: a[1], bx: b[0], bz: b[1],
      minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]),
      minZ: Math.min(a[1], b[1]), maxZ: Math.max(a[1], b[1]),
      query: 0
    });
  }
}

function makePolygon(raw, low = false) {
  if (raw == null || !Array.isArray(raw.p)) return null;
  const holes = Array.isArray(raw.holes) ? raw.holes : [];
  const rings = [raw.p, ...holes];
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  let hasOuterPoint = false;

  for (let ringIndex = 0; ringIndex < rings.length; ringIndex++) {
    const ring = rings[ringIndex];
    if (!Array.isArray(ring)) continue;
    for (const point of ring) {
      if (!isPoint(point)) continue;
      if (ringIndex === 0) hasOuterPoint = true;
      minX = Math.min(minX, point[0]);
      maxX = Math.max(maxX, point[0]);
      minZ = Math.min(minZ, point[1]);
      maxZ = Math.max(maxZ, point[1]);
    }
  }
  if (!hasOuterPoint) return null;

  const edges = [];
  addRingEdges(raw.p, edges);
  for (const hole of holes) addRingEdges(hole, edges);
  const polygon = {
    outer: raw.p, holes, edges, minX, minZ, maxX, maxZ, query: 0,
    water: false, extraSolid: false, low
  };
  for (const edge of edges) edge.polygon = polygon;
  return polygon;
}

function makeStrips(roads, type) {
  const segments = [];
  const roadInfos = [];
  const roadEndpoints = [];
  let maximumReach = 0;
  if (!Array.isArray(roads)) return { segments, roadInfos, maximumReach };

  for (let roadIndex = 0; roadIndex < roads.length; roadIndex++) {
    const road = roads[roadIndex];
    if (road == null || !Array.isArray(road.p) || road.p.length === 0) continue;
    if (type === 'bridge' ? !road.b : road.t !== 1) continue;
    const width = Number.isFinite(road.w) ? Math.max(0, road.w) : 0;
    const halfWidth = type === 'bridge' ?
      Math.max(width / 2, 0.75) : Math.min(width, 5) / 2;
    const firstPoint = road.p[0];
    const disc = isPoint(firstPoint) && road.p.every(point =>
      isPoint(point) && point[0] === firstPoint[0] && point[1] === firstPoint[1]);
    maximumReach = Math.max(maximumReach, Math.max(halfWidth, 0.4));
    const info = { roadIndex, halfWidth, segments: [], buildings: null };
    let previous = null;
    const segmentCount = road.p.length === 1 ? 1 : road.p.length - 1;
    for (let i = 0; i < segmentCount; i++) {
      const a = road.p.length === 1 ? road.p[0] : road.p[i];
      const b = road.p.length === 1 ? road.p[0] : road.p[i + 1];
      if (!isPoint(a) || !isPoint(b)) {
        previous = null;
        continue;
      }
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const length = Math.hypot(dx, dz);
      const segment = {
        ax: a[0], az: a[1], bx: b[0], bz: b[1], dx, dz, length, halfWidth,
        pointIndex: i, disc,
        startOpen: true, endOpen: true, startExtension: 0, endExtension: 0,
        minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]),
        minZ: Math.min(a[1], b[1]), maxZ: Math.max(a[1], b[1]),
        query: 0, buildings: null
      };
      if (previous != null && previous.pointIndex + 1 === i) {
        previous.endOpen = false;
        segment.startOpen = false;
      }
      previous = segment;
      info.segments.push(segment);
      segments.push(segment);
    }
    if (info.segments.length === 0) continue;
    roadInfos.push(info);
    const first = info.segments[0];
    const last = info.segments[info.segments.length - 1];
    if (first.pointIndex === 0) {
      roadEndpoints.push({ road: roadIndex, segment: first, start: true });
    }
    if ((road.p.length === 1 && first === last) ||
        last.pointIndex + 1 === road.p.length - 1) {
      roadEndpoints.push({ road: roadIndex, segment: last, start: false });
    }
  }

  const endpointMap = new Map();
  for (const endpoint of roadEndpoints) {
    const segment = endpoint.segment;
    const x = endpoint.start ? segment.ax : segment.bx;
    const z = endpoint.start ? segment.az : segment.bz;
    endpoint.key = x + ',' + z;
    let endpoints = endpointMap.get(endpoint.key);
    if (endpoints == null) {
      endpoints = [];
      endpointMap.set(endpoint.key, endpoints);
    }
    endpoints.push(endpoint);
  }
  for (const endpoint of roadEndpoints) {
    for (const other of endpointMap.get(endpoint.key)) {
      if (other.road === endpoint.road) continue;
      if (endpoint.start) endpoint.segment.startOpen = false;
      else endpoint.segment.endOpen = false;
      break;
    }
  }
  return { segments, roadInfos, maximumReach };
}

const FREE_DIRECTIONS = [];
for (let i = 0; i < FREE_SEARCH_DIRECTIONS; i++) {
  const angle = i * Math.PI * 2 / FREE_SEARCH_DIRECTIONS;
  FREE_DIRECTIONS.push({ x: Math.cos(angle), z: Math.sin(angle) });
}

const DRY_DIRECTIONS = [];
for (let i = 0; i < DRY_CIRCLE_POINTS; i++) {
  const angle = i * Math.PI * 2 / DRY_CIRCLE_POINTS;
  DRY_DIRECTIONS.push({ x: Math.cos(angle), z: Math.sin(angle) });
}

const TURNS = [];
for (let degrees = 5; degrees <= 85; degrees += 5) {
  for (const sign of [1, -1]) {
    const angle = sign * degrees * Math.PI / 180;
    const cosine = Math.cos(angle);
    TURNS.push({ cosine, sine: Math.sin(angle), cosineSquared: cosine * cosine });
  }
}

function isOpenCanopy(building) {
  // These roofs are supported by posts, so people can walk underneath them.
  return building != null && building.k === 'roof';
}

export function createCollision(city, extraSolids = []) {
  const source = city != null && typeof city === 'object' ? city : {};
  const grid = new Map();
  const query = { cells: [], token: 0 };
  const buildingCandidates = [];
  let bounds = null;

  if (Array.isArray(source.bounds) && source.bounds.length >= 4 &&
      source.bounds.slice(0, 4).every(Number.isFinite)) {
    bounds = {
      xmin: source.bounds[0], zmin: source.bounds[1],
      xmax: source.bounds[2], zmax: source.bounds[3]
    };
  }

  function cellKey(cx, cz) {
    return cx + ',' + cz;
  }

  function getCell(cx, cz) {
    const key = cellKey(cx, cz);
    let cell = grid.get(key);
    if (cell == null) {
      cell = { solids: [], edges: [], waters: [], waterEdges: [], bridges: [], lanes: [] };
      grid.set(key, cell);
    }
    return cell;
  }

  function cellRange(shape) {
    return {
      minX: Math.floor((shape.minX - CELL_PADDING) / CELL_SIZE),
      maxX: Math.floor((shape.maxX + CELL_PADDING) / CELL_SIZE),
      minZ: Math.floor((shape.minZ - CELL_PADDING) / CELL_SIZE),
      maxZ: Math.floor((shape.maxZ + CELL_PADDING) / CELL_SIZE)
    };
  }

  function indexEdge(edge, water = false) {
    const range = cellRange(edge);
    for (let cx = range.minX; cx <= range.maxX; cx++) {
      for (let cz = range.minZ; cz <= range.maxZ; cz++) {
        const cell = getCell(cx, cz);
        if (water) cell.waterEdges.push(edge);
        else cell.edges.push(edge);
      }
    }
  }

  function indexPolygon(polygon, water, extraSolid = false) {
    polygon.water = water;
    polygon.extraSolid = extraSolid;
    if (extraSolid) {
      for (const edge of polygon.edges) edge.extraSolid = true;
    }
    const range = cellRange(polygon);
    for (let cx = range.minX; cx <= range.maxX; cx++) {
      for (let cz = range.minZ; cz <= range.maxZ; cz++) {
        const cell = getCell(cx, cz);
        if (water) cell.waters.push(polygon);
        else cell.solids.push(polygon);
      }
    }
    for (const edge of polygon.edges) indexEdge(edge, water);
  }

  function indexBridge(segment) {
    const range = cellRange(segment);
    for (let cx = range.minX; cx <= range.maxX; cx++) {
      for (let cz = range.minZ; cz <= range.maxZ; cz++) {
        getCell(cx, cz).bridges.push(segment);
      }
    }
  }

  function indexLane(segment) {
    const range = cellRange(segment);
    for (let cx = range.minX; cx <= range.maxX; cx++) {
      for (let cz = range.minZ; cz <= range.maxZ; cz++) {
        getCell(cx, cz).lanes.push(segment);
      }
    }
  }

  const buildings = Array.isArray(source.buildings) ? source.buildings : [];
  for (const raw of buildings.filter(building => !isOpenCanopy(building))) {
    const polygon = makePolygon(raw);
    if (polygon != null) indexPolygon(polygon, false);
  }
  for (const raw of Array.isArray(extraSolids) ? extraSolids : []) {
    const polygon = makePolygon(raw, raw != null && raw.low === true);
    if (polygon != null) indexPolygon(polygon, false, true);
  }
  const waters = Array.isArray(source.water) ? source.water : [];
  for (const raw of waters) {
    const polygon = makePolygon(raw);
    if (polygon != null) indexPolygon(polygon, true);
  }
  const bridges = makeStrips(source.roads, 'bridge');
  const lanes = makeStrips(source.roads, 'lane');
  for (const segment of bridges.segments) {
    if (segment.startOpen) {
      segment.startExtension = calculateExtension(segment, true, true);
    }
    if (segment.endOpen) {
      segment.endExtension = calculateExtension(segment, false, true);
    }
  }
  for (const segment of lanes.segments) {
    if (segment.startOpen) {
      segment.startExtension = calculateExtension(segment, true, false);
    }
    if (segment.endOpen) {
      segment.endExtension = calculateExtension(segment, false, false);
    }
  }
  for (const info of lanes.roadInfos) findLaneBuildings(info);
  for (const segment of bridges.segments) indexBridge(segment);
  for (const segment of lanes.segments) indexLane(segment);

  function extensionPointClear(x, z, water) {
    const cells = nearbyCells(x, z, CELL_PADDING);
    for (const cell of cells) {
      const polygons = water ? cell.waters : cell.solids;
      for (const polygon of polygons) {
        if (!water && polygon.extraSolid) continue;
        if (polygon.query === query.token) continue;
        polygon.query = query.token;
        if (pointInRing(x, z, polygon.outer) && !inHole(x, z, polygon)) return false;
      }
      const edges = water ? cell.waterEdges : cell.edges;
      for (const edge of edges) {
        if (!water && edge.extraSolid) continue;
        if (edge.query === query.token) continue;
        edge.query = query.token;
        if (distToSegment(x, z, edge.ax, edge.az, edge.bx, edge.bz) < EXTENSION_CLEARANCE) {
          return false;
        }
      }
    }
    return true;
  }

  function calculateExtension(segment, start, water) {
    if (segment.length === 0) return 0;
    const direction = start ? -1 : 1;
    const dx = segment.dx / segment.length * direction;
    const dz = segment.dz / segment.length * direction;
    const x = start ? segment.ax : segment.bx;
    const z = start ? segment.az : segment.bz;
    for (let step = 0; step <= EXTENSION_STEPS; step++) {
      const distance = step * 0.1;
      if (extensionPointClear(x + dx * distance, z + dz * distance, water)) {
        return distance + 0.1;
      }
    }
    return 0;
  }

  function markLaneBuildings(x, z, buildings) {
    const cells = nearbyCells(x, z, CELL_PADDING);
    for (const cell of cells) {
      for (const polygon of cell.solids) {
        if (polygon.extraSolid || polygon.query === query.token) continue;
        polygon.query = query.token;
        if (pointInRing(x, z, polygon.outer) && !inHole(x, z, polygon)) {
          buildings.add(polygon);
        }
      }
    }
  }

  function sampleLaneLine(buildings, ax, az, dx, dz, length) {
    const steps = Math.ceil(length / 0.1);
    for (let step = 0; step <= steps; step++) {
      const distance = Math.min(step * 0.1, length);
      markLaneBuildings(ax + dx * distance, az + dz * distance, buildings);
    }
  }

  function findLaneBuildings(info) {
    const buildings = new Set();
    for (const segment of info.segments) {
      if (segment.length === 0) {
        markLaneBuildings(segment.ax, segment.az, buildings);
        continue;
      }
      const dx = segment.dx / segment.length;
      const dz = segment.dz / segment.length;
      sampleLaneLine(buildings, segment.ax, segment.az, dx, dz, segment.length);
      if (segment.startOpen && segment.startExtension > 0) {
        sampleLaneLine(buildings, segment.ax, segment.az, -dx, -dz, segment.startExtension);
      }
      if (segment.endOpen && segment.endExtension > 0) {
        sampleLaneLine(buildings, segment.bx, segment.bz, dx, dz, segment.endExtension);
      }
    }
    info.buildings = buildings;
    for (const segment of info.segments) segment.buildings = buildings;
  }

  function nearbyCells(x, z, radius) {
    query.cells.length = 0;
    query.token++;
    if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(radius)) {
      return query.cells;
    }
    const minX = Math.floor((x - radius) / CELL_SIZE);
    const maxX = Math.floor((x + radius) / CELL_SIZE);
    const minZ = Math.floor((z - radius) / CELL_SIZE);
    const maxZ = Math.floor((z + radius) / CELL_SIZE);
    for (let cx = minX; cx <= maxX; cx++) {
      for (let cz = minZ; cz <= maxZ; cz++) {
        const cell = grid.get(cellKey(cx, cz));
        if (cell != null) query.cells.push(cell);
      }
    }
    return query.cells;
  }

  function inHole(x, z, polygon) {
    for (const hole of polygon.holes) {
      if (pointInRing(x, z, hole)) return true;
    }
    return false;
  }

  function isWater(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    const cells = nearbyCells(x, z, CELL_PADDING);
    for (const cell of cells) {
      for (const polygon of cell.waters) {
        if (polygon.query === query.token) continue;
        polygon.query = query.token;
        if (pointInRing(x, z, polygon.outer) && !inHole(x, z, polygon)) return true;
      }
    }
    return false;
  }

  function solidBlocked(x, z, r, ignoreLow = false) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || !isRadius(r)) return false;
    buildingCandidates.length = 0;
    let extraSolidBlocked = false;
    const cells = nearbyCells(x, z, r + CELL_PADDING);
    for (const cell of cells) {
      for (const polygon of cell.solids) {
        if (ignoreLow && polygon.low) continue;
        if (polygon.query === query.token) continue;
        if (pointInRing(x, z, polygon.outer) && !inHole(x, z, polygon)) {
          if (polygon.extraSolid) extraSolidBlocked = true;
          else {
            polygon.query = query.token;
            buildingCandidates.push(polygon);
          }
        }
      }
      if (r > 0) {
        for (const edge of cell.edges) {
          if (edge.query === query.token) continue;
          edge.query = query.token;
          if (distToSegment(x, z, edge.ax, edge.az, edge.bx, edge.bz) < r) {
            const polygon = edge.polygon;
            if (polygon == null) continue;
            if (ignoreLow && polygon.low) continue;
            if (polygon.extraSolid || edge.extraSolid) extraSolidBlocked = true;
            else if (polygon.query !== query.token) {
              polygon.query = query.token;
              buildingCandidates.push(polygon);
            }
          }
        }
      }
    }
    if (extraSolidBlocked) return true;
    for (let i = 0; i < buildingCandidates.length; i++) {
      if (!laneAllowsBuilding(x, z, buildingCandidates[i], r)) return true;
    }
    return false;
  }

  function inSolid(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    return solidBlocked(x, z, 0, true);
  }

  function onBridge(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || bridges.segments.length === 0) {
      return false;
    }
    const cells = nearbyCells(x, z, bridges.maximumReach + MAX_EXTENSION + CELL_PADDING);
    for (const cell of cells) {
      for (const segment of cell.bridges) {
        if (segment.query === query.token) continue;
        segment.query = query.token;
        if (pointInStrip(segment, x, z, segment.halfWidth)) return true;
      }
    }
    return false;
  }

  function laneStripAt(x, z, r, polygon) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || !isRadius(r) ||
        lanes.segments.length === 0) {
      return false;
    }
    const cells = nearbyCells(x, z, lanes.maximumReach + MAX_EXTENSION + CELL_PADDING);
    for (const cell of cells) {
      for (const segment of cell.lanes) {
        if (segment.query === query.token) continue;
        segment.query = query.token;
        if (polygon != null &&
            (segment.buildings == null || !segment.buildings.has(polygon))) {
          continue;
        }
        if (pointInStrip(segment, x, z, Math.max(segment.halfWidth - r, 0.4))) {
          return true;
        }
      }
    }
    return false;
  }

  function inLane(x, z, r = 0) {
    return laneStripAt(x, z, r, null);
  }

  function laneAllowsBuilding(x, z, polygon, r) {
    return laneStripAt(x, z, r, polygon);
  }

  function nearWaterEdge(x, z, r) {
    if (r <= 0) return false;
    const cells = nearbyCells(x, z, r + CELL_PADDING);
    for (const cell of cells) {
      for (const edge of cell.waterEdges) {
        if (edge.query === query.token) continue;
        edge.query = query.token;
        if (distToSegment(x, z, edge.ax, edge.az, edge.bx, edge.bz) < r) return true;
      }
    }
    return false;
  }

  function waterBlocks(x, z, r) {
    const centreWater = isWater(x, z);
    if (!centreWater && (r <= 0 || !nearWaterEdge(x, z, r))) return false;
    if (centreWater && !onBridge(x, z)) return true;
    if (r === 0) return false;
    for (let i = 0; i < DRY_CIRCLE_POINTS; i++) {
      const direction = DRY_DIRECTIONS[i];
      const pointX = x + direction.x * r;
      const pointZ = z + direction.z * r;
      if (isWater(pointX, pointZ) && !onBridge(pointX, pointZ)) return true;
    }
    return false;
  }

  function canStand(x, z, r) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || !isRadius(r)) return false;
    if (bounds != null &&
        (x < bounds.xmin + r || x > bounds.xmax - r ||
         z < bounds.zmin + r || z > bounds.zmax - r)) {
      return false;
    }
    if (solidBlocked(x, z, r)) return false;
    return !waterBlocks(x, z, r);
  }

  function findFree(x, z, r) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || !isRadius(r)) return { x, z };
    if (canStand(x, z, r)) return { x, z };
    const rings = Math.floor(FREE_SEARCH_RADIUS / FREE_SEARCH_STEP);
    for (let ring = 1; ring <= rings; ring++) {
      const distance = ring * FREE_SEARCH_STEP;
      for (const direction of FREE_DIRECTIONS) {
        const candidateX = x + direction.x * distance;
        const candidateZ = z + direction.z * distance;
        if (canStand(candidateX, candidateZ, r)) return { x: candidateX, z: candidateZ };
      }
    }
    return { x, z };
  }

  function move(x, z, dx, dz, r) {
    // Recover a stuck start radially rather than pushing it farther into the obstacle.
    if (!canStand(x, z, r)) return findFree(x, z, r);
    if (!Number.isFinite(dx) || !Number.isFinite(dz)) return { x, z };
    const length = Math.hypot(dx, dz);
    if (length === 0) return { x, z };

    const steps = Math.ceil(length / MAX_SUBSTEP);
    const stepX = dx / steps;
    const stepZ = dz / steps;
    const stepLengthSquared = stepX * stepX + stepZ * stepZ;
    const xAxisProgress = stepX * stepX;
    const zAxisProgress = stepZ * stepZ;
    let currentX = x;
    let currentZ = z;

    for (let i = 0; i < steps; i++) {
      const fullX = currentX + stepX;
      const fullZ = currentZ + stepZ;
      if (canStand(fullX, fullZ, r)) {
        currentX = fullX;
        currentZ = fullZ;
        continue;
      }

      // A zero other component makes an axis candidate the full step already checked.
      const hasTwoAxes = stepX !== 0 && stepZ !== 0;
      let xAxisRemaining = hasTwoAxes && xAxisProgress > 0;
      let zAxisRemaining = hasTwoAxes && zAxisProgress > 0;
      let turnIndex = 0;
      let slid = false;

      // Merge the axis candidates into the fixed, decreasing-turn order.
      // Equal-progress turned steps retain their fixed +/- order.
      while (turnIndex < TURNS.length || xAxisRemaining || zAxisRemaining) {
        let candidateKind = 0;
        let candidateProgress = -1;
        if (turnIndex < TURNS.length) {
          candidateProgress = stepLengthSquared * TURNS[turnIndex].cosineSquared;
        }
        if (xAxisRemaining && xAxisProgress > candidateProgress) {
          candidateKind = 1;
          candidateProgress = xAxisProgress;
        }
        if (zAxisRemaining && zAxisProgress > candidateProgress) {
          candidateKind = 2;
          candidateProgress = zAxisProgress;
        }

        let candidateX;
        let candidateZ;
        if (candidateKind === 0) {
          const turn = TURNS[turnIndex];
          candidateX = currentX +
            (stepX * turn.cosine - stepZ * turn.sine) * turn.cosine;
          candidateZ = currentZ +
            (stepX * turn.sine + stepZ * turn.cosine) * turn.cosine;
          turnIndex++;
        } else if (candidateKind === 1) {
          candidateX = currentX + stepX;
          candidateZ = currentZ;
          xAxisRemaining = false;
        } else {
          candidateX = currentX;
          candidateZ = currentZ + stepZ;
          zAxisRemaining = false;
        }

        if (candidateProgress > 0 && canStand(candidateX, candidateZ, r)) {
          currentX = candidateX;
          currentZ = candidateZ;
          slid = true;
          break;
        }
      }
      // Stopping here prevents a blocked sub-step from being skipped altogether.
      if (!slid) break;
    }
    return { x: currentX, z: currentZ };
  }

  return { isWater, onBridge, inLane, inSolid, canStand, move, findFree };
}
