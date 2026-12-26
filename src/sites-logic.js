const TAU = Math.PI * 2;
const DISCOVERY_KEY = 'limerick-discovered';
const COMPASS_POINTS = ['N', 'NW', 'W', 'SW', 'S', 'SE', 'E', 'NE'];

export function pickSite(sites, x, z, currentId) {
  let best = null;
  for (const site of sites) {
    const distance = Math.hypot(site.x - x, site.z - z);
    const limit = site.id === currentId ? site.r + 6 : site.r;
    if (distance > limit) continue;
    if (best === null || site.r < best.r) best = site;
  }
  return best;
}

export function createVisit() {
  let site = null;
  let open = false;

  function sameSite(a, b) {
    return a === b || (a != null && b != null && a.id === b.id);
  }

  return {
    get site() { return site; },
    get open() { return open; },
    update(next) {
      if (next == null) next = null;
      if (sameSite(site, next)) return;
      site = next;
      open = next !== null;
    },
    close() {
      open = false;
    },
    reopen() {
      if (site !== null) open = true;
    }
  };
}

export function createDiscoveries(ids, storage) {
  const known = new Set(ids);
  const found = new Set();

  function readSaved() {
    try {
      const savedText = storage ? storage.getItem(DISCOVERY_KEY) : null;
      if (savedText != null) {
        const saved = JSON.parse(savedText);
        if (Array.isArray(saved)) {
          for (const id of saved) {
            if (known.has(id)) found.add(id);
          }
        }
      }
    } catch (error) {
      // An unavailable storage must not stop the game.
    }
  }

  readSaved();

  return {
    get count() { return found.size; },
    total: known.size,
    has(id) {
      return found.has(id);
    },
    add(id) {
      readSaved();
      if (!known.has(id) || found.has(id)) return false;
      found.add(id);
      try {
        if (storage) {
          storage.setItem(DISCOVERY_KEY, JSON.stringify([...found]));
        }
      } catch (error) {
        // The in-memory discovery still counts when saving fails.
      }
      return true;
    },
    nearest(sites, x, z) {
      let nearest = null;
      let nearestDistance = Infinity;
      for (const site of sites) {
        if (found.has(site.id)) continue;
        const distance = Math.hypot(site.x - x, site.z - z);
        if (distance < nearestDistance) {
          nearest = site;
          nearestDistance = distance;
        }
      }
      return nearest === null ? null : { site: nearest, distance: nearestDistance };
    }
  };
}

export function bearingTo(fromX, fromZ, yaw, toX, toZ) {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  if (dx === 0 && dz === 0) return 0;

  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const forward = -dx * sin - dz * cos;
  const right = dx * cos - dz * sin;
  let angle = Math.atan2(right, forward);
  if (angle <= -Math.PI) angle += TAU;
  return angle === 0 ? 0 : angle;
}

export function compassPoint(yaw) {
  if (!Number.isFinite(yaw)) yaw = 0;
  let angle = yaw % TAU;
  if (angle < 0) angle += TAU;
  const index = Math.round(angle / (TAU / 8)) % 8;
  return COMPASS_POINTS[index];
}
