const CELL_SIZE = 20;
const CELL_PADDING = 2;
const MAX_SUBSTEP = 0.25;
const FREE_SEARCH_STEP = 0.5;
const FREE_SEARCH_RADIUS = 60;
const FREE_SEARCH_DIRECTIONS = 24;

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

function makePolygon(raw) {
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
  return { outer: raw.p, holes, edges, minX, minZ, maxX, maxZ, query: 0 };
}

function makeBridgeSegments(roads) {
  const segments = [];
  let maximumReach = 0;
  if (!Array.isArray(roads)) return { segments, maximumReach };

  for (const road of roads) {
    if (road == null || !road.b || !Array.isArray(road.p)) continue;
    const width = Number.isFinite(road.w) ? Math.max(0, road.w) : 0;
    const reach = width / 2 + 1;
    for (let i = 0; i + 1 < road.p.length; i++) {
      const a = road.p[i];
      const b = road.p[i + 1];
      if (!isPoint(a) || !isPoint(b)) continue;
      maximumReach = Math.max(maximumReach, reach);
      segments.push({
        ax: a[0], az: a[1], bx: b[0], bz: b[1], reach,
        minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]),
        minZ: Math.min(a[1], b[1]), maxZ: Math.max(a[1], b[1]),
        query: 0
      });
    }
  }
  return { segments, maximumReach };
}

function makeLaneSegments(roads) {
  const segments = [];
  let maximumReach = 0;
  if (!Array.isArray(roads)) return { segments, maximumReach };

  for (const road of roads) {
    if (road == null || road.t !== 1 || !Array.isArray(road.p)) continue;
    const width = Number.isFinite(road.w) ? Math.max(0, road.w) : 0;
    const halfWidth = Math.min(width, 5) / 2;
    const reach = Math.max(halfWidth, 0.4);
    for (let i = 0; i + 1 < road.p.length; i++) {
      const a = road.p[i];
      const b = road.p[i + 1];
      if (!isPoint(a) || !isPoint(b)) continue;
      maximumReach = Math.max(maximumReach, reach);
      segments.push({
        ax: a[0], az: a[1], bx: b[0], bz: b[1], halfWidth,
        minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]),
        minZ: Math.min(a[1], b[1]), maxZ: Math.max(a[1], b[1]),
        query: 0
      });
    }
  }
  return { segments, maximumReach };
}

const FREE_DIRECTIONS = [];
for (let i = 0; i < FREE_SEARCH_DIRECTIONS; i++) {
  const angle = i * Math.PI * 2 / FREE_SEARCH_DIRECTIONS;
  FREE_DIRECTIONS.push({ x: Math.cos(angle), z: Math.sin(angle) });
}

const TURNS = [10, -10, 20, -20, 30, -30, 40, -40, 50, -50, 60, -60, 70, -70, 80, -80].map(degrees => {
  const angle = degrees * Math.PI / 180;
  const cosine = Math.cos(angle);
  return { cosine, sine: Math.sin(angle), cosineSquared: cosine * cosine };
});

function isOpenCanopy(building) {
  // These roofs are supported by posts, so people can walk underneath them.
  return building != null && building.k === 'roof';
}

export function createCollision(city, extraSolids = []) {
  const source = city != null && typeof city === 'object' ? city : {};
  const grid = new Map();
  const query = { cells: [], token: 0 };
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
      cell = { solids: [], edges: [], waters: [], bridges: [], lanes: [] };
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

  function indexEdge(edge) {
    const range = cellRange(edge);
    for (let cx = range.minX; cx <= range.maxX; cx++) {
      for (let cz = range.minZ; cz <= range.maxZ; cz++) {
        getCell(cx, cz).edges.push(edge);
      }
    }
  }

  function indexPolygon(polygon, water, extraSolid = false) {
    if (extraSolid) {
      polygon.extraSolid = true;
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
    if (!water) for (const edge of polygon.edges) indexEdge(edge);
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
    const polygon = makePolygon(raw);
    if (polygon != null) indexPolygon(polygon, false, true);
  }
  const waters = Array.isArray(source.water) ? source.water : [];
  for (const raw of waters) {
    const polygon = makePolygon(raw);
    if (polygon != null) indexPolygon(polygon, true);
  }
  const bridges = makeBridgeSegments(source.roads);
  for (const segment of bridges.segments) indexBridge(segment);
  const lanes = makeLaneSegments(source.roads);
  for (const segment of lanes.segments) indexLane(segment);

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

  function inSolid(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    const cells = nearbyCells(x, z, CELL_PADDING);
    let buildingBlocked = false;
    let extraSolidBlocked = false;
    for (const cell of cells) {
      for (const polygon of cell.solids) {
        if (polygon.query === query.token) continue;
        polygon.query = query.token;
        if (pointInRing(x, z, polygon.outer) && !inHole(x, z, polygon)) {
          if (polygon.extraSolid) extraSolidBlocked = true;
          else buildingBlocked = true;
        }
      }
    }
    if (extraSolidBlocked) return true;
    if (buildingBlocked && !inLane(x, z, 0)) return true;
    return false;
  }

  function onBridge(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || bridges.segments.length === 0) {
      return false;
    }
    const cells = nearbyCells(x, z, bridges.maximumReach + CELL_PADDING);
    for (const cell of cells) {
      for (const segment of cell.bridges) {
        if (segment.query === query.token) continue;
        segment.query = query.token;
        if (distToSegment(x, z, segment.ax, segment.az, segment.bx, segment.bz) <= segment.reach) {
          return true;
        }
      }
    }
    return false;
  }

  function inLane(x, z, r) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || !isRadius(r) ||
        lanes.segments.length === 0) {
      return false;
    }
    const cells = nearbyCells(x, z, lanes.maximumReach + CELL_PADDING);
    for (const cell of cells) {
      for (const segment of cell.lanes) {
        if (segment.query === query.token) continue;
        segment.query = query.token;
        const reach = Math.max(segment.halfWidth - r, 0.4);
        if (distToSegment(x, z, segment.ax, segment.az, segment.bx, segment.bz) <= reach) {
          return true;
        }
      }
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

    const cells = nearbyCells(x, z, r + CELL_PADDING);
    let water = false;
    let buildingBlocked = false;
    let extraSolidBlocked = false;
    for (const cell of cells) {
      for (const polygon of cell.solids) {
        if (polygon.query === query.token) continue;
        polygon.query = query.token;
        if (pointInRing(x, z, polygon.outer) && !inHole(x, z, polygon)) {
          if (polygon.extraSolid) extraSolidBlocked = true;
          else buildingBlocked = true;
        }
      }
      if (r > 0) {
        for (const edge of cell.edges) {
          if (edge.query === query.token) continue;
          edge.query = query.token;
          if (distToSegment(x, z, edge.ax, edge.az, edge.bx, edge.bz) < r) {
            if (edge.extraSolid) extraSolidBlocked = true;
            else buildingBlocked = true;
          }
        }
      }
      for (const polygon of cell.waters) {
        if (polygon.query === query.token) continue;
        polygon.query = query.token;
        if (pointInRing(x, z, polygon.outer) && !inHole(x, z, polygon)) water = true;
      }
    }
    if (extraSolidBlocked) return false;
    if (buildingBlocked && !inLane(x, z, r)) return false;
    return !water || onBridge(x, z);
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
