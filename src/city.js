import * as THREE from 'three';
import { buildGround } from './ground.js';
import { buildRoads } from './roads.js';
import { buildBuildings } from './buildings.js';
import { buildChurches, CHURCH_IDS } from './churches.js';
import { buildLandmarks } from './landmarks.js';
import { buildStMarys } from './st-marys.js';
import { buildStJohns } from './st-johns.js';
import { buildHuntMuseum } from './hunt-museum.js';
import { buildMonuments } from './monuments.js';
import { buildMilkMarket } from './milk-market.js';
import { buildPeoplesPark } from './peoples-park.js';
import { buildBridgeArches } from './bridge-arches.js';
import { buildArchways } from './archways.js';
import { buildStreetFronts } from './street-fronts.js';
import { buildRiverSteps } from './river-steps.js';
import { orderGroundLayers } from './ground-layers.js';
import { PUB_SKIP } from './pub-logic.js';

// These buildings have their own model; collision still uses the city outlines.
// The last two are the houses that became the Curragower.
const HERITAGE = new Set([87651393, 7374756, -7382063, 87651394, -1612941, ...CHURCH_IDS, ...PUB_SKIP]);

export function buildCity(city, shops = {}) {
  const group = new THREE.Group();
  group.name = 'city';
  group.add(buildGround(city));
  group.add(buildRoads(city));
  group.add(buildBuildings(city, HERITAGE));
  group.add(buildChurches(city));
  group.add(buildArchways(city));
  group.add(buildLandmarks());
  group.add(buildStMarys());
  group.add(buildStJohns());
  group.add(buildHuntMuseum());
  group.add(buildMonuments());
  group.add(buildMilkMarket(city));
  group.add(buildPeoplesPark());
  group.add(buildBridgeArches());
  orderGroundLayers(group);
  // Wall details must not be treated as ground layers by the ordering pass.
  group.add(buildStreetFronts(city, HERITAGE, shops));
  group.add(buildRiverSteps());
  return group;
}
