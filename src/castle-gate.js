import * as THREE from 'three';
import {
  STONE_TILE_METRES,
  addOrientedBox,
  addQuad,
  addTriangle,
  lancetShape,
  normalisedRing,
  normalisedVector
} from './stone-kit.js';

// The gate is built in its own horizontal frame.  In particular, none of the
// gatehouse parts are axis-aligned: the passage runs a little east of south.
const OUTSIDE = [-8.7, -42.5];
const INSIDE = [-7.3, -37.5];
const PASSAGE_DX = INSIDE[0] - OUTSIDE[0];
const PASSAGE_DZ = INSIDE[1] - OUTSIDE[1];
const PASSAGE_LENGTH = Math.hypot(PASSAGE_DX, PASSAGE_DZ);
const ALONG = normalisedVector([PASSAGE_DX, 0, PASSAGE_DZ]);
const ACROSS = normalisedVector([ALONG[2], 0, -ALONG[0]]);
const MIDDLE = [
  (OUTSIDE[0] + INSIDE[0]) / 2,
  (OUTSIDE[1] + INSIDE[1]) / 2
];

const BLOCK_WIDTH = 5.2;
const BLOCK_LENGTH = 5.2;
const BLOCK_BOTTOM = 4.9;
const BLOCK_TOP = 12;
const MERLON_WIDTH = 0.8;
const MERLON_HEIGHT = 1.1;
const MERLON_THICKNESS = 0.6;

const ARCH_WIDTH = 3.5;
const ARCH_OPENING_WIDTH = 3.0;
const ARCH_HEIGHT = 4.9;
const ARCH_SPRING = 2.6;
const ARCH_POINT = 4.5;
const ARCH_THICKNESS = 0.6;
const ARCH_SEGMENTS = 8;
const LOWER_STONE_TOP = 1;

const PORTCULLIS_ALONG = 0.45;
const PORTCULLIS_BAR_SPACING = 0.35;
const PORTCULLIS_BAR_WIDTH = 0.1;
const PORTCULLIS_BAR_DEPTH = 0.1;
const PORTCULLIS_TIP = 3.6;
const PORTCULLIS_SHOULDER = 3.78;
const PORTCULLIS_TOP = 4.9;

const DOOR_START = 0.65;
const DOOR_WIDTH = 1.45;
const DOOR_HEIGHT = 3.2;
const DOOR_THICKNESS = 0.1;
const DOOR_SIDE = 1.65;
const IRON_BAND_HEIGHT = 0.12;
const IRON_BAND_LEVELS = [0.55, 1.55, 2.55];

const STONE_RGB = [
  [1.5, 1.58, 1.68],
  [1.47, 1.55, 1.65],
  [1.53, 1.61, 1.71],
  [1.49, 1.57, 1.67],
  [1.52, 1.6, 1.7]
];
const BOTTOM_RGB = [1.05, 1.1, 1.15];
const DARK_RGB = [0.22, 0.24, 0.26];
const IRON_RGB = [0.1, 0.11, 0.12];
const WOOD_RGB = [
  [0.16, 0.09, 0.045],
  [0.15, 0.085, 0.042],
  [0.17, 0.095, 0.048]
];

const EPSILON = 1e-9;

function tint(rgb) {
  return new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2]);
}

function pointAt(origin, alongDistance, acrossDistance, y) {
  return [
    origin[0] + ALONG[0] * alongDistance + ACROSS[0] * acrossDistance,
    y,
    origin[1] + ALONG[2] * alongDistance + ACROSS[2] * acrossDistance
  ];
}

function samePoint(a, b) {
  return Math.abs(a[0] - b[0]) <= EPSILON && Math.abs(a[1] - b[1]) <= EPSILON;
}

function cleanContour(points) {
  const result = [];
  for (const point of points) {
    if (![point.x, point.y].every(Number.isFinite)) {
      throw new Error('The castle gate outline contains a non-finite point.');
    }
    const clean = [point.x, point.y];
    if (result.length === 0 || !samePoint(result[result.length - 1], clean)) {
      result.push(clean);
    }
  }
  if (result.length > 1 && samePoint(result[0], result[result.length - 1])) {
    result.pop();
  }
  return normalisedRing(result);
}

function triangulate(contour) {
  const vertices = contour.map(point => new THREE.Vector2(point[0], point[1]));
  const triangles = THREE.ShapeUtils.triangulateShape(vertices, []);
  for (const triangle of triangles) {
    if (triangle.some(index => contour[index] === undefined)) {
      throw new Error('The castle gate triangulation returned an invalid vertex.');
    }
  }
  return triangles;
}

function localUV(point) {
  return [point[0] / STONE_TILE_METRES, point[1] / STONE_TILE_METRES];
}

function negativeAlong() {
  return [-ALONG[0], -ALONG[1], -ALONG[2]];
}

function positiveAlong() {
  return [ALONG[0], ALONG[1], ALONG[2]];
}

// Extrude a simple profile whose coordinates are (across, y).  This is used
// for the pointed feet of the portcullis bars as well as for their shafts.
function addProfilePrism(sink, origin, profile, alongDistance, thickness, colour) {
  const contour = normalisedRing(profile);
  const triangles = triangulate(contour);
  const half = thickness / 2;
  const near = alongDistance - half;
  const far = alongDistance + half;

  for (const triangle of triangles) {
    const points = triangle.map(index => contour[index]);
    for (const [distance, hint] of [[near, negativeAlong()], [far, positiveAlong()]]) {
      const a = pointAt(origin, distance, points[0][0], points[0][1]);
      const b = pointAt(origin, distance, points[1][0], points[1][1]);
      const c = pointAt(origin, distance, points[2][0], points[2][1]);
      addTriangle(sink, a, b, c,
        localUV(points[0]), localUV(points[1]), localUV(points[2]), hint, colour);
    }
  }

  for (let i = 0; i < contour.length; i++) {
    const a = contour[i];
    const b = contour[(i + 1) % contour.length];
    const du = b[0] - a[0];
    const dv = b[1] - a[1];
    const length = Math.hypot(du, dv);
    if (length <= EPSILON) continue;
    // The contour is counter-clockwise, so the right-hand normal is outward.
    const hint = [ACROSS[0] * dv / length, -du / length, ACROSS[2] * dv / length];
    const aNear = pointAt(origin, near, a[0], a[1]);
    const aFar = pointAt(origin, far, a[0], a[1]);
    const bFar = pointAt(origin, far, b[0], b[1]);
    const bNear = pointAt(origin, near, b[0], b[1]);
    addQuad(sink, aNear, aFar, bFar, bNear,
      [near / STONE_TILE_METRES, a[1] / STONE_TILE_METRES],
      [far / STONE_TILE_METRES, a[1] / STONE_TILE_METRES],
      [far / STONE_TILE_METRES, b[1] / STONE_TILE_METRES],
      [near / STONE_TILE_METRES, b[1] / STONE_TILE_METRES], hint, colour);
  }
}

function makeArchGeometry() {
  const opening = lancetShape(
    ARCH_OPENING_WIDTH, 0, ARCH_SPRING, ARCH_POINT, ARCH_SEGMENTS
  );
  // lancetShape walks around the opening.  Reverse its upper/side portion so
  // that it becomes a notch in the bottom of the wall, rather than a hole.
  const notch = [opening[0], ...opening.slice(2).reverse(), opening[1]];
  const outline = [
    [-ARCH_WIDTH / 2, 0],
    ...notch,
    [ARCH_WIDTH / 2, 0],
    [ARCH_WIDTH / 2, ARCH_HEIGHT],
    [-ARCH_WIDTH / 2, ARCH_HEIGHT]
  ];

  // The opening reaches y=0, so this is deliberately one simple outline with
  // no hole path.  Earcut can therefore triangulate the wall without special
  // handling for a hole touching its exterior boundary.
  const shape = new THREE.Shape();
  shape.moveTo(outline[0][0], outline[0][1]);
  for (let i = 1; i < outline.length; i++) {
    shape.lineTo(outline[i][0], outline[i][1]);
  }
  shape.closePath();
  const contour = cleanContour(shape.getPoints());
  return { contour, triangles: triangulate(contour) };
}

function clipAtHeight(points, below) {
  const output = [];
  const value = point => below ? LOWER_STONE_TOP - point[1] : point[1] - LOWER_STONE_TOP;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const da = value(a);
    const db = value(b);
    const aInside = da >= -EPSILON;
    const bInside = db >= -EPSILON;
    if (aInside) output.push(a);
    if (aInside !== bInside) {
      const denominator = da - db;
      const amount = Math.abs(denominator) <= EPSILON ? 0 : da / denominator;
      output.push([
        a[0] + (b[0] - a[0]) * amount,
        LOWER_STONE_TOP
      ]);
    }
  }
  const cleaned = [];
  for (const point of output) {
    if (cleaned.length === 0 || !samePoint(cleaned[cleaned.length - 1], point)) {
      cleaned.push(point);
    }
  }
  if (cleaned.length > 1 && samePoint(cleaned[0], cleaned[cleaned.length - 1])) {
    cleaned.pop();
  }
  return cleaned;
}

function splitAtHeight(a, b) {
  if ((a[1] < LOWER_STONE_TOP && b[1] > LOWER_STONE_TOP) ||
      (a[1] > LOWER_STONE_TOP && b[1] < LOWER_STONE_TOP)) {
    const amount = (LOWER_STONE_TOP - a[1]) / (b[1] - a[1]);
    const middle = [
      a[0] + (b[0] - a[0]) * amount,
      LOWER_STONE_TOP
    ];
    return [[a, middle], [middle, b]];
  }
  return [[a, b]];
}

function addArchFace(sink, origin, distance, geometry, hint, upperColour, bottomColour) {
  for (const triangle of geometry.triangles) {
    const local = triangle.map(index => geometry.contour[index]);
    for (const [below, colour] of [[true, bottomColour], [false, upperColour]]) {
      const polygon = clipAtHeight(local, below);
      for (let i = 1; i + 1 < polygon.length; i++) {
        const points = [polygon[0], polygon[i], polygon[i + 1]];
        const a = pointAt(origin, distance, points[0][0], points[0][1]);
        const b = pointAt(origin, distance, points[1][0], points[1][1]);
        const c = pointAt(origin, distance, points[2][0], points[2][1]);
        addTriangle(sink, a, b, c,
          localUV(points[0]), localUV(points[1]), localUV(points[2]), hint, colour);
      }
    }
  }
}

function addArchSides(sink, origin, geometry, upperColour, bottomColour) {
  const near = -ARCH_THICKNESS / 2;
  const far = ARCH_THICKNESS / 2;
  const contour = geometry.contour;
  for (let i = 0; i < contour.length; i++) {
    const a = contour[i];
    const b = contour[(i + 1) % contour.length];
    for (const [start, end] of splitAtHeight(a, b)) {
      const du = end[0] - start[0];
      const dv = end[1] - start[1];
      const length = Math.hypot(du, dv);
      if (length <= EPSILON) continue;
      const hint = [ACROSS[0] * dv / length, -du / length, ACROSS[2] * dv / length];
      const colour = (start[1] + end[1]) / 2 < LOWER_STONE_TOP ? bottomColour : upperColour;
      const aNear = pointAt(origin, near, start[0], start[1]);
      const aFar = pointAt(origin, far, start[0], start[1]);
      const bFar = pointAt(origin, far, end[0], end[1]);
      const bNear = pointAt(origin, near, end[0], end[1]);
      addQuad(sink, aNear, aFar, bFar, bNear,
        [near / STONE_TILE_METRES, start[1] / STONE_TILE_METRES],
        [far / STONE_TILE_METRES, start[1] / STONE_TILE_METRES],
        [far / STONE_TILE_METRES, end[1] / STONE_TILE_METRES],
        [near / STONE_TILE_METRES, end[1] / STONE_TILE_METRES], hint, colour);
    }
  }
}

function addArch(sink, origin, geometry, upperColour, bottomColour) {
  addArchFace(sink, origin, -ARCH_THICKNESS / 2, geometry,
    negativeAlong(), upperColour, bottomColour);
  addArchFace(sink, origin, ARCH_THICKNESS / 2, geometry,
    positiveAlong(), upperColour, bottomColour);
  addArchSides(sink, origin, geometry, upperColour, bottomColour);
}

function addPortcullis(dark) {
  const colour = tint(DARK_RGB);
  const barCount = 9;
  for (let i = 0; i < barCount; i++) {
    const u = (i - (barCount - 1) / 2) * PORTCULLIS_BAR_SPACING;
    const half = PORTCULLIS_BAR_WIDTH / 2;
    const profile = [
      [u, PORTCULLIS_TIP],
      [u + half, PORTCULLIS_SHOULDER],
      [u + half, PORTCULLIS_TOP],
      [u - half, PORTCULLIS_TOP],
      [u - half, PORTCULLIS_SHOULDER]
    ];
    addProfilePrism(dark, OUTSIDE, profile, PORTCULLIS_ALONG,
      PORTCULLIS_BAR_DEPTH, colour);
  }

  // Crossbars are slightly deeper than the bars, avoiding coplanar faces at
  // their intersections while retaining the same raised grille plane.
  for (const y of [3.8, 4.25, 4.7]) {
    const centre = pointAt(OUTSIDE, PORTCULLIS_ALONG, 0, 0);
    addOrientedBox(dark, centre[0], centre[2], ACROSS, ALONG,
      ARCH_OPENING_WIDTH, 0.12, y, y + 0.12, colour);
  }
}

function addDoors(wood, dark) {
  const iron = tint(IRON_RGB);
  const doorAlong = DOOR_START + DOOR_WIDTH / 2;
  for (const side of [-1, 1]) {
    const centre = pointAt(OUTSIDE, doorAlong, side * DOOR_SIDE, 0);
    const woodColour = tint(WOOD_RGB[(side + 1) % WOOD_RGB.length]);
    addOrientedBox(wood, centre[0], centre[2], ALONG, ACROSS,
      DOOR_WIDTH, DOOR_THICKNESS, 0, DOOR_HEIGHT, woodColour);
    for (const y of IRON_BAND_LEVELS) {
      // The bands wrap the timber slightly, so their faces do not z-fight with
      // the broad faces of the door.
      addOrientedBox(dark, centre[0], centre[2], ALONG, ACROSS,
        DOOR_WIDTH, DOOR_THICKNESS + 0.04, y, y + IRON_BAND_HEIGHT, iron);
    }
  }
}

export function addCastleGate(stone, dark, wood) {
  let stonePart = 0;
  const nextStone = () => tint(STONE_RGB[stonePart++ % STONE_RGB.length]);
  const bottomColour = tint(BOTTOM_RGB);

  // The upper block spans the passage in both local directions.  Its centre is
  // the midpoint of the supplied outside and inside points.
  addOrientedBox(stone, MIDDLE[0], MIDDLE[1], ALONG, ACROSS,
    BLOCK_LENGTH, BLOCK_WIDTH, BLOCK_BOTTOM, BLOCK_TOP, nextStone());

  const outerBlockEdge = (PASSAGE_LENGTH - BLOCK_LENGTH) / 2;
  const merlonPitch = BLOCK_WIDTH / 4;
  for (let i = 0; i < 4; i++) {
    const u = (i - 1.5) * merlonPitch;
    const centre = pointAt(OUTSIDE, outerBlockEdge + MERLON_THICKNESS / 2, u, 0);
    addOrientedBox(stone, centre[0], centre[2], ALONG, ACROSS,
      MERLON_THICKNESS, MERLON_WIDTH, BLOCK_TOP, BLOCK_TOP + MERLON_HEIGHT, nextStone());
  }

  const archGeometry = makeArchGeometry();
  addArch(stone, OUTSIDE, archGeometry, nextStone(), bottomColour);
  addArch(stone, INSIDE, archGeometry, nextStone(), bottomColour);
  addPortcullis(dark);
  addDoors(wood, dark);
}
