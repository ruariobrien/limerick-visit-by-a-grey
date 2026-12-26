import * as THREE from 'three';
import {
  addQuad, addFrustum, newSink, stoneMaterial, addMesh
} from './stone-kit.js';

const SLAB = -0.7;
const SPRING = -3.3;
const CROWN = SLAB - 0.12;
const WALL = new THREE.Color().setRGB(1.15, 1.18, 1.2);
const RING_LIGHT = new THREE.Color().setRGB(1.55, 1.58, 1.6);
const RING_DARK = new THREE.Color().setRGB(1.35, 1.38, 1.4);
const SOFFIT = new THREE.Color().setRGB(0.6, 0.62, 0.65);

const BRIDGES = [
  { name: 'Thomond Bridge', px: -179.7, pz: -37.5, rotation: 0.1201,
    x0: 0, x1: 121.8, zL0: -5.5, zL1: -5.5, zR0: 5.5, zR1: 5.5,
    arches: 7, pierWidth: 2.4 },
  { name: 'Sarsfield Bridge', px: -374.4, pz: 421, rotation: -0.8091,
    x0: 1, x1: 128, zL0: -7.2, zL1: -5.6, zR0: 5.8, zR1: 6.8,
    arches: 5, pierWidth: 3.4 },
  { name: "Baal's Bridge", px: 366.5, pz: 391.8, rotation: 1.8261,
    x0: 8.4, x1: 28.9, zL0: -5.9, zL1: -5.9, zR0: 4.2, zR1: 4.2,
    arches: 1, pierWidth: 1.6 },
  { name: 'Mathew Bridge', px: 129.5, pz: 289.3, rotation: -1.7721,
    x0: 6.8, x1: 49, zL0: -6.9, zL1: -6.4, zR0: 5.9, zR1: 6.5,
    arches: 3, pierWidth: 2.2 }
];

function faceQuad(sink, points, side, colour) {
  const uvs = points.map(point => [point[0] / 4, point[1] / 4]);
  addQuad(sink, ...points, ...uvs, [0, 0, side], colour);
}

function halfRing(x, zAt, side, radius) {
  return Array.from({ length: 7 }, (_, i) => {
    const angle = Math.PI * (side < 0 ? i / 6 : 1 - i / 6);
    const px = x + radius * Math.cos(angle);
    const sine = i === 0 || i === 6 ? 0 : Math.sin(angle);
    return [px, zAt(px, side) + side * radius * sine];
  });
}

function cutwaterFrustum(sink, x, zAt, side, r0, r1, y0, y1) {
  const bottom = halfRing(x, zAt, side, r0);
  const top = halfRing(x, zAt, side, r1);
  const cx = (bottom[0][0] + bottom[6][0]) / 2;
  const cz = (bottom[0][1] + bottom[6][1]) / 2;
  addFrustum(sink, cx, cz, bottom, top, y0, y1, WALL);
}

function addCutwaters(sink, spec, zAt, x, width) {
  const radius = width / 2;
  for (const side of [-1, 1]) {
    if (spec.name === 'Thomond Bridge') {
      cutwaterFrustum(sink, x, zAt, side, radius, 0.15, -4, SLAB - 0.35);
    } else {
      cutwaterFrustum(sink, x, zAt, side, radius, radius * 0.9, -4, SLAB - 0.5);
      cutwaterFrustum(sink, x, zAt, side, radius * 0.9, 0.1,
        SLAB - 0.5, SLAB - 0.15);
    }
  }
}

function buildBridge(spec) {
  const sink = newSink();
  const length = spec.x1 - spec.x0;
  const span = (length - spec.arches * spec.pierWidth) / spec.arches;
  const zAt = (x, side) => {
    const start = side < 0 ? spec.zL0 : spec.zR0;
    const end = side < 0 ? spec.zL1 : spec.zR1;
    return start + (end - start) * (x - spec.x0) / length;
  };
  const starts = Array.from({ length: spec.arches }, (_, i) =>
    spec.x0 + spec.pierWidth / 2 + i * (span + spec.pierWidth));
  const curves = starts.map(start => Array.from({ length: 17 }, (_, i) => {
    const angle = Math.PI * i / 16;
    const cosine = i === 8 ? 0 : Math.cos(angle);
    const sine = i === 0 || i === 16 ? 0 : Math.sin(angle);
    return [start + span * (1 - cosine) / 2,
      SPRING + (CROWN - SPRING) * sine];
  }));
  const piers = [[spec.x0, starts[0]]];
  for (let i = 0; i < spec.arches - 1; i++) {
    piers.push([curves[i][16][0], starts[i + 1]]);
  }
  piers.push([curves[spec.arches - 1][16][0], spec.x1]);

  for (const [a, b] of piers) {
    for (const side of [-1, 1]) {
      faceQuad(sink, [
        [a, -4, zAt(a, side)], [a, SLAB, zAt(a, side)],
        [b, SLAB, zAt(b, side)], [b, -4, zAt(b, side)]
      ], side, WALL);
    }
  }

  for (let i = 0; i < spec.arches; i++) {
    const curve = curves[i];
    const middle = (curve[0][0] + curve[16][0]) / 2;
    const outer = curve.map(point => {
      const dx = point[0] - middle;
      const dy = point[1] - SPRING;
      const distance = Math.hypot(dx, dy);
      return [point[0] + dx / distance * 0.45,
        Math.min(SLAB + 0.1, point[1] + dy / distance * 0.45)];
    });
    const lengths = [0];
    for (let j = 1; j < curve.length; j++) {
      lengths[j] = lengths[j - 1] + Math.hypot(
        curve[j][0] - curve[j - 1][0], curve[j][1] - curve[j - 1][1]);
    }

    for (let j = 0; j < 16; j++) {
      const a = curve[j], b = curve[j + 1];
      const oa = outer[j], ob = outer[j + 1];
      for (const side of [-1, 1]) {
        faceQuad(sink, [
          [a[0], a[1], zAt(a[0], side)], [b[0], b[1], zAt(b[0], side)],
          [b[0], SLAB, zAt(b[0], side)], [a[0], SLAB, zAt(a[0], side)]
        ], side, WALL);
        faceQuad(sink, [
          [a[0], a[1], zAt(a[0], side) + side * 0.1],
          [b[0], b[1], zAt(b[0], side) + side * 0.1],
          [ob[0], ob[1], zAt(ob[0], side) + side * 0.1],
          [oa[0], oa[1], zAt(oa[0], side) + side * 0.1]
        ], side, j % 2 === 0 ? RING_LIGHT : RING_DARK);
      }
      const za0 = zAt(a[0], -1), zb0 = zAt(b[0], -1);
      const za1 = zAt(a[0], 1), zb1 = zAt(b[0], 1);
      const v0 = lengths[j] / 4, v1 = lengths[j + 1] / 4;
      addQuad(sink,
        [a[0], a[1], za0], [a[0], a[1], za1],
        [b[0], b[1], zb1], [b[0], b[1], zb0],
        [za0 / 4, v0], [za1 / 4, v0], [zb1 / 4, v1], [zb0 / 4, v1],
        [middle - (a[0] + b[0]) / 2, -1, 0], SOFFIT);
    }
    for (const [x, direction] of [[curve[0][0], 1], [curve[16][0], -1]]) {
      const zl = zAt(x, -1), zr = zAt(x, 1);
      addQuad(sink,
        [x, -4, zl], [x, -4, zr], [x, SPRING, zr], [x, SPRING, zl],
        [zl / 4, -1], [zr / 4, -1], [zr / 4, SPRING / 4], [zl / 4, SPRING / 4],
        [direction, 0, 0], SOFFIT);
    }
  }

  for (let i = 0; i < spec.arches - 1; i++) {
    const x = (curves[i][16][0] + starts[i + 1]) / 2;
    addCutwaters(sink, spec, zAt, x, spec.pierWidth);
  }
  addQuad(sink,
    [spec.x0, SLAB, spec.zL0], [spec.x1, SLAB, spec.zL1],
    [spec.x1, SLAB, spec.zR1], [spec.x0, SLAB, spec.zR0],
    [spec.x0 / 4, spec.zL0 / 4], [spec.x1 / 4, spec.zL1 / 4],
    [spec.x1 / 4, spec.zR1 / 4], [spec.x0 / 4, spec.zR0 / 4],
    [0, 1, 0], WALL);
  return sink;
}

export function buildBridgeArches() {
  const group = new THREE.Group();
  group.name = 'bridge-arches';
  for (const spec of BRIDGES) {
    addMesh(group, buildBridge(spec), stoneMaterial(), spec.name);
    const mesh = group.children[group.children.length - 1];
    mesh.position.set(spec.px, 0, spec.pz);
    mesh.rotation.y = spec.rotation;
  }
  return group;
}
