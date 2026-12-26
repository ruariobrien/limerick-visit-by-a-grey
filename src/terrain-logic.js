const EPSILON = 1e-7;

function checkTerrain(data) {
  if (!data || !data.h || typeof data.h.length !== 'number') {
    throw new Error('terrain data must contain a height array');
  }
  if (!Number.isFinite(data.x) || !Number.isFinite(data.z) ||
      !Number.isFinite(data.step) || data.step <= 0 ||
      !Number.isInteger(data.nx) || !Number.isInteger(data.nz) ||
      data.nx < 2 || data.nz < 2) {
    throw new Error('terrain data has invalid grid values');
  }
  if (data.h.length !== data.nx * data.nz) {
    throw new Error('terrain height array length must be nx * nz');
  }
  for (let i = 0; i < data.h.length; i++) {
    if (!Number.isFinite(data.h[i])) {
      throw new Error('terrain heights must be finite numbers');
    }
  }
}

export function createTerrain(data) {
  checkTerrain(data);
  const h = data.h;
  const nx = data.nx;
  const nz = data.nz;
  const step = data.step;
  const gridX = data.x;
  const gridZ = data.z;
  const right = gridX + (nx - 1) * step;
  const top = gridZ + (nz - 1) * step;

  function heightAt(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return 0;
    if (x < gridX) x = gridX;
    else if (x > right) x = right;
    if (z < gridZ) z = gridZ;
    else if (z > top) z = top;
    const u = (x - gridX) / step;
    const w = (z - gridZ) / step;
    if (!Number.isFinite(u) || !Number.isFinite(w)) return 0;
    let i = Math.floor(u);
    let j = Math.floor(w);
    if (i >= nx - 1) i = nx - 2;
    if (j >= nz - 1) j = nz - 2;
    const fu = u - i;
    const fw = w - j;
    const row = j * nx + i;
    const a = h[row];
    const b = h[row + 1];
    const c = h[row + nx];
    const d = h[row + nx + 1];
    if ((fu === 0 || fu === 1) && (fw === 0 || fw === 1)) {
      return h[row + (fu === 1 ? 1 : 0) + (fw === 1 ? nx : 0)] / 100;
    }
    if (fu + fw <= 1) {
      return (a + (b - a) * fu + (c - a) * fw) / 100;
    }
    return (d + (c - d) * (1 - fu) + (b - d) * (1 - fw)) / 100;
  }

  return { heightAt, data };
}

function lineValue(v, kind, k) {
  if (kind === 0) return v.u - k;
  if (kind === 1) return v.w - k;
  return v.u + v.w - k;
}

function lineSign(v, kind, k) {
  const value = lineValue(v, kind, k);
  return value < -EPSILON ? -1 : value > EPSILON ? 1 : 0;
}

function crosses(poly, kind, k) {
  let min = Infinity;
  let max = -Infinity;
  for (const v of poly) {
    const value = lineValue(v, kind, k);
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return min < -EPSILON && max > EPSILON;
}

function rangeCrosses(min, max, first, last) {
  let k = Math.ceil(min + EPSILON);
  if (k < first) k = first;
  const end = Math.min(last, Math.floor(max - EPSILON));
  return k <= end;
}

function pushVertex(out, v) {
  const last = out.length - 1;
  if (last < 0 || out[last].id !== v.id) out.push(v);
}

function clip(poly, kind, k, side, intersect) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const sa = lineSign(a, kind, k);
    const sb = lineSign(b, kind, k);
    const aIn = side < 0 ? sa <= 0 : sa >= 0;
    const bIn = side < 0 ? sb <= 0 : sb >= 0;
    if (aIn) pushVertex(out, a);
    if (aIn !== bIn) {
      if (sa === 0 || sb === 0) pushVertex(out, sa === 0 ? a : b);
      else pushVertex(out, intersect(a, b, kind, k));
    }
  }
  while (out.length > 1 && out[0].id === out[out.length - 1].id) out.pop();
  return out;
}

function insidePolygon(poly, data) {
  const maxU = data.nx - 1;
  const maxW = data.nz - 1;
  for (const v of poly) {
    if (v.u < -EPSILON || v.u > maxU + EPSILON ||
        v.w < -EPSILON || v.w > maxW + EPSILON) return false;
  }
  return true;
}

function cutFamily(polys, data, kind, first, last, intersect, insideOnly) {
  let current = polys;
  for (let k = first; k <= last; k++) {
    const next = [];
    for (const poly of current) {
      if (insideOnly && !insidePolygon(poly, data)) {
        next.push(poly);
        continue;
      }
      if (!crosses(poly, kind, k)) {
        next.push(poly);
        continue;
      }
      const low = clip(poly, kind, k, -1, intersect);
      const high = clip(poly, kind, k, 1, intersect);
      if (low.length >= 3) next.push(low);
      if (high.length >= 3) next.push(high);
    }
    current = next;
  }
  return current;
}

function emit(poly, out, upright) {
  for (let i = 1; i + 1 < poly.length; i++) {
    const a = poly[0];
    const b = poly[i];
    const c = poly[i + 1];
    if (!upright) {
      const cross = (b.x - a.x) * (c.z - a.z) -
        (b.z - a.z) * (c.x - a.x);
      if (Math.abs(cross) < 2e-9) continue;
    }
    out.push(a.id, b.id, c.id);
  }
}

export function cutTriangles(positions, indices, data) {
  checkTerrain(data);
  if (!positions || !indices || positions.length % 3 !== 0 || indices.length % 3 !== 0) {
    throw new Error('positions and indices must contain complete triangles');
  }
  const vertexCount = positions.length / 3;
  for (let i = 0; i < positions.length; i++) {
    if (!Number.isFinite(positions[i])) {
      throw new Error('positions must contain finite numbers');
    }
  }
  for (let i = 0; i < indices.length; i++) {
    if (!Number.isInteger(indices[i]) || indices[i] < 0 || indices[i] >= vertexCount) {
      throw new Error('indices must refer to existing vertices');
    }
  }
  const result = [];
  const added = [];
  const cache = new Map();
  const gridX = data.x;
  const gridZ = data.z;
  const step = data.step;
  const nx = data.nx;
  const nz = data.nz;
  let nextId = positions.length / 3;

  function intersect(a, b, kind, k) {
    let low = a;
    let high = b;
    let lowValue = lineValue(a, kind, k);
    let highValue = lineValue(b, kind, k);
    if (lowValue > highValue) {
      low = b;
      high = a;
      lowValue = lineValue(b, kind, k);
      highValue = lineValue(a, kind, k);
    }
    const key = kind + ',' + k + ',' + low.id + ',' + high.id;
    const found = cache.get(key);
    if (found) return found;
    const t = -lowValue / (highValue - lowValue);
    const v = {
      id: nextId++,
      u: low.u + (high.u - low.u) * t,
      w: low.w + (high.w - low.w) * t,
      x: low.x + (high.x - low.x) * t,
      z: low.z + (high.z - low.z) * t
    };
    added.push(low.id, high.id, t);
    cache.set(key, v);
    return v;
  }

  for (let t = 0; t + 2 < indices.length; t += 3) {
    const i0 = indices[t];
    const i1 = indices[t + 1];
    const i2 = indices[t + 2];
    const ax = positions[i0 * 3];
    const az = positions[i0 * 3 + 2];
    const bx = positions[i1 * 3];
    const bz = positions[i1 * 3 + 2];
    const cx = positions[i2 * 3];
    const cz = positions[i2 * 3 + 2];
    const au = (ax - gridX) / step;
    const aw = (az - gridZ) / step;
    const bu = (bx - gridX) / step;
    const bw = (bz - gridZ) / step;
    const cu = (cx - gridX) / step;
    const cw = (cz - gridZ) / step;
    const minU = Math.min(au, bu, cu);
    const maxU = Math.max(au, bu, cu);
    const minW = Math.min(aw, bw, cw);
    const maxW = Math.max(aw, bw, cw);
    const minS = Math.min(au + aw, bu + bw, cu + cw);
    const maxS = Math.max(au + aw, bu + bw, cu + cw);
    const cutU = rangeCrosses(minU, maxU, 0, nx - 1);
    const cutW = rangeCrosses(minW, maxW, 0, nz - 1);
    const inside = minU >= -EPSILON && maxU <= nx - 1 + EPSILON &&
      minW >= -EPSILON && maxW <= nz - 1 + EPSILON;
    const cutD = inside && rangeCrosses(minS, maxS, 1, nx + nz - 3);
    if (!cutU && !cutW && !cutD) {
      result.push(i0, i1, i2);
      continue;
    }

    const cross = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    let polys = [[
      { id: i0, u: au, w: aw, x: ax, z: az },
      { id: i1, u: bu, w: bw, x: bx, z: bz },
      { id: i2, u: cu, w: cw, x: cx, z: cz }
    ]];
    polys = cutFamily(polys, data, 0, 0, nx - 1, intersect, false);
    polys = cutFamily(polys, data, 1, 0, nz - 1, intersect, false);
    polys = cutFamily(polys, data, 2, 1, nx + nz - 3, intersect, true);
    for (const poly of polys) emit(poly, result, Math.abs(cross) < 0.01);
  }

  return { indices: result, added };
}
