import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const LANDING_TIME = 9;
const APPROACH_END = 5.2;
const HOVER_END = 6.5;
const SETTLE_END = 7.8;
const LEGS_START = 6.1;
const RAMP_START = 7.65;
const RAMP_END = 8.65;

const START_X = -28;
const START_Y = 34;
const START_Z = -36;
const HOVER_CENTER_Y = 12;
const PARKED_CENTER_Y = 3.2;

const HULL_RADIUS = 5.5;
const HULL_BOTTOM = -0.55;
const SOLID_RADIUS = 5.9;
const RAMP_FOOT_DISTANCE = 6.4;
const RAMP_EXIT_DISTANCE = RAMP_FOOT_DISTANCE + 1.5;

const LEG_PIVOT_RADIUS = 3.3;
const LEG_PIVOT_Y = -0.35;
const LEG_FOOT_LOCAL_Y = -PARKED_CENTER_Y + 0.06;
const LEG_RADIAL_REACH = 2.1;
const LEG_DROP = LEG_PIVOT_Y - LEG_FOOT_LOCAL_Y;
const LEG_LENGTH = Math.hypot(LEG_RADIAL_REACH, LEG_DROP);
const LEG_DEPLOYED_ANGLE = Math.atan2(LEG_RADIAL_REACH, LEG_DROP);
const LEG_FOLDED_ANGLE = -1.35;

const RAMP_HINGE_Y = -0.62;
const RAMP_HINGE_Z = -2.7;
const RAMP_FOOT_LOCAL_Y = 0.05 - PARKED_CENTER_Y;
const RAMP_RUN = RAMP_HINGE_Z - (-RAMP_FOOT_DISTANCE);
const RAMP_DROP = RAMP_HINGE_Y - RAMP_FOOT_LOCAL_Y;
const RAMP_LENGTH = Math.hypot(RAMP_RUN, RAMP_DROP);
const RAMP_ANGLE = Math.atan2(RAMP_DROP, RAMP_RUN);
const RAMP_FOLDED_SCALE = 0.18;

const LIGHT_COUNT = 24;
const LIGHT_COLOURS = [0x69e6ff, 0xff9b62, 0xb9f78a, 0xd6a4ff];

const BEAM_MAX_OPACITY = 0.35;
const DUST_MIN_RADIUS = 3;
const DUST_MAX_RADIUS = 9;
const DUST_BASE_RADIUS = DUST_MIN_RADIUS;
// The texture ring is one third of the half-plane width. At scale 1 its
// radius is therefore 3 m; at scale 3 it is 9 m.
const DUST_TEXTURE_RADIUS = 1 / 3;
const DUST_PLANE_SIZE = 2 * DUST_BASE_RADIUS / DUST_TEXTURE_RADIUS;

const BEAM_VERTEX_SHADER = `
  varying float vHeight;
  varying vec3 vNormal;
  varying vec3 vViewDirection;
  void main() {
    // The beam geometry is one unit high, centred on its local origin.
    vHeight = position.y + 0.5;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewDirection = -mvPosition.xyz;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const BEAM_FRAGMENT_SHADER = `
  uniform float opacity;
  uniform vec3 color;
  varying float vHeight;
  varying vec3 vNormal;
  varying vec3 vViewDirection;
  void main() {
    float height = clamp(vHeight, 0.0, 1.0);
    vec3 normal = normalize(vNormal);
    vec3 viewDirection = normalize(vViewDirection);
    float strength = opacity * (0.25 + 0.75 * height) *
      pow(abs(dot(normal, viewDirection)), 1.5);
    // Remove the bottom edge completely instead of leaving a bright ring.
    strength *= smoothstep(0.0, 0.1, height);
    strength = min(strength, 0.35);
    gl_FragColor = vec4(color, strength);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function smoother(value) {
  const t = clamp01(value);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function smoothstep(edge0, edge1, value) {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function makeMesh(geometry, material, name, castShadow = true, receiveShadow = true) {
  const result = new THREE.Mesh(geometry, material);
  result.name = name;
  result.castShadow = castShadow;
  result.receiveShadow = receiveShadow;
  return result;
}

function mergeParts(parts, name) {
  const geometries = parts.map(part => {
    let geometry = part.geometry.clone();
    if (geometry.index !== null) {
      const nonIndexed = geometry.toNonIndexed();
      geometry.dispose();
      geometry = nonIndexed;
    }
    const position = part.position || [0, 0, 0];
    const rotation = part.rotation || [0, 0, 0];
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(position[0], position[1], position[2]),
      new THREE.Quaternion().setFromEuler(
        new THREE.Euler(rotation[0], rotation[1], rotation[2])
      ),
      new THREE.Vector3(1, 1, 1)
    );
    geometry.applyMatrix4(matrix);
    return geometry;
  });
  const merged = mergeGeometries(geometries, false);
  for (const geometry of geometries) geometry.dispose();
  if (merged === null) throw new Error(`Could not merge ${name} geometry.`);
  merged.computeBoundingSphere();
  return merged;
}

function addMergedMesh(parent, parts, material, name) {
  const mesh = makeMesh(mergeParts(parts, name), material, name);
  parent.add(mesh);
  return mesh;
}

function makeBrushedTexture() {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const row = ((y * 37) % 101) / 101;
    for (let x = 0; x < size; x++) {
      const fine = ((x * 13 + y * 7) % 17) / 17;
      const value = Math.round(184 + row * 24 + fine * 8);
      const offset = (y * size + x) * 4;
      data[offset] = value;
      data[offset + 1] = Math.min(255, value + 3);
      data[offset + 2] = Math.min(255, value + 6);
      data[offset + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.name = 'brushed-metal-grain';
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(4, 1);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function makeGlowTexture() {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size * 2 - 1;
      const dy = (y + 0.5) / size * 2 - 1;
      const radius = Math.hypot(dx, dy);
      const alpha = Math.pow(Math.max(0, 1 - radius), 2) * 0.9;
      const offset = (y * size + x) * 4;
      data[offset] = 255;
      data[offset + 1] = 255;
      data[offset + 2] = 255;
      data[offset + 3] = Math.round(alpha * 255);
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.name = 'soft-underglow';
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function hashNoise(x, y) {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return value - Math.floor(value);
}

function noise2(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hashNoise(ix, iy);
  const b = hashNoise(ix + 1, iy);
  const c = hashNoise(ix, iy + 1);
  const d = hashNoise(ix + 1, iy + 1);
  const top = a + (b - a) * sx;
  const bottom = c + (d - c) * sx;
  return top + (bottom - top) * sy;
}

function makeDustTexture() {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size * 2 - 1;
      const dy = (y + 0.5) / size * 2 - 1;
      const radius = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);
      const cloud = noise2(dx * 4.5 + 8.3, dy * 4.5 + 3.1);
      const detail = noise2(dx * 13 + 21.7, dy * 13 + 11.2);
      const centre = DUST_TEXTURE_RADIUS +
        (cloud - 0.5) * 0.055 + 0.012 * Math.sin(angle * 7);
      const width = 0.035 + detail * 0.025;
      const band = (radius - centre) / width;
      const alpha = Math.exp(-band * band) *
        (0.25 + 0.75 * cloud) * (0.7 + 0.3 * detail);
      const offset = (y * size + x) * 4;
      data[offset] = 232;
      data[offset + 1] = 215;
      data[offset + 2] = 181;
      data[offset + 3] = Math.round(alpha * 255);
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.name = 'soft-landing-dust';
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export function createSaucer(target) {
  if (target == null || !Number.isFinite(target.x) || !Number.isFinite(target.z)) {
    throw new Error('The saucer target needs finite x and z coordinates.');
  }

  const group = new THREE.Group();
  group.name = 'flying-saucer';
  group.position.set(target.x, 0, target.z);

  const craft = new THREE.Group();
  craft.name = 'saucer-craft';
  group.add(craft);

  const brushed = makeBrushedTexture();
  const hullMaterial = new THREE.MeshStandardMaterial({
    name: 'brushed-metal',
    color: 0xf0f3f5,
    map: brushed,
    metalness: 0.84,
    roughness: 0.36
  });
  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x46515b,
    metalness: 0.78,
    roughness: 0.42
  });
  const trimMaterial = new THREE.MeshStandardMaterial({
    color: 0xaab6bf,
    metalness: 0.9,
    roughness: 0.28
  });
  const glassMaterial = new THREE.MeshStandardMaterial({
    color: 0x91d9e8,
    transparent: true,
    opacity: 0.3,
    roughness: 0.12,
    metalness: 0.08,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const panelLineMaterial = new THREE.LineBasicMaterial({
    color: 0x3e4b55,
    transparent: true,
    opacity: 0.72,
    depthWrite: false
  });
  const domeRibMaterial = new THREE.LineBasicMaterial({
    color: 0xc5f2ff,
    transparent: true,
    opacity: 0.42,
    depthWrite: false
  });

  const hullProfile = [
    new THREE.Vector2(0, HULL_BOTTOM),
    new THREE.Vector2(3.6, HULL_BOTTOM),
    new THREE.Vector2(4.9, -0.32),
    new THREE.Vector2(HULL_RADIUS, 0.02),
    new THREE.Vector2(5.25, 0.38),
    new THREE.Vector2(3.7, 0.62),
    new THREE.Vector2(0, 0.62)
  ];
  const hull = makeMesh(
    new THREE.LatheGeometry(hullProfile, 64), hullMaterial, 'saucer-hull'
  );
  craft.add(hull);

  const trimParts = [];
  addMergedMesh(craft, [
    {
      geometry: new THREE.CylinderGeometry(3.55, 3.55, 0.08, 48),
      position: [0, -0.59, 0]
    },
    {
      geometry: new THREE.TorusGeometry(4.55, 0.018, 6, 64),
      position: [0, 0.51, 0],
      rotation: [Math.PI / 2, 0, 0]
    },
    {
      geometry: new THREE.TorusGeometry(3.25, 0.018, 6, 64),
      position: [0, 0.635, 0],
      rotation: [Math.PI / 2, 0, 0]
    }
  ], darkMetal, 'saucer-dark-details');

  trimParts.push({
    geometry: new THREE.TorusGeometry(5.47, 0.055, 8, 64),
    position: [0, 0.02, 0],
    rotation: [Math.PI / 2, 0, 0]
  });

  const seamPositions = [];
  for (let i = 0; i < 12; i++) {
    const angle = TAU * i / 12;
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    seamPositions.push(
      cosine * 2.45, 0.645, sine * 2.45,
      cosine * 5.08, 0.45, sine * 5.08
    );
  }
  const seamGeometry = new THREE.BufferGeometry();
  seamGeometry.setAttribute('position', new THREE.Float32BufferAttribute(seamPositions, 3));
  const seams = new THREE.LineSegments(seamGeometry, panelLineMaterial);
  seams.name = 'radial-panel-lines';
  craft.add(seams);

  const dome = makeMesh(
    new THREE.SphereGeometry(2.25, 32, 16, 0, TAU, 0, Math.PI / 2),
    glassMaterial, 'glass-dome', false, false
  );
  dome.position.y = 0.55;
  dome.renderOrder = 4;
  craft.add(dome);

  trimParts.push({
    geometry: new THREE.TorusGeometry(2.25, 0.07, 8, 48),
    position: [0, 0.56, 0],
    rotation: [Math.PI / 2, 0, 0]
  });

  const ribPositions = [];
  for (let i = 0; i < 4; i++) {
    const angle = TAU * i / 4;
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    for (let j = 0; j < 16; j++) {
      const theta0 = Math.PI * 0.5 * j / 16;
      const theta1 = Math.PI * 0.5 * (j + 1) / 16;
      const radius0 = 2.26 * Math.sin(theta0);
      const radius1 = 2.26 * Math.sin(theta1);
      ribPositions.push(
        radius0 * cosine, 0.55 + 2.26 * Math.cos(theta0), radius0 * sine,
        radius1 * cosine, 0.55 + 2.26 * Math.cos(theta1), radius1 * sine
      );
    }
  }
  const ribGeometry = new THREE.BufferGeometry();
  ribGeometry.setAttribute(
    'position', new THREE.Float32BufferAttribute(ribPositions, 3)
  );
  const ribs = new THREE.LineSegments(ribGeometry, domeRibMaterial);
  ribs.name = 'dome-ribs';
  craft.add(ribs);

  const lightGeometry = new THREE.SphereGeometry(0.09, 8, 6);
  const lightMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false
  });
  const rimLights = new THREE.InstancedMesh(
    lightGeometry, lightMaterial, LIGHT_COUNT
  );
  rimLights.name = 'rim-light';
  rimLights.castShadow = false;
  rimLights.receiveShadow = false;
  const lightBaseColours = Array.from(
    { length: LIGHT_COUNT },
    (_, i) => new THREE.Color(LIGHT_COLOURS[i % LIGHT_COLOURS.length])
  );
  const lightMatrix = new THREE.Matrix4();
  for (let i = 0; i < LIGHT_COUNT; i++) {
    const angle = TAU * i / LIGHT_COUNT;
    lightMatrix.makeTranslation(
      Math.cos(angle) * 5.47,
      0.03,
      Math.sin(angle) * 5.47
    );
    rimLights.setMatrixAt(i, lightMatrix);
    // Allocate the instance colour buffer once, before update() is called.
    rimLights.setColorAt(i, lightBaseColours[i]);
  }
  rimLights.instanceMatrix.needsUpdate = true;
  rimLights.instanceColor.needsUpdate = true;
  rimLights.computeBoundingSphere();
  craft.add(rimLights);

  const underGlowMaterial = new THREE.MeshBasicMaterial({
    color: 0x72e8ff,
    map: makeGlowTexture(),
    transparent: true,
    opacity: 0.3,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const underGlow = makeMesh(
    new THREE.CircleGeometry(4.25, 48), underGlowMaterial, 'underside-glow', false, false
  );
  underGlow.rotation.x = Math.PI / 2;
  underGlow.position.y = -0.66;
  underGlow.renderOrder = 1;
  craft.add(underGlow);

  const underLight = new THREE.PointLight(0x72e8ff, 8, 18, 2);
  underLight.name = 'underside-light';
  underLight.position.set(0, -0.9, 0);
  craft.add(underLight);

  const domeLight = new THREE.PointLight(0xb9efff, 2, 8, 2);
  domeLight.name = 'dome-light';
  domeLight.position.set(0, 1.4, 0);
  craft.add(domeLight);

  const legSwings = [];
  const legFeet = [];
  const legGeometryShared = new THREE.CylinderGeometry(0.11, 0.15, LEG_LENGTH, 10);
  const legJointGeometry = new THREE.SphereGeometry(0.22, 12, 8);
  const footGeometry = new THREE.CylinderGeometry(0.34, 0.38, 0.12, 12);
  for (let i = 0; i < 3; i++) {
    const angle = TAU * i / 3;
    const yaw = new THREE.Group();
    yaw.name = 'landing-leg';
    yaw.position.set(
      Math.cos(angle) * LEG_PIVOT_RADIUS,
      LEG_PIVOT_Y,
      Math.sin(angle) * LEG_PIVOT_RADIUS
    );
    yaw.rotation.y = -angle;

    const swing = new THREE.Group();
    yaw.add(swing);
    const strut = makeMesh(legGeometryShared, darkMetal, 'landing-leg-strut');
    strut.position.y = -LEG_LENGTH / 2;
    swing.add(strut);

    trimParts.push({
      geometry: legJointGeometry,
      position: [
        Math.cos(angle) * LEG_PIVOT_RADIUS,
        LEG_PIVOT_Y,
        Math.sin(angle) * LEG_PIVOT_RADIUS
      ],
      rotation: [0, -angle, 0]
    });

    const foot = makeMesh(footGeometry, darkMetal, 'landing-foot');
    foot.position.y = -LEG_LENGTH;
    swing.add(foot);

    craft.add(yaw);
    legSwings.push(swing);
    legFeet.push(foot);
  }
  addMergedMesh(craft, trimParts, trimMaterial, 'saucer-trim');

  const ramp = new THREE.Group();
  ramp.name = 'landing-ramp';
  ramp.position.set(0, RAMP_HINGE_Y, RAMP_HINGE_Z);
  craft.add(ramp);

  const rampPanelGeometry = new THREE.BoxGeometry(1.7, 0.12, RAMP_LENGTH);
  rampPanelGeometry.translate(0, 0, -RAMP_LENGTH / 2);
  const rampPanel = makeMesh(rampPanelGeometry, darkMetal, 'ramp-panel');
  ramp.add(rampPanel);

  const railGeometry = new THREE.BoxGeometry(0.08, 0.16, RAMP_LENGTH);
  railGeometry.translate(0, 0, -RAMP_LENGTH / 2);
  const rampTrimParts = [
    { geometry: railGeometry, position: [-0.82, 0.09, 0] },
    { geometry: railGeometry, position: [0.82, 0.09, 0] }
  ];
  const rungGeometry = new THREE.BoxGeometry(1.5, 0.035, 0.06);
  for (let i = 0; i < 6; i++) {
    rampTrimParts.push({
      geometry: rungGeometry,
      position: [0, 0.08, -(i + 0.5) * RAMP_LENGTH / 6]
    });
  }
  addMergedMesh(ramp, rampTrimParts, trimMaterial, 'ramp-rails-and-rungs');

  const beamMaterial = new THREE.ShaderMaterial({
    name: 'soft-landing-beam',
    uniforms: {
      opacity: { value: 0 },
      color: { value: new THREE.Color(0x8deaff) }
    },
    vertexShader: BEAM_VERTEX_SHADER,
    fragmentShader: BEAM_FRAGMENT_SHADER,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false
  });
  const beam = makeMesh(
    new THREE.CylinderGeometry(0.65, 3.4, 1, 32, 1, true),
    beamMaterial, 'landing-beam', false, false
  );
  beam.frustumCulled = false;
  beam.renderOrder = 3;
  group.add(beam);

  const dustMaterial = new THREE.MeshBasicMaterial({
    color: 0xd8c29a,
    map: makeDustTexture(),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const dust = makeMesh(
    new THREE.PlaneGeometry(DUST_PLANE_SIZE, DUST_PLANE_SIZE),
    dustMaterial, 'landing-dust', false, false
  );
  dust.rotation.x = -Math.PI / 2;
  dust.position.y = 0.14;
  dust.frustumCulled = false;
  dust.renderOrder = 2;
  group.add(dust);

  const exit = {
    x: target.x,
    z: target.z - RAMP_EXIT_DISTANCE
  };
  const ring = [];
  for (let i = 0; i < 12; i++) {
    const angle = TAU * i / 12;
    ring.push([
      target.x + Math.cos(angle) * SOLID_RADIUS,
      target.z + Math.sin(angle) * SOLID_RADIUS
    ]);
  }
  const solids = [{ p: ring }];

  let time = 0;
  let finished = false;
  let alienShown = false;
  // Seconds since take-off began, or null while the saucer is not leaving.
  let leaving = null;
  // Where the game is flying the craft, once it has taken over from the take-off.
  let flight = null;

  function updateLights() {
    const parkedMix = leaving !== null ? 1 - smoothstep(0, 1, leaving)
      : finished ? 1 : smoothstep(LANDING_TIME - 0.6, LANDING_TIME, time);
    const colours = rimLights.instanceColor.array;
    for (let i = 0; i < LIGHT_COUNT; i++) {
      const wave = 0.5 + 0.5 * Math.sin(time * 5 - i * TAU / LIGHT_COUNT);
      const landingIntensity = 0.35 + 2.8 * wave * wave * wave * wave;
      const parkedIntensity = 0.8 + 0.25 * wave;
      const intensity = landingIntensity +
        (parkedIntensity - landingIntensity) * parkedMix;
      const baseColour = lightBaseColours[i];
      const offset = i * 3;
      colours[offset] = baseColour.r * intensity;
      colours[offset + 1] = baseColour.g * intensity;
      colours[offset + 2] = baseColour.b * intensity;
    }
    rimLights.instanceColor.needsUpdate = true;

    const pulse = 0.5 + 0.5 * Math.sin(time * 2.2);
    const landingGlow = 0.28 + 0.08 * pulse;
    const parkedGlow = 0.22 + 0.06 * pulse;
    underGlowMaterial.opacity = landingGlow + (parkedGlow - landingGlow) * parkedMix;
    const landingUnderLight = 8 + 2 * pulse;
    const parkedUnderLight = 2 + 0.5 * pulse;
    underLight.intensity = landingUnderLight +
      (parkedUnderLight - landingUnderLight) * parkedMix;
    const landingDomeLight = 2 + 0.5 * pulse;
    const parkedDomeLight = 0.8 + 0.2 * pulse;
    domeLight.intensity = landingDomeLight +
      (parkedDomeLight - landingDomeLight) * parkedMix;
  }

  function applyPose() {
    if (finished) {
      craft.position.set(0, PARKED_CENTER_Y, 0);
      craft.rotation.set(0, 0, 0);
    } else if (time < APPROACH_END) {
      const t = clamp01(time / APPROACH_END);
      const eased = smoother(t);
      const envelope = Math.sin(Math.PI * t);
      craft.position.x = START_X * (1 - eased) +
        envelope * Math.sin(t * TAU * 1.7) * 0.65;
      craft.position.y = START_Y + (HOVER_CENTER_Y - START_Y) * eased +
        envelope * Math.sin(t * TAU * 1.1) * 0.35;
      craft.position.z = START_Z * (1 - eased) +
        envelope * Math.cos(t * TAU * 1.3) * 0.55;
      craft.rotation.x = envelope * Math.sin(t * TAU * 1.4) * 0.055;
      craft.rotation.y = envelope * Math.sin(t * TAU * 0.8) * 0.04;
      craft.rotation.z = envelope * Math.sin(t * TAU * 1.8 + 0.7) * 0.075;
    } else if (time < HOVER_END) {
      craft.position.set(0, HOVER_CENTER_Y, 0);
      craft.rotation.set(0, 0, 0);
    } else if (time < SETTLE_END) {
      const t = clamp01((time - HOVER_END) / (SETTLE_END - HOVER_END));
      const eased = smoother(t);
      craft.position.set(0, HOVER_CENTER_Y + (PARKED_CENTER_Y - HOVER_CENTER_Y) * eased, 0);
      craft.rotation.x = Math.sin(Math.PI * t) * Math.sin(t * TAU) * 0.025;
      craft.rotation.y = 0;
      craft.rotation.z = Math.sin(Math.PI * t) * Math.cos(t * TAU) * 0.035;
    } else {
      craft.position.set(0, PARKED_CENTER_Y, 0);
      craft.rotation.set(0, 0, 0);
    }

    let legT = finished ? 1 : smoother((time - LEGS_START) / (SETTLE_END - LEGS_START));
    let rampT = finished ? 1 : smoother((time - RAMP_START) / (RAMP_END - RAMP_START));
    if (leaving !== null) {
      // Ramp up, lift to the hover, legs in, and away over the river.
      rampT = 1 - smoother(clamp01(leaving / 1.1));
      const rise = smoother(clamp01((leaving - 1.2) / 2.2));
      legT = 1 - smoother(clamp01((leaving - 2) / 1.6));
      const away = clamp01((leaving - 3.6) / 5);
      const flight = away * away * away;
      const wobble = rise * (1 - away);
      craft.position.set(
        START_X * flight * 1.5 + wobble * Math.sin(leaving * 2.3) * 0.25,
        PARKED_CENTER_Y + (HOVER_CENTER_Y - PARKED_CENTER_Y) * rise + flight * 260,
        START_Z * flight * 1.5 + wobble * Math.cos(leaving * 1.9) * 0.2
      );
      craft.rotation.set(wobble * Math.sin(leaving * 2.7) * 0.04, leaving * 0.4 * rise,
        wobble * Math.cos(leaving * 3.1) * 0.05 + flight * 0.25);
    }
    if (flight !== null) {
      legT = rampT = 0;
      craft.position.set(flight.x, flight.y, flight.z);
      craft.rotation.set(flight.pitch, flight.yaw, flight.bank);
    }
    const legAngle = LEG_FOLDED_ANGLE +
      (LEG_DEPLOYED_ANGLE - LEG_FOLDED_ANGLE) * legT;
    for (let i = 0; i < legSwings.length; i++) {
      legSwings[i].rotation.z = legAngle;
      legFeet[i].rotation.z = -legAngle;
    }

    ramp.rotation.x = -RAMP_ANGLE * rampT;
    ramp.scale.z = RAMP_FOLDED_SCALE + (1 - RAMP_FOLDED_SCALE) * rampT;

    const beamIn = smoothstep(APPROACH_END, APPROACH_END + 0.65, time);
    const beamOut = 1 - smoothstep(7, 8.1, time);
    const beamStrength = finished ? 0 : beamIn * beamOut;
    beam.visible = beamStrength > 0.001;
    beamMaterial.uniforms.opacity.value = BEAM_MAX_OPACITY * beamStrength;
    const beamHeight = Math.max(0.001, craft.position.y - 0.6);
    beam.scale.y = beamHeight;
    beam.position.x = craft.position.x;
    beam.position.y = 0.04 + beamHeight * 0.5;
    beam.position.z = craft.position.z;

    const dustIn = smoothstep(5.35, 6, time);
    const dustOut = 1 - smoothstep(6.9, 8, time);
    const dustStrength = finished ? 0 : dustIn * dustOut;
    dust.visible = dustStrength > 0.001;
    dustMaterial.opacity = 0.32 * dustStrength;
    const dustT = clamp01((time - 5.35) / 2.65);
    const dustRadius = DUST_MIN_RADIUS +
      (DUST_MAX_RADIUS - DUST_MIN_RADIUS) * smoother(dustT);
    const dustScale = dustRadius / DUST_BASE_RADIUS;
    dust.scale.set(dustScale, dustScale, dustScale);

    updateLights();
  }

  function update(dt) {
    const delta = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    time += delta;
    if (leaving !== null) leaving += delta;
    if (!finished && time >= LANDING_TIME - 1e-8) {
      finished = true;
      alienShown = true;
    }
    applyPose();
  }

  function skip() {
    finished = true;
    alienShown = true;
    applyPose();
  }

  function depart() {
    finished = true;
    if (leaving === null) leaving = 0;
    applyPose();
  }

  // Flies the craft to a place in the saucer group's own space.
  function flyTo(x, y, z, yaw = 0, bank = 0, pitch = 0) {
    flight = { x, y, z, yaw, bank, pitch };
  }

  const api = {
    group,
    flyTo,
    update,
    skip,
    depart,
    get leaving() {
      return leaving !== null;
    },
    exit,
    solids,
    get done() {
      return finished;
    },
    get alienVisible() {
      return alienShown;
    }
  };

  applyPose();
  return api;
}
