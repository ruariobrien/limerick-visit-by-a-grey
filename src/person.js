import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BODY_TO_ANKLE, clamp, gait, leg } from './gait.js';

const TAU = Math.PI * 2;
const HEAD_HEIGHT = 1.25;
const HEAD_JOINT_Y = 0.421;
const SKULL_CENTER_Y = 0.105;
const SHOULDER_Y = 0.36;
const UPPER_ARM = 0.18;
const FOREARM = 0.17;
const FOREARM_ANGLE = 0.21;
const MAX_DT = 0.1;

const SKINS = [0xf0c7a5, 0xdca47d, 0xbd8058, 0x8f5d40, 0x603f31];
const HAIRS = [0x29211e, 0x51352a, 0x8b5b35, 0xc09a62, 0x8b8b86, 0xa34f32];
const RAINCOATS = [0x536b70, 0x6e7651, 0x805449, 0x4e5d78, 0x8a7355];
const JUMPERS = [0x8b8067, 0x66755f, 0x895f4e, 0x4e5c70, 0x74606d];
const JACKETS = [0x75634e, 0x5c5b55, 0x68705a, 0x8a7356];
const BOTTOMS = [0x414852, 0x5b554d, 0x6b6257, 0x3f4b4a, 0x625461];
const SHOES = [0x332e2b, 0x4b3c32, 0x5b5145, 0x303b40];
const HATS = [0x5c6870, 0x795248, 0x606b52, 0x857057];
const BAGS = [0x8a6a4f, 0x6c7470, 0x956b5c];

function pick(list, random) {
  const index = Math.floor(random() * list.length);
  return list[Math.min(list.length - 1, index)];
}

function approach(value, target, amount) {
  return value + (target - value) * Math.min(1, amount);
}

function wrap(angle) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export function randomLook(random) {
  const scale = 1.32 + random() * 0.18;
  const build = 0.9 + random() * 0.25;
  const skin = random() < 0.65 ? pick(SKINS.slice(0, 2), random) : pick(SKINS, random);
  let hairColour = pick(SKINS.indexOf(skin) < 2 ? HAIRS : [HAIRS[0], HAIRS[1], HAIRS[4]], random);
  const hairStyle = pick(['short', 'bun', 'long', 'bald'], random);
  const top = pick(['raincoat', 'jumper', 'jersey', 'jacket'], random);
  let topColour;
  if (top === 'raincoat') {
    topColour = random() < 0.12 ? 0xe4c43e : pick(RAINCOATS, random);
  } else if (top === 'jumper') {
    topColour = pick(JUMPERS, random);
  } else if (top === 'jersey') {
    topColour = random() < 0.5 ? 0x47734f : 0x9a4c46;
  } else {
    topColour = pick(JACKETS, random);
  }
  const bottom = random() < 0.7 ? 'trousers' : 'skirt';
  const bottomColour = pick(BOTTOMS, random);
  const tights = bottom === 'skirt' && random() < 0.7;
  const footwear = random() < 0.5 ? 'shoes' : 'wellies';
  const shoeColour = pick(SHOES, random);
  const headwear = random() < 0.5 ? 'none' :
    pick(['flat cap', 'bobble hat', 'rain hood'], random);
  if (headwear === 'flat cap' && random() < 0.8) hairColour = HAIRS[4];
  const headwearColour = pick(HATS, random);
  const bag = random() < 0.25;
  const bagSide = random() < 0.5 ? -1 : 1;
  const bagColour = pick(BAGS, random);
  return {
    scale, build, skin, hairColour, hairStyle, top, topColour,
    bottom, bottomColour, tights, footwear, shoeColour,
    headwear, headwearColour, bag, bagSide, bagColour,
    phase: random(), breathPhase: random() * TAU
  };
}

// Every person uses this one material; paint() bakes colour into each vertex.
const personMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true, roughness: 0.85, metalness: 0, side: THREE.DoubleSide, shadowSide: THREE.BackSide
});
const sphereBase = new THREE.SphereGeometry(1, 16, 12);
const boxBase = new THREE.BoxGeometry(1, 1, 1);
const cylinderBase = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true);

function limbBase(length, topRadius, bottomRadius) {
  const points = [];
  for (let i = 0; i <= 5; i++) {
    const angle = -Math.PI / 2 + Math.PI / 2 * i / 5;
    points.push(new THREE.Vector2(
      i === 0 ? 0 : bottomRadius * Math.cos(angle),
      -length + bottomRadius * Math.sin(angle)
    ));
  }
  for (let i = 1; i < 6; i++) {
    const t = i / 6;
    points.push(new THREE.Vector2(
      THREE.MathUtils.lerp(bottomRadius, topRadius, t), -length * (1 - t)
    ));
  }
  for (let i = 0; i <= 5; i++) {
    const angle = Math.PI / 2 * i / 5;
    points.push(new THREE.Vector2(
      i === 5 ? 0 : topRadius * Math.cos(angle), topRadius * Math.sin(angle)
    ));
  }
  return new THREE.LatheGeometry(points, 20);
}

const thighBase = limbBase(0.30, 0.052, 0.043);
const shinBase = limbBase(0.27, 0.043, 0.032);
const upperArmBase = limbBase(UPPER_ARM, 0.043, 0.036);
const forearmBase = limbBase(FOREARM, 0.036, 0.028);

function footBase() {
  const geometry = new THREE.SphereGeometry(1, 16, 12);
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const y = Math.max(positions.getY(i), -0.55);
    const normalized = clamp((y + 0.55) / 1.55 * 2 - 1, -1, 1);
    positions.setXYZ(i,
      positions.getX(i) * 0.052,
      normalized * 0.025 - 0.025,
      positions.getZ(i) * 0.085 - 0.045
    );
  }
  geometry.computeVertexNormals();
  return geometry;
}

const shoeBase = footBase();

// A cap with a high hairline in front and a longer back. It is open at the
// bottom, where the skull and neck fill it, rather than covering the face.
function capBase(rx, ry, rz, back, front = 0.75) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const around = 24;
  const rings = 8;
  for (let j = 0; j <= rings; j++) {
    for (let i = 0; i <= around; i++) {
      const phi = i / around * TAU;
      const frontness = Math.max(0, Math.cos(phi));
      const theta = (back - (back - front) * frontness) * j / rings;
      positions.push(
        rx * Math.sin(theta) * Math.sin(phi),
        ry * Math.cos(theta),
        -rz * Math.sin(theta) * Math.cos(phi)
      );
      uvs.push(i / around, j / rings);
    }
  }
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < around; i++) {
      const a = j * (around + 1) + i;
      const b = a + 1;
      const c = a + around + 1;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function skullBase() {
  const geometry = new THREE.SphereGeometry(1, 24, 18);
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const y = positions.getY(i);
    const z = positions.getZ(i);
    const jaw = 1 - 0.18 * Math.max(0, -y);
    positions.setXYZ(i, x * 0.083 * jaw, y * 0.105, z * 0.090 * jaw);
  }
  geometry.computeVertexNormals();
  return geometry;
}

const skullGeometry = skullBase();

function paint(source, colour, position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1]) {
  const transformed = source.clone();
  transformed.applyMatrix4(new THREE.Matrix4().compose(
    new THREE.Vector3(...position),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
    new THREE.Vector3(...scale)
  ));
  const geometry = transformed.index !== null ? transformed.toNonIndexed() : transformed;
  const color = new THREE.Color(colour);
  const colours = new Float32Array(geometry.getAttribute('position').count * 3);
  for (let i = 0; i < colours.length; i += 3) {
    colours[i] = color.r;
    colours[i + 1] = color.g;
    colours[i + 2] = color.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return geometry;
}

function weight(geometry, bone) {
  const count = geometry.getAttribute('position').count;
  const indices = new Uint16Array(count * 4);
  const weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    indices[i * 4] = bone;
    weights[i * 4] = 1;
  }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  return geometry;
}

function merged(parts) {
  const geometry = mergeGeometries(parts, false);
  geometry.computeBoundingSphere();
  return geometry;
}

function addMesh(parent, geometry, name) {
  const mesh = new THREE.Mesh(geometry, personMaterial);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addSkinned(parent, geometry, bones, name, bindings) {
  const mesh = new THREE.SkinnedMesh(geometry, personMaterial);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  parent.add(mesh);
  const skeleton = new THREE.Skeleton(bones);
  bindings.push({ mesh, skeleton });
  return mesh;
}

function ring(parentParts, colour, y, radius, height, build = 1, zScale = 1) {
  parentParts.push(paint(cylinderBase, colour, [0, y, 0], [0, 0, 0],
    [radius * build, height, radius * build * zScale]));
}

function shade(colour, amount = 0.72) {
  return new THREE.Color(colour).multiplyScalar(amount);
}

const torsoBase = new THREE.LatheGeometry([
  [0, -0.045], [0.112, -0.045], [0.118, -0.02], [0.112, 0.05], [0.102, 0.12],
  [0.108, 0.22], [0.122, 0.30], [0.122, 0.345], [0.100, 0.385],
  [0.060, 0.410], [0, 0.415]
].map(([radius, y]) => new THREE.Vector2(radius, y)), 24);
const coatBase = new THREE.LatheGeometry([
  [0.110, 0.12], [0.134, -0.02], [0.158, -0.14], [0.172, -0.24]
].map(([radius, y]) => new THREE.Vector2(radius, y)), 24);
const skirtBase = new THREE.LatheGeometry([
  [0.104, 0.03], [0.120, -0.04], [0.130, -0.13], [0.142, -0.22]
].map(([radius, y]) => new THREE.Vector2(radius, y)), 24);
const shortSleeveBase = limbBase(0.11, 0.048, 0.044);
const bagHandleBase = new THREE.TorusGeometry(1, 0.12, 6, 16, Math.PI);
const hatBandBase = new THREE.TorusGeometry(1, 0.16, 6, 20);

function makeTorso(look) {
  const build = look.build;
  const top = look.topColour;
  const dark = shade(top);
  const parts = [
    paint(torsoBase, top, [0, 0, 0], [0, 0, 0], [build, 1, 0.75 * build]),
    paint(sphereBase, look.bottomColour, [0, -0.045, 0], [0, 0, 0],
      [0.104 * build, 0.060, 0.080 * build]),
    paint(cylinderBase, look.skin, [0, 0.405, 0], [0, 0, 0],
      [0.042, 0.12, 0.042])
  ];
  ring(parts, dark, -0.036, 0.1185, 0.022, build, 0.75);
  ring(parts, dark, 0.408, 0.056, 0.030, 1, 0.9);
  if (look.top === 'raincoat') {
    parts.push(paint(coatBase, top, [0, 0, 0], [0, 0, 0], [build, 1, build]));
    ring(parts, dark, -0.234, 0.173, 0.014, build, 1);
    parts.push(paint(sphereBase, dark, [0, 0.34, 0.065], [0, 0, 0],
      [0.085 * build, 0.065, 0.035 * build]));
  } else if (look.top === 'jacket') {
    for (const [y, z] of [[0.13, 0.0775], [0.20, 0.0805], [0.27, 0.0885]]) {
      parts.push(paint(sphereBase, dark, [0, y, -z * build], [0, 0, 0], [0.008, 0.008, 0.005]));
    }
  }
  if (look.bottom === 'skirt') {
    parts.push(paint(skirtBase, look.bottomColour, [0, 0, 0], [0, 0, 0],
      [build, 1, 1.05 * build]));
    ring(parts, shade(look.bottomColour), -0.214, 0.142, 0.012, build, 1.05);
  }
  return merged(parts);
}

function makeHead(look) {
  const parts = [
    paint(skullGeometry, look.skin, [0, SKULL_CENTER_Y, 0]),
    paint(sphereBase, look.skin, [0, 0.095, -0.096], [0, 0, 0], [0.011, 0.019, 0.016]),
    paint(sphereBase, 0x8a4a42, [0, 0.058, -0.0765], [0, 0, 0], [0.022, 0.0035, 0.006])
  ];
  for (const side of [-1, 1]) {
    parts.push(paint(sphereBase, look.skin, [side * 0.084, 0.105, 0], [0, 0, 0],
      [0.011, 0.022, 0.013]));
    parts.push(paint(sphereBase, 0x2b2523, [side * 0.032, 0.125, -0.084], [0, 0, 0],
      [0.012, 0.009, 0.006]));
    parts.push(paint(boxBase, look.hairColour, [side * 0.032, 0.153, -0.070],
      [0, 0, -side * 0.10], [0.028, 0.006, 0.014]));
  }
  if (look.hairStyle !== 'bald') {
    const back = look.hairStyle === 'long' ? 2.1 : 1.8;
    parts.push(paint(capBase(0.090, 0.112, 0.098, back, 0.95), look.hairColour,
      [0, SKULL_CENTER_Y, 0]));
    if (look.hairStyle === 'bun') {
      parts.push(paint(sphereBase, look.hairColour, [0, 0.16, 0.06], [0, 0, 0],
        [0.05, 0.05, 0.045]));
    } else if (look.hairStyle === 'long') {
      parts.push(paint(sphereBase, look.hairColour, [0, -0.015, 0.065], [0, 0, 0],
        [0.075, 0.14, 0.025]));
      for (const side of [-1, 1]) {
        parts.push(paint(sphereBase, look.hairColour, [side * 0.052, -0.005, 0.045],
          [0, 0, 0], [0.03, 0.125, 0.025]));
      }
    }
  }
  if (look.headwear === 'flat cap') {
    parts.push(paint(sphereBase, look.headwearColour, [0, 0.180, -0.004], [0.10, 0, 0],
      [0.099, 0.042, 0.112]));
    parts.push(paint(boxBase, look.headwearColour, [0, 0.163, -0.108], [0.22, 0, 0],
      [0.105, 0.010, 0.052]));
  } else if (look.headwear === 'bobble hat') {
    parts.push(paint(capBase(0.098, 0.128, 0.106, 1.5, 1.05), look.headwearColour,
      [0, SKULL_CENTER_Y, 0]));
    parts.push(paint(hatBandBase, shade(look.headwearColour), [0, 0.150, 0],
      [Math.PI / 2 - 0.2, 0, 0], [0.093, 0.101, 0.075]));
    parts.push(paint(sphereBase, look.headwearColour, [0, 0.245, 0.006], [0, 0, 0],
      [0.030, 0.030, 0.030]));
  } else if (look.headwear === 'rain hood') {
    parts.push(paint(capBase(0.098, 0.105, 0.103, 1.9, 0.95), look.headwearColour,
      [0, SKULL_CENTER_Y, 0]));
    parts.push(paint(sphereBase, look.headwearColour, [0, 0.075, 0.07], [0, 0, 0],
      [0.09, 0.10, 0.035]));
    parts.push(paint(sphereBase, shade(look.headwearColour), [0, -0.005, 0],
      [0, 0, 0], [0.058, 0.025, 0.058]));
  }
  return merged(parts);
}

function legColour(look) {
  if (look.bottom === 'trousers') return look.bottomColour;
  return look.tights ? 0x484748 : look.skin;
}

function makeThighGeometry(look) {
  const build = look.build;
  const colour = legColour(look);
  return merged([
    paint(thighBase, colour, [0, 0, 0], [0, 0, 0], [build, 1, build]),
    paint(sphereBase, colour, [0, 0, 0], [0, 0, 0],
      [0.052 * build, 0.052, 0.052 * build]),
    paint(sphereBase, colour, [0, -0.30, 0], [0, 0, 0],
      [0.043 * build, 0.043, 0.043 * build])
  ]);
}

function makeShinGeometry(look) {
  const build = look.build;
  const colour = legColour(look);
  const shoe = look.shoeColour;
  const parts = [
    weight(paint(shinBase, colour, [0, -0.30, 0], [0, 0, 0], [build, 1, build]), 0),
    weight(paint(sphereBase, colour, [0, -0.30, 0], [0, 0, 0],
      [0.043 * build, 0.043, 0.043 * build]), 0)
  ];
  if (look.bottom === 'trousers') {
    parts.push(weight(paint(cylinderBase, shade(colour), [0, -0.535, 0], [0, 0, 0],
      [0.034 * build, 0.018, 0.034 * build]), 0));
  }
  if (look.footwear === 'wellies') {
    parts.push(weight(paint(cylinderBase, shoe, [0, -0.50, 0], [0, 0, 0],
      [0.047 * build, 0.14, 0.047 * build]), 0));
    parts.push(weight(paint(cylinderBase, shade(shoe), [0, -0.43, 0], [0, 0, 0],
      [0.049 * build, 0.018, 0.049 * build]), 0));
  }
  parts.push(
    weight(paint(shoeBase, shoe, [0, -0.57, 0], [0, 0, 0], [build, 1, build]), 1),
    weight(paint(sphereBase, shoe, [0, -0.57, 0], [0, 0, 0],
      [0.034 * build, 0.034, 0.034 * build]), 1),
    weight(paint(sphereBase, shade(shoe, 0.55), [0, -0.612, -0.04], [0, 0, 0],
      [0.052 * build, 0.008, 0.085 * build]), 1)
  );
  return merged(parts);
}

function makeArmGeometry(look, withBag) {
  const longSleeve = look.top !== 'jersey';
  const sleeve = longSleeve ? look.topColour : look.skin;
  const dark = shade(look.topColour);
  const upper = [];
  const fore = [];
  const hand = [];
  if (longSleeve) {
    upper.push(weight(paint(upperArmBase, sleeve), 0));
  } else {
    upper.push(weight(paint(upperArmBase, look.skin), 0));
    upper.push(weight(paint(shortSleeveBase, look.topColour), 0));
    upper.push(weight(paint(cylinderBase, dark, [0, -0.11, 0], [0, 0, 0],
      [0.047, 0.018, 0.047]), 0));
  }
  upper.push(weight(paint(sphereBase, sleeve, [0, 0, 0], [0, 0, 0],
    [0.043, 0.043, 0.043]), 0));
  fore.push(weight(paint(forearmBase, sleeve, [0, -UPPER_ARM, 0],
    [FOREARM_ANGLE, 0, 0]), 1));
  fore.push(weight(paint(sphereBase, sleeve, [0, -UPPER_ARM, 0], [0, 0, 0],
    [0.040, 0.040, 0.040]), 1));
  if (longSleeve) {
    fore.push(weight(paint(cylinderBase, dark,
      [0, -0.333, -0.032], [FOREARM_ANGLE, 0, 0], [0.040, 0.022, 0.040]), 1));
  }
  hand.push(
    weight(paint(sphereBase, look.skin, [0, -0.39, -0.05], [FOREARM_ANGLE, 0, 0],
      [0.038, 0.052, 0.027]), 2),
    weight(paint(sphereBase, look.skin, [0, -0.365, -0.078], [FOREARM_ANGLE, 0, 0],
      [0.018, 0.030, 0.018]), 2)
  );
  if (withBag) {
    hand.push(
      weight(paint(boxBase, look.bagColour, [0, -0.535, -0.05], [0, 0, 0],
        [0.11, 0.14, 0.05]), 2),
      weight(paint(bagHandleBase, shade(look.bagColour), [0, -0.46, -0.05],
        [0, 0, 0], [0.045, 0.045, 0.045]), 2)
    );
  }
  return merged([...upper, ...fore, ...hand]);
}

function scratchAngles(build) {
  const du = 0.095 - 0.118 * build;
  const dv = 0.268;
  const distance = Math.hypot(du, dv);
  const reach = FOREARM + 0.05;
  const alpha = Math.atan2(du, -dv);
  const offset = Math.acos(clamp(
    (UPPER_ARM * UPPER_ARM + distance * distance - reach * reach) /
      (2 * UPPER_ARM * distance), -1, 1
  ));
  const theta = wrap(alpha - offset);
  const fx = du - UPPER_ARM * Math.sin(theta);
  const fy = dv + UPPER_ARM * Math.cos(theta);
  const phi = wrap(Math.atan2(fx, -fy) - theta);
  return [theta, phi];
}

export function createPerson(look) {
  const group = new THREE.Group();
  group.name = 'person';
  group.scale.setScalar(look.scale);
  const body = new THREE.Group();
  body.name = 'body';
  group.add(body);
  const chest = new THREE.Group();
  chest.name = 'chest';
  body.add(chest);
  const bindings = [];

  addMesh(chest, makeTorso(look), 'torso');
  const head = new THREE.Group();
  head.name = 'head';
  head.position.y = HEAD_JOINT_Y;
  chest.add(head);
  addMesh(head, makeHead(look), 'head');

  const hips = [];
  const knees = [];
  const ankles = [];
  const thighGeometry = makeThighGeometry(look);
  const shinGeometry = makeShinGeometry(look);
  for (const side of [-1, 1]) {
    const label = side < 0 ? 'left' : 'right';
    const hip = new THREE.Group();
    hip.name = `${label}-hip`;
    hip.position.x = side * 0.056 * look.build;
    body.add(hip);
    addMesh(hip, thighGeometry, `${label}-thigh`);
    const knee = new THREE.Bone();
    knee.name = `${label}-knee`;
    knee.position.y = -0.30;
    hip.add(knee);
    const ankle = new THREE.Bone();
    ankle.name = `${label}-ankle`;
    ankle.position.y = -0.27;
    knee.add(ankle);
    addSkinned(hip, shinGeometry, [knee, ankle], `${label}-shin`, bindings);
    hips.push(hip);
    knees.push(knee);
    ankles.push(ankle);
  }

  const bagSide = look.bagSide ?? 1;
  const armGeometry = makeArmGeometry(look, false);
  const bagGeometry = look.bag ? makeArmGeometry(look, true) : null;
  const shoulders = [];
  const elbows = [];
  const wrists = [];
  for (const side of [-1, 1]) {
    const label = side < 0 ? 'left' : 'right';
    const shoulder = new THREE.Bone();
    shoulder.name = `${label}-shoulder`;
    shoulder.position.set(side * 0.118 * look.build, SHOULDER_Y - 0.022, 0);
    chest.add(shoulder);
    const elbow = new THREE.Bone();
    elbow.name = `${label}-elbow`;
    elbow.position.y = -UPPER_ARM;
    shoulder.add(elbow);
    const wrist = new THREE.Bone();
    wrist.name = `${label}-wrist`;
    wrist.position.set(0, -FOREARM * Math.cos(FOREARM_ANGLE),
      -FOREARM * Math.sin(FOREARM_ANGLE));
    elbow.add(wrist);
    const geometry = look.bag && bagSide === side ? bagGeometry : armGeometry;
    addSkinned(shoulder, geometry, [shoulder, elbow, wrist], `${label}-arm`, bindings);
    shoulders.push(shoulder);
    elbows.push(elbow);
    wrists.push(wrist);
  }

  group.updateMatrixWorld(true);
  for (const { mesh, skeleton } of bindings) mesh.bind(skeleton);

  const gaitState = {};
  const leftPose = {};
  const rightPose = {};
  const gestureSide = look.bag ? -bagSide : bagSide;
  const scratch = scratchAngles(look.build);
  const scratchPose = [-0.12, 0, gestureSide * scratch[0],
    0, 0, gestureSide * scratch[1], 0, 0, 0];
  let phase = look.phase ?? 0;
  let breathPhase = look.breathPhase ?? 0;
  let wavePhase = breathPhase;
  let smoothYaw = 0;
  let waveWeight = 0;
  let startleWeight = 0;
  let scratchWeight = 0;
  let startleAge = 1;
  let lastGesture = null;

  function update(dt, speed, gesture, headYaw) {
    const step = Number.isFinite(dt) ? clamp(dt, 0, MAX_DT) : 0;
    const targetSpeed = Number.isFinite(speed) ? Math.max(0, speed) : 0;
    const localSpeed = targetSpeed / look.scale;
    gait(localSpeed, gaitState);
    const walk = clamp(localSpeed / 0.6, 0, 1);
    const phaseStep = gaitState.rate * step;
    if (Number.isFinite(phaseStep)) phase = (phase + (phaseStep % 1)) % 1;
    breathPhase = (breathPhase + step * TAU / 4) % TAU;
    wavePhase = (wavePhase + step * TAU * 1.8) % TAU;

    const requested = gesture || null;
    if (requested !== lastGesture) {
      if (requested === 'startle') startleAge = 0;
      lastGesture = requested;
    }
    if (requested === 'startle') startleAge += step;
    const blend = step / 0.25;
    waveWeight = approach(waveWeight, requested === 'wave' ? 1 : 0, blend);
    scratchWeight = approach(scratchWeight, requested === 'scratch' ? 1 : 0, blend);
    const startleActive = requested === 'startle' && startleAge < 0.4;
    startleWeight = approach(startleWeight, startleActive ? 1 : 0, blend);
    const startlePulse = startleWeight *
      Math.sin(Math.PI * clamp(startleAge / 0.4, 0, 1));

    const idle = 1 - walk;
    const breath = Math.sin(breathPhase) * idle;
    chest.position.set(
      0.006 * Math.sin(breathPhase * 0.5) * idle,
      0.004 * breath + 0.025 * startlePulse,
      0.055 * startlePulse
    );
    chest.rotation.set(-0.025 * walk,
      0.035 * walk * Math.cos(TAU * phase), 0.012 * breath);
    chest.scale.setScalar(1 + 0.008 * breath);

    body.position.y = gaitState.drop + BODY_TO_ANKLE;
    leg(phase, gaitState, 0, leftPose);
    leg(phase + 0.5, gaitState, 0, rightPose);
    for (let i = 0; i < 2; i++) {
      const pose = i === 0 ? leftPose : rightPose;
      hips[i].rotation.x = pose.h;
      knees[i].rotation.x = pose.k;
      ankles[i].rotation.x = -(pose.h + pose.k);
    }

    const armSwing = 0.38 * walk * Math.cos(TAU * phase);
    const wavePose = [-0.2, 0, gestureSide * 2.35, 0.35, 0,
      gestureSide * 0.15, 0, 0, 0.45 * Math.sin(wavePhase)];
    const applyArm = (side, base, startle) => {
      const total = (side === gestureSide ? waveWeight + scratchWeight : 0) + startleWeight;
      const normal = total > 1 ? 1 / total : 1;
      const wave = (side === gestureSide ? waveWeight : 0) * normal;
      const startleAmount = startleWeight * normal;
      const scratchAmount = (side === gestureSide ? scratchWeight : 0) * normal;
      const baseAmount = Math.max(0, 1 - wave - startleAmount - scratchAmount);
      const pose = base.map((value, index) => value * baseAmount + startle[index] * startleAmount);
      if (side === gestureSide) {
        for (let i = 0; i < pose.length; i++) {
          pose[i] += wavePose[i] * wave + scratchPose[i] * scratchAmount;
        }
      }
      return pose;
    };
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const base = [side * armSwing, 0, side * (0.12 + 0.008 * Math.sin(breathPhase)),
        0.12 + 0.15 * walk, 0, 0, 0, 0, 0];
      const startle = [-0.3, 0, side * 2.15, 0.3, 0, 0, 0, 0, 0];
      const pose = applyArm(side, base, startle);
      shoulders[i].rotation.set(pose[0], pose[1], pose[2]);
      elbows[i].rotation.set(pose[3], pose[4], pose[5]);
      wrists[i].rotation.set(pose[6], pose[7], pose[8]);
    }

    const targetYaw = clamp(Number.isFinite(headYaw) ? headYaw : 0, -1.1, 1.1);
    smoothYaw += (targetYaw - smoothYaw) * (1 - Math.exp(-step / 0.12));
    head.rotation.set(-chest.rotation.x,
      clamp(smoothYaw - chest.rotation.y, -1.1, 1.1),
      -gestureSide * 0.18 * scratchWeight + 0.015 * breath);
  }

  update(0, 0, null, 0);
  group.updateMatrixWorld(true);
  return { group, headHeight: HEAD_HEIGHT * look.scale, update };
}
