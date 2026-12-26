function ringPoints(ring) {
  if (!ring || !Array.isArray(ring.p) || ring.p.length < 3) return null;
  let n = ring.p.length;
  const first = ring.p[0], last = ring.p[n - 1];
  if (Array.isArray(first) && Array.isArray(last) &&
      first[0] === last[0] && first[1] === last[1]) n--;
  if (n < 3) return null;
  const points = new Array(n * 2);
  for (let i = 0; i < n; i++) {
    const point = ring.p[i];
    if (!Array.isArray(point) || point.length < 2 ||
        !Number.isFinite(point[0]) || !Number.isFinite(point[1])) return null;
    points[i * 2] = point[0];
    points[i * 2 + 1] = point[1];
  }
  return points;
}

export function createWaterDistance(water) {
  const rings = [];
  if (Array.isArray(water)) for (let i = 0; i < water.length; i++) {
    const points = ringPoints(water[i]);
    if (points) rings.push(points);
  }
  return function (x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || rings.length === 0) {
      return Infinity;
    }
    let nearest = Infinity;
    for (let r = 0; r < rings.length; r++) {
      const p = rings[r], n = p.length / 2;
      let inside = false;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const ax = p[j * 2], az = p[j * 2 + 1];
        const bx = p[i * 2], bz = p[i * 2 + 1];
        const dx = bx - ax, dz = bz - az;
        const squared = dx * dx + dz * dz;
        let t = squared > 0 ? ((x - ax) * dx + (z - az) * dz) / squared : 0;
        t = Math.max(0, Math.min(1, t));
        const distance = Math.hypot(x - ax - t * dx, z - az - t * dz);
        if (distance === 0) return 0;
        if (distance < nearest) nearest = distance;
        if ((az > z) !== (bz > z) &&
            x < ax + (z - az) * dx / (bz - az)) inside = !inside;
      }
      if (inside) return 0;
    }
    return nearest;
  };
}

export function fade(distance, near, far) {
  if (!Number.isFinite(distance) || !Number.isFinite(near) ||
      !Number.isFinite(far) || far <= near) return 0;
  if (distance <= near) return 1;
  if (distance >= far) return 0;
  const t = (far - distance) / (far - near);
  return t * t;
}

export function footfall(before, after, speed) {
  if (!Number.isFinite(before) || !Number.isFinite(after) ||
      !Number.isFinite(speed) || speed < 0.3) return 0;
  if (after < before) return 1;
  if (before < 0.5 && after >= 0.5) return 2;
  return 0;
}

export function voiceOf(id) {
  const text = String(id == null ? '' : id);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  }
  // Coarse bits select a voice register; avalanche the rest for fine pitch.
  const band = h & 3;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return 105 + band * 45 + (h >>> 0) / 4294967296 * 10;
}

export function syllables(text, random) {
  text = String(text == null ? '' : text);
  if (text.trim() === '') return [];
  const words = text.trim().split(/\s+/).length;
  const count = Math.max(3, Math.min(14, Math.round(words * 1.4)));
  const rnd = typeof random === 'function' ? random : Math.random;
  const result = [];
  let at = 0;
  for (let i = 0; i < count; i++) {
    if (i > 0) {
      at += 0.13 + rnd() * 0.06;
      if (i % 4 === 0) at += 0.12;
    }
    result.push({
      at,
      length: 0.08 + rnd() * 0.05,
      pitch: 0.88 + rnd() * 0.26
    });
  }
  result[count - 1].pitch = text.endsWith('?') ? 1.35 : 0.8;
  return result;
}

export function createBells(places, random) {
  const list = Array.isArray(places) ? places.filter(place =>
    place && Number.isFinite(place.x) && Number.isFinite(place.z) &&
    Number.isFinite(place.pitch)) : [];
  const rnd = typeof random === 'function' ? random : Math.random;
  let wait = 12, stroke = 0, active = null;

  function update(dt, x, z) {
    if (list.length === 0 || !Number.isFinite(dt) || dt <= 0) return null;
    wait -= dt;
    if (wait > 0) return null;
    if (stroke === 0) {
      active = null;
      let best = Infinity;
      for (let i = 0; i < list.length; i++) {
        const distance = Math.hypot(list[i].x - x, list[i].z - z);
        if (distance < best) {
          best = distance;
          active = list[i];
        }
      }
      if (!active) active = list[0];
    }
    const current = active;
    const loud = fade(Math.hypot(current.x - x, current.z - z), 30, 350);
    stroke++;
    if (stroke < 3) wait = 2.6;
    else {
      stroke = 0;
      active = null;
      wait = 75 + rnd() * 45;
    }
    return loud === 0 ? null : { pitch: current.pitch, loud };
  }

  return { update };
}
