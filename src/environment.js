import * as THREE from 'three';
import { Water } from 'three/addons/objects/Water.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const SUN_ELEVATION = THREE.MathUtils.degToRad(24);
const SUN_HORIZONTAL = Math.cos(SUN_ELEVATION) / Math.SQRT2;

const WATER_LEVEL = -3.2;
const WATER_TEXTURE_SIZE = 512;
const SHADOW_CAMERA_SIZE = 180;
const SHADOW_MAP_SIZE = 4096;
const SHADOW_DISTANCE = 180;
const AREA_EPSILON = 1e-8;
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const FLOW_DIRECTION = Object.freeze({ x: -0.55, z: 0.83 });
const FLOW_SPEEDS = Object.freeze({
  noise: 2.4,
  chop: 3.0,
  chopDetail: 2.2,
  streak: 2.6
});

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
    { x: 1, z: 5, amplitude: 0.00914, phase: 0.65 },
    { x: -1, z: 5, amplitude: 0.00812, phase: 0.97 },
    { x: 3, z: 5, amplitude: 0.00721, phase: 2.52 },
    { x: -7, z: 0, amplitude: 0.00640, phase: 5.03 },
    { x: -7, z: 3, amplitude: 0.00569, phase: 1.39 },
    { x: -5, z: 7, amplitude: 0.00505, phase: 1.74 },
    { x: 3, z: 9, amplitude: 0.00449, phase: 0.67 },
    { x: 2, z: 11, amplitude: 0.00398, phase: 5.82 },
    { x: -12, z: 3, amplitude: 0.00354, phase: 5.07 },
    { x: -13, z: 4, amplitude: 0.00314, phase: 1.21 },
    { x: 0, z: 15, amplitude: 0.00279, phase: 3.94 },
    { x: -15, z: 8, amplitude: 0.00248, phase: 5.37 },
    { x: -19, z: 2, amplitude: 0.00220, phase: 0.54 },
    { x: -14, z: 15, amplitude: 0.00195, phase: 4.22 },
    { x: -11, z: 20, amplitude: 0.00174, phase: 1.12 },
    { x: -11, z: 24, amplitude: 0.00154, phase: 0.56 },
    { x: -29, z: 0, amplitude: 0.00137, phase: 5.44 },
    { x: -18, z: 27, amplitude: 0.00122, phase: 1.89 },
    { x: -36, z: 2, amplitude: 0.00108, phase: 3.59 },
    { x: -40, z: 5, amplitude: 0.00096, phase: 5.33 },
    { x: -22, z: 39, amplitude: 0.00085, phase: 2.60 },
    { x: -34, z: 37, amplitude: 0.00076, phase: 2.71 },
    { x: 20, z: 53, amplitude: 0.00067, phase: 1.92 },
    { x: -60, z: 19, amplitude: 0.00060, phase: 0.27 },
    { x: 42, z: 56, amplitude: 0.00053, phase: 3.93 },
    { x: 5, z: 78, amplitude: 0.00047, phase: 3.36 }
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

function createSky() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      time: { value: 0 },
      horizon: { value: new THREE.Color(0xa7afb3) },
      zenith: { value: new THREE.Color(0x59636b) },
      dark: { value: new THREE.Color(0x3f484f) }
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vDir; uniform float time; uniform vec3 horizon, zenith, dark;
      float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int k = 0; k < 5; k++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return v; }
      void main(){ vec3 d = normalize(vDir); float up = max(d.y, 0.0); vec2 p = d.xz / (up + 0.16) * 1.1 + vec2(time * 0.012, -time * 0.005);
        float c = fbm(p + 0.6 * fbm(p * 1.7)); vec3 col = mix(horizon, zenith, smoothstep(0.0, 0.55, up)); float w = smoothstep(0.02, 0.22, up);
        col = mix(col, dark, w * smoothstep(0.42, 0.78, c) * 0.75); col = mix(col, horizon * 1.12, w * smoothstep(0.46, 0.22, c) * 0.6);
        gl_FragColor = vec4(col, 1.0); #include <tonemapping_fragment>\n#include <colorspace_fragment>\n }`.replace(' #include <tone', '\n#include <tone') });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(4000, 48, 24), material);
  sky.name = 'sky';
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  return sky;
}

function createSun() {
  const sun = new THREE.DirectionalLight(0xe6ebf0, 1.1);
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
    sunColor: 0x39404a,
    waterColor: 0x141a14,
    distortionScale: 4.2,
    fog: true,
    side: THREE.FrontSide
  });
  water.name = 'river';
  water.material.uniforms.size.value = 4;

  let f = water.material.fragmentShader;
  const must = (a, b) => {
    if (!f.includes(a)) throw new Error('Water shader changed: ' + a);
    f = f.replace(a, b);
  };
  const flow = `vec2( ${FLOW_DIRECTION.x.toFixed(2)}, ${FLOW_DIRECTION.z.toFixed(2)} )`;
  must(
    'getNoise( worldPosition.xz * size )',
    `getNoise( ( worldPosition.xz - ${flow} * time * ${FLOW_SPEEDS.noise.toFixed(1)} ) * size )`
  );
  must('vec3 outgoingLight = albedo;', `float chop = texture2D( normalSampler, ( worldPosition.xz - ${flow} * time * ${FLOW_SPEEDS.chop.toFixed(1)} ) / 31.0 ).x * texture2D( normalSampler, ( worldPosition.xz - ${flow} * time * ${FLOW_SPEEDS.chopDetail.toFixed(1)} ) / 13.7 ).y;
    float streak = texture2D( normalSampler, ( worldPosition.xz - ${flow} * time * ${FLOW_SPEEDS.streak.toFixed(1)} ) / 173.0 ).x;
    float foam = smoothstep( 0.40, 0.56, chop ) * smoothstep( 0.52, 0.72, streak ) * ( 1.0 - smoothstep( 60.0, 700.0, length( cameraPosition - worldPosition.xyz ) ) );
    vec3 outgoingLight = albedo * vec3( 0.50, 0.50, 0.46 ) + foam * vec3( 0.30, 0.31, 0.30 );`);
  water.material.fragmentShader = f;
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

  const sky = createSky();
  const lightingScene = new THREE.Scene();
  lightingScene.add(sky);

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  let lightingTarget;
  try {
    // The sky sphere is 8000 units wide, so the default far plane is too short.
    lightingTarget = pmremGenerator.fromScene(lightingScene, 0, 0.1, 20000);
  } finally {
    lightingScene.remove(sky);
    pmremGenerator.dispose();
  }

  if (!lightingTarget) throw new Error('The sky lighting could not be created.');
  scene.environment = lightingTarget.texture;
  scene.environmentIntensity = 1.15;
  scene.fog = new THREE.Fog(0xa7afb3, 60, 1500);

  const sun = createSun();
  sun.target.name = 'sun-target';
  const hemisphere = new THREE.HemisphereLight(0xc4ced6, 0x5a564e, 1.5);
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
    environment.sky.position.copy(environment.focus);
    placeSun();
  }

  placeSun();
  return { sunDirection, update };
}
