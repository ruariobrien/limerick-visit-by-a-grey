import * as THREE from 'three';
import {
  addHall, addButtress, addWindow, faceOf, finishChurch
} from './church-kit.js';
import {
  addBox, addFrustum, addPanel, addPrism, lancetShape, newSink, octagonRing,
  shiftedShape
} from './stone-kit.js';

const STONE = new THREE.Color().setRGB(1.6, 1.7, 1.85);
const TRIM = new THREE.Color().setRGB(2.0, 2.1, 2.25);
const SLATE = new THREE.Color().setRGB(2.1, 3.1, 2.45);
const DARK = new THREE.Color(0x3a1512);

export function buildStJohns() {
  const sinks = {
    stone: newSink(), slate: newSink(), dark: newSink(), glass: newSink()
  };
  const halls = [
    { x0: -1.5, x1: 53, z0: -6, z1: 5.5, eave: 17, ridge: 24, along: 'x', copings: true },
    { x0: 0.4, x1: 33.5, z0: -11.7, z1: -5.9, eave: 9, ridge: 13, along: 'x', copings: false },
    { x0: -1.3, x1: 28, z0: 5.4, z1: 10.3, eave: 9, ridge: 12.6, along: 'x', copings: false },
    { x0: 8, x1: 14.8, z0: -19, z1: -11.6, eave: 6, ridge: 9.5, along: 'z', copings: true },
    { x0: 32.9, x1: 40, z0: -19.8, z1: -5.9, eave: 15, ridge: 21, along: 'z', copings: true },
    { x0: 27.2, x1: 38.3, z0: 5.4, z1: 19.7, eave: 15, ridge: 21, along: 'z', copings: true },
    { x0: 39.9, x1: 53.5, z0: -19.6, z1: -12.8, eave: 9.5, ridge: 14, along: 'x', copings: true },
    { x0: 39.9, x1: 53.4, z0: -12.9, z1: -5.9, eave: 9.5, ridge: 14, along: 'x', copings: true },
    { x0: 38.2, x1: 53.2, z0: 5.4, z1: 11.5, eave: 9.5, ridge: 14, along: 'x', copings: true },
    { x0: 38.2, x1: 53.1, z0: 11.4, z1: 17.2, eave: 9.5, ridge: 14, along: 'x', copings: true }
  ];
  for (const hall of halls) {
    addHall(sinks, { ...hall, y0: 0, stone: STONE, slate: SLATE });
  }

  for (const [x, z] of [[-1.4, -6.2], [-1.4, 5.7]]) {
    addPrism(sinks.stone, octagonRing(x, z, 1.25), 0, 23, STONE);
    addPrism(sinks.stone, octagonRing(x, z, 1.45), 23, 23.5, TRIM);
    addFrustum(sinks.stone, x, z, octagonRing(x, z, 1.2), octagonRing(x, z, 0.08),
      23.5, 31, TRIM);
  }

  addBox(sinks.stone, -1.4, -0.25, 0.3, 0.3, 24.3, 26.6, TRIM);
  addBox(sinks.stone, -1.4, -0.25, 0.3, 1.4, 25.6, 25.9, TRIM);

  const faces = {
    front: faceOf([-1.5, 5.5], [-1.5, -6], 0),
    'front north': faceOf([0.4, -5.9], [0.4, -11.7], 0),
    'front south': faceOf([-1.3, 10.3], [-1.3, 5.4], 0),
    'north aisle': faceOf([0.4, -11.7], [32.9, -11.7], 0),
    'south aisle': faceOf([27.2, 10.3], [-1.3, 10.3], 0),
    porch: faceOf([8, -19], [14.8, -19], 0),
    'clerestory north': faceOf([0, -6], [32.9, -6], 0),
    'clerestory south': faceOf([27.2, 5.5], [-1.5, 5.5], 0),
    'north transept': faceOf([32.9, -19.8], [40, -19.8], 0),
    'south transept': faceOf([38.3, 19.7], [27.2, 19.7], 0),
    east: faceOf([53, -6], [53, 5.5], 0),
    'east 1': faceOf([53.5, -19.6], [53.5, -12.8], 0),
    'east 2': faceOf([53.4, -12.9], [53.4, -5.9], 0),
    'east 3': faceOf([53.2, 5.4], [53.2, 11.5], 0),
    'east 4': faceOf([53.1, 11.4], [53.1, 17.2], 0),
    'north chapel': faceOf([40, -19.6], [53.5, -19.6], 0),
    'south chapel': faceOf([53.1, 17.2], [38.3, 17.2], 0)
  };

  const addLight = (face, u, bottom, width, height, lights) => {
    addWindow(sinks, faces[face], { u, bottom, width, height, lights, trim: TRIM });
  };
  for (const u of [-2.7, 2.7]) addLight('front', u, 9, 1.6, 8, 2);
  addLight('front', 0, 9, 1.9, 10, 2);
  for (const face of ['front north', 'front south']) {
    addLight(face, 0, 4.8, 1.6, 3.6, 2);
  }
  for (const u of [-12.4, 1.8]) addLight('north aisle', u, 2.6, 2.2, 4.8, 2);
  for (const u of [-10.4, -5.2, 0, 5.2, 10.4]) {
    addLight('south aisle', u, 2.6, 2.2, 4.8, 2);
  }
  for (const u of [-13, -8, -3, 2]) addLight('clerestory north', u, 13.4, 1.7, 2.6, 2);
  for (const u of [-10.4, -5.2, 0, 5.2, 10.4]) {
    addLight('clerestory south', u, 13.2, 1.7, 2.8, 2);
  }
  addLight('north transept', 0, 4.5, 4, 11, 5);
  addLight('south transept', 0, 5, 5, 11.5, 5);
  addLight('east', 0, 11.5, 5, 9.5, 5);
  for (const face of ['east 1', 'east 2', 'east 3', 'east 4']) {
    addLight(face, 0, 3, 2.6, 6, 3);
  }
  for (const face of ['north chapel', 'south chapel']) {
    for (const u of [-4, 0, 4]) addLight(face, u, 2.6, 1.8, 4.6, 2);
  }

  const buttress = (face, u, height) => addButtress(sinks, faces[face], {
    u, width: 0.9, depth: 0.7, height, colour: STONE
  });
  for (const u of [-13, -7.8, -2.6, 2.6, 7.8, 13]) buttress('south aisle', u, 8);
  for (const u of [-15.1, -9.7, -0.6, 4.3]) buttress('north aisle', u, 8);
  for (const face of ['north chapel', 'south chapel']) {
    for (const u of [-6.2, -2, 2, 6.2]) buttress(face, u, 8);
  }
  for (const u of [-4.9, 4.9]) buttress('south transept', u, 13.5);
  for (const u of [-3, 3]) buttress('north transept', u, 13.5);

  const doorPanel = (sink, face, shape, offset, colour) => {
    addPanel(sink, faces[face], shiftedShape(shape, 0), offset, colour);
  };
  doorPanel(sinks.stone, 'front', lancetShape(4.2, 0, 3.6, 6.8), 0.12, TRIM);
  doorPanel(sinks.stone, 'front', lancetShape(3.2, 0, 3.4, 5.9), 0.2, STONE);
  doorPanel(sinks.dark, 'front', lancetShape(2.3, 0, 3.1, 5), 0.28, DARK);
  for (const face of ['front north', 'front south']) {
    doorPanel(sinks.stone, face, lancetShape(2.4, 0, 2.2, 3.9), 0.12, TRIM);
    doorPanel(sinks.dark, face, lancetShape(1.5, 0, 2, 3.2), 0.2, DARK);
  }
  doorPanel(sinks.stone, 'porch', lancetShape(3, 0, 2.4, 4.4), 0.12, TRIM);
  doorPanel(sinks.dark, 'porch', lancetShape(1.9, 0, 2.2, 3.6), 0.2, DARK);

  const group = finishChurch(sinks, 'St John');
  group.position.set(534, 0, 792);
  group.rotation.y = -0.5009;
  return group;
}
