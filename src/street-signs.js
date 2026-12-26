import * as THREE from 'three';
import { planSigns } from './street-signs-logic.js';

// Irish street furniture: blue name plates in Irish and English, STOP signs and
// speed limits in km/h. The Irish names come from OpenStreetMap.

const COLUMNS = 4, ROWS = 16, CELL_W = 512, CELL_H = 128;
const PLATE_W = 1.6, PLATE_H = 0.4, PLATE_Y = 1.05;

function roundRect(context, x, y, width, height, radius) {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.arcTo(x + width, y, x + width, y + height, radius);
  context.arcTo(x + width, y + height, x, y + height, radius);
  context.arcTo(x, y + height, x, y, radius);
  context.arcTo(x, y, x + width, y, radius);
  context.closePath();
}

function fitText(context, text, style, size, family, room) {
  context.font = `${style} ${size}px ${family}`;
  const wide = context.measureText(text).width;
  if (wide > room) context.font = `${style} ${Math.floor(size * room / wide)}px ${family}`;
}

function drawPlate(context, x, y, english, irish) {
  context.fillStyle = '#f4f4f0';
  roundRect(context, x + 4, y + 4, CELL_W - 8, CELL_H - 8, 12);
  context.fill();
  context.fillStyle = '#0b3f8a';
  roundRect(context, x + 10, y + 10, CELL_W - 20, CELL_H - 20, 8);
  context.fill();
  context.fillStyle = '#ffffff';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  const sans = '"Helvetica Neue", Arial, sans-serif';
  if (irish) {
    fitText(context, irish, 'italic 500', 34, sans, CELL_W - 48);
    context.fillText(irish, x + CELL_W / 2, y + 42);
    fitText(context, english.toUpperCase(), '700', 40, sans, CELL_W - 48);
    context.fillText(english.toUpperCase(), x + CELL_W / 2, y + 88);
  } else {
    fitText(context, english.toUpperCase(), '700', 46, sans, CELL_W - 48);
    context.fillText(english.toUpperCase(), x + CELL_W / 2, y + CELL_H / 2 + 2);
  }
}

function roundSign(draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  draw(canvas.getContext('2d'));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function stopTexture() {
  return roundSign(context => {
    context.translate(128, 128);
    for (const [radius, colour] of [[124, '#ffffff'], [112, '#c8102e']]) {
      context.fillStyle = colour;
      context.beginPath();
      for (let i = 0; i < 8; i++) {
        const angle = Math.PI / 8 + i * Math.PI / 4;
        context.lineTo(radius * Math.cos(angle), radius * Math.sin(angle));
      }
      context.closePath();
      context.fill();
    }
    context.fillStyle = '#ffffff';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.font = '700 76px "Helvetica Neue", Arial, sans-serif';
    context.fillText('STOP', 0, 4);
  });
}

function limitTexture() {
  return roundSign(context => {
    context.fillStyle = '#c8102e';
    context.beginPath();
    context.arc(128, 128, 124, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(128, 128, 98, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#111111';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.font = '700 104px "Helvetica Neue", Arial, sans-serif';
    context.fillText('50', 128, 116);
    context.font = '700 34px "Helvetica Neue", Arial, sans-serif';
    context.fillText('km/h', 128, 182);
  });
}

export function buildStreetSigns(roads, irishNames, world, groundAt) {
  const group = new THREE.Group();
  group.name = 'street-signs';
  const free = sign => world.canStand(sign.x, sign.z, 0.35);
  const plan = planSigns(roads);
  const plates = plan.plates.filter(free), stops = plan.stops.filter(free), limits = plan.limits.filter(free);
  const names = [...new Set(plates.map(plate => plate.name))].sort();
  const metal = new THREE.MeshStandardMaterial({ color: 0x8b9094, roughness: 0.5, metalness: 0.6 });
  const dummy = new THREE.Object3D();

  // Name plates: one sheet of textures for every 64 names.
  const perSheet = COLUMNS * ROWS;
  for (let start = 0; start < names.length; start += perSheet) {
    const canvas = document.createElement('canvas');
    canvas.width = COLUMNS * CELL_W;
    canvas.height = ROWS * CELL_H;
    const context = canvas.getContext('2d');
    const cells = new Map();
    names.slice(start, start + perSheet).forEach((name, index) => {
      const column = index % COLUMNS, row = Math.floor(index / COLUMNS);
      drawPlate(context, column * CELL_W, row * CELL_H, name, irishNames[name] || null);
      cells.set(name, [column, row]);
    });
    const positions = [], uvs = [], normals = [];
    for (const plate of plates) {
      const cell = cells.get(plate.name);
      if (!cell) continue;
      const y = groundAt(plate.x, plate.z) + PLATE_Y;
      // Right of the plate, for somebody reading it.
      const rx = plate.nz, rz = -plate.nx;
      const u0 = cell[0] / COLUMNS, u1 = (cell[0] + 1) / COLUMNS;
      const v1 = 1 - cell[1] / ROWS, v0 = 1 - (cell[1] + 1) / ROWS;
      for (const side of [1, -1]) {
        const ox = plate.x + plate.nx * 0.02 * side, oz = plate.z + plate.nz * 0.02 * side;
        const corner = (su, sv) => [ox + rx * su * side * PLATE_W / 2, y + sv * PLATE_H / 2,
          oz + rz * su * side * PLATE_W / 2];
        const quad = [[corner(-1, -1), [u0, v0]], [corner(1, -1), [u1, v0]],
          [corner(1, 1), [u1, v1]], [corner(-1, 1), [u0, v1]]];
        for (const i of [0, 1, 2, 0, 2, 3]) {
          positions.push(...quad[i][0]);
          uvs.push(...quad[i][1]);
          normals.push(plate.nx * side, 0, plate.nz * side);
        }
      }
    }
    if (positions.length === 0) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: texture, roughness: 0.5 }));
    mesh.name = `street-name-plates ${start / perSheet}`;
    group.add(mesh);
  }

  // Two short posts under every plate.
  if (plates.length > 0) {
    const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, PLATE_Y + PLATE_H / 2, 0.06), metal, plates.length * 2);
    posts.name = 'street-name-posts';
    plates.forEach((plate, index) => {
      const ground = groundAt(plate.x, plate.z);
      [-1, 1].forEach((side, post) => {
        dummy.position.set(plate.x + plate.nz * side * (PLATE_W / 2 - 0.12),
          ground + (PLATE_Y + PLATE_H / 2) / 2, plate.z - plate.nx * side * (PLATE_W / 2 - 0.12));
        dummy.rotation.set(0, Math.atan2(plate.nx, plate.nz), 0);
        dummy.updateMatrix();
        posts.setMatrixAt(index * 2 + post, dummy.matrix);
      });
    });
    group.add(posts);
  }

  // Round and eight-sided signs on tall poles.
  function poleSigns(list, texture, name) {
    if (list.length === 0) return;
    const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.035, 2.6, 8), metal, list.length);
    const faces = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.75, 0.75),
      new THREE.MeshStandardMaterial({ map: texture, transparent: true, alphaTest: 0.5, roughness: 0.5 }), list.length);
    const backs = new THREE.InstancedMesh(new THREE.CircleGeometry(0.36, 8, Math.PI / 8), metal, list.length);
    poles.name = `${name}-poles`;
    faces.name = `${name}-faces`;
    backs.name = `${name}-backs`;
    list.forEach((sign, index) => {
      const ground = groundAt(sign.x, sign.z);
      const yaw = Math.atan2(sign.nx, sign.nz);
      dummy.rotation.set(0, 0, 0);
      dummy.position.set(sign.x, ground + 1.3, sign.z);
      dummy.updateMatrix();
      poles.setMatrixAt(index, dummy.matrix);
      dummy.rotation.set(0, yaw, 0);
      dummy.position.set(sign.x + sign.nx * 0.05, ground + 2.25, sign.z + sign.nz * 0.05);
      dummy.updateMatrix();
      faces.setMatrixAt(index, dummy.matrix);
      dummy.rotation.set(0, yaw + Math.PI, 0);
      dummy.position.set(sign.x + sign.nx * 0.04, ground + 2.25, sign.z + sign.nz * 0.04);
      dummy.updateMatrix();
      backs.setMatrixAt(index, dummy.matrix);
    });
    group.add(poles, faces, backs);
  }
  poleSigns(stops, stopTexture(), 'stop-sign');
  poleSigns(limits, limitTexture(), 'speed-limit');
  group.userData.counts = { plates: plates.length, stops: stops.length, limits: limits.length };
  return group;
}
