import { bearingTo, compassPoint } from './sites-logic.js';

function setText(node, value) {
  if (node.textContent !== value) node.textContent = value;
}

function makeNode(doc, tag, className, id) {
  const node = doc.createElement(tag);
  node.className = className;
  node.id = id;
  return node;
}

function formatDistance(distance) {
  if (distance >= 1000) return `${(distance / 1000).toFixed(1)} km`;
  if (distance >= 100) return `${Math.round(distance / 10) * 10} m`;
  return `${Math.round(distance)} m`;
}

export function createCompass(element, sites, discoveries) {
  const doc = element.ownerDocument;
  const direction = makeNode(doc, 'span', 'compass-direction', 'compass-direction');
  const arrow = makeNode(doc, 'span', 'compass-arrow', 'compass-arrow');
  arrow.textContent = '↑';
  arrow.setAttribute('aria-hidden', 'true');
  const target = makeNode(doc, 'span', 'compass-target', 'compass-target');
  const name = makeNode(doc, 'span', 'compass-name', 'compass-name');
  const distance = makeNode(doc, 'span', 'compass-distance', 'compass-distance');
  target.append(name, ' ', distance);
  element.append(direction, ' ', arrow, ' ', target);
  element.setAttribute('aria-hidden', 'true');
  element.hidden = true;
  arrow.hidden = true;
  distance.hidden = true;

  let previousBearing = null;
  let shownBearing = 0;

  function update(player, world = false) {
    element.hidden = !!world;
    const position = player.position;
    const next = discoveries.nearest(sites, position.x, position.z);

    if (next === null) {
      direction.hidden = false;
      arrow.hidden = true;
      distance.hidden = true;
      setText(direction, compassPoint(player.yaw));
      setText(arrow, '');
      setText(name, `All ${discoveries.total} found`);
      setText(distance, '');
      previousBearing = null;
      return;
    }

    direction.hidden = false;
    arrow.hidden = false;
    distance.hidden = false;
    setText(direction, compassPoint(player.yaw));
    setText(arrow, '↑');
    setText(name, next.site.name);
    setText(distance, formatDistance(next.distance));

    const bearing = bearingTo(
      position.x, position.z, player.yaw, next.site.x, next.site.z
    );
    if (previousBearing === null) {
      shownBearing = bearing;
    } else {
      const delta = Math.atan2(
        Math.sin(bearing - previousBearing), Math.cos(bearing - previousBearing)
      );
      shownBearing += delta;
    }
    previousBearing = bearing;
    const transform = `rotate(${shownBearing * 180 / Math.PI}deg)`;
    if (arrow.style.transform !== transform) arrow.style.transform = transform;
  }

  return { update };
}
