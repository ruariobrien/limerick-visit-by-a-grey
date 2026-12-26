import * as THREE from 'three';
import {
  addHall, addTurret, addBattlements, finishChurch, faceOf, addWindow, addButtress
} from './church-kit.js';
import {
  addBox, newSink, addOrientedBox, addPanel, lancetShape, shiftedShape, panelPoint
} from './stone-kit.js';

const STONE = new THREE.Color().setRGB(1.2, 1.27, 1.35);
const TRIM = new THREE.Color().setRGB(1.45, 1.52, 1.6);
const SLATE = new THREE.Color().setRGB(1.25, 1.32, 1.4);
const DARK = new THREE.Color(0x17120e);

export function buildStMarys() {
  const sinks = {
    stone: newSink(), slate: newSink(), dark: newSink(), glass: newSink()
  };
  const halls = [
    { x0: 9, x1: 38, z0: -3.9, z1: 6.2, eave: 12, ridge: 16.5, along: 'x', copings: false },
    { x0: 37, x1: 47.7, z0: -4.7, z1: 7, eave: 10.5, ridge: 15.5, along: 'x', copings: true },
    { x0: 0.5, x1: 26, z0: -10.4, z1: -3.9, eave: 8, ridge: 10.5, along: 'x', copings: false },
    { x0: 0.5, x1: 31, z0: 6.2, z1: 11, eave: 8, ridge: 10, along: 'x', copings: false },
    { x0: 0, x1: 26, z0: -16.9, z1: -10.4, eave: 6, ridge: 8.6, along: 'x', copings: true },
    { x0: 0, x1: 30.7, z0: 11, z1: 16, eave: 6, ridge: 8.2, along: 'x', copings: true },
    { x0: 25.8, x1: 37.1, z0: -13.5, z1: -3.8, eave: 9, ridge: 14, along: 'z', copings: true },
    { x0: 30.5, x1: 41.5, z0: 6.1, z1: 16.05, eave: 9, ridge: 14, along: 'z', copings: true }
  ];
  for (const hall of halls) {
    addHall(sinks, { ...hall, y0: 0, stone: STONE, slate: SLATE });
  }

  addBox(sinks.stone, 4.4, 1.15, 9.8, 9.5, 0, 32.5, STONE);
  addBox(sinks.stone, 4.4, 1.15, 10.1, 9.8, 24, 24.35, TRIM);
  addBox(sinks.stone, 0.125, -10.25, 0.55, 13.3, 0, 9.2, STONE);
  addBox(sinks.stone, 0.125, 10.95, 0.55, 10.1, 0, 9.2, STONE);

  for (const [x, z] of [[0.1, -3], [8.7, -3], [0.1, 5.3], [8.7, 5.3]]) {
    addTurret(sinks, x, z, { width: 1.9, y0: 0, y1: 35.6, colour: STONE, trim: TRIM });
  }

  const battlements = [
    [[1.1, -3.4], [7.7, -3.4], 32.5],
    [[7.7, 5.7], [1.1, 5.7], 32.5],
    [[-0.3, 4.3], [-0.3, -2], 32.5],
    [[9.1, -2], [9.1, 4.3], 32.5],
    [[0.4, -16.7], [25.8, -16.7], 5.9],
    [[30.3, 15.8], [0.4, 15.8], 5.9],
    [[0.125, -3.7], [0.125, -16.9], 9.2],
    [[0.125, 16], [0.125, 6], 9.2]
  ];
  for (const [a, b, y] of battlements) addBattlements(sinks, a, b, y, STONE);

  const faces = {
    towerWest: faceOf([-0.5, 5.9], [-0.5, -3.6], 0),
    towerNorth: faceOf([-0.5, -3.6], [9.3, -3.6], 0),
    towerSouth: faceOf([9.3, 5.9], [-0.5, 5.9], 0),
    towerEast: faceOf([9.3, -3.6], [9.3, 5.9], 0),
    northChapels: faceOf([0, -16.9], [25.8, -16.9], 0),
    southChapels: faceOf([30.5, 16], [0, 16], 0),
    northTransept: faceOf([25.8, -13.5], [37.1, -13.5], 0),
    southTransept: faceOf([41.5, 16.05], [30.5, 16.05], 0),
    naveNorth: faceOf([9.3, -3.9], [25.8, -3.9], 0),
    naveSouth: faceOf([30.5, 6.2], [9.3, 6.2], 0),
    eastEnd: faceOf([47.7, -4.7], [47.7, 7], 0),
    screenNorth: faceOf([-0.15, -4.4], [-0.15, -16.9], 0),
    screenSouth: faceOf([-0.15, 16], [-0.15, 6.7], 0)
  };

  const addLight = (face, u, bottom, width, height, lights) => {
    addWindow(sinks, faces[face], { u, bottom, width, height, lights, trim: TRIM });
  };
  for (const u of [-1.75, 1.75]) addLight('towerWest', u, 7.6, 0.95, 9, 1);
  addLight('towerWest', 0, 7.6, 0.95, 10.5, 1);
  for (const face of ['towerWest', 'towerNorth', 'towerSouth', 'towerEast']) {
    addLight(face, 0, 27, 1.5, 3, 2);
  }
  for (const u of [-10.4, -5.2, 0, 5.2, 10.4]) {
    addLight('northChapels', u, 1.8, 1.7, 3.2, 2);
  }
  for (const u of [-12, -7, -2, 12]) {
    addLight('southChapels', u, 1.8, 1.7, 3.2, 2);
  }
  for (const face of ['northTransept', 'southTransept']) {
    addLight(face, 0, 2.5, 3, 6, 3);
  }
  for (const u of [-6, -2, 2, 6]) addLight('naveNorth', u, 10.6, 0.8, 1.1, 1);
  for (const u of [-8, -4, 0, 4, 8]) addLight('naveSouth', u, 10.3, 0.8, 1.3, 1);
  addLight('eastEnd', 0, 3.2, 4.2, 7.5, 3);
  for (const u of [-3, 3]) addLight('screenNorth', u, 2.2, 1.8, 3.8, 2);
  addLight('screenSouth', 0, 2.2, 1.8, 3.8, 2);

  const buttress = (face, u) => addButtress(sinks, faces[face], {
    u, width: 0.8, depth: 0.6, height: 5, colour: STONE
  });
  for (const u of [-12.4, -7.8, -2.6, 2.6, 7.8, 12.4]) {
    buttress('northChapels', u);
  }
  for (const u of [-14.6, -9.5, -4.5, 14.6]) buttress('southChapels', u);

  function roundShape(width, height) {
    const radius = width / 2;
    const spring = height - radius;
    const points = [[-radius, 0], [radius, 0]];
    for (let i = 0; i <= 12; i++) {
      const angle = Math.PI * i / 12;
      points.push([radius * Math.cos(angle), spring + radius * Math.sin(angle)]);
    }
    return points;
  }

  const doorArches = [
    [sinks.stone, 4.4, 5.8, 0.10, new THREE.Color().setRGB(1.75, 1.3, 0.95)],
    [sinks.stone, 3.5, 5.1, 0.16, new THREE.Color().setRGB(2.1, 1.65, 1.25)],
    [sinks.stone, 2.7, 4.4, 0.22, new THREE.Color().setRGB(1.6, 1.15, 0.8)],
    [sinks.dark, 1.9, 3.7, 0.28, DARK]
  ];
  for (const [sink, width, height, offset, colour] of doorArches) {
    addPanel(sink, faces.towerWest, roundShape(width, height), offset, colour);
  }

  const porchU = 6.7;
  const gable = shiftedShape([
    [-2.5, 0], [2.5, 0], [2.5, 3.8], [0, 6], [-2.5, 3.8]
  ], porchU);
  addPanel(sinks.stone, faces.southChapels, gable, 0.3, TRIM);
  addPanel(sinks.dark, faces.southChapels,
    shiftedShape(lancetShape(1.8, 0, 1.9, 3), porchU), 0.38, DARK);
  for (const side of [-1, 1]) {
    const point = panelPoint(faces.southChapels, porchU + side * 2.5, 0, 0.15);
    addOrientedBox(sinks.stone, point[0], point[2],
      faces.southChapels.tangent, faces.southChapels.normal,
      0.4, 0.3, 0, 3.8, TRIM);
  }

  const group = finishChurch(sinks, 'St Mary');
  group.position.set(118.1, 0, 169.9);
  group.rotation.y = 0.6454;
  return group;
}
