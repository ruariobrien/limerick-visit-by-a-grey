import * as THREE from 'three';
import { createRoutes, inTheWay } from './traffic-logic.js';
import { createPerson, randomLook } from './person.js';
import { wrapAngle } from './motion.js';

// Small European cars, a van, and now and then a donkey and cart or a horse and sulky.
// They keep to the left, queue behind the slow ones, and stop for the alien.

const NEAR = 55, FAR = 150, TOO_FAR = 200;
const CAR_COLOURS = [0xb8bcc2, 0x1d2a3d, 0x7a1a1f, 0xe8e6df, 0x24583f, 0x2b5d8f, 0x8a8f96, 0x101214, 0xc9a23f];
const FLEET = ['car', 'car', 'donkey', 'car', 'van', 'car', 'horse', 'car', 'car', 'car'];

function standard(colour, roughness = 0.6, metalness = 0) {
  return new THREE.MeshStandardMaterial({ color: colour, roughness, metalness });
}

function box(parent, material, width, height, depth, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function wheel(parent, material, radius, width, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 14), material);
  mesh.rotation.z = Math.PI / 2;
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

// An Irish number plate: white, blue EU strip, the county in Irish along the top.
function plateTexture(number) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const context = canvas.getContext('2d');
  context.fillStyle = '#f7f7f2';
  context.fillRect(0, 0, 256, 64);
  context.fillStyle = '#1c3f94';
  context.fillRect(0, 0, 30, 64);
  context.fillStyle = '#f7f7f2';
  context.font = '700 13px Arial, sans-serif';
  context.textAlign = 'center';
  context.fillText('IRL', 15, 56);
  context.fillStyle = '#111111';
  context.font = '600 11px Arial, sans-serif';
  context.fillText('LUIMNEACH', 143, 13);
  context.font = '700 38px Arial, sans-serif';
  context.fillText(number, 143, 52);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// The side view of a body, pushed out to the width of the car. Front is -z.
function shell(profile, width, material) {
  const shape = new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(-z, y)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  geometry.translate(0, 0, -width / 2);
  geometry.rotateY(Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  return mesh;
}

function makeCar(colour, van, plate) {
  const group = new THREE.Group();
  const paint = standard(colour, 0.35, 0.3), glass = standard(0x1b2730, 0.15, 0.2);
  const tyre = standard(0x15171a, 0.9), dark = standard(0x202326, 0.7);
  const length = van ? 4.6 : 3.9, width = van ? 1.85 : 1.72, roof = van ? 1.9 : 1.42;
  const front = -length / 2, back = length / 2;
  // A hatchback: short bonnet, upright tail. The van keeps its roof all the way back.
  const body = van
    ? [[front, 0.3], [front, 0.95], [front + 0.75, 1.1], [front + 1.35, roof], [back, roof], [back, 0.3]]
    : [[front, 0.3], [front, 0.72], [front + 0.95, 0.86], [front + 1.6, roof], [back - 0.55, roof],
      [back - 0.08, 0.98], [back, 0.62], [back, 0.3]];
  group.add(shell(body, width, paint));
  // Glass: a darker shell just inside the roof line, a little wider than the body.
  const cabinFront = front + (van ? 0.8 : 1.02), cabinBack = van ? front + 2.0 : back - 0.12;
  const glassHouse = van
    ? [[cabinFront, 1.14], [front + 1.38, roof - 0.1], [cabinBack, roof - 0.1], [cabinBack, 1.14]]
    : [[cabinFront, 0.9], [front + 1.62, roof - 0.07], [back - 0.58, roof - 0.07], [cabinBack, 1.0]];
  const windows = shell(glassHouse, width + 0.02, glass);
  windows.castShadow = false;
  group.add(windows);
  // Screens front and back, set proud of the paint.
  const pillar = shell(van
    ? [[front + 1.3, roof - 0.12], [front + 1.3, roof + 0.012], [back, roof + 0.012], [back, roof - 0.12]]
    : [[front + 1.55, roof - 0.09], [front + 1.55, roof + 0.012], [back - 0.5, roof + 0.012], [back - 0.5, roof - 0.09]],
  width - 0.1, paint);
  pillar.castShadow = false;
  group.add(pillar);
  for (const z of van ? [front + 2.05] : [front + 2.3]) box(group, paint, width + 0.03, roof - 0.9, 0.09, 0, (roof + 0.86) / 2, z);

  for (const side of [-1, 1]) {
    for (const z of [front + 0.8, back - 0.75]) wheel(group, tyre, 0.31, 0.2, side * (width / 2 - 0.08), 0.31, z);
    const lamp = box(group, new THREE.MeshStandardMaterial({ color: 0xfff2cf, emissive: 0xfff2cf, emissiveIntensity: 0.9 }),
      0.3, 0.12, 0.05, side * (width / 2 - 0.28), 0.66, front - 0.01);
    lamp.castShadow = false;
    box(group, new THREE.MeshStandardMaterial({ color: 0xb01218, emissive: 0xb01218, emissiveIntensity: 0.7 }),
      0.26, 0.14, 0.05, side * (width / 2 - 0.26), van ? 0.95 : 0.84, back + 0.01);
    // Door mirrors.
    box(group, dark, 0.14, 0.1, 0.08, side * (width / 2 + 0.07), van ? 1.2 : 0.98, cabinFront + 0.35);
  }
  box(group, dark, width - 0.1, 0.18, 0.08, 0, 0.36, front - 0.01);
  box(group, dark, width - 0.1, 0.18, 0.08, 0, 0.36, back + 0.01);
  const plateMaterial = new THREE.MeshStandardMaterial({ map: plate, roughness: 0.5 });
  const frontPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.125), plateMaterial);
  frontPlate.position.set(0, 0.42, front - 0.056);
  frontPlate.rotation.y = Math.PI;
  const rearPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.125), plateMaterial);
  rearPlate.position.set(0, van ? 0.6 : 0.52, back + 0.056);
  group.add(frontPlate, rearPlate);
  return { group, radius: van ? 2.0 : 1.75, reach: length / 2, update() {} };
}

// A donkey and cart, or a horse and sulky: the same harness at two sizes.
function makeAnimalCart(horse, random) {
  const group = new THREE.Group();
  const coat = standard(horse ? 0x5b3a22 : 0x8c8378, 0.95), dark = standard(horse ? 0x24160d : 0x3c3833, 0.95);
  const pale = standard(0xd9d2c3, 0.95), wood = standard(horse ? 0x7c1f1c : 0x9a6a35, 0.8);
  const iron = standard(0x2a2c2e, 0.6, 0.4);
  const size = horse ? 1.3 : 1;
  const animal = new THREE.Group();
  animal.scale.setScalar(size);
  animal.position.z = -1.55 * (horse ? 1.1 : 1);
  group.add(animal);
  const barrel = new THREE.Mesh(new THREE.CapsuleGeometry(0.25, 0.62, 4, 10), coat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.85, 0);
  barrel.castShadow = true;
  animal.add(barrel);
  if (!horse) box(animal, pale, 0.36, 0.14, 0.7, 0, 0.66, 0);
  const neck = box(animal, coat, 0.17, 0.5, 0.22, 0, 1.12, -0.52);
  neck.rotation.x = -0.6;
  const head = new THREE.Group();
  head.position.set(0, 1.32, -0.7);
  animal.add(head);
  box(head, coat, 0.18, 0.2, 0.42, 0, 0, -0.14).rotation.x = 0.35;
  box(head, horse ? coat : pale, 0.15, 0.13, 0.14, 0, -0.1, -0.36);
  for (const side of [-1, 1]) {
    const ear = box(head, coat, 0.05, horse ? 0.13 : 0.3, 0.07, side * 0.07, horse ? 0.16 : 0.22, 0.02);
    ear.rotation.z = -side * 0.22;
  }
  box(animal, dark, 0.04, horse ? 0.32 : 0.12, 0.34, 0, 1.3, -0.5).rotation.x = -0.6;
  const tail = box(animal, dark, 0.06, horse ? 0.6 : 0.42, 0.06, 0, 0.72, 0.58);
  tail.rotation.x = 0.25;
  const legs = [];
  for (const [x, z] of [[-0.14, -0.36], [0.14, -0.36], [-0.14, 0.4], [0.14, 0.4]]) {
    const hip = new THREE.Group();
    hip.position.set(x, 0.72, z);
    box(hip, coat, 0.09, 0.66, 0.1, 0, -0.33, 0).castShadow = true;
    box(hip, dark, 0.1, 0.08, 0.11, 0, -0.68, 0);
    animal.add(hip);
    legs.push(hip);
  }

  // The cart: two big wheels, a flat bed with low sides, two shafts to the harness.
  const cart = new THREE.Group();
  group.add(cart);
  const axle = horse ? 0.52 : 0.5, bed = horse ? 0.8 : 1.35, half = horse ? 0.5 : 0.62;
  const wheels = [];
  for (const side of [-1, 1]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(axle - 0.03, 0.03, 6, 18), iron);
    rim.rotation.y = Math.PI / 2;
    rim.position.set(side * (half + 0.1), axle, 0.45);
    const spokes = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const spoke = box(spokes, wood, 0.03, (axle - 0.04) * 2, 0.03, 0, 0, 0);
      spoke.rotation.x = i * Math.PI / 4;
    }
    spokes.position.copy(rim.position);
    cart.add(rim, spokes);
    wheels.push(spokes);
    const shaft = box(cart, wood, 0.05, 0.05, 1.9, side * 0.34 * size, 0.8, -0.75);
    shaft.rotation.x = -0.07;
  }
  box(cart, wood, half * 2, 0.07, bed, 0, axle + 0.16, 0.45).castShadow = true;
  if (!horse) {
    for (const side of [-1, 1]) box(cart, wood, 0.05, 0.3, bed, side * half, axle + 0.34, 0.45);
    box(cart, wood, half * 2, 0.3, 0.05, 0, axle + 0.34, 0.45 + bed / 2);
    // Milk churns for the creamery.
    for (const x of [-0.25, 0.22]) {
      const churn = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.5, 10), standard(0xa9adb0, 0.4, 0.7));
      churn.position.set(x, axle + 0.45, 0.85);
      cart.add(churn);
    }
  }
  box(cart, wood, half * 1.6, 0.06, 0.3, 0, axle + 0.45, 0.2);
  const driver = createPerson({ ...randomLook(random), headwear: 'flat cap', bag: false, top: 'jacket' });
  // Seated: the cart hides the legs.
  driver.group.position.set(0, axle - 0.12, 0.28);
  cart.add(driver.group);
  let stride = 0;

  function update(dt, speed) {
    stride += speed * dt * (horse ? 2.6 : 4.2);
    const swing = Math.min(1, speed / 1.2) * (horse ? 0.55 : 0.45);
    legs.forEach((leg, index) => {
      leg.rotation.x = swing * Math.sin(stride + (index === 0 || index === 3 ? 0 : Math.PI));
    });
    head.rotation.x = 0.08 * Math.sin(stride * 2) * Math.min(1, speed);
    animal.position.y = 0.02 * Math.abs(Math.sin(stride)) * Math.min(1, speed);
    tail.rotation.z = 0.25 * Math.sin(stride * 0.7);
    for (const spokes of wheels) spokes.rotation.x -= speed * dt / axle;
    driver.update(dt, 0, null, 0);
  }

  return { group, radius: 2.1, reach: 2.4, update };
}

export function createTraffic({ scene, roads, groundAt, random = Math.random }) {
  const routes = createRoutes(roads);
  const group = new THREE.Group();
  group.name = 'traffic';
  scene.add(group);
  const spot = { x: 0, z: 0, yaw: 0 };
  const vehicles = FLEET.map((kind, index) => {
    const number = `${[12, 15, 16, 19, 21, 22, 23, 24][index % 8]}${index % 3 === 0 ? '1' : '2'}-L-${1000 + Math.floor(random() * 8999)}`;
    const model = kind === 'donkey' || kind === 'horse'
      ? makeAnimalCart(kind === 'horse', random)
      : makeCar(CAR_COLOURS[Math.floor(random() * CAR_COLOURS.length)], kind === 'van', plateTexture(number));
    model.group.visible = false;
    group.add(model.group);
    return {
      kind, model, group: model.group, state: null, placed: false,
      x: 0, y: 0, z: 0, yaw: 0, speed: 0,
      top: kind === 'donkey' ? 1.7 : kind === 'horse' ? 3.6 : 6.5 + random() * 2.5,
      waited: 0, pushing: 0
    };
  });
  let active = false;

  function unplace(vehicle) {
    vehicle.placed = false;
    vehicle.group.visible = false;
    vehicle.state = null;
  }

  function place(vehicle, x, z) {
    const state = routes.spawn(x, z, NEAR, FAR, random);
    if (state === null) return;
    routes.place(state, spot);
    for (const other of vehicles) {
      if (other.placed && Math.hypot(other.x - spot.x, other.z - spot.z) < 14) return;
    }
    vehicle.state = state;
    vehicle.x = spot.x;
    vehicle.z = spot.z;
    vehicle.y = groundAt(spot.x, spot.z);
    vehicle.yaw = spot.yaw;
    vehicle.speed = vehicle.top;
    vehicle.waited = vehicle.pushing = 0;
    vehicle.placed = true;
    vehicle.group.visible = true;
  }

  function update(dt, x, z, isActive) {
    active = isActive;
    group.visible = active;
    if (!active) return;
    let missing = null;
    for (const vehicle of vehicles) {
      if (!vehicle.placed) { if (missing === null) missing = vehicle; continue; }
      if (Math.hypot(vehicle.x - x, vehicle.z - z) > TOO_FAR) unplace(vehicle);
    }
    if (missing !== null) place(missing, x, z);

    for (const vehicle of vehicles) {
      if (!vehicle.placed) continue;
      const reach = vehicle.model.reach + 3 + vehicle.speed * 0.9;
      let blocked = inTheWay(vehicle.x, vehicle.z, vehicle.yaw, x, z, reach, 1.5);
      if (!blocked && vehicle.pushing <= 0) {
        for (const other of vehicles) {
          if (other === vehicle || !other.placed) continue;
          if (inTheWay(vehicle.x, vehicle.z, vehicle.yaw, other.x, other.z, reach + other.model.reach, 1.6)) {
            blocked = true;
            // Two that block each other at a corner would wait for ever.
            vehicle.waited += dt;
            if (vehicle.waited > 5 && other.speed < 0.3) { vehicle.pushing = 2.5; vehicle.waited = 0; }
            break;
          }
        }
        if (!blocked) vehicle.waited = 0;
      }
      if (vehicle.pushing > 0) vehicle.pushing -= dt;
      const wanted = blocked ? 0 : vehicle.top;
      const change = wanted > vehicle.speed ? 2.2 * dt : -9 * dt;
      vehicle.speed = Math.max(0, wanted > vehicle.speed
        ? Math.min(wanted, vehicle.speed + change) : Math.max(wanted, vehicle.speed + change));
      routes.advance(vehicle.state, vehicle.speed * dt, random);
      routes.place(vehicle.state, spot);
      // The body follows its place on the road a little behind, which rounds the corners.
      const follow = Math.min(1, dt * 4);
      vehicle.x += (spot.x - vehicle.x) * follow;
      vehicle.z += (spot.z - vehicle.z) * follow;
      const turn = wrapAngle(spot.yaw - vehicle.yaw);
      vehicle.yaw = wrapAngle(vehicle.yaw + Math.max(-2.8 * dt, Math.min(2.8 * dt, turn)));
      const ground = groundAt(vehicle.x, vehicle.z);
      vehicle.y += Math.max(-0.2, Math.min(0.2, ground - vehicle.y));
      vehicle.group.position.set(vehicle.x, vehicle.y, vehicle.z);
      vehicle.group.rotation.y = vehicle.yaw;
      vehicle.model.update(dt, vehicle.speed);
    }
  }

  // Keeps the alien from walking through a vehicle.
  function keepApart(from, to) {
    if (!active) return to;
    for (const vehicle of vehicles) {
      if (!vehicle.placed) continue;
      const after = Math.hypot(to.x - vehicle.x, to.z - vehicle.z);
      if (after < vehicle.model.radius && after < Math.hypot(from.x - vehicle.x, from.z - vehicle.z)) return from;
    }
    return to;
  }

  return { group, vehicles, update, keepApart };
}
