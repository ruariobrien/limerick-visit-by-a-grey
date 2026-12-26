import * as THREE from 'three';
import {
  addChimney, addHippedRoof, addPilaster, addRoundOpening, addSash, addSlab,
  faceOf, finishClassic, newSinks
} from './classic-kit.js';
import { addBox } from './stone-kit.js';

const STONE = new THREE.Color().setRGB(0.42, 0.41, 0.37);
const TRIM = new THREE.Color().setRGB(0.55, 0.54, 0.49);
const GROOVE = new THREE.Color().setRGB(0.29, 0.28, 0.25);
const BARS = new THREE.Color().setRGB(0.9, 0.9, 0.87);
const ROOF = new THREE.Color().setRGB(1, 1.05, 1.1);
const DOOR = new THREE.Color(0x1d3a30);

export function buildHuntMuseum() {
  const sinks = newSinks();
  const bodies = [
    [8.075, 11.925, 16.85, 23.75, 0, 14],
    [0.075, 11.9, 1.85, 13.8, 0, 14],
    [7.6, 30.1, 14, 12.8, 0, 5.5],
    [20.15, 31.05, 11.1, 17.7, 0, 7]
  ];
  for (const [x, z, width, depth, y0, y1] of bodies) {
    addBox(sinks.plain, x, z, width, depth, y0, y1, STONE);
  }

  const roofs = [
    [-0.85, 16.5, 0.05, 23.8, 14, 17.4],
    [0.6, 14.6, 23.7, 36.5, 5.5, 7.6],
    [14.6, 25.7, 22.2, 39.9, 7, 9.6]
  ];
  for (const [x0, x1, z0, z1, eave, ridge] of roofs) {
    addHippedRoof(sinks, { x0, x1, z0, z1, eave, ridge, overhang: 0.45, colour: ROOF });
  }
  for (const [x, z] of [[4, 5], [12.5, 5], [4, 19], [12.5, 19]]) {
    addChimney(sinks, x, z, { width: 0.9, depth: 2.4, y0: 14, y1: 19, colour: STONE });
  }

  const faces = {
    river: faceOf([-0.35, 23.8], [-0.35, 0.05], 0),
    'river middle': faceOf([-0.85, 18.8], [-0.85, 5], 0),
    street: faceOf([16.5, 0.05], [16.5, 23.8], 0),
    north: faceOf([-0.35, 0.05], [16.5, 0.05], 0),
    south: faceOf([16.5, 23.8], [-0.35, 23.8], 0),
    'wing river': faceOf([0.6, 36.5], [0.6, 23.7], 0),
    'wing south': faceOf([14.6, 36.5], [0.6, 36.5], 0),
    'east wing east': faceOf([25.7, 22.2], [25.7, 39.9], 0),
    'east wing south': faceOf([25.7, 39.9], [14.6, 39.9], 0)
  };
  const sash = (face, u, bottom, width, height, rows) => {
    addSash(sinks, faces[face], { u, bottom, width, height, rows, trim: TRIM, bars: BARS });
  };
  const windows = [
    ['river', [-9.2, 9.2], 1.2, 1.3, 2.5, 4],
    ['river', [-9.2, 9.2], 5.9, 1.3, 3.1, 4],
    ['river', [-9.2, 9.2], 10.4, 1.3, 2, 2],
    ['river middle', [-4.35, 0, 4.35], 5.9, 1.4, 3.3, 4],
    ['river middle', [-4.35, 0, 4.35], 10.3, 1.4, 2, 2],
    ['street', [-9.9, -6.7, -3.5, 2.9, 6.1, 9.3], 1.2, 1.3, 2.5, 4],
    ['street', [-9.9, -6.7, -3.5, -0.3, 2.9, 6.1, 9.3], 5.9, 1.3, 3.1, 4],
    ['street', [-9.9, -6.7, -3.5, -0.3, 2.9, 6.1, 9.3], 10.4, 1.3, 2, 2],
    ['north', [-5, 0, 5], 1.2, 1.3, 2.5, 4],
    ['south', [-5, 0, 5], 1.2, 1.3, 2.5, 4],
    ['north', [-5, 0, 5], 5.9, 1.3, 3.1, 4],
    ['south', [-5, 0, 5], 5.9, 1.3, 3.1, 4],
    ['north', [-5, 0, 5], 10.4, 1.3, 2, 2],
    ['south', [-5, 0, 5], 10.4, 1.3, 2, 2],
    ['wing south', [-4.5, 0, 4.5], 1.3, 1.2, 2.3, 4],
    ['east wing east', [-6, -2, 2, 6], 1.3, 1.2, 2.2, 4],
    ['east wing east', [-6, -2, 2, 6], 4.4, 1.2, 1.7, 2],
    ['east wing south', [-3, 0, 3], 1.3, 1.2, 2.2, 4],
    ['east wing south', [-3, 0, 3], 4.4, 1.2, 1.7, 2]
  ];
  for (const [face, us, bottom, width, height, rows] of windows) {
    for (const u of us) sash(face, u, bottom, width, height, rows);
  }

  const openings = [
    ['river middle', [-4.35, 0, 4.35], 0, 2.7, 4.3, false],
    ['wing river', [-4.2, 0, 4.2], 0.4, 2.3, 3.7, true],
    ['street', [-0.3], 0, 1.7, 3.4, true]
  ];
  for (const [face, us, bottom, width, height, glass] of openings) {
    for (const u of us) {
      addRoundOpening(sinks, faces[face], { u, bottom, width, height, trim: TRIM, glass });
    }
  }
  for (const u of [-6.35, -2.2, 2.2, 6.35]) {
    addPilaster(sinks, faces['river middle'], {
      u, bottom: 5.2, height: 8.2, width: 0.8, colour: TRIM
    });
  }

  const widths = { river: 23.75, 'river middle': 13.8, street: 23.75, north: 16.85, south: 16.85 };
  const groundFaces = ['river', 'river middle', 'street', 'north'];
  for (const face of groundFaces) {
    addSlab(sinks.plain, faces[face], {
      u: 0, bottom: 4.8, width: widths[face], height: 0.4, depth: 0.12, colour: TRIM
    });
  }
  for (const face of ['river', 'river middle', 'street', 'north', 'south']) {
    addSlab(sinks.plain, faces[face], {
      u: 0, bottom: 13.4, width: widths[face], height: 0.6, depth: 0.4, colour: TRIM
    });
  }
  for (const face of groundFaces) {
    for (const bottom of [0.6, 1.2, 1.8, 2.4, 3, 3.6, 4.2]) {
      addSlab(sinks.plain, faces[face], {
        u: 0, bottom, width: widths[face], height: 0.05, depth: 0.012, colour: GROOVE
      });
    }
  }
  addSlab(sinks.dark, faces.street, {
    u: -0.3, bottom: 0, width: 1.7, height: 2.4, depth: 0.11, colour: DOOR
  });

  const group = finishClassic(sinks, 'Hunt Museum');
  group.position.set(67.8, 0, 359.1);
  group.rotation.y = -0.2128;
  return group;
}
