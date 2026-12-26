import * as THREE from 'three';
import { buildGround } from './ground.js';
import { buildRoads } from './roads.js';
import { buildBuildings } from './buildings.js';
import { buildLandmarks } from './landmarks.js';
import { buildStMarys } from './st-marys.js';
import { buildStJohns } from './st-johns.js';
import { buildHuntMuseum } from './hunt-museum.js';
import { buildMonuments } from './monuments.js';
import { buildBridgeArches } from './bridge-arches.js';
import { orderGroundLayers } from './ground-layers.js';

// These buildings have their own model; collision still uses the city outlines.
const HERITAGE = new Set([87651393, 7374756, -7382063, 87651394]);

export function buildCity(city) {
  const group = new THREE.Group();
  group.name = 'city';
  group.add(buildGround(city));
  group.add(buildRoads(city));
  group.add(buildBuildings(city, HERITAGE));
  group.add(buildLandmarks());
  group.add(buildStMarys());
  group.add(buildStJohns());
  group.add(buildHuntMuseum());
  group.add(buildMonuments());
  group.add(buildBridgeArches());
  orderGroundLayers(group);
  return group;
}
