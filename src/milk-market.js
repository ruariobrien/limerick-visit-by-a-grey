import * as THREE from 'three';
import { addHippedRoof, addSash, addSlab, finishClassic, newSinks } from './classic-kit.js';
import { place, worldSolid } from './monuments.js';
import {
  addBox, addFrustum, addPrism, ringOf, signedArea, squareRing, verticalFace
} from './stone-kit.js';

const MAST = { x: 233, z: 678, angle: 0 };
const GATE = { x: 213.5, z: 658.3, angle: 0.986 };
const PIER_X = [-5.9, -2.05, 2.05, 5.9];
const UP = [0, 1, 0];
const DOWN = [0, -1, 0];
const STEEL = new THREE.Color().setRGB(0.55, 0.56, 0.56);
const RUBBLE = new THREE.Color().setRGB(1.2, 1.27, 1.35);
const BRICK = new THREE.Color().setRGB(0.24, 0.075, 0.045);
const TRIM = new THREE.Color().setRGB(0.53, 0.53, 0.49);
const ROOF = new THREE.Color().setRGB(1, 1.05, 1.1);
const BARS = new THREE.Color().setRGB(0.9, 0.9, 0.87);

export const MARKET_SOLIDS = [
  worldSolid(MAST, ringOf(0, 0, 0.35, 12)),
  ...PIER_X.map(x => worldSolid(GATE, squareRing(x, 2.6, 1.2, 6.4)))
];

function readOutline(city) {
  const buildings = city && Array.isArray(city.buildings) ? city.buildings : [];
  const source = buildings.find(building => building && building.id === -1612941);
  if (!source || !Array.isArray(source.p) || source.p.length < 3) return null;

  const points = [];
  for (const point of source.p) {
    if (!Array.isArray(point) || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) {
      throw new Error('Milk Market outline contains an invalid point.');
    }
    const previous = points[points.length - 1];
    if (!previous || Math.hypot(point[0] - previous[0], point[1] - previous[1]) > 1e-8) {
      points.push([point[0], point[1]]);
    }
  }
  if (points.length > 1) {
    const first = points[0];
    const last = points[points.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= 1e-8) points.pop();
  }
  if (points.length < 3) return null;

  const outline = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length <= 1e-8) continue;
    const pieces = Math.max(1, Math.ceil(length / 2));
    for (let j = 0; j < pieces; j++) {
      const t = j / pieces;
      outline.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return outline.length >= 3 ? outline : null;
}

function seamFraction(index, count) {
  const start = Math.floor(index / 5) * 5;
  const next = start + 5 < count ? start + 5 : 0;
  const span = next > start ? next - start : count - start;
  return span > 0 ? (index - start) / span : 0;
}

function pushTriangle(indices, positions, a, b, c, hint) {
  const point = index => positions.slice(index * 3, index * 3 + 3);
  const pa = point(a);
  const pb = point(b);
  const pc = point(c);
  const ux = pb[0] - pa[0];
  const uy = pb[1] - pa[1];
  const uz = pb[2] - pa[2];
  const vx = pc[0] - pa[0];
  const vy = pc[1] - pa[1];
  const vz = pc[2] - pa[2];
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  if (Math.hypot(nx, ny, nz) < 1e-12) return;
  if (nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) [b, c] = [c, b];
  indices.push(a, b, c);
}

function pushQuad(indices, positions, a, b, c, d, hint) {
  pushTriangle(indices, positions, a, b, c, hint);
  pushTriangle(indices, positions, a, c, d, hint);
}

function canopyGeometry(outline) {
  const positions = [];
  const indices = [];
  const upper = [];
  const lower = [];
  const count = outline.length;
  const sag = outline.map((_, i) => Math.sin(Math.PI * seamFraction(i, count)));
  const vertex = (x, y, z) => {
    if (![x, y, z].every(Number.isFinite)) {
      throw new Error('Milk Market canopy contains a non-finite position.');
    }
    positions.push(x, y, z);
    return positions.length / 3 - 1;
  };

  for (let k = 0; k <= 14; k++) {
    const t = k / 14;
    const upperRow = [];
    const lowerRow = [];
    if (k === 14) {
      upperRow.push(vertex(MAST.x, 24, MAST.z));
      lowerRow.push(vertex(MAST.x, 23.95, MAST.z));
    } else {
      for (let i = 0; i < count; i++) {
        const point = outline[i];
        const x = point[0] + (MAST.x - point[0]) * t;
        const z = point[1] + (MAST.z - point[1]) * t;
        const y = 5.6 + 18.4 * Math.pow(t, 2.6) -
          0.5 * sag[i] * Math.sin(Math.PI * t);
        upperRow.push(vertex(x, y, z));
        lowerRow.push(vertex(x, y - 0.05, z));
      }
    }
    upper.push(upperRow);
    lower.push(lowerRow);
  }

  for (let k = 0; k < 14; k++) {
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      if (k === 13) {
        pushTriangle(indices, positions, upper[k][i], upper[k][j], upper[14][0], UP);
        pushTriangle(indices, positions, lower[k][i], lower[k][j], lower[14][0], DOWN);
      } else {
        pushQuad(indices, positions, upper[k][i], upper[k][j],
          upper[k + 1][j], upper[k + 1][i], UP);
        pushQuad(indices, positions, lower[k][i], lower[k][j],
          lower[k + 1][j], lower[k + 1][i], DOWN);
      }
    }
  }

  const bottom = outline.map((point, i) => vertex(
    point[0], positions[upper[0][i] * 3 + 1] - 0.25, point[1]
  ));
  const direction = signedArea(outline) < 0 ? -1 : 1;
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count;
    const dx = outline[j][0] - outline[i][0];
    const dz = outline[j][1] - outline[i][1];
    const outward = [dz * direction, 0, -dx * direction];
    pushQuad(indices, positions, upper[0][i], upper[0][j],
      lower[0][j], lower[0][i], outward);
    pushQuad(indices, positions, lower[0][i], lower[0][j],
      bottom[j], bottom[i], outward);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function buildCanopy(outline) {
  const sinks = newSinks();
  addPrism(sinks.metal, ringOf(MAST.x, MAST.z, 0.5, 12), 23.6, 24.1, STEEL);
  addFrustum(sinks.metal, MAST.x, MAST.z,
    ringOf(MAST.x, MAST.z, 0.12, 12), ringOf(MAST.x, MAST.z, 0.03, 12),
    24.1, 26, STEEL);
  addPrism(sinks.metal, ringOf(MAST.x, MAST.z, 0.22, 12), 0, 23.6, STEEL);

  for (let j = 0; j < 6; j++) {
    const point = outline[Math.floor(j * outline.length / 6)];
    const dx = MAST.x - point[0];
    const dz = MAST.z - point[1];
    const length = Math.hypot(dx, dz);
    const amount = length > 1e-8 ? Math.min(0.6, length) / length : 0;
    const x = point[0] + dx * amount;
    const z = point[1] + dz * amount;
    addPrism(sinks.metal, ringOf(x, z, 0.1, 8), 0, 5.5, STEEL);
  }

  const group = finishClassic(sinks, 'Milk Market canopy');
  const material = new THREE.MeshStandardMaterial({
    color: 0xe9e6dc, roughness: 0.75, metalness: 0, side: THREE.FrontSide
  });
  const mesh = new THREE.Mesh(canopyGeometry(outline), material);
  mesh.name = 'Milk Market canopy fabric';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}

function buildGateway(sinks) {
  for (const x of PIER_X) {
    addBox(sinks.stone, x, 2.6, 1.2, 6.4, 0, 3.9, RUBBLE);
  }
  const front = verticalFace(0, 2.6, 3.2, 0);
  const back = verticalFace(0, 2.6, 3.2, 2);
  for (let i = 0; i < PIER_X.length - 1; i++) {
    const left = PIER_X[i] + 0.6;
    const right = PIER_X[i + 1] - 0.6;
    addSlab(sinks.plain, front, {
      u: (left + right) / 2, bottom: 3.5, width: right - left,
      height: 0.4, depth: 0.1, colour: TRIM
    });
  }

  addBox(sinks.plain, 0, 2.6, 13, 6.4, 3.9, 8, BRICK);
  for (const face of [front, back]) {
    addSlab(sinks.plain, face, {
      u: 0, bottom: 3.9, width: 13, height: 0.3, depth: 0.1, colour: TRIM
    });
    addSlab(sinks.plain, face, {
      u: 0, bottom: 7.6, width: 13, height: 0.4, depth: 0.25, colour: TRIM
    });
    for (const u of [-4, 0, 4]) {
      addSash(sinks, face, {
        u, bottom: 4.9, width: 1.3, height: 2.1, rows: 4, trim: TRIM, bars: BARS
      });
    }
  }
  addHippedRoof(sinks, {
    x0: -6.5, x1: 6.5, z0: -0.6, z1: 5.8,
    eave: 8, ridge: 10.2, overhang: 0.35, colour: ROOF
  });
}

export function buildMilkMarket(city) {
  const group = new THREE.Group();
  group.name = 'Milk Market';
  const outline = readOutline(city);
  if (outline) group.add(buildCanopy(outline));

  const sinks = newSinks();
  buildGateway(sinks);
  group.add(place(finishClassic(sinks, 'Milk Market gateway'), GATE));
  return group;
}
