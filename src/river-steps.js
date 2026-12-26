import * as THREE from 'three';
import { finishClassic, newSinks } from './classic-kit.js';
import { RIVER_STEPS, toWorld } from './river-steps-logic.js';
import { addPrism, addQuad, normalisedVector, ringOf } from './stone-kit.js';

const WALL = new THREE.Color().setRGB(1.25, 1.3, 1.36);
const TREAD = new THREE.Color().setRGB(0.36, 0.36, 0.33);
const WET = new THREE.Color().setRGB(0.17, 0.19, 0.16);
const IRON = new THREE.Color().setRGB(0.03, 0.035, 0.04);
const BOARD = new THREE.Color().setRGB(0.55, 0.42, 0.04);
const LIFE_RING = new THREE.Color().setRGB(0.7, 0.09, 0.03);
const UP = [0, 1, 0];
const UVS = [[0, 0], [1, 0], [1, 1], [0, 1]];
const SIGNS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const TAU = Math.PI * 2;

function box(place, sink, s0, s1, t0, t1, y0, y1, colour) {
  const ring = [
    toWorld(place, s0, t0), toWorld(place, s1, t0),
    toWorld(place, s1, t1), toWorld(place, s0, t1)
  ];
  addPrism(sink, ring, y0, y1, colour);
}

function worldPoint(place, p) {
  const [x, z] = toWorld(place, p[0], p[1]);
  return [x, p[2], z];
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function bar(place, sink, a, b, thickness, colour) {
  const A = worldPoint(place, a), B = worldPoint(place, b);
  const direction = normalisedVector(B.map((value, i) => value - A[i]));
  const out = normalisedVector([place.out[0], 0, place.out[1]]);
  const ref = Math.abs(direction[1]) >
    Math.abs(direction[0] * out[0] + direction[2] * out[2]) ? out : UP;
  const u = normalisedVector(cross(direction, ref));
  const v = normalisedVector(cross(direction, u));
  const h = thickness / 2;
  const corner = (P, su, sv) => P.map((value, i) =>
    value + (su * u[i] + sv * v[i]) * h);
  const ends = [A, B].map(P => SIGNS.map(([su, sv]) => corner(P, su, sv)));
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const points = [ends[0][i], ends[0][j], ends[1][j], ends[1][i]];
    const hint = [0, 1, 2].map(k =>
      (SIGNS[i][0] + SIGNS[j][0]) * u[k] * h +
      (SIGNS[i][1] + SIGNS[j][1]) * v[k] * h);
    addQuad(sink, ...points, ...UVS, hint, colour);
  }
  addQuad(sink, ...ends[0], ...UVS, direction.map(value => -value), colour);
  addQuad(sink, ...ends[1], ...UVS, direction, colour);
}

function surface(s) {
  if (s <= 2) return 0;
  if (s >= 6.8) return -2.72;
  return (2 - s) / 4.8 * 2.72;
}

function crossRail(place, sinks, s, base) {
  for (const t of [0, 2.42]) {
    box(place, sinks.metal, s - 0.03, s + 0.03, t - 0.03, t + 0.03,
      base, base + 1.05, IRON);
  }
  for (const h of [0.5, 1]) {
    bar(place, sinks.metal, [s, 0, base + h], [s, 2.42, base + h], 0.05, IRON);
  }
}

function buildPlace(place) {
  const sinks = newSinks();
  box(place, sinks.stone, 0, 2, 0, 2.4, -6, -0.15, WALL);
  box(place, sinks.plain, -0.05, 2, 0, 2.46, -0.15, 0, TREAD);

  for (let i = 0; i < 16; i++) {
    const s0 = 2 + 0.3 * i, top = -0.17 * (i + 1);
    box(place, sinks.plain, s0, s0 + 0.3, 0, 2.44,
      top - 0.1, top, top < -2.2 ? WET : TREAD);
    box(place, sinks.stone, s0, s0 + 0.3, 0, 2.4, -6, top - 0.1, WALL);
  }

  box(place, sinks.stone, 6.8, 16.8, 0, 2.4, -6, -2.87, WALL);
  for (let i = 0; i < 5; i++) {
    box(place, sinks.plain, 6.8 + 2 * i, 8.8 + 2 * i, 0, 2.46,
      -2.87, -2.72, i % 2 === 0 ? WET : TREAD);
  }

  const posts = [0, 2, 3.6, 5.2, 6.8,
    ...Array.from({ length: 5 }, (_, i) => 8.8 + 2 * i)];
  for (const s of posts) {
    const y = surface(s);
    box(place, sinks.metal, s - 0.03, s + 0.03, 2.39, 2.45,
      y, y + 1.05, IRON);
  }
  for (let i = 0; i < posts.length - 1; i++) {
    const a = posts[i], b = posts[i + 1];
    for (const h of [0.5, 1]) {
      bar(place, sinks.metal, [a, 2.42, surface(a) + h],
        [b, 2.42, surface(b) + h], 0.05, IRON);
    }
  }
  crossRail(place, sinks, -0.05, 0);
  crossRail(place, sinks, 16.82, -2.72);

  const streetPosts = Array.from({ length: 7 }, (_, i) => 2 + 2.5 * i);
  for (const s of streetPosts) {
    box(place, sinks.metal, s - 0.03, s + 0.03, -0.1, -0.04, 0, 1.05, IRON);
  }
  for (const h of [0.5, 1]) {
    bar(place, sinks.metal, [2, -0.07, h], [17, -0.07, h], 0.05, IRON);
  }

  for (const s of [9, 14]) {
    const ring = Array.from({ length: 8 }, (_, i) => {
      const angle = TAU * i / 8;
      return [s + 0.16 * Math.cos(angle), 0.06, -1.7 + 0.16 * Math.sin(angle)];
    });
    for (let i = 0; i < 8; i++) {
      bar(place, sinks.metal, ring[i], ring[(i + 1) % 8], 0.04, IRON);
    }
  }

  for (const s of [8.5, 15]) {
    const [x, z] = toWorld(place, s, 2.1);
    addPrism(sinks.metal, ringOf(x, z, 0.13, 10), -2.72, -2.27, IRON);
    addPrism(sinks.metal, ringOf(x, z, 0.17, 10), -2.27, -2.18, IRON);
  }

  box(place, sinks.metal, 0.96, 1.04, -0.94, -0.86, 0, 1.5, IRON);
  box(place, sinks.plain, 0.65, 1.35, -0.93, -0.87, 0.75, 1.5, BOARD);
  const lifeRing = Array.from({ length: 12 }, (_, i) => {
    const angle = TAU * i / 12;
    return [1 + 0.24 * Math.cos(angle), -0.975, 1.12 + 0.24 * Math.sin(angle)];
  });
  for (let i = 0; i < 12; i++) {
    bar(place, sinks.plain, lifeRing[i], lifeRing[(i + 1) % 12], 0.09, LIFE_RING);
  }
  return finishClassic(sinks, `river-steps ${place.name}`);
}

export function buildRiverSteps() {
  const group = new THREE.Group();
  group.name = 'river-steps';
  for (const place of RIVER_STEPS) group.add(buildPlace(place));
  return group;
}
