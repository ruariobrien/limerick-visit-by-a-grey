const EPS = 1e-9;
const GEOMETRY_EPS = 1e-10;
const ANGLE = Math.PI / 6;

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

function ringOfBuilding(raw) {
  const ring = pointsOf(raw.p, true);
  if (ring.length < 3) return null;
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
    edges.push({ a, b, dx, dz, length, length2: length * length,
      nx: dz / length, nz: -dx / length });
  }
  if (edges.length < 3) return null;
  return { id: raw.id, ring, edges, minX, minZ, maxX, maxZ };
}

function inside(ring, x, z) {
  let result = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i];
    if ((a[1] > z) !== (b[1] > z) &&
        x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) result = !result;
  }
  return result;
}

function intersection(piece, edge) {
  const cross = piece.dx * edge.dz - piece.dz * edge.dx;
  const dot = piece.dx * edge.dx + piece.dz * edge.dz;
  if (Math.abs(cross) <= GEOMETRY_EPS * piece.length * edge.length) return null;
  const angle = Math.atan2(Math.abs(cross), Math.abs(dot));
  if (!(angle > ANGLE + 1e-12)) return null;
  const qx = edge.a[0] - piece.a[0], qz = edge.a[1] - piece.a[1];
  let t = (qx * edge.dz - qz * edge.dx) / cross;
  const u = (qx * piece.dz - qz * piece.dx) / cross;
  const tEps = GEOMETRY_EPS / piece.length;
  const uEps = GEOMETRY_EPS / edge.length;
  if (t < -tEps || t > 1 + tEps || u < -uEps || u > 1 + uEps) return null;
  t = Math.max(0, Math.min(1, t));
  return { x: piece.a[0] + piece.dx * t, z: piece.a[1] + piece.dz * t, t };
}

function collinearContact(piece, edge) {
  const cross = piece.dx * edge.dz - piece.dz * edge.dx;
  if (Math.abs(cross) > GEOMETRY_EPS * piece.length * edge.length) return false;
  const qx = edge.a[0] - piece.a[0], qz = edge.a[1] - piece.a[1];
  if (Math.abs(qx * piece.dz - qz * piece.dx) > GEOMETRY_EPS * piece.length) return false;
  const t0 = (qx * piece.dx + qz * piece.dz) / piece.length2;
  const t1 = ((edge.b[0] - piece.a[0]) * piece.dx +
    (edge.b[1] - piece.a[1]) * piece.dz) / piece.length2;
  const low = Math.max(0, Math.min(t0, t1));
  const high = Math.min(1, Math.max(t0, t1));
  // Include a shared endpoint: a lane which only reaches a wall along its
  // length must not acquire a false archway on the perpendicular edge.
  return high - low >= -GEOMETRY_EPS / piece.length;
}

function onEdge(point, edge) {
  const t = ((point.x - edge.a[0]) * edge.dx + (point.z - edge.a[1]) * edge.dz) / edge.length2;
  const tolerance = GEOMETRY_EPS / edge.length;
  if (t < -tolerance || t > 1 + tolerance) return false;
  return Math.hypot(point.x - edge.a[0] - t * edge.dx,
    point.z - edge.a[1] - t * edge.dz) < GEOMETRY_EPS;
}

function hitsForPiece(piece, edges) {
  const hits = [], along = [];
  for (const edge of edges) {
    if (collinearContact(piece, edge)) {
      along.push(edge);
      continue;
    }
    const hit = intersection(piece, edge);
    if (hit) hits.push({ ...hit, edge });
  }
  return hits.filter(hit => !along.some(edge => onEdge(hit, edge)));
}

// A lane can run along a short step in a wall without running along an
// ordinary wall. Keep the two crossings at the ends of such a step; the
// inside/outside test below decides which one is a real archway.
function stepHitsForPiece(piece, edges) {
  const result = [];
  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];
    if (!collinearContact(piece, edge)) continue;
    const previous = edges[(i + edges.length - 1) % edges.length];
    const next = edges[(i + 1) % edges.length];
    if (previous.b[0] !== edge.a[0] || previous.b[1] !== edge.a[1] ||
        next.a[0] !== edge.b[0] || next.a[1] !== edge.b[1]) continue;
    const side = p => edge.dx * (p[1] - edge.a[1]) -
      edge.dz * (p[0] - edge.a[0]);
    const sideA = side(previous.a), sideB = side(next.b);
    if (Math.abs(sideA) <= GEOMETRY_EPS * edge.length * previous.length ||
        Math.abs(sideB) <= GEOMETRY_EPS * edge.length * next.length ||
        Math.sign(sideA) === Math.sign(sideB)) continue;
    for (const [other, endpoint] of [[previous, edge.a], [next, edge.b]]) {
      const hit = intersection(piece, other);
      if (hit && onEdge(hit, edge) &&
          Math.hypot(hit.x - endpoint[0], hit.z - endpoint[1]) <= GEOMETRY_EPS) {
        result.push({ ...hit, edge: other });
      }
    }
  }
  return result;
}

function overlaps(box, minX, minZ, maxX, maxZ) {
  return box.maxX >= minX - EPS && box.minX <= maxX + EPS &&
    box.maxZ >= minZ - EPS && box.minZ <= maxZ + EPS;
}

function archFromHit(building, hit, laneIndex, width) {
  const dx = hit.dx, dz = hit.dz;
  const sideX = -dz * 0.05, sideZ = dx * 0.05;
  const before = [hit.x - dx * 0.3 + sideX, hit.z - dz * 0.3 + sideZ];
  const after = [hit.x + dx * 0.3 + sideX, hit.z + dz * 0.3 + sideZ];
  const insideBefore = inside(building.ring, before[0], before[1]);
  const insideAfter = inside(building.ring, after[0], after[1]);
  if (insideBefore === insideAfter) return null;
  const dot = hit.edge.nx * dx + hit.edge.nz * dz;
  const sign = (insideBefore ? 1 : -1) * Math.sign(dot);
  if (sign === 0) return null;
  return { x: hit.x, z: hit.z, nx: hit.edge.nx * sign, nz: hit.edge.nz * sign,
    width, building: building.id, lane: laneIndex, at: hit.at };
}

function forwardFor(arch, buildings) {
  const reach = arch.width / 2 + 0.4;
  let forward = 0;
  for (let i = 0; i < 13; i++) {
    const u = -reach + 2 * reach * i / 12;
    const x = arch.x - arch.nz * u;
    const z = arch.z + arch.nx * u;
    const a = [x - arch.nx * 0.8, z - arch.nz * 0.8];
    const b = [x + arch.nx * 0.8, z + arch.nz * 0.8];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    const piece = { a, b, dx, dz, length, length2: length * length };
    for (const building of buildings) {
      for (const edge of building.edges) {
        const hit = intersection(piece, edge);
        if (!hit) continue;
        const s = (hit.t - 0.5) * length;
        if (s >= -0.8 && s <= 0.8) forward = Math.max(forward, s);
      }
    }
  }
  return forward;
}

export function findArchways(city) {
  const source = city && typeof city === 'object' ? city : {};
  const rawBuildings = Array.isArray(source.buildings) ? source.buildings : [];
  const rawRoads = Array.isArray(source.roads) ? source.roads : [];
  const buildings = rawBuildings.filter(raw => raw && raw.k !== 'roof')
    .map(ringOfBuilding).filter(Boolean);
  if (buildings.length === 0) return [];
  const result = [];

  for (let laneIndex = 0; laneIndex < rawRoads.length; laneIndex++) {
    const road = rawRoads[laneIndex];
    if (!road || road.t !== 1) continue;
    const { points, pieces } = lanePieces(road);
    if (pieces.length === 0) continue;
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (const p of points) {
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
      minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]);
    }
    const nearby = buildings.filter(box => overlaps(box, minX, minZ, maxX, maxZ));
    const candidates = new Map();
    const width = Math.max(2.4, Math.min(5, Number.isFinite(road.w) ? road.w : 2.4));
    for (const piece of pieces) {
      const pMinX = Math.min(piece.a[0], piece.b[0]), pMaxX = Math.max(piece.a[0], piece.b[0]);
      const pMinZ = Math.min(piece.a[1], piece.b[1]), pMaxZ = Math.max(piece.a[1], piece.b[1]);
      for (const building of nearby) {
        if (!overlaps(building, pMinX, pMinZ, pMaxX, pMaxZ)) continue;
        const hits = hitsForPiece(piece, building.edges);
        for (const hit of stepHitsForPiece(piece, building.edges)) {
          if (hits.some(other => other.edge === hit.edge &&
              Math.abs(other.x - hit.x) <= EPS && Math.abs(other.z - hit.z) <= EPS)) continue;
          hit.step = true;
          hits.push(hit);
        }
        for (const hit of hits) {
          hit.at = piece.start + hit.t * piece.length;
          hit.dx = piece.dxUnit; hit.dz = piece.dzUnit;
          if (!candidates.has(building)) candidates.set(building, []);
          candidates.get(building).push(hit);
        }
      }
    }
    for (const [building, list] of candidates) {
      list.sort((a, b) => a.at - b.at);
      const groups = [];
      for (const hit of list) {
        const group = groups[groups.length - 1];
        if (group && hit.at - group[0].at < 0.6 - 1e-12) group.push(hit);
        else groups.push([hit]);
      }
      for (const group of groups) {
        const stepped = group.some(hit => hit.step);
        const choices = stepped
          ? group.filter(hit => archFromHit(building, hit, laneIndex, width))
          : group;
        const best = choices.length ? choices.reduce((a, b) => {
          if (stepped && b.edge.length === a.edge.length && b.at !== a.at) {
            return b.at > a.at ? b : a;
          }
          return b.edge.length > a.edge.length ? b : a;
        }) : null;
        const arch = best ? archFromHit(building, best, laneIndex, width) : null;
        if (arch) result.push(arch);
      }
    }
  }
  for (const arch of result) {
    const nearbyBuildings = buildings.filter(box => overlaps(box,
      arch.x - 5, arch.z - 5, arch.x + 5, arch.z + 5));
    arch.forward = forwardFor(arch, nearbyBuildings);
  }
  result.sort((a, b) => a.lane - b.lane || a.at - b.at);
  return result;
}

export function lanePieces(road) {
  const points = pointsOf(road.p), pieces = [];
  let start = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    if (!Number.isFinite(length) || length <= EPS) continue;
    pieces.push({ a, b, dx, dz, length, length2: length * length, start,
      dxUnit: dx / length, dzUnit: dz / length });
    start += length;
  }
  return { points, pieces };
}

export function pointAt(pieces, distance) {
  let piece = pieces[pieces.length - 1];
  for (const candidate of pieces) {
    if (distance <= candidate.start + candidate.length + EPS) {
      piece = candidate;
      break;
    }
  }
  const t = Math.max(0, Math.min(1, (distance - piece.start) / piece.length));
  return [piece.a[0] + piece.dx * t, piece.a[1] + piece.dz * t];
}

export function clippedPoints(pieces, start, end) {
  const points = [pointAt(pieces, start)];
  for (const piece of pieces) {
    const at = piece.start + piece.length;
    if (at > start + EPS && at < end - EPS) points.push(piece.b);
  }
  points.push(pointAt(pieces, end));
  return points;
}
