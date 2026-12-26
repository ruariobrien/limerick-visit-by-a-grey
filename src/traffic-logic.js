// Where vehicles may drive, and how one finds its way from segment to segment.
// Ireland drives on the left, so every vehicle keeps to the left of its road.

const DRIVABLE = new Set([
  'primary', 'secondary', 'tertiary', 'unclassified', 'residential',
  'primary_link', 'secondary_link', 'tertiary_link'
]);

function key(point) {
  return `${Math.round(point[0] * 10)},${Math.round(point[1] * 10)}`;
}

export function createRoutes(roads) {
  const ways = [];
  for (const road of Array.isArray(roads) ? roads : []) {
    if (!road || !DRIVABLE.has(road.k) || road.t || !Array.isArray(road.p)) continue;
    const points = road.p.filter((point, index) => index === 0 ||
      point[0] !== road.p[index - 1][0] || point[1] !== road.p[index - 1][1]);
    if (points.length < 2) continue;
    const lengths = [];
    for (let i = 0; i + 1 < points.length; i++) {
      lengths.push(Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]));
    }
    ways.push({ points, lengths, width: Number.isFinite(road.w) ? road.w : 7 });
  }
  const nodes = new Map();
  ways.forEach((way, road) => {
    way.points.forEach((point, index) => {
      const id = key(point);
      if (!nodes.has(id)) nodes.set(id, []);
      nodes.get(id).push({ road, index });
    });
  });

  // The segments that leave a node, as { road, i, dir }.
  function exits(road, index) {
    const result = [];
    for (const entry of nodes.get(key(ways[road].points[index])) || []) {
      const way = ways[entry.road];
      if (entry.index < way.points.length - 1) result.push({ road: entry.road, i: entry.index, dir: 1 });
      if (entry.index > 0) result.push({ road: entry.road, i: entry.index - 1, dir: -1 });
    }
    return result;
  }

  // Moves a vehicle `distance` metres on, turning at junctions as it pleases.
  function advance(state, distance, random = Math.random) {
    state.s += distance;
    for (let guard = 0; guard < 50; guard++) {
      const length = ways[state.road].lengths[state.i];
      if (state.s < length) break;
      state.s -= length;
      const index = state.dir > 0 ? state.i + 1 : state.i;
      const all = exits(state.road, index);
      // Never straight back down the segment just driven, unless it is a dead end.
      const onward = all.filter(exit =>
        !(exit.road === state.road && exit.i === state.i && exit.dir === -state.dir));
      const straight = onward.find(exit => exit.road === state.road && exit.dir === state.dir);
      let next;
      if (onward.length === 0) next = { road: state.road, i: state.i, dir: -state.dir };
      else if (straight && (onward.length === 1 || random() < 0.65)) next = straight;
      else next = onward[Math.min(onward.length - 1, Math.floor(random() * onward.length))];
      state.road = next.road;
      state.i = next.i;
      state.dir = next.dir;
    }
    return state;
  }

  // The vehicle's place on the left of its road, and the way it faces.
  function place(state, out = {}) {
    const way = ways[state.road];
    const a = way.points[state.i], b = way.points[state.i + 1];
    const length = way.lengths[state.i];
    const fx = (b[0] - a[0]) / length * state.dir, fz = (b[1] - a[1]) / length * state.dir;
    const from = state.dir > 0 ? a : b;
    const s = Math.max(0, Math.min(length, state.s));
    const offset = Math.max(1.2, Math.min(2.3, way.width / 4));
    out.x = from[0] + fx * s + fz * offset;
    out.z = from[1] + fz * s - fx * offset;
    out.yaw = Math.atan2(-fx, -fz);
    return out;
  }

  // A starting point between `from` and `to` metres from (x, z), or null.
  function spawn(x, z, from, to, random = Math.random) {
    const found = [];
    ways.forEach((way, road) => {
      for (let i = 0; i < way.lengths.length; i++) {
        const a = way.points[i], b = way.points[i + 1];
        const distance = Math.hypot((a[0] + b[0]) / 2 - x, (a[1] + b[1]) / 2 - z);
        if (distance >= from && distance <= to && way.lengths[i] > 4) found.push({ road, i });
      }
    });
    if (found.length === 0) return null;
    const pick = found[Math.min(found.length - 1, Math.floor(random() * found.length))];
    return { road: pick.road, i: pick.i, dir: random() < 0.5 ? 1 : -1,
      s: random() * ways[pick.road].lengths[pick.i] };
  }

  return { ways, advance, place, spawn };
}

// True when something at (ox, oz) is in the way of a vehicle at (x, z) facing `yaw`.
export function inTheWay(x, z, yaw, ox, oz, reach, halfWidth = 1.7) {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const dx = ox - x, dz = oz - z;
  const ahead = dx * fx + dz * fz;
  if (ahead <= 0 || ahead > reach) return false;
  return Math.abs(dx * fz - dz * fx) < halfWidth;
}
