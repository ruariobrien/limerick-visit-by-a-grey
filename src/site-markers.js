import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const HEIGHT = 30;
const WIDTH = 2.4;
const FADE_DISTANCE = 25;
const WORLD_WIDTH_SCALE = 18 / WIDTH;
const WORLD_HEIGHT_SCALE = 110 / HEIGHT;

const vertexShader = `
  attribute float instanceStrength;
  varying float vFade;
  varying float vAcross;
  varying float vStrength;
  varying vec3 vMarkerColor;

  void main() {
    vFade = color.r;
    vAcross = color.g;
    vStrength = instanceStrength;
    #ifdef USE_INSTANCING_COLOR
      vMarkerColor = instanceColor;
    #else
      vMarkerColor = vec3(1.0);
    #endif
    vec4 worldPosition = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      worldPosition = instanceMatrix * worldPosition;
    #endif
    gl_Position = projectionMatrix * modelViewMatrix * worldPosition;
  }
`;

const fragmentShader = `
  varying float vFade;
  varying float vAcross;
  varying float vStrength;
  varying vec3 vMarkerColor;

  void main() {
    float side = 1.0 - vAcross * vAcross;
    float core = smoothstep(0.75, 1.0, side);
    float alpha = vFade * vStrength * (0.55 * side * side + 0.35 * core);
    gl_FragColor = vec4(mix(vMarkerColor, vec3(1.0), 0.25 * core), alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function makePillarGeometry(strength) {
  const plane = new THREE.PlaneGeometry(WIDTH, HEIGHT, 1, 8);
  plane.translate(0, HEIGHT / 2, 0);
  const cross = plane.clone();
  cross.rotateY(Math.PI / 2);
  const geometry = mergeGeometries([plane, cross]);
  const positions = geometry.getAttribute('position');
  const colors = new Float32Array(positions.count * 3);
  for (let i = 0; i < positions.count; i++) {
    const fade = Math.sin(Math.PI * positions.getY(i) / HEIGHT);
    colors[i * 3] = fade;
    colors[i * 3 + 1] = Math.sign(positions.getX(i) + positions.getZ(i));
    colors[i * 3 + 2] = fade;
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('instanceStrength', strength);
  plane.dispose();
  cross.dispose();
  return geometry;
}

export function createSiteMarkers(sites, groundAt) {
  const group = new THREE.Group();
  group.name = 'site-markers';
  const count = sites.length;
  const pillarStrength = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  const diamondStrength = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  pillarStrength.setUsage(THREE.DynamicDrawUsage);
  diamondStrength.setUsage(THREE.DynamicDrawUsage);

  const diamondGeometry = new THREE.OctahedronGeometry(0.35, 0);
  const diamondPositions = diamondGeometry.getAttribute('position');
  const diamondColors = new Float32Array(diamondPositions.count * 3).fill(1);
  for (let i = 0; i < diamondPositions.count; i++) {
    diamondColors[i * 3 + 1] = 0;
  }
  diamondGeometry.setAttribute(
    'color', new THREE.Float32BufferAttribute(diamondColors, 3)
  );
  diamondGeometry.setAttribute('instanceStrength', diamondStrength);

  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    vertexColors: true,
    blending: THREE.NormalBlending,
    depthTest: true,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide
  });
  const pillars = new THREE.InstancedMesh(
    makePillarGeometry(pillarStrength), material, count
  );
  const diamonds = new THREE.InstancedMesh(diamondGeometry, material, count);
  for (const mesh of [pillars, diamonds]) {
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }
  pillars.name = 'site-marker-pillars';
  diamonds.name = 'site-marker-diamonds';
  group.add(pillars, diamonds);

  const bases = sites.map(site => ({
    x: site.x,
    z: site.z,
    y: groundAt(site.x, site.z),
    radius: site.r,
    diamondHeight: site.diamondHeight ?? 5
  }));
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let angle = 0;

  function update(dt, position, has, world) {
    const step = Math.max(0, dt);
    const x = position.x;
    const z = position.z;
    angle = (angle + step * 0.35) % (Math.PI * 2);
    for (let i = 0; i < count; i++) {
      const site = sites[i];
      const base = bases[i];
      const found = has(site.id);
      const distance = Math.hypot(base.x - x, base.z - z);
      const proximity = world ? 1 : Math.max(0, Math.min(1,
        (distance - base.radius) / FADE_DISTANCE
      ));
      const strength = world ? 1 : (found ? 0.5 : 1) * proximity;
      const visible = strength > 0;
      const widthScale = visible ? (world ? WORLD_WIDTH_SCALE : 1) : 0;
      const heightScale = visible ? (world ? WORLD_HEIGHT_SCALE : 1) : 0;

      dummy.position.set(base.x, base.y, base.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(widthScale, heightScale, widthScale);
      dummy.updateMatrix();
      pillars.setMatrixAt(i, dummy.matrix);

      dummy.position.set(base.x, base.y + base.diamondHeight, base.z);
      dummy.rotation.set(0, angle, 0);
      const diamondScale = visible ? 1 : 0;
      dummy.scale.set(diamondScale, diamondScale, diamondScale);
      dummy.updateMatrix();
      diamonds.setMatrixAt(i, dummy.matrix);

      color.setHex(found ? 0xdfe8ee : 0x3fe09a);
      pillars.setColorAt(i, color);
      diamonds.setColorAt(i, color);
      pillarStrength.array[i] = strength;
      diamondStrength.array[i] = strength;
    }
    pillars.instanceMatrix.needsUpdate = true;
    diamonds.instanceMatrix.needsUpdate = true;
    pillarStrength.needsUpdate = true;
    diamondStrength.needsUpdate = true;
    if (pillars.instanceColor) pillars.instanceColor.needsUpdate = true;
    if (diamonds.instanceColor) diamonds.instanceColor.needsUpdate = true;
  }

  update(0, { x: 0, y: 0, z: 0 }, () => false, true);
  return { group, update };
}
