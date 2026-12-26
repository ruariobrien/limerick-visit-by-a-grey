const Z_EPSILON = 1e-6;
const X_EPSILON = 1e-4;
const BOUNDS_EPSILON = 0.01;

function isPoint(point) {
  return Array.isArray(point) && point.length >= 2 &&
    Number.isFinite(point[0]) && Number.isFinite(point[1]);
}

function isRing(ring) {
  return Array.isArray(ring) && ring.length >= 3 && ring.every(isPoint);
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

function orientedRing(ring, hole) {
  const area = signedArea(ring);
  if ((!hole && area < 0) || (hole && area > 0)) {
    return ring.slice().reverse();
  }
  return ring;
}

function makeEdge(a, b, kind) {
  return {
    a: [a[0], a[1]],
    b: [b[0], b[1]],
    ax: a[0], az: a[1], bx: b[0], bz: b[1],
    minZ: Math.min(a[1], b[1]),
    maxZ: Math.max(a[1], b[1]),
    ring: kind === 'ring',
    water: kind === 'water'
  };
}

function pointKey(point) {
  return point[0] + ',' + point[1];
}

function edgeKey(a, b) {
  const ak = pointKey(a);
  const bk = pointKey(b);
  return ak < bk ? ak + '|' + bk : bk + '|' + ak;
}

function ringEdges(ring, kind) {
  const edges = [];
  for (let i = 0; i < ring.length; i++) {
    edges.push(makeEdge(ring[i], ring[(i + 1) % ring.length], kind));
  }
  return edges;
}

function collectWaterEdges(water) {
  const records = [];
  const counts = new Map();
  const shapes = Array.isArray(water) ? water : [];

  for (const shape of shapes) {
    if (shape == null || !isRing(shape.p)) continue;
    const rings = [{ ring: shape.p, hole: false }];
    if (Array.isArray(shape.holes)) {
      for (const hole of shape.holes) {
        if (isRing(hole)) rings.push({ ring: hole, hole: true });
      }
    }

    for (const info of rings) {
      const ring = orientedRing(info.ring, info.hole);
      for (const edge of ringEdges(ring, 'water')) {
        const key = edgeKey(edge.a, edge.b);
        counts.set(key, (counts.get(key) || 0) + 1);
        records.push({ key, edge });
      }
    }
  }

  const edges = [];
  for (const record of records) {
    if (counts.get(record.key) === 1) edges.push(record.edge);
  }
  return edges;
}

function crossingZ(a, b) {
  const rx = a.bx - a.ax;
  const rz = a.bz - a.az;
  const sx = b.bx - b.ax;
  const sz = b.bz - b.az;
  const denominator = rx * sz - rz * sx;
  if (denominator === 0) return null;

  const qx = b.ax - a.ax;
  const qz = b.az - a.az;
  const t = (qx * sz - qz * sx) / denominator;
  const u = (qx * rz - qz * rx) / denominator;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;

  const z = a.az + t * rz;
  return Number.isFinite(z) ? z : null;
}

function xAt(edge, z) {
  return edge.ax + (z - edge.az) * (edge.bx - edge.ax) / (edge.bz - edge.az);
}

function onBoundsSide(edge, bounds) {
  if (!Array.isArray(bounds) || bounds.length < 4 ||
      !bounds.slice(0, 4).every(Number.isFinite)) return false;
  const [xmin, zmin, xmax, zmax] = bounds;
  const a = edge.a;
  const b = edge.b;
  return (Math.abs(a[0] - xmin) <= BOUNDS_EPSILON &&
          Math.abs(b[0] - xmin) <= BOUNDS_EPSILON) ||
    (Math.abs(a[0] - xmax) <= BOUNDS_EPSILON &&
     Math.abs(b[0] - xmax) <= BOUNDS_EPSILON) ||
    (Math.abs(a[1] - zmin) <= BOUNDS_EPSILON &&
     Math.abs(b[1] - zmin) <= BOUNDS_EPSILON) ||
    (Math.abs(a[1] - zmax) <= BOUNDS_EPSILON &&
     Math.abs(b[1] - zmax) <= BOUNDS_EPSILON);
}

export function createWaterCut(water, bounds) {
  const waterEdges = collectWaterEdges(water);
  const quays = waterEdges.filter(edge => !onBoundsSide(edge, bounds));

  function cut(ring) {
    if (!isRing(ring)) return [];

    let ringMinZ = Infinity;
    let ringMaxZ = -Infinity;
    for (const point of ring) {
      ringMinZ = Math.min(ringMinZ, point[1]);
      ringMaxZ = Math.max(ringMaxZ, point[1]);
    }

    const ownEdges = ringEdges(ring, 'ring');
    const nearbyWater = waterEdges.filter(edge =>
      edge.minZ <= ringMaxZ && edge.maxZ >= ringMinZ
    );
    const edges = ownEdges.concat(nearbyWater);
    const zValues = [];

    function addZ(z) {
      if (Number.isFinite(z) && z >= ringMinZ && z <= ringMaxZ) {
        zValues.push(z);
      }
    }

    for (const edge of edges) {
      addZ(edge.az);
      addZ(edge.bz);
    }
    for (const own of ownEdges) {
      for (const other of nearbyWater) {
        addZ(crossingZ(own, other));
      }
    }

    zValues.sort((a, b) => a - b);
    const levels = [];
    for (const z of zValues) {
      if (levels.length === 0 || z !== levels[levels.length - 1]) levels.push(z);
    }

    const pieces = [];
    for (let level = 0; level + 1 < levels.length; level++) {
      const z0 = levels[level];
      const z1 = levels[level + 1];
      if (z1 - z0 < Z_EPSILON) continue;
      const middle = (z0 + z1) / 2;
      const active = [];

      for (let i = 0; i < edges.length; i++) {
        const edge = edges[i];
        if (!(edge.minZ < middle && edge.maxZ > middle)) continue;
        active.push({
          edge,
          index: i,
          x0: xAt(edge, z0),
          xm: xAt(edge, middle),
          x1: xAt(edge, z1)
        });
      }
      active.sort((a, b) => a.xm - b.xm || a.index - b.index);

      let inRing = false;
      let inWater = false;
      for (let i = 0; i < active.length; i++) {
        const left = active[i];
        if (left.edge.ring) inRing = !inRing;
        if (left.edge.water) inWater = !inWater;
        if (i + 1 >= active.length) break;

        const right = active[i + 1];
        if (inRing && !inWater && right.xm - left.xm > X_EPSILON) {
          pieces.push([
            [left.x0, z0], [right.x0, z0],
            [right.x1, z1], [left.x1, z1]
          ]);
        }
      }
    }
    return pieces;
  }

  function quayEdges() {
    return quays.map(edge => ({
      a: edge.a.slice(),
      b: edge.b.slice()
    }));
  }

  return { cut, quayEdges };
}
