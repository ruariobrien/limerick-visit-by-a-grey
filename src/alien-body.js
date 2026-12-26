import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const HEAD_BASE_HEIGHT = 1.02;
const SKULL_CENTER_HEIGHT = 1.265;
const SKULL_Y_RADIUS = 0.185;
const EYE_HEIGHT = 1.22;

function smoothstep(edge0, edge1, value) {
  const t = THREE.MathUtils.clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function makeMottlingTexture() {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hash = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263);
      const value = 225 + ((hash >>> 0) % 31);
      const offset = (y * size + x) * 4;
      data[offset] = value;
      data[offset + 1] = value;
      data[offset + 2] = value;
      data[offset + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.name = 'alien-skin-mottling';
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function bakedGeometry(geometry, matrix) {
  const result = geometry.clone();
  result.applyMatrix4(matrix);
  return result;
}

function transformedGeometry(
  geometry,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = [1, 1, 1]
) {
  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(...position),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
    new THREE.Vector3(...scale)
  );
  return bakedGeometry(geometry, matrix);
}

function addMergedMesh(parent, parts, material, name) {
  const geometries = parts.map(part => {
    let geometry = part.clone();
    if (geometry.index !== null) geometry = geometry.toNonIndexed();
    return geometry;
  });
  const geometry = mergeGeometries(geometries, false);
  if (geometry === null) throw new Error(`Could not merge alien geometry: ${name}`);
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function makeJointBall(radius, position = [0, 0, 0]) {
  return transformedGeometry(new THREE.SphereGeometry(radius, 24, 16), position);
}

// The segment runs from its top joint at y=0 to its bottom joint at y=-length.
// Rounded caps extend past both joint centres, and the joint balls fill the bend.
// An optional calf radius makes a soft bulge one quarter of the way down.
function makeLimbGeometry(length, topRadius = 0.03, bottomRadius = 0.02, calfRadius = 0) {
  if (![length, topRadius, bottomRadius, calfRadius].every(value => Number.isFinite(value)) ||
      length <= 0 || topRadius <= 0 || bottomRadius <= 0 || calfRadius < 0) {
    throw new Error('Limb dimensions must be finite and positive.');
  }
  const points = [];
  const capSteps = 6;
  const sideSteps = calfRadius > 0 ? 16 : 5;
  for (let i = 0; i <= capSteps; i++) {
    const angle = -Math.PI / 2 + (Math.PI / 2) * (i / capSteps);
    const radius = i === 0 ? 0 : bottomRadius * Math.cos(angle);
    points.push(new THREE.Vector2(radius, -length + bottomRadius * Math.sin(angle)));
  }
  for (let i = 1; i < sideSteps; i++) {
    const t = i / sideSteps;
    const fromTop = 1 - t;
    let radius = THREE.MathUtils.lerp(bottomRadius, topRadius, t);
    if (calfRadius > 0) {
      const influence = Math.max(0, 1 - Math.abs(fromTop - 0.25) / 0.25);
      const softInfluence = influence * influence * (3 - 2 * influence);
      radius = THREE.MathUtils.lerp(radius, calfRadius, softInfluence);
    }
    points.push(new THREE.Vector2(radius, -length * fromTop));
  }
  for (let i = 0; i <= capSteps; i++) {
    const angle = (Math.PI / 2) * (i / capSteps);
    const radius = i === capSteps ? 0 : topRadius * Math.cos(angle);
    points.push(new THREE.Vector2(radius, topRadius * Math.sin(angle)));
  }
  return new THREE.LatheGeometry(points, 32);
}

function makeFootGeometry() {
  const geometry = new THREE.SphereGeometry(1, 24, 16);
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    // Flatten the bottom while retaining a rounded toe, heel and instep.
    const y = Math.max(positions.getY(i), -0.55);
    const normalizedY = THREE.MathUtils.clamp(((y + 0.55) / 1.55) * 2 - 1, -1, 1);
    positions.setXYZ(
      i,
      positions.getX(i) * 0.045,
      normalizedY * 0.025 - 0.025,
      positions.getZ(i) * 0.085 - 0.05
    );
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

// Coincident sphere vertices occur at the UV seam and poles. Averaging their
// normals keeps the recomputed skull shading continuous across those seams.
function smoothCoincidentNormals(geometry) {
  const positions = geometry.getAttribute('position');
  const normals = geometry.getAttribute('normal');
  const groups = new Map();
  for (let i = 0; i < positions.count; i++) {
    const key = [
      Math.round(positions.getX(i) * 1000000),
      Math.round(positions.getY(i) * 1000000),
      Math.round(positions.getZ(i) * 1000000)
    ].join(',');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(i);
  }
  for (const indices of groups.values()) {
    if (indices.length < 2) continue;
    const sum = new THREE.Vector3();
    for (const index of indices) {
      sum.x += normals.getX(index);
      sum.y += normals.getY(index);
      sum.z += normals.getZ(index);
    }
    if (sum.lengthSq() < 1e-12) continue;
    sum.normalize();
    for (const index of indices) normals.setXYZ(index, sum.x, sum.y, sum.z);
  }
  normals.needsUpdate = true;
}

function makeSkullGeometry() {
  const geometry = new THREE.SphereGeometry(1, 48, 36);
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const y = positions.getY(i);
    const z = positions.getZ(i);
    const t = (1 - y) / 2;
    const s = smoothstep(0.4, 1, t);
    positions.setXYZ(
      i,
      x * 0.15 * (1 - 0.55 * s),
      y * SKULL_Y_RADIUS,
      z * 0.16 * (1 - 0.4 * s)
    );
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  smoothCoincidentNormals(geometry);
  return geometry;
}

// Invert the front half of the skull deformation to place facial details on
// the actual surface rather than on an approximate ellipsoid.
function skullRawPoint(x, height) {
  const unitY = (height - SKULL_CENTER_HEIGHT) / SKULL_Y_RADIUS;
  const t = (1 - unitY) / 2;
  const s = smoothstep(0.4, 1, t);
  const xRadius = 0.15 * (1 - 0.55 * s);
  const zRadius = 0.16 * (1 - 0.4 * s);
  const unitX = THREE.MathUtils.clamp(x / xRadius, -1, 1);
  const unitZ = -Math.sqrt(Math.max(0, 1 - unitX * unitX - unitY * unitY));
  return new THREE.Vector3(x, height - HEAD_BASE_HEIGHT, unitZ * zRadius);
}

function skullNormal(x, height) {
  const epsilon = 0.0005;
  const tangentX = skullRawPoint(x + epsilon, height)
    .sub(skullRawPoint(x - epsilon, height));
  const tangentY = skullRawPoint(x, height + epsilon)
    .sub(skullRawPoint(x, height - epsilon));
  return tangentY.cross(tangentX).normalize();
}

function skullSurfacePoint(x, height, lift = 0) {
  const point = skullRawPoint(x, height);
  if (lift !== 0) point.addScaledVector(skullNormal(x, height), lift);
  return point;
}

function makeEyeBaseGeometry() {
  const geometry = new THREE.SphereGeometry(1, 32, 24);
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const y = positions.getY(i);
    const z = positions.getZ(i);
    const ax = Math.min(1, Math.abs(x));
    // This inverse-square-root remap makes the cross-section taper linearly
    // into each corner, giving the ellipsoid a slightly almond-shaped point.
    const pointedX = Math.sign(x) * (1 - Math.sqrt(Math.max(0, 1 - ax)));
    positions.setXYZ(
      i,
      pointedX * 0.062,
      y * 0.042 * (1 - 0.10 * ax * ax),
      z * 0.026 * (1 - 0.16 * ax * ax)
    );
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  smoothCoincidentNormals(geometry);
  return geometry;
}

function eyeMatrix(side) {
  const position = new THREE.Vector3(side * 0.064, 1.23 - HEAD_BASE_HEIGHT, -0.108);
  const rotation = new THREE.Euler(
    0,
    side === 1 ? -0.45 : 0.45,
    side === 1 ? 0.45 : -0.45
  );
  return new THREE.Matrix4().compose(
    position,
    new THREE.Quaternion().setFromEuler(rotation),
    new THREE.Vector3(1, 1, 1)
  );
}

export function createAlienBody() {
  const group = new THREE.Group();
  group.name = 'alien-body';

  const skinMaterial = new THREE.MeshPhysicalMaterial({
    name: 'alien-skin',
    color: 0x9aa39b,
    map: makeMottlingTexture(),
    roughness: 0.55,
    metalness: 0,
    clearcoat: 0.25,
    clearcoatRoughness: 0.35,
    side: THREE.FrontSide
  });
  const eyeMaterial = new THREE.MeshPhysicalMaterial({
    name: 'alien-glossy-black-eyes',
    color: 0x050607,
    roughness: 0.05,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    side: THREE.FrontSide
  });
  const highlightMaterial = new THREE.MeshBasicMaterial({
    name: 'alien-eye-highlights',
    color: 0xffffff,
    side: THREE.FrontSide
  });
  const darkMaterial = new THREE.MeshStandardMaterial({
    name: 'alien-nostrils-and-smile',
    color: 0x28312c,
    roughness: 0.75,
    side: THREE.FrontSide
  });

  const body = new THREE.Group();
  body.name = 'body';
  body.position.set(0, 0.62, 0);
  group.add(body);

  const pelvis = transformedGeometry(
    new THREE.SphereGeometry(1, 32, 24),
    [0, 0, 0],
    [0, 0, 0],
    [0.075, 0.045, 0.05]
  );
  addMergedMesh(body, [pelvis], skinMaterial, 'pelvis');

  const chest = new THREE.Group();
  chest.name = 'chest';
  chest.position.set(0, 0.70 - 0.62, 0);
  body.add(chest);

  const torsoCurve = new THREE.SplineCurve([
    [0.565, 0], [0.575, 0.045], [0.60, 0.075], [0.64, 0.088],
    [0.70, 0.082], [0.78, 0.070], [0.88, 0.095], [0.94, 0.128],
    [0.975, 0.122], [0.995, 0.085], [1.02, 0.04]
  ].map(([height, radius]) => new THREE.Vector2(radius, height - 0.70)));
  // Spline interpolation can overshoot at the ends; keep the lathe profile
  // closed and non-negative while retaining at least 40 samples.
  const torsoProfile = torsoCurve.getPoints(64).map(point =>
    new THREE.Vector2(Math.max(0, point.x), point.y)
  );
  const torso = new THREE.LatheGeometry(torsoProfile, 64);
  torso.scale(1, 1, 0.65);
  addMergedMesh(chest, [torso], skinMaterial, 'torso');

  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, HEAD_BASE_HEIGHT - 0.70, 0);
  chest.add(head);

  const headParts = new THREE.Group();
  headParts.name = 'head-parts';
  head.add(headParts);

  const neck = bakedGeometry(
    makeLimbGeometry(0.11, 0.034, 0.042),
    new THREE.Matrix4().makeRotationX(Math.PI)
  );
  const skull = transformedGeometry(
    makeSkullGeometry(),
    [0, SKULL_CENTER_HEIGHT - HEAD_BASE_HEIGHT, 0]
  );
  addMergedMesh(headParts, [neck, skull], skinMaterial, 'neck-and-skull');

  const eyeBase = makeEyeBaseGeometry();
  const eyeParts = [];
  const highlightParts = [];
  const lidParts = [];
  for (const side of [-1, 1]) {
    const matrix = eyeMatrix(side);
    eyeParts.push(bakedGeometry(eyeBase, matrix));
    const lid = eyeBase.clone().scale(1.12, 1.12, 1.12);
    lidParts.push(bakedGeometry(lid, matrix));

    const localHighlight = new THREE.Matrix4().compose(
      new THREE.Vector3(-side * 0.012, 0.010, -0.023),
      new THREE.Quaternion(),
      new THREE.Vector3(0.007, 0.005, 0.003)
    );
    const highlightMatrix = matrix.clone().multiply(localHighlight);
    highlightParts.push(bakedGeometry(
      new THREE.SphereGeometry(1, 16, 12), highlightMatrix
    ));
  }
  addMergedMesh(headParts, eyeParts, eyeMaterial, 'eyes');
  addMergedMesh(headParts, highlightParts, highlightMaterial, 'eye-highlights');

  const lids = new THREE.Group();
  lids.name = 'lids';
  lids.visible = false;
  headParts.add(lids);
  addMergedMesh(lids, lidParts, skinMaterial, 'eyelids');

  const darkParts = [];
  for (const side of [-1, 1]) {
    const x = side * 0.022;
    const height = 1.165;
    const point = skullSurfacePoint(x, height, 0.001);
    const normal = skullNormal(x, height);
    const quaternion = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1), normal
    );
    const matrix = new THREE.Matrix4().compose(
      point, quaternion, new THREE.Vector3(0.0045, 0.003, 0.0018)
    );
    darkParts.push(bakedGeometry(new THREE.SphereGeometry(1, 16, 12), matrix));
  }

  const mouthPoints = [];
  for (let i = 0; i <= 10; i++) {
    const u = i / 10;
    const x = -0.032 + 0.064 * u;
    const height = 1.125 + 0.010 * Math.pow(x / 0.032, 2) + 0.002 * (u - 0.5);
    mouthPoints.push(skullSurfacePoint(x, height, 0.0012));
  }
  const mouthCurve = new THREE.CatmullRomCurve3(mouthPoints, false, 'centripetal');
  darkParts.push(new THREE.TubeGeometry(mouthCurve, 32, 0.0025, 8, false));
  for (const point of [mouthPoints[0], mouthPoints[mouthPoints.length - 1]]) {
    darkParts.push(bakedGeometry(
      new THREE.SphereGeometry(0.0025, 12, 8),
      new THREE.Matrix4().makeTranslation(point.x, point.y, point.z)
    ));
  }
  addMergedMesh(headParts, darkParts, darkMaterial, 'nostrils-and-smile');

  function makeSide(side) {
    const label = side < 0 ? 'left' : 'right';
    const shoulder = new THREE.Group();
    shoulder.name = `${label}-shoulder`;
    shoulder.position.set(side * 0.135, 0.98 - 0.70, 0);
    chest.add(shoulder);

    const elbow = new THREE.Group();
    elbow.name = `${label}-elbow`;
    elbow.position.set(0, -0.24, 0);
    shoulder.add(elbow);

    addMergedMesh(shoulder, [
      makeLimbGeometry(0.24, 0.030, 0.022),
      makeJointBall(0.030)
    ], skinMaterial, `${label}-upper-arm`);

    const fingers = [];
    const fingerX = [-0.018, -0.006, 0.006, 0.018];
    const fingerLengths = [0.085, 0.095, 0.09, 0.082];
    for (let i = 0; i < 4; i++) {
      fingers.push(transformedGeometry(
        makeLimbGeometry(fingerLengths[i], 0.0055, 0.0035),
        [fingerX[i], -0.265, 0]
      ));
    }
    addMergedMesh(elbow, [
      makeLimbGeometry(0.22, 0.022, 0.015),
      makeJointBall(0.022),
      makeJointBall(0.015, [0, -0.22, 0]),
      transformedGeometry(
        new THREE.SphereGeometry(1, 24, 16),
        [0, -0.245, 0],
        [0, 0, 0],
        [0.026, 0.032, 0.014]
      ),
      ...fingers
    ], skinMaterial, `${label}-forearm-hand`);

    const hip = new THREE.Group();
    hip.name = `${label}-hip`;
    hip.position.set(side * 0.06, 0, 0);
    body.add(hip);

    const knee = new THREE.Group();
    knee.name = `${label}-knee`;
    knee.position.set(0, -0.30, 0);
    hip.add(knee);

    const ankle = new THREE.Group();
    ankle.name = `${label}-ankle`;
    ankle.position.set(0, -0.27, 0);
    knee.add(ankle);

    addMergedMesh(hip, [
      makeLimbGeometry(0.30, 0.038, 0.027),
      makeJointBall(0.038)
    ], skinMaterial, `${label}-thigh`);
    addMergedMesh(knee, [
      makeLimbGeometry(0.27, 0.027, 0.018, 0.030),
      makeJointBall(0.027)
    ], skinMaterial, `${label}-shin`);
    addMergedMesh(ankle, [
      makeFootGeometry(),
      makeJointBall(0.018)
    ], skinMaterial, `${label}-foot`);

    return { shoulder, elbow, hip, knee, ankle };
  }

  const left = makeSide(-1);
  const right = makeSide(1);

  group.traverse(object => {
    if (object.isMesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });

  return {
    group,
    joints: { body, chest, head, headParts, lids, left, right },
    eyeHeight: EYE_HEIGHT
  };
}
