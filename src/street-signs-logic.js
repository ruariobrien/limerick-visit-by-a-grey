// Where the street signs go: name plates at corners, STOP where a small road
// meets a main one, and speed limits along the main roads.

const ROADS = new Set([
  'primary', 'secondary', 'tertiary', 'unclassified', 'residential',
  'primary_link', 'secondary_link', 'tertiary_link', 'pedestrian'
]);
const MAIN = new Set(['primary', 'secondary', 'tertiary']);

function key(point) {
  return `${Math.round(point[0] * 10)},${Math.round(point[1] * 10)}`;
}

// The point `distance` metres in from one end of a road, and the way the road runs there.
function inward(points, fromEnd, distance) {
  const list = fromEnd ? points.slice().reverse() : points;
  let left = distance;
  for (let i = 0; i + 1 < list.length; i++) {
    const a = list[i], b = list[i + 1];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length === 0) continue;
    const fx = (b[0] - a[0]) / length, fz = (b[1] - a[1]) / length;
    if (left <= length || i + 2 === list.length) {
      const s = Math.min(left, length);
      return { x: a[0] + fx * s, z: a[1] + fz * s, fx, fz };
    }
    left -= length;
  }
  return null;
}

function farFrom(list, x, z, distance, name) {
  return !list.some(item => (name === undefined || item.name === name) &&
    Math.hypot(item.x - x, item.z - z) < distance);
}

export function planSigns(roads) {
  const ways = (Array.isArray(roads) ? roads : []).filter(road =>
    road && ROADS.has(road.k) && !road.t && Array.isArray(road.p) && road.p.length >= 2);
  const nodes = new Map();
  ways.forEach((way, index) => {
    for (const point of way.p) {
      const id = key(point);
      if (!nodes.has(id)) nodes.set(id, new Set());
      nodes.get(id).add(index);
    }
  });
  const plates = [], stops = [], limits = [];
  ways.forEach((way, index) => {
    const width = Number.isFinite(way.w) ? way.w : 7;
    for (const fromEnd of [false, true]) {
      const end = fromEnd ? way.p[way.p.length - 1] : way.p[0];
      const others = [...nodes.get(key(end))].filter(other => other !== index).map(other => ways[other]);
      if (others.length === 0) continue;
      const corner = others.some(other => other.n !== way.n);
      if (way.n && corner) {
        // On the left as you turn into the street, facing the junction.
        const at = inward(way.p, fromEnd, 5);
        if (at) {
          const x = at.x + at.fz * (width / 2 + 1), z = at.z - at.fx * (width / 2 + 1);
          if (farFrom(plates, x, z, 30, way.n)) plates.push({ x, z, nx: -at.fx, nz: -at.fz, name: way.n });
        }
      }
      if (!MAIN.has(way.k) && way.k !== 'pedestrian' && others.some(other => MAIN.has(other.k))) {
        // On the left of the driver coming up to the main road, facing that driver.
        const at = inward(way.p, fromEnd, 4);
        if (at) {
          const x = at.x - at.fz * (width / 2 + 0.8), z = at.z + at.fx * (width / 2 + 0.8);
          if (farFrom(stops, x, z, 12)) stops.push({ x, z, nx: at.fx, nz: at.fz });
        }
      }
    }
    if (MAIN.has(way.k) && way.n) {
      let length = 0;
      for (let i = 0; i + 1 < way.p.length; i++) {
        length += Math.hypot(way.p[i + 1][0] - way.p[i][0], way.p[i + 1][1] - way.p[i][1]);
      }
      const at = length >= 120 ? inward(way.p, false, length * 0.35) : null;
      if (at) {
        const x = at.x + at.fz * (width / 2 + 0.8), z = at.z - at.fx * (width / 2 + 0.8);
        if (farFrom(limits, x, z, 260)) limits.push({ x, z, nx: -at.fx, nz: -at.fz });
      }
    }
  });
  return { plates, stops, limits };
}
