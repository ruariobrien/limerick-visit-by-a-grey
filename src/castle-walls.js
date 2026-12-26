import * as THREE from 'three';
import {
  STONE_TILE_METRES,
  addCap,
  addFrustum,
  addOrientedBox,
  addPanel,
  addPrism,
  addTriangle,
  makeFace,
  normalisedRing,
  ringOf
} from './stone-kit.js';

// The outer contour runs from one gate jamb around the castle to the other.
// The remaining points return along the inner face, leaving the gate open.
export const CASTLE_RING = [
  [-7.3, -46.1], [-4.7, -47.9], [-2, -47.9], [0, -46.7], [1.4, -45.3],
  [3, -44.7], [3.8, -43.4], [5.7, -43], [11.7, -41.3], [13.7, -43.9],
  [15.7, -45.4], [17.8, -46], [20.4, -46], [22.4, -44.9], [23.7, -42.5],
  [24.6, -38.8], [23.9, -36.5], [22, -34.5], [22.5, -33.7], [18.8, -30.6],
  [19.5, -27.4], [26, -30.1], [33.2, -12.8], [35.9, -13.9], [38, -8.8],
  [35.5, -7.7], [42.1, 8.3], [32.4, 12], [35.7, 14.6], [32.5, 16.7],
  [27.8, 11.9], [-5.1, 38.3], [-6.6, 42.2], [-6.7, 45], [-8.1, 47.8],
  [-12.3, 50.6], [-15.7, 50.7], [-18.4, 49.4], [-20.3, 46.8], [-20.6, 43.6],
  [-17.3, 38.4], [-32.8, 3.7], [-34.6, 4.9], [-39.8, -5.4], [-37.8, -6.2],
  [-42.3, -20.7], [-46.9, -21.9], [-49, -25], [-49.3, -27.6], [-47.7, -31.2],
  [-43.2, -33.3], [-39.7, -32.4], [-37.2, -29.7], [-20, -36.9], [-20.2, -38],
  [-19.7, -40], [-19.2, -41.9], [-17.5, -43.7], [-14.9, -44.6], [-12.5, -44.2],
  [-10.34, -42.04], [-8.96, -37.09], [-36.6, -26.7], [-37.8, -23.1], [-39.8, -21],
  [-35.7, -7.9], [-15.6, 37.9], [-12.3, 37.3], [-8.8, 38.6], [22.7, 11.5],
  [18.4, 0.1], [13, 2.4], [10.8, -2.4], [21.8, -7.1], [15, -23.4],
  [17.8, -24.4], [16.6, -30.7], [11.6, -37.9], [3.9, -40.7], [-5.7, -38.06],
  [-7.06, -42.96]
];

export const CASTLE_TOWERS = [
  { name: 'gateWest', x: -14.8, z: -39.5, r: 5.0, h: 15 },
  { name: 'gateEast', x: -3, z: -43, r: 4.9, h: 15 },
  { name: 'northWest', x: -43.5, z: -27.3, r: 5.8, h: 14 },
  { name: 'northEast', x: 18.5, z: -40, r: 6.0, h: 14 },
  { name: 'south', x: -13.6, z: 44, r: 6.8, h: 14 }
];

const TAU = Math.PI * 2;
const TOWER_SIDES = 24;
const WALL_HEIGHT = 9;
const GATE_OUTSIDE = [-8.7, -42.5];
const GATE_INSIDE = [-7.3, -37.5];
const GATE_DX = GATE_INSIDE[0] - GATE_OUTSIDE[0];
const GATE_DZ = GATE_INSIDE[1] - GATE_OUTSIDE[1];
const GATE_LENGTH = Math.hypot(GATE_DX, GATE_DZ);
const GATE_CUT_DISTANCE = 1.75;
const CLIP_EPSILON = 1e-9;
const OPENING = new THREE.Color(0x17232a);
const BOTTOM_RGB = [1.05, 1.1, 1.15];
const STONE_RGB = [
  [1.5, 1.58, 1.68],
  [1.47, 1.55, 1.65],
  [1.53, 1.61, 1.71],
  [1.49, 1.57, 1.67],
  [1.52, 1.6, 1.7]
];

function passageDistance(x, z) {
  return (GATE_DX * (z - GATE_OUTSIDE[1]) -
    GATE_DZ * (x - GATE_OUTSIDE[0])) / GATE_LENGTH;
}

// The kept half-plane is on the tower's side of a line parallel to the
// passage. Its normal points into the removed, passage-facing side.
function gateClip(tower) {
  if (tower.name !== 'gateWest' && tower.name !== 'gateEast') return null;
  const side = Math.sign(passageDistance(tower.x, tower.z)) || 1;
  return {
    value2: point => side * passageDistance(point[0], point[1]) - GATE_CUT_DISTANCE,
    value3: point => side * passageDistance(point[0], point[2]) - GATE_CUT_DISTANCE,
    normal: [side * GATE_DZ / GATE_LENGTH, 0, -side * GATE_DX / GATE_LENGTH]
  };
}

function samePoint(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i] - b[i]) > 1e-8) return false;
  }
  return true;
}

function deduplicate(points) {
  const output = [];
  for (const point of points) {
    if (output.length === 0 || !samePoint(output[output.length - 1], point)) {
      output.push(point);
    }
  }
  if (output.length > 1 && samePoint(output[0], output[output.length - 1])) {
    output.pop();
  }
  return output;
}

function interpolate(a, b, t) {
  return a.map((value, index) => value + (b[index] - value) * t);
}

// Sutherland-Hodgman clipping keeps the positive side of value(point).
function clipPolygon(points, value) {
  const output = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const da = value(a);
    const db = value(b);
    const aInside = da >= -CLIP_EPSILON;
    const bInside = db >= -CLIP_EPSILON;
    if (aInside) output.push(a);
    if (aInside !== bInside) {
      const denominator = da - db;
      const t = Math.abs(denominator) < 1e-12 ? 0 : da / denominator;
      output.push(interpolate(a, b, Math.max(0, Math.min(1, t))));
    }
  }
  return deduplicate(output);
}

function deduplicateEntries(entries) {
  const output = [];
  for (const entry of entries) {
    if (output.length === 0 ||
        !samePoint(output[output.length - 1].point, entry.point)) {
      output.push(entry);
    }
  }
  if (output.length > 1 && samePoint(output[0].point, output[output.length - 1].point)) {
    output.pop();
  }
  return output;
}

// Clip a textured polygon without losing the UV interpolation at the cut.
function clipEntries(entries, value) {
  const output = [];
  for (let i = 0; i < entries.length; i++) {
    const a = entries[i];
    const b = entries[(i + 1) % entries.length];
    const da = value(a.point);
    const db = value(b.point);
    const aInside = da >= -CLIP_EPSILON;
    const bInside = db >= -CLIP_EPSILON;
    if (aInside) output.push(a);
    if (aInside !== bInside) {
      const denominator = da - db;
      const t = Math.abs(denominator) < 1e-12 ? 0 : da / denominator;
      const amount = Math.max(0, Math.min(1, t));
      output.push({
        point: interpolate(a.point, b.point, amount),
        uv: interpolate(a.uv, b.uv, amount)
      });
    }
  }
  return deduplicateEntries(output);
}

function addEntries(sink, entries, hint, colour) {
  for (let i = 1; i + 1 < entries.length; i++) {
    addTriangle(sink,
      entries[0].point, entries[i].point, entries[i + 1].point,
      entries[0].uv, entries[i].uv, entries[i + 1].uv, hint, colour);
  }
}

// A clipped frustum needs a newly exposed face on the clipping plane. The
// original side quads and the two caps are clipped separately; the cut face
// is collected from intersections with the frustum's edges.
function addClippedFrustum(sink, x, z, bottom, top, y0, y1, colour, clip) {
  const clippedBottom = clipPolygon(bottom, clip.value2);
  const clippedTop = clipPolygon(top, clip.value2);
  if (clippedBottom.length >= 3) {
    addCap(sink, normalisedRing(clippedBottom), y0, colour, false);
  }
  if (clippedTop.length >= 3) {
    addCap(sink, normalisedRing(clippedTop), y1, colour, true);
  }

  const bottom3 = bottom.map(point => [point[0], y0, point[1]]);
  const top3 = top.map(point => [point[0], y1, point[1]]);
  const cutPoints = [];
  const collectEdge = (a, b) => {
    const da = clip.value3(a);
    const db = clip.value3(b);
    if (Math.abs(da) <= CLIP_EPSILON) cutPoints.push(a);
    if (Math.abs(db) <= CLIP_EPSILON) cutPoints.push(b);
    if ((da < -CLIP_EPSILON && db > CLIP_EPSILON) ||
        (da > CLIP_EPSILON && db < -CLIP_EPSILON)) {
      cutPoints.push(interpolate(a, b, da / (da - db)));
    }
  };

  for (let i = 0; i < bottom.length; i++) {
    const next = (i + 1) % bottom.length;
    const a = bottom[i];
    const b = bottom[next];
    const c = top[next];
    const d = top[i];
    const baseLength = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const topLength = Math.hypot(c[0] - d[0], c[1] - d[1]);
    const inset = Math.hypot(
      (c[0] + d[0]) / 2 - (a[0] + b[0]) / 2,
      (c[1] + d[1]) / 2 - (a[1] + b[1]) / 2
    );
    const slope = Math.hypot(inset, y1 - y0);
    const v0 = y0 / STONE_TILE_METRES;
    const v1 = v0 + slope / STONE_TILE_METRES;
    const entries = [
      { point: [a[0], y0, a[1]], uv: [0, v0] },
      { point: [b[0], y0, b[1]], uv: [baseLength / STONE_TILE_METRES, v0] },
      { point: [c[0], y1, c[1]], uv: [topLength / STONE_TILE_METRES, v1] },
      { point: [d[0], y1, d[1]], uv: [0, v1] }
    ];
    const clipped = clipEntries(entries, clip.value3);
    const hint = [
      (a[0] + b[0] + c[0] + d[0]) / 4 - x,
      0,
      (a[1] + b[1] + c[1] + d[1]) / 4 - z
    ];
    addEntries(sink, clipped, hint, colour);

    collectEdge(bottom3[i], bottom3[next]);
    collectEdge(top3[i], top3[next]);
    collectEdge(bottom3[i], top3[i]);
  }

  const uniqueCutPoints = deduplicate(cutPoints);
  if (uniqueCutPoints.length < 3) return;
  const along = point =>
    (point[0] * GATE_DX + point[2] * GATE_DZ) / GATE_LENGTH;
  let centreAlong = 0;
  let centreY = 0;
  for (const point of uniqueCutPoints) {
    centreAlong += along(point);
    centreY += point[1];
  }
  centreAlong /= uniqueCutPoints.length;
  centreY /= uniqueCutPoints.length;
  const ordered = uniqueCutPoints.slice().sort((a, b) => {
    const angleA = Math.atan2(a[1] - centreY, along(a) - centreAlong);
    const angleB = Math.atan2(b[1] - centreY, along(b) - centreAlong);
    return angleA - angleB;
  });
  const cutEntries = ordered.map(point => ({
    point,
    uv: [along(point) / STONE_TILE_METRES, point[1] / STONE_TILE_METRES]
  }));
  addEntries(sink, cutEntries, clip.normal, colour);
}

function addTowerFrustum(sink, x, z, bottom, top, y0, y1, colour, clip) {
  if (clip === null) {
    addFrustum(sink, x, z, bottom, top, y0, y1, colour);
  } else {
    addClippedFrustum(sink, x, z, bottom, top, y0, y1, colour, clip);
  }
}

function addTowerPrism(sink, ring, y0, y1, colour, clip) {
  if (y1 <= y0) return;
  if (clip === null) {
    addPrism(sink, ring, y0, y1, colour);
    return;
  }
  const clipped = clipPolygon(ring, clip.value2);
  if (clipped.length >= 3) addPrism(sink, clipped, y0, y1, colour);
}

function towerMerlonRing(tower, angle, width) {
  const radialX = Math.cos(angle);
  const radialZ = Math.sin(angle);
  const tangentX = -radialZ;
  const tangentZ = radialX;
  const centreRadius = tower.r - 0.3;
  const x = tower.x + radialX * centreRadius;
  const z = tower.z + radialZ * centreRadius;
  const halfAlong = width / 2;
  const halfAcross = 0.3;
  return [
    [x - tangentX * halfAlong - radialX * halfAcross,
      z - tangentZ * halfAlong - radialZ * halfAcross],
    [x + tangentX * halfAlong - radialX * halfAcross,
      z + tangentZ * halfAlong - radialZ * halfAcross],
    [x + tangentX * halfAlong + radialX * halfAcross,
      z + tangentZ * halfAlong + radialZ * halfAcross],
    [x - tangentX * halfAlong + radialX * halfAcross,
      z - tangentZ * halfAlong + radialZ * halfAcross]
  ];
}

function addArrowLoops(sink, tower, clip) {
  const ring = ringOf(tower.x, tower.z, tower.r, TOWER_SIDES);
  const awayAngle = Math.atan2(tower.z + 5, tower.x + 10);
  const candidates = ring.map((a, index) => {
    const b = ring[(index + 1) % ring.length];
    const x = (a[0] + b[0]) / 2;
    const z = (a[1] + b[1]) / 2;
    const angle = Math.atan2(z - tower.z, x - tower.x);
    let difference = angle - awayAngle;
    while (difference > Math.PI) difference -= TAU;
    while (difference < -Math.PI) difference += TAU;
    return { index, a, b, x, z, difference: Math.abs(difference) };
  });
  candidates.sort((a, b) => a.difference - b.difference || a.index - b.index);

  // Use actual tower faces so each slit lies flush with the masonry. For a
  // gate tower, avoid the part removed by the passage clipping plane.
  const selected = [];
  for (const candidate of candidates) {
    if (clip !== null &&
        (clip.value2(candidate.a) < 0 || clip.value2(candidate.b) < 0)) continue;
    selected.push(candidate);
    if (selected.length === 5) break;
  }

  const slit = [
    [-0.11, -0.75], [0.11, -0.75], [0.11, 0.75], [-0.11, 0.75]
  ];
  for (const candidate of selected) {
    const tangent = [candidate.b[0] - candidate.a[0], 0,
      candidate.b[1] - candidate.a[1]];
    for (const y of [5, 11]) {
      const face = makeFace([candidate.x, y, candidate.z], tangent, [0, 1, 0]);
      addPanel(sink, face, slit, 0.08, OPENING);
    }
  }
}

function addTower(stone, dark, tower, nextColour) {
  const clip = gateClip(tower);
  const bottomRadius = tower.r * 1.06;
  const middleRadius = bottomRadius + (tower.r - bottomRadius) / 2.5;
  const bottomRing = ringOf(tower.x, tower.z, bottomRadius, TOWER_SIDES);
  const middleRing = ringOf(tower.x, tower.z, middleRadius, TOWER_SIDES);
  const bodyRing = ringOf(tower.x, tower.z, tower.r, TOWER_SIDES);

  // Split only at the one-metre colour boundary; the two frustums together
  // have exactly the specified ground and 2.5 m radii.
  addTowerFrustum(stone, tower.x, tower.z, bottomRing, middleRing,
    0, 1, nextColour(true), clip);
  addTowerFrustum(stone, tower.x, tower.z, middleRing, bodyRing,
    1, 2.5, nextColour(), clip);
  addTowerPrism(stone, bodyRing, 2.5, tower.h - 1, nextColour(), clip);
  addTowerPrism(stone, ringOf(tower.x, tower.z, tower.r + 0.15, TOWER_SIDES),
    9.5, 9.8, nextColour(), clip);
  addTowerPrism(stone, bodyRing, tower.h - 1, tower.h - 0.6, nextColour(), clip);

  const merlonWidth = 0.55 * (TAU * tower.r / 12);
  for (let i = 0; i < 12; i++) {
    // Every other tower face gets a merlon, aligned with its midpoint.
    const angle = (i * 2 + 0.5) * TAU / TOWER_SIDES;
    addTowerPrism(stone, towerMerlonRing(tower, angle, merlonWidth),
      tower.h - 1, tower.h + 0.1, nextColour(), clip);
  }
  addArrowLoops(dark, tower, clip);
}

function addCurtainBattlements(stone, nextColour) {
  const outerEnd = CASTLE_RING.findIndex(point =>
    point[0] === -12.5 && point[1] === -44.2);
  for (let i = 0; i < outerEnd; i++) {
    const a = CASTLE_RING[i];
    const b = CASTLE_RING[i + 1];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    if (!(length > 1.5)) continue;
    const ux = dx / length;
    const uz = dz / length;
    const outward = [uz, 0, -ux];
    const tangent = [ux, 0, uz];
    const count = Math.max(1, Math.round(length / 2));
    const pitch = length / count;
    for (let j = 0; j < count; j++) {
      const along = (j + 0.5) * pitch;
      const x = a[0] + ux * along - outward[0] * 0.3;
      const z = a[1] + uz * along - outward[2] * 0.3;
      const nearTower = CASTLE_TOWERS.some(tower =>
        Math.hypot(x - tower.x, z - tower.z) <= tower.r + 0.4);
      if (nearTower) continue;
      addOrientedBox(stone, x, z, tangent, outward,
        1.2, 0.6, WALL_HEIGHT, WALL_HEIGHT + 1.1, nextColour());
    }
  }
}

export function addCastleWalls(stone, dark) {
  let part = 0;
  const nextColour = (bottom = false) => {
    if (bottom) return new THREE.Color().setRGB(...BOTTOM_RGB);
    const rgb = STONE_RGB[part % STONE_RGB.length];
    part++;
    return new THREE.Color().setRGB(...rgb);
  };

  // The lower course has its own darker vertex tint.
  addPrism(stone, CASTLE_RING, 0, 1, nextColour(true));
  addPrism(stone, CASTLE_RING, 1, WALL_HEIGHT, nextColour());
  addCurtainBattlements(stone, nextColour);
  for (const tower of CASTLE_TOWERS) addTower(stone, dark, tower, nextColour);
}
