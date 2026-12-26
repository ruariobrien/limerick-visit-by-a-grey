import * as THREE from 'three';
import { buildGround } from './ground.js';
import { buildRoads } from './roads.js';
import { buildBuildings } from './buildings.js';
import { buildLandmarks } from './landmarks.js';
import { orderGroundLayers } from './ground-layers.js';

export function buildCity(city) {
  const group = new THREE.Group();
  group.name = 'city';
  group.add(buildGround(city));
  group.add(buildRoads(city));
  group.add(buildBuildings(city));
  group.add(buildLandmarks());
  orderGroundLayers(group);
  return group;
}
