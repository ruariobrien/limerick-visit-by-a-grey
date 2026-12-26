import * as THREE from 'three';
import {
  FRAME_OFFSET,
  addBox,
  addFrustum,
  addGableHood,
  addMesh,
  addOrientedBox,
  addPanel,
  lancetShape,
  makeFace,
  newSink,
  normalisedVector,
  octagonRing,
  shiftedShape,
  stoneMaterial,
  verticalFace
} from './stone-kit.js';

const JOHN_STONE = new THREE.Color().setRGB(2.0, 2.1, 2.25);
const JOHN_TRIM = new THREE.Color().setRGB(2.3, 2.4, 2.5);
const MARY_STONE = new THREE.Color().setRGB(1.2, 1.27, 1.35);
const MARY_TRIM = new THREE.Color().setRGB(1.4, 1.47, 1.55);
const OPENING = new THREE.Color(0x17232a);
const CROSS = new THREE.Color(0xd8dcd6);
const OPENING_OFFSET = 0.14;

function addJohnLancets(sinkStone, sinkOpenings) {
  for (let side = 0; side < 4; side++) {
    const face = verticalFace(568, 790, 5.25, side);
    for (const u of [-1.35, 1.35]) {
      const frame = shiftedShape(lancetShape(1.65, 27.0, 33.4, 36.0), u);
      const opening = shiftedShape(lancetShape(1.12, 27.45, 33.25, 35.25), u);
      addPanel(sinkStone, face, frame, FRAME_OFFSET, JOHN_TRIM);
      addPanel(sinkOpenings, face, opening, OPENING_OFFSET, OPENING);
    }
  }
}

function addSpireLights(sinkStone, sinkOpenings) {
  const baseY = 38;
  const topY = 79.2;
  const baseRadius = 5.65;
  const topRadius = 0.18;
  const radiusAt = y => baseRadius + (topRadius - baseRadius) * (y - baseY) / (topY - baseY);

  // Only the cardinal edges receive lights; the diagonal edges stay plain.
  for (let side = 0; side < 8; side += 2) {
    const lowY = 40.5;
    const highY = 50;
    const lowRing = octagonRing(568, 790, radiusAt(lowY));
    const highRing = octagonRing(568, 790, radiusAt(highY));
    const next = (side + 1) % 8;
    const a = lowRing[side];
    const b = lowRing[next];
    const c = highRing[side];
    const d = highRing[next];
    const lowMid = [(a[0] + b[0]) / 2, lowY, (a[1] + b[1]) / 2];
    const highMid = [(c[0] + d[0]) / 2, highY, (c[1] + d[1]) / 2];
    const tangent = normalisedVector([b[0] - a[0], 0, b[1] - a[1]]);
    const axis = normalisedVector([
      highMid[0] - lowMid[0], highMid[1] - lowMid[1], highMid[2] - lowMid[2]
    ]);
    const face = makeFace(lowMid, tangent, axis);
    const frame = lancetShape(1.5, 1.0, 5.0, 6.7);
    const opening = lancetShape(1.0, 1.3, 4.8, 6.1);
    addPanel(sinkStone, face, frame, FRAME_OFFSET, JOHN_TRIM);
    addPanel(sinkOpenings, face, opening, OPENING_OFFSET, OPENING);
    addGableHood(sinkStone, face, 1.75, 5.0, 7.0, JOHN_TRIM);
  }
}

function buildSaintJohn(sinks) {
  const { stone, openings, metal } = sinks;
  addBox(stone, 568, 790, 10.5, 10.5, 0, 38, JOHN_STONE);

  // Three set-backs make the corner buttresses read as masonry, not poles.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = 568 + sx * 5.25;
      const z = 790 + sz * 5.25;
      addBox(stone, x, z, 1.55, 1.55, 0, 22, JOHN_STONE);
      addBox(stone, x, z, 1.25, 1.25, 22, 31, JOHN_STONE);
      addBox(stone, x, z, 0.95, 0.95, 31, 38, JOHN_STONE);
    }
  }
  addJohnLancets(stone, openings);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = 568 + sx * 4.65;
      const z = 790 + sz * 4.65;
      addBox(stone, x, z, 1.45, 1.45, 38, 38.45, JOHN_TRIM);
      addBox(stone, x, z, 1.1, 1.1, 38.45, 41.2, JOHN_STONE);
      addFrustum(stone, x, z, octagonRing(x, z, 0.82), octagonRing(x, z, 0.055),
        41.2, 46.4, JOHN_TRIM);
    }
  }

  addFrustum(stone, 568, 790, octagonRing(568, 790, 5.65), octagonRing(568, 790, 0.18),
    38, 79.2, JOHN_STONE);
  addSpireLights(stone, openings);

  // The cross finishes at 81 m, keeping the complete landmark at the stated height.
  addBox(metal, 568, 790, 0.22, 0.22, 79.0, 81.0, CROSS);
  addBox(metal, 568, 790, 1.15, 0.18, 80.05, 80.28, CROSS);
  addBox(metal, 568, 790, 0.18, 1.15, 80.05, 80.28, CROSS);
}

function addMaryBattlements(sink) {
  for (let side = 0; side < 4; side++) {
    const face = verticalFace(120, 160, 4, side);
    const offset = 0.05;
    const centre = [
      face.origin[0] + face.normal[0] * offset,
      face.origin[2] + face.normal[2] * offset
    ];
    addOrientedBox(sink, centre[0], centre[1], face.tangent, face.normal,
      8.35, 0.55, 36, 36.5, MARY_STONE);
    for (const u of [-3.2, -1.6, 0, 1.6, 3.2]) {
      const x = face.origin[0] + face.tangent[0] * u + face.normal[0] * offset;
      const z = face.origin[2] + face.tangent[2] * u + face.normal[2] * offset;
      // Each merlon has a broad lower step and a narrower upper step.
      addOrientedBox(sink, x, z, face.tangent, face.normal,
        0.9, 0.62, 36.45, 37.05, MARY_STONE);
      addOrientedBox(sink, x, z, face.tangent, face.normal,
        0.62, 0.48, 37.05, 37.55, MARY_STONE);
    }
  }
}

function addMaryOpenings(sinkStone, sinkOpenings) {
  for (let side = 0; side < 4; side++) {
    const face = verticalFace(120, 160, 4, side);
    for (const u of [-1.45, 1.45]) {
      const frame = shiftedShape(lancetShape(0.62, 18.5, 27.2, 28.6), u);
      const opening = shiftedShape(lancetShape(0.32, 19.0, 27.0, 28.0), u);
      addPanel(sinkStone, face, frame, FRAME_OFFSET, MARY_TRIM);
      addPanel(sinkOpenings, face, opening, OPENING_OFFSET, OPENING);
    }
  }
}

function buildSaintMary(sinks) {
  const { stone, openings } = sinks;
  addBox(stone, 120, 160, 8, 8, 0, 36, MARY_STONE);
  addMaryOpenings(stone, openings);
  addMaryBattlements(stone);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = 120 + sx * 4;
      const z = 160 + sz * 4;
      addBox(stone, x, z, 1.55, 1.55, 0, 38.2, MARY_STONE);
      addBox(stone, x, z, 1.85, 1.85, 38.2, 38.55, MARY_TRIM);
      // Small stepped blocks give the turrets their own crenellated tops.
      for (const ox of [-0.65, 0.65]) {
        for (const oz of [-0.65, 0.65]) {
          addBox(stone, x + ox, z + oz, 0.38, 0.38, 38.55, 39.25, MARY_STONE);
        }
      }
    }
  }
}

export function buildLandmarks() {
  const limestone = stoneMaterial();
  const openingMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.05,
    vertexColors: true,
    side: THREE.FrontSide
  });
  const crossMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.35,
    metalness: 0.65,
    vertexColors: true,
    side: THREE.FrontSide
  });

  // Accumulating each material into one non-indexed geometry performs the
  // final merge without mixing attribute layouts between primitive types.
  const sinks = { stone: newSink(), openings: newSink(), metal: newSink() };
  buildSaintJohn(sinks);
  buildSaintMary(sinks);

  const group = new THREE.Group();
  group.name = 'landmarks';
  addMesh(group, sinks.stone, limestone, 'cathedral limestone');
  addMesh(group, sinks.openings, openingMaterial, 'cathedral openings');
  addMesh(group, sinks.metal, crossMaterial, 'cathedral crosses');
  return group;
}
