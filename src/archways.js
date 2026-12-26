import * as THREE from 'three';
import { addOrientedBox, addPanel, addQuad, panelPoint } from './stone-kit.js';
import { newSinks, finishClassic, faceOf } from './classic-kit.js';
import { findArchways, lanePieces, clippedPoints } from './archways-logic.js';

const EPS = 1e-9;

const DARK = new THREE.Color(0x0b0d0e);
const STONE = new THREE.Color().setRGB(0.45, 0.45, 0.41);
const STONE_LIGHT = STONE.clone().multiplyScalar(1.08);
const STONE_DARK = STONE.clone().multiplyScalar(0.92);
const PASSAGE = new THREE.Color().setRGB(0.8, 0.84, 0.88);
const CEILING = new THREE.Color().setRGB(0.3, 0.29, 0.27);
const LAMP = new THREE.Color().setRGB(2.2, 1.5, 0.7);

function faceStone(sink, face, shape, depth, colour, backOffset = 0) {
  let area = 0;
  for (let i = 0; i < shape.length; i++) {
    const a = shape[i], b = shape[(i + 1) % shape.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  if (area < 0) shape = shape.slice().reverse();
  const point = (p, offset) => panelPoint(face, p[0], p[1], offset);
  const uv = p => [p[0] / 4, p[1] / 4];
  const back = shape.map(p => point(p, -backOffset));
  const front = shape.map(p => point(p, depth));
  addQuad(sink, ...front, ...shape.map(uv), face.normal, colour);
  addQuad(sink, ...back, ...shape.map(uv),
    [-face.normal[0], -face.normal[1], -face.normal[2]], colour);
  for (let i = 0; i < shape.length; i++) {
    const j = (i + 1) % shape.length;
    const du = shape[j][0] - shape[i][0], dv = shape[j][1] - shape[i][1];
    const hint = [face.tangent[0] * dv, -du, face.tangent[2] * dv];
    addQuad(sink, back[i], back[j], front[j], front[i],
      uv(shape[i]), uv(shape[j]), uv(shape[j]), uv(shape[i]), hint, colour);
  }
}

function addFront(sinks, arch) {
  const forward = arch.forward;
  const offset = forward + 0.02;
  const x = arch.x + arch.nx * offset;
  const z = arch.z + arch.nz * offset;
  const tangent = [-arch.nz, 0, arch.nx];
  const face = faceOf(
    [x - tangent[0], z - tangent[2]],
    [x + tangent[0], z + tangent[2]], 0);
  const half = arch.width / 2;
  const opening = [[-half, 0], [half, 0], [half, 2.7]];
  for (let i = 1; i <= 8; i++) {
    const angle = Math.PI * i / 8;
    opening.push([half * Math.cos(angle), 2.7 + 0.6 * Math.sin(angle)]);
  }
  addPanel(sinks.dark, face, opening, 0.05, DARK);

  for (const side of [-1, 1]) {
    for (let j = 0; j < 4; j++) {
      const inner = side * half, outer = side * (half + 0.4);
      const y0 = j * 2.7 / 4, y1 = (j + 1) * 2.7 / 4;
      const colour = (j + (side > 0 ? 1 : 0)) % 2 ? STONE_LIGHT : STONE_DARK;
      faceStone(sinks.plain, face,
        [[inner, y0], [outer, y0], [outer, y1], [inner, y1]], 0.16, colour,
        forward + 0.1);
    }
  }
  const archPoint = (angle, extra = 0) => [
    (half + extra) * Math.cos(angle), 2.7 + (0.6 + extra) * Math.sin(angle)];
  for (let i = 0; i < 8; i++) {
    const a = Math.PI * i / 8, b = Math.PI * (i + 1) / 8;
    faceStone(sinks.plain, face,
      [archPoint(a), archPoint(a, 0.4), archPoint(b, 0.4), archPoint(b)],
      0.16, i % 2 ? STONE_LIGHT : STONE_DARK);
  }
  faceStone(sinks.plain, face,
    [[-0.2, 3.0], [0.2, 3.0], [0.2, 3.6], [-0.2, 3.6]],
    0.24, STONE_LIGHT);

  const lamp = panelPoint(face, 0, 0, 0.3);
  addOrientedBox(sinks.plain, lamp[0], lamp[2], face.tangent, face.normal,
    0.22, 0.2, 3.8, 4.1, LAMP);
  const arm = panelPoint(face, 0, 0, 0.15);
  addOrientedBox(sinks.dark, arm[0], arm[2], face.tangent, face.normal,
    0.06, 0.3, 3.9, 4.0, DARK);
}

function addPassage(sinks, pieces, start, end, width) {
  if (end - start <= EPS || pieces.length === 0) return;
  const points = clippedPoints(pieces, start, end);
  const offset = width / 2 + 0.02;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    if (!Number.isFinite(length) || length <= EPS) continue;
    const left = [-dz / length, dx / length];
    const aL = [a[0] + left[0] * offset, a[1] + left[1] * offset];
    const aR = [a[0] - left[0] * offset, a[1] - left[1] * offset];
    const bL = [b[0] + left[0] * offset, b[1] + left[1] * offset];
    const bR = [b[0] - left[0] * offset, b[1] - left[1] * offset];
    for (const side of [-1, 1]) {
      const p0 = side > 0 ? aL : aR, p1 = side > 0 ? bL : bR;
      const hint = [-side * left[0], 0, -side * left[1]];
      addQuad(sinks.stone,
        [p0[0], 0, p0[1]], [p0[0], 3.4, p0[1]],
        [p1[0], 3.4, p1[1]], [p1[0], 0, p1[1]],
        [0, 0], [0, 0.85], [length / 4, 0.85], [length / 4, 0], hint, PASSAGE);
    }
    addQuad(sinks.plain,
      [aL[0], 3.4, aL[1]], [aR[0], 3.4, aR[1]],
      [bR[0], 3.4, bR[1]], [bL[0], 3.4, bL[1]],
      [0, 0], [width / 4, 0], [width / 4, length / 4], [0, length / 4],
      [0, -1, 0], CEILING);
  }
}

function addPassages(sinks, city, arches) {
  const roads = Array.isArray(city.roads) ? city.roads : [];
  const groups = new Map();
  for (const arch of arches) {
    if (!groups.has(arch.building)) groups.set(arch.building, new Map());
    const lanes = groups.get(arch.building);
    if (!lanes.has(arch.lane)) lanes.set(arch.lane, []);
    lanes.get(arch.lane).push(arch);
  }
  for (const lanes of groups.values()) {
    for (const [lane, list] of lanes) {
      if (!roads[lane]) continue;
      const { pieces } = lanePieces(roads[lane]);
      list.sort((a, b) => a.at - b.at);
      for (let i = 1; i < list.length; i++) {
        addPassage(sinks, pieces, list[i - 1].at, list[i].at, list[i - 1].width);
      }
    }
  }
}

export function buildArchways(city) {
  const source = city && typeof city === 'object' ? city : {};
  const sinks = newSinks();
  const arches = findArchways(source);
  for (const arch of arches) addFront(sinks, arch);
  addPassages(sinks, source, arches);
  return finishClassic(sinks, 'archways');
}
