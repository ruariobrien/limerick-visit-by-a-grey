import * as THREE from 'three';
import { onGlobe } from './departure-logic.js';
import { seeded } from './pub.js';

// The last view: the whole Earth, Ireland towards the camera, and the saucer on its way.
// The continents are drawn by hand from a few points each, so they are rough outlines.

const RADIUS = 100;
// Seconds: up from Limerick, hanging in front of the camera, and away.
const RISE = 6, HANG = 2.5, AWAY = 2.2;
const LIMERICK = [-8.6, 52.7];
const LAND = [
  // Europe
  [[-9, 43], [-9, 37], [-5, 36], [0, 38], [3, 42], [8, 44], [12, 44], [16, 40], [18, 40], [13, 45], [19, 42], [23, 37],
    [26, 40], [29, 41], [41, 41], [48, 46], [50, 52], [60, 56], [60, 68], [40, 67], [30, 70], [25, 71], [15, 68], [5, 62],
    [6, 58], [11, 59], [12, 56], [8, 57], [8, 54], [4, 52], [-1, 49], [-4, 48], [-1, 46], [-2, 43]],
  // Great Britain, Ireland, Iceland
  [[-5, 50], [1, 51], [2, 53], [-1, 55], [-2, 57], [-3, 58.5], [-5, 58.5], [-6, 56], [-3, 54], [-5, 53], [-3, 51.5], [-5, 51.5]],
  [[-10, 52], [-9, 51.5], [-6, 52.2], [-6, 54], [-5.5, 54.7], [-7, 55.3], [-8.5, 55], [-10, 54.2], [-9, 53.2]],
  [[-24, 65.5], [-22, 64], [-18, 63.4], [-14, 64.5], [-14, 66], [-18, 66.5], [-22, 66.3]],
  // Africa
  [[-17, 21], [-16, 13], [-13, 9], [-8, 4.5], [5, 6], [9, 4], [9, -1], [13, -8], [12, -17], [15, -27], [18, -34], [26, -34],
    [33, -26], [35, -20], [40, -15], [39, -5], [43, 0], [51, 11], [43, 12], [38, 18], [35, 28], [32, 31], [25, 32], [20, 31],
    [10, 34], [10, 37], [0, 36], [-6, 35.5], [-10, 31], [-13, 27]],
  // Asia
  [[29, 41], [36, 37], [35, 31], [34, 28], [43, 13], [52, 17], [59, 23], [56, 26], [50, 30], [57, 25.5], [67, 25], [72, 21],
    [77, 8], [80, 15], [87, 21], [92, 22], [97, 16], [99, 8], [104, 1.5], [103, 10], [109, 12], [106, 20], [110, 21],
    [122, 30], [120, 39], [127, 35], [129, 42], [140, 53], [142, 59], [156, 61], [163, 60], [170, 62], [180, 66], [180, 70],
    [140, 73], [110, 77], [80, 73], [68, 69], [60, 68], [60, 56], [50, 52], [48, 46], [41, 41]],
  // North and South America
  [[-168, 66], [-156, 71], [-125, 70], [-95, 72], [-80, 73], [-78, 63], [-64, 60], [-56, 52], [-66, 45], [-70, 42], [-76, 35],
    [-81, 31], [-80, 25], [-83, 29], [-90, 30], [-97, 26], [-97, 19], [-88, 21], [-87, 16], [-83, 10], [-78, 8], [-83, 8],
    [-95, 16], [-105, 20], [-110, 23], [-115, 31], [-124, 40], [-124, 48], [-135, 58], [-150, 60], [-165, 55], [-160, 60]],
  [[-78, 8], [-72, 12], [-62, 10], [-50, 0], [-35, -6], [-39, -17], [-48, -27], [-58, -38], [-65, -45], [-68, -54],
    [-74, -50], [-71, -30], [-70, -18], [-80, -5]],
  // Australia
  [[114, -22], [122, -18], [131, -12], [142, -11], [146, -19], [153, -27], [150, -37], [140, -38], [130, -32], [116, -34]]
];
const ICE = [[[-55, 60], [-43, 60], [-22, 70], [-18, 77], [-30, 83], [-60, 82], [-72, 78], [-55, 70]]];

function earthTexture() {
  const width = 2048, height = 1024;
  const px = ([longitude, latitude]) => [(longitude + 180) / 360 * width, (90 - latitude) / 180 * height];
  const trace = (context, shape) => {
    context.beginPath();
    shape.forEach((point, index) => {
      const [x, y] = px(point);
      if (index === 0) context.moveTo(x, y); else context.lineTo(x, y);
    });
    context.closePath();
  };
  const land = document.createElement('canvas');
  land.width = width;
  land.height = height;
  const ground = land.getContext('2d');
  ground.lineJoin = 'round';
  ground.fillStyle = ground.strokeStyle = '#4d7a3c';
  ground.lineWidth = 5;
  for (const shape of LAND) { trace(ground, shape); ground.fill(); ground.stroke(); }
  // Dry country, painted only where there is land.
  ground.globalCompositeOperation = 'source-atop';
  const random = seeded(9);
  const blob = (longitude, latitude, wide, tall, colour) => {
    const [x, y] = px([longitude, latitude]);
    const fill = ground.createRadialGradient(x, y, 0, x, y, 1);
    fill.addColorStop(0, colour);
    fill.addColorStop(1, 'rgba(0,0,0,0)');
    ground.save();
    ground.translate(x, y);
    ground.scale(wide / 360 * width, tall / 180 * height);
    ground.translate(-x, -y);
    ground.fillStyle = fill;
    ground.fillRect(x - 1, y - 1, 2, 2);
    ground.restore();
  };
  blob(10, 23, 42, 13, 'rgba(214,186,128,1)');
  blob(46, 24, 16, 12, 'rgba(214,186,128,1)');
  blob(65, 42, 30, 10, 'rgba(190,170,120,0.9)');
  blob(-110, 36, 14, 10, 'rgba(190,170,120,0.8)');
  blob(133, -25, 18, 10, 'rgba(200,150,100,0.9)');
  blob(95, 62, 60, 10, 'rgba(60,96,62,0.9)');
  blob(-100, 60, 50, 12, 'rgba(70,104,70,0.9)');
  for (let i = 0; i < 260; i++) {
    blob(-180 + random() * 360, -55 + random() * 125, 3 + random() * 6, 2 + random() * 4,
      random() < 0.5 ? 'rgba(40,80,40,0.35)' : 'rgba(150,150,90,0.3)');
  }
  ground.globalCompositeOperation = 'source-over';

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  const sea = context.createLinearGradient(0, 0, 0, height);
  sea.addColorStop(0, '#16345f');
  sea.addColorStop(0.5, '#1c5a9a');
  sea.addColorStop(1, '#16345f');
  context.fillStyle = sea;
  context.fillRect(0, 0, width, height);
  context.drawImage(land, 0, 0);
  // Ice: Greenland, the Arctic and Antarctica.
  context.fillStyle = context.strokeStyle = '#eef3f5';
  context.lineWidth = 4;
  for (const shape of ICE) { trace(context, shape); context.fill(); context.stroke(); }
  context.fillRect(0, 0, width, height * 7 / 180);
  context.fillRect(0, height * 158 / 180, width, height);
  for (let x = 0; x < width; x += 24) {
    context.beginPath();
    context.ellipse(x, height * 158 / 180, 30, 8 + random() * 16, 0, 0, 7);
    context.ellipse(x, height * 7 / 180, 30, 4 + random() * 8, 0, 0, 7);
    context.fill();
  }
  // Weather: long streaks of cloud, thickest where Ireland keeps its rain.
  const cloud = (longitude, latitude, wide, tall, turn, strength) => {
    const [x, y] = px([longitude, latitude]);
    context.save();
    context.translate(x, y);
    context.rotate(turn);
    context.scale(wide, tall);
    const fill = context.createRadialGradient(0, 0, 0, 0, 0, 1);
    fill.addColorStop(0, `rgba(255,255,255,${strength})`);
    fill.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = fill;
    context.fillRect(-1, -1, 2, 2);
    context.restore();
  };
  for (let i = 0; i < 420; i++) {
    const latitude = -70 + random() * 140;
    const band = Math.abs(latitude) > 35 ? 0.5 : 0.28;
    cloud(-180 + random() * 360, latitude, 14 + random() * 50, 4 + random() * 9, (random() - 0.5) * 0.9, band * (0.4 + random() * 0.6));
  }
  for (let i = 0; i < 26; i++) {
    cloud(-34 + random() * 22, 44 + random() * 18, 10 + random() * 26, 3 + random() * 6, -0.5 + random() * 0.4, 0.5);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d');
  const fill = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  fill.addColorStop(0, 'rgba(255,255,255,1)');
  fill.addColorStop(0.3, 'rgba(160,255,190,0.7)');
  fill.addColorStop(1, 'rgba(120,255,170,0)');
  context.fillStyle = fill;
  context.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

export function createSpace() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x02030a);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 9000);
  const earth = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 96, 64),
    new THREE.MeshStandardMaterial({ map: earthTexture(), roughness: 0.85, metalness: 0 }));
  scene.add(earth);
  // A thin blue edge of air.
  const air = new THREE.Mesh(new THREE.SphereGeometry(RADIUS * 1.018, 64, 48),
    new THREE.MeshBasicMaterial({ color: 0x7fc0ff, transparent: true, opacity: 0.55, side: THREE.BackSide,
      blending: THREE.AdditiveBlending, depthWrite: false }));
  scene.add(air);
  const home = new THREE.Vector3(...onGlobe(LIMERICK[0], LIMERICK[1], RADIUS * 1.004));
  const glow = glowTexture();
  const beacon = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending }));
  beacon.position.copy(home);
  beacon.scale.setScalar(5);
  earth.add(beacon);

  const random = seeded(31);
  const stars = new Float32Array(2200 * 3);
  for (let i = 0; i < 2200; i++) {
    const z = random() * 2 - 1, angle = random() * Math.PI * 2, flat = Math.sqrt(1 - z * z);
    stars.set([4000 * flat * Math.cos(angle), 4000 * z, 4000 * flat * Math.sin(angle)], i * 3);
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.BufferAttribute(stars, 3));
  scene.add(new THREE.Points(starGeometry, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false })));

  const sun = new THREE.DirectionalLight(0xfff4e2, 3.2);
  scene.add(sun, new THREE.AmbientLight(0x8fa8d8, 0.25));

  // The camera looks at the Earth from over Spain, so that Ireland sits above the middle.
  const from = new THREE.Vector3(...onGlobe(LIMERICK[0] + 4, 36, 1));
  const side = new THREE.Vector3().crossVectors(from, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(side, from).normalize();
  sun.position.copy(from).multiplyScalar(2).addScaledVector(side, -1.6).addScaledVector(up, 1.2);

  const holder = new THREE.Group();
  holder.scale.setScalar(0.5);
  scene.add(holder);
  const trail = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending }));
  scene.add(trail);
  const start = new THREE.Vector3(), end = new THREE.Vector3(), bend = new THREE.Vector3(), place = new THREE.Vector3();
  let time = 0, craft = null;

  function frame() {
    const back = 330 + 60 * (1 - Math.exp(-time / 14));
    camera.position.copy(from).multiplyScalar(back);
    camera.up.copy(up);
    // On a wide screen the Earth sits to the left, and the goodbye to the right.
    const shift = camera.aspect > 1.3 ? -62 : 0;
    camera.lookAt(side.x * shift, side.y * shift, side.z * shift);
  }

  return {
    scene,
    camera,
    get time() { return time; },
    // Takes the saucer out of the city and puts it over Ireland.
    begin(saucer) {
      craft = saucer;
      saucer.group.removeFromParent();
      saucer.group.position.set(0, 0, 0);
      saucer.group.rotation.set(0, 0, 0);
      holder.add(saucer.group);
      time = 0;
      frame();
    },
    update(dt, aspect) {
      time += dt;
      if (camera.aspect !== aspect) {
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
      }
      earth.rotation.y += dt * 0.004;
      frame();
      // Up from Limerick to hang in front of the camera for a last look, then away to the stars.
      camera.updateMatrixWorld();
      const m = camera.matrixWorld.elements;
      start.copy(beacon.getWorldPosition(place));
      bend.copy(camera.position)
        .addScaledVector(place.set(m[8], m[9], m[10]), -44)
        .addScaledVector(place.set(m[0], m[1], m[2]), -5)
        .addScaledVector(place.set(m[4], m[5], m[6]), -3);
      end.copy(bend)
        .addScaledVector(place.set(m[8], m[9], m[10]), -1500)
        .addScaledVector(place.set(m[0], m[1], m[2]), 520)
        .addScaledVector(place.set(m[4], m[5], m[6]), 300);
      const rise = Math.min(1, time / RISE), up1 = 1 - (1 - rise) * (1 - rise) * (1 - rise);
      const go = Math.max(0, Math.min(1, (time - RISE - HANG) / AWAY)), away = go * go * go;
      place.copy(start).lerp(bend, up1).lerp(end, away);
      holder.position.copy(place);
      holder.quaternion.copy(camera.quaternion);
      holder.rotateX(0.45);
      holder.visible = go < 1;
      trail.visible = rise < 1;
      trail.position.copy(place);
      trail.scale.setScalar(3.5 * (1 - rise) + 0.01);
      if (craft) {
        craft.flyTo(0, 0, 0, time * 1.4, 0.18 * Math.sin(time * 1.3));
        craft.update(dt);
      }
    }
  };
}
