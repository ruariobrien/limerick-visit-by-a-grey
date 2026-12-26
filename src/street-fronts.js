import * as THREE from 'three';
import { newSinks, addSlab, faceOf, finishClassic } from './classic-kit.js';
import { addPanel, addQuad, addTriangle, panelPoint } from './stone-kit.js';
import { chooseFronts } from './street-fronts-logic.js';

const TILE_SIZE = 200;
const DOOR_COLOURS = [0x7a1218, 0x14402c, 0x16294d, 0xc99a1e, 0x1b1b1d, 0x5a2350, 0x1f6f78];
const SHOP_COLOURS = [0x7a1218, 0x14402c, 0x16294d, 0xb8861b, 0x26262a, 0x1f6f78, 0x6a2a18];
const WHITE = new THREE.Color(0xffffff);
const PALE = new THREE.Color().setRGB(0.50, 0.50, 0.46);
const STONE = new THREE.Color().setRGB(0.58, 0.58, 0.53);
const GOLD = new THREE.Color().setRGB(0.75, 0.52, 0.16);
const SHOP_PANE = new THREE.Color().setRGB(0.30, 0.21, 0.12);
const SHOP_LAMPS = new THREE.Color().setRGB(0.75, 0.56, 0.32);
const FANLIGHT = new THREE.Color().setRGB(0.55, 0.38, 0.16);
const BRASS = new THREE.Color().setRGB(0.8, 0.55, 0.15);
const GOODS_COLOURS = [
  new THREE.Color().setRGB(0.42, 0.12, 0.08),
  new THREE.Color().setRGB(0.10, 0.24, 0.30),
  new THREE.Color().setRGB(0.45, 0.34, 0.10),
  new THREE.Color().setRGB(0.16, 0.26, 0.10),
  new THREE.Color().setRGB(0.42, 0.40, 0.34)
];

function mixSeed(seed, salt) {
  let value = (seed ^ salt) >>> 0;
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return (value ^ (value >>> 16)) >>> 0;
}

function pickColour(seed, salt, colours) {
  return new THREE.Color(colours[mixSeed(seed, salt) % colours.length]);
}

function rect(sink, face, u, bottom, width, height, offset, colour) {
  if (!(width > 0 && height > 0)) return;
  addPanel(sink, face, [
    [u - width / 2, bottom], [u + width / 2, bottom],
    [u + width / 2, bottom + height], [u - width / 2, bottom + height]
  ], offset, colour);
}

function wallSlab(sink, face, u, bottom, width, height, depth, colour, top = false) {
  // The back and hidden horizontal faces are omitted; all specified depths remain.
  rect(sink, face, u, bottom, width, height, depth, colour);
  const u0 = u - width / 2, u1 = u + width / 2;
  const y0 = bottom, y1 = bottom + height;
  const point = (x, y, offset) => panelPoint(face, x, y, offset);
  for (const side of [-1, 1]) {
    const x = side < 0 ? u0 : u1;
    addQuad(sink, point(x, y0, 0), point(x, y1, 0),
      point(x, y1, depth), point(x, y0, depth),
      [0, 0], [0, height / 4], [depth / 4, height / 4], [depth / 4, 0],
      [side * face.tangent[0], 0, side * face.tangent[2]], colour);
  }
  if (top) {
    addQuad(sink, point(u0, y1, 0), point(u1, y1, 0),
      point(u1, y1, depth), point(u0, y1, depth),
      [0, 0], [width / 4, 0], [width / 4, depth / 4], [0, depth / 4],
      [0, 1, 0], colour);
  }
}

function faceFor(front) {
  return faceOf([front.ax, front.az], [front.bx, front.bz], 0);
}

function frontLength(front) {
  return Math.hypot(front.bx - front.ax, front.bz - front.az);
}

function addFanlight(sinks, face, u) {
  const centre = [u, 2.26], radius = 0.47;
  for (let i = 0; i < 6; i++) {
    const a0 = Math.PI * i / 6, a1 = Math.PI * (i + 1) / 6;
    const p0 = [u + radius * Math.cos(a0), 2.26 + radius * Math.sin(a0)];
    const p1 = [u + radius * Math.cos(a1), 2.26 + radius * Math.sin(a1)];
    const point = p => panelPoint(face, p[0], p[1], 0.19);
    const uv = p => [p[0] / 4, p[1] / 4];
    addTriangle(sinks.glass, point(centre), point(p0), point(p1),
      uv(centre), uv(p0), uv(p1), face.normal, FANLIGHT);
  }
  for (const degrees of [45, 90, 135]) {
    const angle = degrees * Math.PI / 180;
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const nx = -dy * 0.035 / 2, ny = dx * 0.035 / 2;
    addPanel(sinks.plain, face, [
      [u + nx, 2.26 + ny],
      [u + radius * dx + nx, 2.26 + radius * dy + ny],
      [u + radius * dx - nx, 2.26 + radius * dy - ny],
      [u - nx, 2.26 - ny]
    ], 0.2, WHITE);
  }
  const rimPoint = (r, angle) => [u + r * Math.cos(angle), 2.26 + r * Math.sin(angle)];
  for (let i = 0; i < 6; i++) {
    const a0 = Math.PI * i / 6, a1 = Math.PI * (i + 1) / 6;
    addPanel(sinks.plain, face, [
      rimPoint(radius, a0), rimPoint(radius, a1),
      rimPoint(radius - 0.05, a1), rimPoint(radius - 0.05, a0)
    ], 0.2, WHITE);
  }
}

function addDoor(sinks, front) {
  const face = faceFor(front), length = frontLength(front);
  const bayWidth = length / front.bays;
  const u = -length / 2 + (front.bay + 0.5) * bayWidth;
  const backingWidth = Math.max(0, Math.min(2.05, bayWidth - 0.1));
  const backingHeight = Math.max(0, Math.min(3.0, front.height - 0.1));
  rect(sinks.plain, face, u, 0, backingWidth, backingHeight, 0.04, PALE);
  const colour = pickColour(front.seed, 0x85ebca6b, DOOR_COLOURS);
  rect(sinks.plain, face, u, 0.12, 0.95, 2.08, 0.07, colour);
  const inset = colour.clone().multiplyScalar(0.72);
  rect(sinks.plain, face, u, 0.35, 0.65, 0.65, 0.08, inset);
  rect(sinks.plain, face, u, 1.25, 0.65, 0.72, 0.08, inset);
  addFanlight(sinks, face, u);
  for (const side of [-1, 1]) {
    wallSlab(sinks.plain, face, u + side * 0.67, 0.12, 0.16, 2.08, 0.14, WHITE);
  }
  // Visible slab faces keep the complete doorway within its 70-triangle budget.
  wallSlab(sinks.plain, face, u, 2.2, 1.5, 0.08, 0.18, WHITE, true);
  wallSlab(sinks.plain, face, u, 0, 1.5, 0.12, 0.45, STONE, true);
  rect(sinks.plain, face, u + 0.28, 1.05, 0.08, 0.08, 0.09, BRASS);
}

function addShop(sinks, front) {
  const face = faceFor(front), length = frontLength(front);
  const bayWidth = length / front.bays;
  const covered = front.count, first = front.first;
  const u = -length / 2 + (first + covered / 2) * bayWidth;
  const totalWidth = Math.max(0, covered * bayWidth - 0.3);
  const bayLeft = -length / 2 + first * bayWidth;
  const left = u - totalWidth / 2, right = u + totalWidth / 2;
  const H = Math.max(0, Math.min(3.3, front.height));
  const base = pickColour(front.seed, 0xc2b2ae35, SHOP_COLOURS);
  const dark = base.clone().multiplyScalar(0.55);
  const light = base.clone().multiplyScalar(1.35);
  rect(sinks.plain, face, u, 0, totalWidth, H, 0.04, base);

  const fasciaBottom = Math.max(0, H - 0.55);
  addSlab(sinks.plain, face, { u, bottom: fasciaBottom, width: totalWidth,
    height: H - fasciaBottom, depth: 0.2, colour: dark });
  rect(sinks.plain, face, u, fasciaBottom, totalWidth, 0.04, 0.21, GOLD);
  rect(sinks.plain, face, u, Math.max(0, H - 0.04), totalWidth, 0.04, 0.21, GOLD);
  addSlab(sinks.plain, face, { u, bottom: H, width: totalWidth + 0.2,
    height: 0.08, depth: 0.3, colour: light });

  for (let i = 0; i <= covered; i++) {
    const columnU = i === 0 ? left : i === covered ? right : bayLeft + i * bayWidth;
    addSlab(sinks.plain, face, { u: columnU, bottom: 0,
      width: 0.22, height: H, depth: 0.1, colour: light });
  }
  const doorBay = Math.max(0, Math.min(covered - 1, front.bay - first));
  for (let i = 0; i < covered; i++) {
    const windowU = bayLeft + (i + 0.5) * bayWidth;
    if (i === doorBay) {
      rect(sinks.plain, face, windowU, 0.05, 1.0, 2.25, 0.08, dark);
      rect(sinks.glass, face, windowU, 0.65, 0.72, 1.35, 0.09, SHOP_PANE);
      continue;
    }
    const windowBottom = 0.6, windowTop = H - 0.65;
    const windowHeight = Math.max(0, windowTop - windowBottom);
    const windowWidth = Math.max(0, bayWidth - 0.45);
    rect(sinks.glass, face, windowU, windowBottom, windowWidth,
      windowHeight, 0.07, SHOP_PANE);
    rect(sinks.glass, face, windowU, windowTop - windowHeight / 4,
      windowWidth, windowHeight / 4, 0.075, SHOP_LAMPS);

    const windowSeed = mixSeed(front.seed, 0x51ed270b ^ Math.imul(i + 1, 0x9e3779b9));
    const random = salt => mixSeed(windowSeed, salt) / 4294967296;
    const fractions = [];
    for (let j = 0; j < 5; j++) {
      const r = random(0x27d4eb2f ^ Math.imul(j + 1, 0x165667b1));
      fractions.push(0.12 + 0.18 * r);
    }
    const fractionTotal = fractions.reduce((sum, value) => sum + value, 0);
    if (fractionTotal > 1) {
      const scale = 0.4 / (fractionTotal - 0.6);
      for (let j = 0; j < fractions.length; j++) {
        fractions[j] = 0.12 + (fractions[j] - 0.12) * scale;
      }
    }
    const goodsWidth = fractions.reduce((sum, value) => sum + value, 0) * windowWidth;
    let cursor = windowU - goodsWidth / 2;
    for (let j = 0; j < 5; j++) {
      const width = fractions[j] * windowWidth;
      const height = 0.25 + 0.5 * random(0x9e3779b9 ^ Math.imul(j + 1, 0x85ebca6b));
      const colour = GOODS_COLOURS[Math.floor(random(0xc2b2ae35 ^
        Math.imul(j + 1, 0x27d4eb2f)) * GOODS_COLOURS.length)];
      rect(sinks.plain, face, cursor + width / 2, windowBottom,
        width, height, 0.08, colour);
      cursor += width;
    }
    for (const fraction of [1 / 3, 2 / 3]) {
      rect(sinks.plain, face, windowU - windowWidth / 2 + windowWidth * fraction,
        windowBottom, 0.05, windowHeight, 0.1, dark);
    }
    rect(sinks.plain, face, windowU, windowBottom + windowHeight * 0.75 - 0.025,
      windowWidth, 0.05, 0.1, dark);
    rect(sinks.plain, face, windowU, 0.05, windowWidth, 0.55, 0.07, dark);
  }
}

function validPoint(point) {
  return Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]);
}

function tileForRing(ring) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const point of ring) {
    if (!validPoint(point)) continue;
    minX = Math.min(minX, point[0]); maxX = Math.max(maxX, point[0]);
    minZ = Math.min(minZ, point[1]); maxZ = Math.max(maxZ, point[1]);
  }
  if (!Number.isFinite(minX)) return null;
  return `${Math.floor((minX + maxX) / (2 * TILE_SIZE))},${Math.floor((minZ + maxZ) / (2 * TILE_SIZE))}`;
}

function samePoint(a, b) {
  return validPoint(a) && validPoint(b) &&
    Math.abs(a[0] - b[0]) < 1e-8 && Math.abs(a[1] - b[1]) < 1e-8;
}

function hasEdge(raw, front) {
  const points = raw.p, a = [front.ax, front.az], b = [front.bx, front.bz];
  for (let i = 0; i < points.length; i++) {
    const p = points[i], q = points[(i + 1) % points.length];
    if ((samePoint(p, a) && samePoint(q, b)) || (samePoint(p, b) && samePoint(q, a))) return true;
  }
  return false;
}

function indexBuildings(city) {
  const result = new Map();
  for (const raw of city.buildings) {
    if (!raw || !Array.isArray(raw.p)) continue;
    if (!result.has(raw.id)) result.set(raw.id, []);
    result.get(raw.id).push(raw);
  }
  return result;
}

function rawFor(front, buildings) {
  const candidates = buildings.get(front.id);
  if (!candidates || !candidates.length) return null;
  if (candidates.length === 1) return candidates[0];
  return candidates.find(raw => hasEdge(raw, front)) || candidates[0];
}

// Real names from OpenStreetMap, lettered on the fascia of the shop they belong to.
const SIGN_COLUMNS = 4, SIGN_ROWS = 32, SIGN_CELL_W = 512, SIGN_CELL_H = 64;

function buildShopSigns(named) {
  const group = new THREE.Group();
  group.name = 'shop-signs';
  const perSheet = SIGN_COLUMNS * SIGN_ROWS;
  for (let start = 0; start < named.length; start += perSheet) {
    const canvas = document.createElement('canvas');
    canvas.width = SIGN_COLUMNS * SIGN_CELL_W;
    canvas.height = SIGN_ROWS * SIGN_CELL_H;
    const context = canvas.getContext('2d');
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = '#f3e2b3';
    const positions = [], uvs = [], normals = [];
    named.slice(start, start + perSheet).forEach(({ front, name }, index) => {
      const column = index % SIGN_COLUMNS, row = Math.floor(index / SIGN_COLUMNS);
      let size = 44;
      context.font = `600 ${size}px Georgia, "Times New Roman", serif`;
      const wide = context.measureText(name).width;
      if (wide > SIGN_CELL_W - 24) size = Math.floor(size * (SIGN_CELL_W - 24) / wide);
      context.font = `600 ${size}px Georgia, "Times New Roman", serif`;
      context.fillText(name, (column + 0.5) * SIGN_CELL_W, (row + 0.5) * SIGN_CELL_H + 2);

      const face = faceFor(front), length = frontLength(front);
      const bayWidth = length / front.bays;
      const u = -length / 2 + (front.first + front.count / 2) * bayWidth;
      const totalWidth = Math.max(0, front.count * bayWidth - 0.3);
      const H = Math.max(0, Math.min(3.3, front.height));
      const width = Math.min(totalWidth - 0.3, 3.4), height = width / 8;
      if (width < 1 || H < 1.5) return;
      const y = H - 0.275;
      const corners = [[u - width / 2, y - height / 2], [u + width / 2, y - height / 2],
        [u + width / 2, y + height / 2], [u - width / 2, y + height / 2]]
        .map(([pu, pv]) => panelPoint(face, pu, pv, 0.23));
      const u0 = column / SIGN_COLUMNS, u1 = (column + 1) / SIGN_COLUMNS;
      const v1 = 1 - row / SIGN_ROWS, v0 = 1 - (row + 1) / SIGN_ROWS;
      // Seen from the street, the wall runs from right to left.
      const corner = [[u1, v0], [u0, v0], [u0, v1], [u1, v1]];
      for (const i of [0, 1, 2, 0, 2, 3]) {
        positions.push(...corners[i]);
        uvs.push(...corner[i]);
        normals.push(face.normal[0], face.normal[1], face.normal[2]);
      }
    });
    if (positions.length === 0) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
      map: texture, transparent: true, alphaTest: 0.35, roughness: 0.6, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    }));
    mesh.name = `shop-signs ${start / perSheet}`;
    group.add(mesh);
  }
  return group;
}

export function buildStreetFronts(city, skip = new Set(), shops = {}) {
  const group = new THREE.Group();
  group.name = 'street-fronts';
  if (!city || !Array.isArray(city.buildings)) return group;
  const buildings = indexBuildings(city), tiles = new Map();
  const ids = new Set(Object.keys(shops).map(Number)), named = [];
  for (const front of chooseFronts(city, skip, ids)) {
    if (front.kind === 'shop' && shops[front.id]) named.push({ front, name: shops[front.id] });
    const raw = rawFor(front, buildings);
    const ring = raw ? raw.p : [[front.ax, front.az], [front.bx, front.bz]];
    const tile = tileForRing(ring);
    if (tile === null) continue;
    if (!tiles.has(tile)) tiles.set(tile, []);
    tiles.get(tile).push(front);
  }
  for (const tile of [...tiles.keys()].sort()) {
    const sinks = newSinks();
    for (const front of tiles.get(tile)) {
      if (front.kind === 'shop') addShop(sinks, front);
      else addDoor(sinks, front);
    }
    const tileGroup = finishClassic(sinks, `street-fronts ${tile}`);
    tileGroup.traverse(object => {
      if (!object.isMesh) return;
      object.castShadow = false;
      // Keep close wall panels from flickering without changing shared materials.
      object.material = object.material.clone();
      object.material.polygonOffset = true;
      object.material.polygonOffsetFactor = -1;
      object.material.polygonOffsetUnits = -1;
    });
    group.add(tileGroup);
  }
  if (named.length > 0 && typeof document !== 'undefined') group.add(buildShopSigns(named));
  return group;
}
