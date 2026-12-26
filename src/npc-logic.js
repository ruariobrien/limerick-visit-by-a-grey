import { wrapAngle } from './motion.js';

const GRID_SIZE = 32;
const streetInfo = new WeakMap();

function pointKey(point) {
  return `${Math.round(point[0] * 10)},${Math.round(point[1] * 10)}`;
}

function makeInfo(road) {
  const segments = [];
  const points = [{ point: road.p[0], along: 0 }];
  let length = 0;
  for (let i = 1; i < road.p.length; i++) {
    const a = road.p[i - 1];
    const b = road.p[i];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const pieceLength = Math.hypot(dx, dz);
    if (pieceLength === 0) {
      points.push({ point: b, along: length });
      continue;
    }
    const segment = {
      a, b, dx, dz, length: pieceLength, start: length, end: length + pieceLength,
      minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]),
      minZ: Math.min(a[1], b[1]), maxZ: Math.max(a[1], b[1])
    };
    segments.push(segment);
    length += pieceLength;
    points.push({ point: b, along: length });
  }
  const info = {
    road, segments, points, length, start: road.p[0], end: road.p[road.p.length - 1]
  };
  for (const segment of segments) segment.info = info;
  return info;
}

// The part of a segment inside a circle is one interval.
function circleInterval(segment, x, z, radiusSquared) {
  const a = segment.length * segment.length;
  const b = 2 * (segment.dx * (segment.a[0] - x) + segment.dz * (segment.a[1] - z));
  const c = (segment.a[0] - x) ** 2 + (segment.a[1] - z) ** 2 - radiusSquared;
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return null;
  const middle = -b / (2 * a);
  const half = Math.sqrt(Math.max(0, discriminant)) / (2 * a);
  const low = Math.max(0, middle - half);
  const high = Math.min(1, middle + half);
  return low <= high ? [low, high] : null;
}

function eligibleIntervals(segment, x, z, from, to) {
  if (segment.maxX < x - to || segment.minX > x + to ||
      segment.maxZ < z - to || segment.minZ > z + to) return null;
  const outer = circleInterval(segment, x, z, to * to);
  if (outer === null) return null;
  if (from <= 0) return [outer];
  const inner = circleInterval(segment, x, z, from * from);
  if (inner === null) return [outer];
  const result = [];
  if (inner[0] > outer[0]) result.push([outer[0], Math.min(outer[1], inner[0])]);
  if (inner[1] < outer[1]) result.push([Math.max(outer[0], inner[1]), outer[1]]);
  return result.filter(interval => interval[1] > interval[0]);
}

function addJunction(junctions, point, road, along) {
  const key = pointKey(point);
  let entries = junctions.get(key);
  if (!entries) {
    entries = [];
    junctions.set(key, entries);
  }
  if (!entries.some(item => item.road === road && item.along === along)) {
    entries.push({ road, along });
  }
}

export function createStreets(roads) {
  const infos = [];
  for (const road of roads) {
    const info = makeInfo(road);
    if (info.length <= 0) continue;
    info.index = infos.length;
    infos.push(info);
  }

  const grid = new Map();
  for (const info of infos) {
    for (const segment of info.segments) {
      const minX = Math.floor(segment.minX / GRID_SIZE);
      const maxX = Math.floor(segment.maxX / GRID_SIZE);
      const minZ = Math.floor(segment.minZ / GRID_SIZE);
      const maxZ = Math.floor(segment.maxZ / GRID_SIZE);
      for (let x = minX; x <= maxX; x++) {
        for (let z = minZ; z <= maxZ; z++) {
          const key = `${x},${z}`;
          let list = grid.get(key);
          if (!list) {
            list = [];
            grid.set(key, list);
          }
          list.push(segment);
        }
      }
    }
  }

  const junctions = new Map();
  for (const info of infos) {
    for (const point of info.points) {
      addJunction(junctions, point.point, info.index, point.along);
    }
  }

  function near(x, z, from, to, random) {
    if (infos.length === 0) return null;
    const minX = Math.floor((x - to) / GRID_SIZE);
    const maxX = Math.floor((x + to) / GRID_SIZE);
    const minZ = Math.floor((z - to) / GRID_SIZE);
    const maxZ = Math.floor((z + to) / GRID_SIZE);
    const found = new Set();
    for (let gx = minX; gx <= maxX; gx++) {
      for (let gz = minZ; gz <= maxZ; gz++) {
        const list = grid.get(`${gx},${gz}`);
        if (list) for (const segment of list) found.add(segment);
      }
    }
    const candidates = [...found].sort((a, b) =>
      a.info.index - b.info.index || a.start - b.start);
    const choices = [];
    let total = 0;
    for (const segment of candidates) {
      if (segment.info.length < 8) continue;
      const intervals = eligibleIntervals(segment, x, z, from, to);
      if (intervals === null || intervals.length === 0) continue;
      let length = 0;
      for (const interval of intervals) length += (interval[1] - interval[0]) * segment.length;
      if (length > 0) {
        choices.push({ segment, intervals, length });
        total += length;
      }
    }
    if (total === 0) return null;

    let pick = random() * total;
    let choice = choices[choices.length - 1];
    for (const candidate of choices) {
      if (pick <= candidate.length) {
        choice = candidate;
        break;
      }
      pick -= candidate.length;
    }
    let distance = random() * choice.length;
    let interval = choice.intervals[choice.intervals.length - 1];
    for (const candidate of choice.intervals) {
      const length = (candidate[1] - candidate[0]) * choice.segment.length;
      if (distance <= length) {
        interval = candidate;
        break;
      }
      distance -= length;
    }
    const intervalLength = (interval[1] - interval[0]) * choice.segment.length;
    const fraction = intervalLength === 0 ? 0 : distance / intervalLength;
    const t = interval[0] + (interval[1] - interval[0]) * fraction;
    const direction = random() < 0.5 ? -1 : 1;
    const side = random() < 0.5 ? -1 : 1;
    return {
      road: choice.segment.info.index,
      along: choice.segment.start + t * choice.segment.length,
      direction,
      side
    };
  }

  function optionsAt(road, atEnd, direction, remaining) {
    const info = infos[road];
    const point = atEnd ? info.end : info.start;
    const entries = junctions.get(pointKey(point)) || [];
    const byRoad = new Map();
    for (const entry of entries) {
      const other = infos[entry.road];
      const exits = [];
      if (entry.along === 0) exits.push({ along: remaining, direction: 1 });
      else if (entry.along === other.length) {
        exits.push({ along: other.length - remaining, direction: -1 });
      } else {
        exits.push({ along: entry.along + remaining, direction: 1 });
        exits.push({ along: entry.along - remaining, direction: -1 });
      }
      for (const exit of exits) {
        if (entry.road === road && exit.direction !== direction) continue;
        let option = byRoad.get(entry.road);
        if (!option) {
          option = { road: entry.road, exits: [] };
          byRoad.set(entry.road, option);
        }
        if (!option.exits.some(item =>
          item.along === exit.along && item.direction === exit.direction)) {
          option.exits.push(exit);
        }
      }
    }
    return [...byRoad.values()];
  }

  function next(walk, random) {
    let road = walk.road;
    let along = walk.along;
    let direction = walk.direction;
    let side = walk.side;
    let changes = 0;
    while (true) {
      const info = infos[road];
      const atEnd = direction > 0 && along >= info.length;
      const atStart = direction < 0 && along <= 0;
      if (!atEnd && !atStart) {
        walk.road = road;
        walk.along = along;
        walk.direction = direction;
        walk.side = side;
        return walk;
      }
      if (changes >= 20) {
        walk.road = road;
        walk.along = atEnd ? info.length : 0;
        walk.direction = direction;
        walk.side = side;
        return walk;
      }
      const remaining = atEnd ? along - info.length : -along;
      const options = optionsAt(road, atEnd, direction, remaining);
      if (options.length === 0) {
        const reverseDirection = -direction;
        if (remaining < info.length) {
          direction = reverseDirection;
          side = -side;
          along = atEnd ? info.length - remaining : remaining;
          walk.road = road;
          walk.along = along;
          walk.direction = direction;
          walk.side = side;
          return walk;
        }
        const otherAtEnd = !atEnd;
        if (optionsAt(road, otherAtEnd, reverseDirection, 0).length === 0) {
          // With no exit at either end, reflect the whole overshoot at once.
          // This also keeps very large steps from bouncing forever.
          const turns = Math.floor(remaining / info.length);
          const remainder = remaining - turns * info.length;
          const inward = turns % 2 === 0 ? remainder : info.length - remainder;
          along = atEnd ? info.length - inward : inward;
          direction = reverseDirection * (turns % 2 === 0 ? 1 : -1);
          side = turns % 2 === 0 ? -side : side;
          walk.road = road;
          walk.along = along;
          walk.direction = direction;
          walk.side = side;
          return walk;
        }
        direction = reverseDirection;
        side = -side;
        along = atEnd ? info.length - remaining : remaining;
        continue;
      }
      const option = options.length === 1 ? options[0] :
        options[Math.floor(random() * options.length)];
      const exit = option.exits.length === 1 ? option.exits[0] :
        option.exits[Math.floor(random() * option.exits.length)];
      road = option.road;
      along = exit.along;
      direction = exit.direction;
      changes++;
    }
  }

  const streets = { roads: infos.map(info => info.road), near, next };
  streetInfo.set(streets, infos);
  return streets;
}

function infosFor(streets) {
  let infos = streetInfo.get(streets);
  if (!infos) infos = streets.roads.map(road => makeInfo(road));
  return infos;
}

export function placeOn(streets, walk, out) {
  if (!out) out = {};
  const info = infosFor(streets)[walk.road];
  const along = Math.max(0, Math.min(info.length, walk.along));
  let segment = info.segments[0];
  if (walk.direction > 0) {
    for (const candidate of info.segments) {
      segment = candidate;
      if (along < candidate.end || candidate.end === info.length) break;
    }
  } else {
    for (let i = info.segments.length - 1; i >= 0; i--) {
      segment = info.segments[i];
      if (along > segment.start || segment.start === 0) break;
    }
  }
  const fraction = Math.max(0, Math.min(1, (along - segment.start) / segment.length));
  const x = segment.a[0] + segment.dx * fraction;
  const z = segment.a[1] + segment.dz * fraction;
  const fx = segment.dx / segment.length * walk.direction;
  const fz = segment.dz / segment.length * walk.direction;
  const offset = Math.max(0.3, info.road.w / 2 - 0.6);
  out.x = x - walk.side * offset * fz;
  out.z = z + walk.side * offset * fx;
  out.yaw = wrapAngle(Math.atan2(-fx, -fz));
  return out;
}

const LOOK_AHEAD = 3.5, GAP = 0.75, MAX_ASIDE = 1.5, ASIDE_SPEED = 0.9;
const wayAhead = new Float64Array(8), wayLat = new Float64Array(8);

function keepsClear(offset, count) {
  for (let i = 0; i < count; i++) if (Math.abs(offset - wayLat[i]) < GAP - 0.03) return false;
  return true;
}

// How far to the right of the path (metres, left is negative) this person should walk now.
export function sideOffset(person, people, dt, isFree) {
  const { x, z, yaw } = person.target;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  let count = 0;
  for (let i = 0; i < people.length; i++) {
    const other = people[i];
    if (other === person || other.placed === false) continue;
    const dx = other.x - x, dz = other.z - z;
    const ahead = dx * fx + dz * fz;
    const lat = dz * fx - dx * fz;
    if (ahead < -0.4 || ahead > LOOK_AHEAD || Math.abs(lat) > MAX_ASIDE + GAP) continue;
    const closing = person.speed - (other.vx * fx + other.vz * fz);
    if (closing < 0.2 && ahead > 0.5) continue;
    if (count === wayLat.length) break;
    wayAhead[count] = ahead;
    wayLat[count++] = lat;
  }
  let wanted = 0;
  if (!keepsClear(0, count)) {
    let best = Infinity;
    for (let i = 0; i < count; i++) for (let side = 1; side >= -1; side -= 2) {
      const offset = wayLat[i] + side * GAP;
      const cost = Math.abs(offset - person.aside) + 0.3 * Math.abs(offset) - 0.05 * side;
      if (Math.abs(offset) > MAX_ASIDE || cost >= best || !keepsClear(offset, count)) continue;
      const ahead = Math.max(0, wayAhead[i]);
      if (!isFree(x - fz * offset, z + fx * offset) ||
          !isFree(x + fx * ahead - fz * offset, z + fz * ahead + fx * offset)) continue;
      best = cost;
      wanted = offset;
    }
  }
  const step = ASIDE_SPEED * dt;
  return person.aside + Math.max(-step, Math.min(step, wanted - person.aside));
}

function shuffled(list, random) {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function makeDeck(list, history) {
  return { list, remaining: [], history };
}

function takeLine(deck, random, freshOnly = false) {
  if (deck.list.length === 0) return null;
  if (deck.remaining.length === 0) deck.remaining = shuffled(deck.list, random);
  const recent = deck.history.recent;
  let index = deck.remaining.findIndex(line => !recent.includes(line));
  if (index < 0 && (freshOnly || deck.list.length >= 8)) return null;
  if (index < 0) {
    // Only very small bags need to repeat; longer bags wait for a fresh line.
    let oldest = Infinity;
    index = 0;
    for (let i = 0; i < deck.remaining.length; i++) {
      const at = deck.history.last.get(deck.remaining[i]) ?? -1;
      if (at < oldest) {
        oldest = at;
        index = i;
      }
    }
  }
  const line = deck.remaining.splice(index, 1)[0];
  recent.push(line);
  if (recent.length > 8) recent.shift();
  deck.history.last.set(line, deck.history.count++);
  return line;
}

function duration(text) {
  return Math.max(3, Math.min(7, 1.5 + 0.055 * text.length));
}

export function createTalk(lines, random) {
  const history = { recent: [], last: new Map(), count: 0 };
  const greet = makeDeck(lines.greet, history);
  const chat = makeDeck(lines.chat, history);
  const sites = new Map();
  for (const [id, list] of Object.entries(lines.bySite || {})) {
    sites.set(id, makeDeck(list, history));
  }
  const lastTalked = new Map();
  let now = 0;
  let speaker = null;
  let text = null;
  let remaining = 0;
  let lastEnded = -Infinity;

  function personById(people, id) {
    return people.find(person => person.id === id) || null;
  }

  function nearest(people, x, z, eligible, range) {
    let best = null;
    let bestDistance = Infinity;
    for (const person of people) {
      const distance = Math.hypot(person.x - x, person.z - z);
      if (distance > range || (eligible && !eligible(person))) continue;
      if (distance < bestDistance) {
        best = person;
        bestDistance = distance;
      }
    }
    return best;
  }

  function finish(at) {
    if (speaker !== null) lastTalked.set(speaker, at);
    lastEnded = at;
    speaker = null;
    text = null;
    remaining = 0;
  }

  function begin(person, line) {
    if (line === null) return false;
    speaker = person.id;
    text = line;
    remaining = duration(line);
    return true;
  }

  function automaticLine(siteId) {
    const site = siteId !== null && siteId !== undefined ? sites.get(String(siteId)) : null;
    if (site && site.list.length > 0 && random() < 0.5 &&
        site.list.some(line => !history.recent.includes(line))) {
      const line = takeLine(site, random, true);
      if (line !== null) return line;
    }
    return takeLine(greet, random);
  }

  function startAutomatic(people, x, z, siteId) {
    if (speaker !== null || now - lastEnded < 1.5) return false;
    const person = nearest(people, x, z, candidate =>
      candidate.seen !== false && now - (lastTalked.get(candidate.id) ?? -Infinity) >= 25, 7);
    return person ? begin(person, automaticLine(siteId)) : false;
  }

  function update(dt, people, x, z, siteId) {
    const frameEnd = now + dt;
    const idleAtStart = speaker === null;
    const startedAtStart = startAutomatic(people, x, z, siteId);
    if (speaker !== null) {
      const person = personById(people, speaker);
      if (!person || Math.hypot(person.x - x, person.z - z) > 12) finish(now);
      else if (remaining <= dt) finish(now + remaining);
      else remaining -= dt;
    }
    now = frameEnd;
    if (idleAtStart && !startedAtStart) startAutomatic(people, x, z, siteId);
  }

  function ask(people, x, z, siteId) {
    const person = nearest(people, x, z, candidate => candidate.seen !== false, 4.5);
    if (!person) return false;
    const line = takeLine(chat, random);
    if (line === null) return false;
    if (speaker !== null) finish(now);
    return begin(person, line);
  }

  return {
    get speaker() { return speaker; },
    get text() { return text; },
    update,
    ask
  };
}
