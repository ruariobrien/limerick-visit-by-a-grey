import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { Water } from 'three/addons/objects/Water.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const SUN_ELEVATION = THREE.MathUtils.degToRad(24);
const SUN_HORIZONTAL = Math.cos(SUN_ELEVATION) / Math.SQRT2;

const SKY_SCALE = 10000;
const WATER_LEVEL = -3.2;
const WATER_TEXTURE_SIZE = 512;
const SHADOW_CAMERA_SIZE = 180;
const SHADOW_MAP_SIZE = 4096;
const SHADOW_DISTANCE = 180;
const AREA_EPSILON = 1e-8;
const WORLD_UP = new THREE.Vector3(0, 1, 0);

function cleanRing(ring) {
  if (!Array.isArray(ring) || ring.length < 3) return [];

  const points = [];
  for (const point of ring) {
    if (!Array.isArray(point) || point.length < 2) return [];
    const x = point[0];
    const z = point[1];
    if (typeof x !== 'number' || typeof z !== 'number') return [];
    if (!Number.isFinite(x) || !Number.isFinite(z)) {
      throw new Error('Water polygon coordinates must be finite numbers.');
    }
    const previous = points[points.length - 1];
    if (!previous || x !== previous[0] || z !== previous[1]) {
      points.push([x, z]);
    }
  }

  if (points.length > 1) {
    const first = points[0];
    const last = points[points.length - 1];
    if (first[0] === last[0] && first[1] === last[1]) points.pop();
  }

  return points.length >= 3 ? points : [];
}

function signedArea(ring) {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area / 2;
}

function orientedRing(ring, hole) {
  const area = signedArea(ring);
  if (!Number.isFinite(area)) throw new Error('Water polygon area must be finite.');
  if (Math.abs(area) <= AREA_EPSILON) return null;
  if ((!hole && area < 0) || (hole && area > 0)) return ring.slice().reverse();
  return ring;
}

function traceRing(path, ring) {
  for (let i = 0; i < ring.length; i++) {
    // ShapeGeometry uses XY; negating z preserves the map's east/south axes.
    const x = ring[i][0];
    const y = -ring[i][1];
    if (i === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  }
  path.closePath();
}

function isUsableGeometry(geometry) {
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  if (!position || !index || position.count === 0 || index.count === 0) return false;
  if (!geometry.getAttribute('normal') || !geometry.getAttribute('uv')) return false;
  for (let i = 0; i < position.array.length; i++) {
    if (!Number.isFinite(position.array[i])) {
      throw new Error('Water geometry contains non-finite positions.');
    }
  }
  return true;
}

function createWaterGeometry(water) {
  const geometries = [];
  const records = Array.isArray(water) ? water : [];

  for (const record of records) {
    if (record == null || typeof record !== 'object') continue;
    const outer = orientedRing(cleanRing(record.p), false);
    if (!outer) continue;

    const shape = new THREE.Shape();
    traceRing(shape, outer);

    if (Array.isArray(record.holes)) {
      for (const hole of record.holes) {
        const orientedHole = orientedRing(cleanRing(hole), true);
        if (!orientedHole) continue;
        const path = new THREE.Path();
        traceRing(path, orientedHole);
        shape.holes.push(path);
      }
    }

    let geometry;
    try {
      geometry = new THREE.ShapeGeometry(shape);
    } catch {
      continue;
    }
    if (!isUsableGeometry(geometry)) {
      geometry.dispose();
      continue;
    }
    geometries.push(geometry);
  }

  if (geometries.length === 0) return null;
  const merged = mergeGeometries(geometries, false);
  for (const geometry of geometries) geometry.dispose();
  if (!merged) return null;
  merged.computeBoundingSphere();
  return merged;
}

function encodeNormal(value) {
  return Math.round(THREE.MathUtils.clamp(value * 0.5 + 0.5, 0, 1) * 255);
}

function createWaterNormalTexture() {
  const size = WATER_TEXTURE_SIZE;
  const data = new Uint8Array(size * size * 4);
  const tau = Math.PI * 2;
  const waves = [
    { x: 5, z: 3, amplitude: 0.012, phase: 0.3 },
    { x: -9, z: 7, amplitude: 0.008, phase: 1.9 },
    { x: 17, z: -6, amplitude: 0.005, phase: 4.2 },
    { x: 11, z: 23, amplitude: 0.004, phase: 2.7 },
    { x: -31, z: 14, amplitude: 0.003, phase: 5.1 },
    { x: 38, z: 27, amplitude: 0.0022, phase: 0.9 },
    { x: -22, z: -47, amplitude: 0.0018, phase: 3.4 },
    { x: 59, z: -18, amplitude: 0.0014, phase: 2.2 }
  ];

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      let slopeX = 0;
      let slopeZ = 0;

      // Analytic derivatives of periodic sine waves avoid edge seams.
      for (const wave of waves) {
        const angle = tau * (wave.x * u + wave.z * v) + wave.phase;
        const derivative = wave.amplitude * tau * Math.cos(angle);
        slopeX += derivative * wave.x;
        slopeZ += derivative * wave.z;
      }

      const normalX = -slopeX * 0.22;
      const normalZ = -slopeZ * 0.22;
      const inverseLength = 1 / Math.hypot(normalX, 1, normalZ);
      const offset = (y * size + x) * 4;

      // Water.js samples world-space xzy: red=x, green=z, blue=up.
      data[offset] = encodeNormal(normalX * inverseLength);
      data[offset + 1] = encodeNormal(normalZ * inverseLength);
      data[offset + 2] = encodeNormal(inverseLength);
      data[offset + 3] = 255;
    }
  }

  const texture = new THREE.DataTexture(
    data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType
  );
  texture.name = 'procedural-water-normals';
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function createSky(sunDirection) {
  const sky = new Sky();
  sky.name = 'sky';
  sky.scale.setScalar(SKY_SCALE);
  sky.frustumCulled = false;

  const uniforms = sky.material.uniforms;
  uniforms.rayleigh.value = 1.6;
  uniforms.mieCoefficient.value = 0.004;
  uniforms.mieDirectionalG.value = 0.8;
  uniforms.sunPosition.value.copy(sunDirection);
  uniforms.cloudCoverage.value = 0.38;
  uniforms.cloudDensity.value = 0.5;
  uniforms.cloudElevation.value = 0.5;
  uniforms.cloudScale.value = 0.00025;
  uniforms.cloudSpeed.value = 0.00004;
  uniforms.time.value = 0;
  uniforms.showSunDisc.value = 1;
  return sky;
}

function createSun() {
  const sun = new THREE.DirectionalLight(0xffc27a, 5.2);
  sun.name = 'sun';
  sun.castShadow = true;
  sun.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);

  const camera = sun.shadow.camera;
  camera.left = -SHADOW_CAMERA_SIZE / 2;
  camera.right = SHADOW_CAMERA_SIZE / 2;
  camera.top = SHADOW_CAMERA_SIZE / 2;
  camera.bottom = -SHADOW_CAMERA_SIZE / 2;
  camera.near = 1;
  camera.far = SHADOW_DISTANCE * 2;
  camera.updateProjectionMatrix();

  sun.shadow.bias = -0.00015;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 3;
  return sun;
}

function createWater(city, sunDirection) {
  const geometry = createWaterGeometry(city?.water);
  if (!geometry) return null;

  const water = new Water(geometry, {
    textureWidth: WATER_TEXTURE_SIZE,
    textureHeight: WATER_TEXTURE_SIZE,
    waterNormals: createWaterNormalTexture(),
    sunDirection: sunDirection.clone(),
    sunColor: 0xffe0b0,
    waterColor: 0x173b36,
    distortionScale: 1.6,
    fog: true,
    side: THREE.FrontSide
  });
  water.name = 'river';
  water.material.uniforms.size.value = 3;
  // The mesh rotation, rather than baked vertices, puts the XY water plane at y=-3.2.
  water.rotation.x = -Math.PI / 2;
  water.position.y = WATER_LEVEL;
  water.receiveShadow = true;
  return water;
}

export function createEnvironment(scene, renderer, city) {
  // This vector points from the city towards the south-west sun.
  const sunDirection = new THREE.Vector3(
    -SUN_HORIZONTAL,
    Math.sin(SUN_ELEVATION),
    SUN_HORIZONTAL
  ).normalize();
  const shadowRight = new THREE.Vector3().crossVectors(WORLD_UP, sunDirection).normalize();
  const shadowUp = new THREE.Vector3().crossVectors(sunDirection, shadowRight).normalize();
  const shadowTexelSize = SHADOW_CAMERA_SIZE / SHADOW_MAP_SIZE;
  const desiredLightPosition = new THREE.Vector3();

  const sky = createSky(sunDirection);
  const lightingScene = new THREE.Scene();
  lightingScene.add(sky);

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const skyUniforms = sky.material.uniforms;
  let lightingTarget;
  skyUniforms.showSunDisc.value = 0;
  try {
    // The sky box is 10000 units wide, so the default far plane is too short.
    lightingTarget = pmremGenerator.fromScene(lightingScene, 0, 0.1, 20000);
  } finally {
    skyUniforms.showSunDisc.value = 1;
    lightingScene.remove(sky);
    pmremGenerator.dispose();
  }

  if (!lightingTarget) throw new Error('The sky lighting could not be created.');
  scene.environment = lightingTarget.texture;
  scene.environmentIntensity = 0.36;
  scene.fog = new THREE.Fog(0xb9c3cc, 300, 2400);

  const sun = createSun();
  sun.target.name = 'sun-target';
  const hemisphere = new THREE.HemisphereLight(0xb9d7ff, 0x6b5540, 0.4);
  hemisphere.name = 'sky-fill';
  const water = createWater(city, sunDirection);

  scene.add(sky);
  scene.add(sun);
  scene.add(sun.target);
  scene.add(hemisphere);
  if (water) scene.add(water);

  const environment = {
    sky,
    water,
    sun,
    // Keep the render target alive for the environment texture.
    lightingTarget,
    focus: new THREE.Vector3()
  };

  function placeSun() {
    desiredLightPosition.copy(environment.focus).addScaledVector(sunDirection, SHADOW_DISTANCE);

    // Snap in the shadow camera's plane, where its texel grid is defined.
    const rightCoordinate = desiredLightPosition.dot(shadowRight);
    const upCoordinate = desiredLightPosition.dot(shadowUp);
    const snappedRight = Math.round(rightCoordinate / shadowTexelSize) * shadowTexelSize;
    const snappedUp = Math.round(upCoordinate / shadowTexelSize) * shadowTexelSize;
    desiredLightPosition
      .addScaledVector(shadowRight, snappedRight - rightCoordinate)
      .addScaledVector(shadowUp, snappedUp - upCoordinate);

    environment.sun.position.copy(desiredLightPosition);
    environment.sun.target.position.copy(desiredLightPosition)
      .addScaledVector(sunDirection, -SHADOW_DISTANCE);
    environment.sun.target.updateMatrixWorld();
    environment.sun.updateMatrixWorld();
  }

  function update(dt, focus) {
    const delta = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    environment.sky.material.uniforms.time.value += delta;
    if (environment.water) environment.water.material.uniforms.time.value += delta;

    if (focus && Number.isFinite(focus.x) && Number.isFinite(focus.y) && Number.isFinite(focus.z)) {
      environment.focus.copy(focus);
    }
    placeSun();
  }

  placeSun();
  return { sunDirection, update };
}
