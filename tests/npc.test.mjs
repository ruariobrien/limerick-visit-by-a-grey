import { test, eq, ok, near, done } from './harness.mjs';
import { createStreets, placeOn, sideOffset, createTalk } from '../src/npc-logic.js';

const PI = Math.PI;

function seeded(seed = 1) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function road(p, w = 4) {
  return { p, w };
}

function pointOnRoad(road, along) {
  for (let i = 1; i < road.p.length; i++) {
    const a = road.p[i - 1];
    const b = road.p[i];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (along <= length) {
      const t = length === 0 ? 0 : along / length;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    along -= length;
  }
  return road.p[road.p.length - 1];
}

function walkPoint(streets, walk) {
  return pointOnRoad(streets.roads[walk.road], walk.along);
}

function distanceToSegment(x, z, a, b) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const lengthSquared = dx * dx + dz * dz;
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1,
    ((x - a[0]) * dx + (z - a[1]) * dz) / lengthSquared));
  return Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t));
}

function distanceToRoad(x, z, road) {
  let result = Infinity;
  for (let i = 1; i < road.p.length; i++) {
    result = Math.min(result, distanceToSegment(x, z, road.p[i - 1], road.p[i]));
  }
  return result;
}

function person(id, x = 0, z = 0) {
  return { id, x, z };
}

function talkLines(greet = ['hello'], chat = ['chat'], bySite = {}) {
  return { greet, chat, bySite };
}

function collectAutomatic(lines, random, count, siteId) {
  const talk = createTalk(lines, random);
  const spoken = [];
  for (let i = 0; i < count; i++) {
    talk.update(0, [person(`p${i}`)], 0, 0, siteId);
    ok(talk.text !== null);
    spoken.push(talk.text);
    talk.update(30, [], 0, 0, siteId);
  }
  return spoken;
}

function smallestRepeatGap(spoken) {
  const last = new Map();
  let result = Infinity;
  for (let i = 0; i < spoken.length; i++) {
    if (last.has(spoken[i])) result = Math.min(result, i - last.get(spoken[i]));
    last.set(spoken[i], i);
  }
  return result;
}

test('createStreets keeps short roads but near ignores them', () => {
  const streets = createStreets([
    road([[0, 0], [20, 0]]),
    road([[0, 20], [5, 20]])
  ]);
  eq(streets.roads.length, 2);
  eq(createStreets([]).near(0, 0, 0, 10, seeded()), null);
  eq(createStreets([road([[0, 20], [5, 20]])]).near(2.5, 20, 0, 10, seeded()), null);
  eq(streets.near(100, 100, 0, 5, seeded()), null);

  const walk = streets.near(10, 0, 2, 5, seeded(4));
  ok(walk !== null);
  eq(walk.road, 0);
  ok(walk.direction === 1 || walk.direction === -1);
  ok(walk.side === 1 || walk.side === -1);
  const point = walkPoint(streets, walk);
  const distance = Math.hypot(point[0] - 10, point[1]);
  ok(distance >= 2 - 1e-8 && distance <= 5 + 1e-8,
    `sample distance was ${distance}`);
});

test('near chooses roads in proportion to their available length', () => {
  const streets = createStreets([
    road([[0, 0], [20, 0]]),
    road([[0, 0], [10, 0]])
  ]);
  const random = seeded(19);
  let longRoad = 0;
  for (let i = 0; i < 4000; i++) {
    const walk = streets.near(10, 0, 0, 100, random);
    ok(walk !== null);
    if (walk.road === 0) longRoad++;
  }
  const fraction = longRoad / 4000;
  ok(fraction > 0.58 && fraction < 0.75, `long-road fraction was ${fraction}`);
});

test('placeOn uses the walking direction, side, and the piece at a bend', () => {
  const streets = createStreets([road([[0, 0], [10, 0], [10, 10]])]);
  const out = placeOn(streets, { road: 0, along: 5, direction: 1, side: 1 }, {});
  near(out.x, 5);
  near(out.z, 1.4);
  near(out.yaw, -PI / 2);

  const south = placeOn(streets, { road: 0, along: 15, direction: 1, side: 1 }, {});
  near(south.x, 8.6);
  near(south.z, 5);
  near(south.yaw, PI);

  const afterBend = placeOn(streets, { road: 0, along: 10, direction: 1, side: 1 }, {});
  near(afterBend.x, 8.6);
  near(afterBend.z, 0);
  near(afterBend.yaw, PI);
  const beforeBend = placeOn(streets, { road: 0, along: 10, direction: -1, side: 1 }, {});
  near(beforeBend.x, 10);
  near(beforeBend.z, -1.4);
  near(beforeBend.yaw, PI / 2);

  const narrow = createStreets([road([[0, 0], [10, 0]], 1)]);
  const minimum = placeOn(narrow, { road: 0, along: 5, direction: 1, side: 1 }, {});
  near(minimum.z, 0.3);
});

test('next carries overflow into a random connecting road and keeps the side', () => {
  const streets = createStreets([
    road([[0, 0], [10, 0]]),
    road([[10, 0], [10, 10]]),
    road([[20, 0], [10, 0]])
  ]);
  const first = streets.next({ road: 0, along: 10.25, direction: 1, side: 1 }, () => 0);
  eq(first, { road: 1, along: 0.25, direction: 1, side: 1 });
  const second = streets.next({ road: 0, along: 10.25, direction: 1, side: 1 }, () => 0.99);
  eq(second, { road: 2, along: 9.75, direction: -1, side: 1 });
});

test('next turns around at a dead end and reverses the side', () => {
  const streets = createStreets([road([[0, 0], [10, 0]])]);
  eq(streets.next({ road: 0, along: 10.25, direction: 1, side: 1 }, seeded()),
    { road: 0, along: 9.75, direction: -1, side: -1 });
  eq(streets.next({ road: 0, along: -0.25, direction: -1, side: 1 }, seeded()),
    { road: 0, along: 0.25, direction: 1, side: -1 });
  eq(streets.next({ road: 0, along: 35.25, direction: 1, side: 1 }, seeded()),
    { road: 0, along: 4.75, direction: -1, side: -1 });
});

test('next joins an end to the middle of another road in either direction', () => {
  const streets = createStreets([
    road([[0, 0], [0, 50]]),
    road([[-50, 50], [0, 50], [50, 50]])
  ]);
  const forward = streets.next(
    { road: 0, along: 50.25, direction: 1, side: 1 }, () => 0);
  eq(forward, { road: 1, along: 50.25, direction: 1, side: 1 });
  const backward = streets.next(
    { road: 0, along: 50.25, direction: 1, side: 1 }, () => 0.99);
  eq(backward, { road: 1, along: 49.75, direction: -1, side: 1 });
});

test('next crosses a short link between two long roads', () => {
  const streets = createStreets([
    road([[0, 0], [10, 0]]),
    road([[10, 0], [13, 0]]),
    road([[13, 0], [23, 0]])
  ]);
  eq(streets.roads.length, 3);
  eq(streets.near(11.5, 0, 0, 1, seeded()), null);
  eq(streets.next({ road: 0, along: 13.25, direction: 1, side: 1 }, () => 0),
    { road: 2, along: 0.25, direction: 1, side: 1 });
});

test('next stops at the end after twenty road changes', () => {
  const chain = Array.from({ length: 30 }, (_, i) => road([[i, 0], [i + 1, 0]]));
  const streets = createStreets(chain);
  eq(streets.next({ road: 0, along: 25.25, direction: 1, side: 1 }, () => 0),
    { road: 20, along: 1, direction: 1, side: 1 });
});

test('next handles a ring whose two ends are the same point', () => {
  const ring = road([[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]);
  const alone = createStreets([ring]);
  eq(alone.next({ road: 0, along: 40.25, direction: 1, side: 1 }, seeded()),
    { road: 0, along: 0.25, direction: 1, side: 1 });
  eq(alone.next({ road: 0, along: -0.25, direction: -1, side: 1 }, seeded()),
    { road: 0, along: 39.75, direction: -1, side: 1 });

  const streets = createStreets([ring, road([[0, 0], [-10, 0]])]);
  eq(streets.next({ road: 0, along: 40.25, direction: 1, side: 1 }, () => 0),
    { road: 0, along: 0.25, direction: 1, side: 1 });
  eq(streets.next({ road: 0, along: 40.25, direction: 1, side: 1 }, () => 0.99),
    { road: 1, along: 0.25, direction: 1, side: 1 });
});

test('walking 5,000 half-metre steps stays on roads without large jumps', () => {
  const streets = createStreets([
    road([[0, 0], [10, 0]]),
    road([[10, 0], [20, 0]]),
    road([[20, 0], [20, 10], [30, 10]]),
    road([[30, 10], [30, 20], [0, 20]]),
    road([[0, 20], [0, 0]]),
    road([[10, 0], [10, -10]])
  ]);
  const random = seeded(73);
  let walk = { road: 0, along: 1, direction: 1, side: 1 };
  let previous = placeOn(streets, walk, {});
  for (let i = 0; i < 5000; i++) {
    walk.along += walk.direction * 0.5;
    walk = streets.next(walk, random);
    const current = placeOn(streets, walk, {});
    const currentRoad = streets.roads[walk.road];
    const distance = distanceToRoad(current.x, current.z, currentRoad);
    ok(distance <= currentRoad.w / 2 + 0.1 + 1e-7,
      `step ${i} left the road by ${distance}`);
    const jump = Math.hypot(current.x - previous.x, current.z - previous.z);
    ok(jump <= 0.5 + 2 * currentRoad.w + 1e-7,
      `step ${i} jumped ${jump} m`);
    previous = current;
  }
});

test('automatic talk chooses the nearest eligible person and breaks ties by list order', () => {
  const nearestTalk = createTalk(talkLines(), seeded());
  nearestTalk.update(0, [person('far', 3), person('near', 1)], 0, 0, null);
  eq(nearestTalk.speaker, 'near');
  eq(nearestTalk.text, 'hello');

  const tiedTalk = createTalk(talkLines(), seeded());
  tiedTalk.update(0, [person('first', 1), person('second', -1)], 0, 0, null);
  eq(tiedTalk.speaker, 'first');
});

test('talk duration is bounded and the global and personal cooldowns apply', () => {
  const shortTalk = createTalk(talkLines(['x']), seeded());
  const people = [person('a')];
  shortTalk.update(0, people, 0, 0, null);
  shortTalk.update(2.875, people, 0, 0, null);
  eq(shortTalk.speaker, 'a');
  shortTalk.update(0.125, people, 0, 0, null);
  eq(shortTalk.speaker, null);
  eq(shortTalk.text, null);
  shortTalk.update(1.375, people, 0, 0, null);
  eq(shortTalk.speaker, null);
  shortTalk.update(0.125, people, 0, 0, null);
  eq(shortTalk.speaker, null, 'the same person must wait 25 seconds');

  const longTalk = createTalk(talkLines(['x'.repeat(100)]), seeded());
  longTalk.update(0, people, 0, 0, null);
  longTalk.update(6.875, people, 0, 0, null);
  eq(longTalk.speaker, 'a');
  longTalk.update(0.125, people, 0, 0, null);
  eq(longTalk.speaker, null);

  const otherTalk = createTalk(talkLines(), seeded());
  otherTalk.update(0, people, 0, 0, null);
  otherTalk.update(3, people, 0, 0, null);
  otherTalk.update(1.375, [person('b')], 0, 0, null);
  eq(otherTalk.speaker, null);
  otherTalk.update(0.125, [person('b')], 0, 0, null);
  eq(otherTalk.speaker, 'b');
});

test('talk ends early when the speaker leaves the list or moves away', () => {
  const goneTalk = createTalk(talkLines(), seeded());
  goneTalk.update(0, [person('a')], 0, 0, null);
  goneTalk.update(0, [], 0, 0, null);
  eq(goneTalk.speaker, null);

  const farTalk = createTalk(talkLines(), seeded());
  farTalk.update(0, [person('a')], 0, 0, null);
  farTalk.update(0, [person('a', 12.1)], 0, 0, null);
  eq(farTalk.speaker, null);

  const edgeTalk = createTalk(talkLines(), seeded());
  edgeTalk.update(0, [person('a')], 0, 0, null);
  edgeTalk.update(0, [person('a', 12)], 0, 0, null);
  eq(edgeTalk.speaker, 'a');
});

test('automatic talk reaches 7 m while ask stays within 4.5 m', () => {
  const talk = createTalk(talkLines(), seeded());
  talk.update(0, [person('a', 6)], 0, 0, null);
  eq(talk.speaker, 'a');
  eq(talk.ask([person('a', 6)], 0, 0, null), false);
  eq(talk.speaker, 'a');
});

test('site lines are used half of the time and otherwise greetings are used', () => {
  const lines = talkLines(['greet'], ['chat'], { castle: ['site'] });
  const siteTalk = createTalk(lines, () => 0);
  siteTalk.update(0, [person('a')], 0, 0, 'castle');
  eq(siteTalk.text, 'site');

  const greetTalk = createTalk(lines, () => 0.9);
  greetTalk.update(0, [person('a')], 0, 0, 'castle');
  eq(greetTalk.text, 'greet');

  const unknownTalk = createTalk(lines, () => 0);
  unknownTalk.update(0, [person('a')], 0, 0, 'unknown');
  eq(unknownTalk.text, 'greet');
});

test('each line bag is exhausted before repeating and does not repeat at the restart', () => {
  const talk = createTalk(talkLines(['a', 'b', 'c']), seeded(8));
  const people = [person('a')];
  const lines = [];
  for (let i = 0; i < 7; i++) {
    talk.update(0, people, 0, 0, null);
    lines.push(talk.text);
    talk.update(7, people, 0, 0, null);
    talk.update(25, people, 0, 0, null);
  }
  eq([...lines.slice(0, 3)].sort(), ['a', 'b', 'c']);
  eq([...lines.slice(3, 6)].sort(), ['a', 'b', 'c']);
  ok(lines[3] !== lines[2]);
  ok(lines[6] !== lines[5]);

  const chatTalk = createTalk(talkLines(['greet'], ['a', 'b', 'c']), seeded(11));
  const chatLines = [];
  for (let i = 0; i < 6; i++) {
    ok(chatTalk.ask(people, 0, 0, null));
    chatLines.push(chatTalk.text);
  }
  eq([...chatLines.slice(0, 3)].sort(), ['a', 'b', 'c']);
  eq([...chatLines.slice(3, 6)].sort(), ['a', 'b', 'c']);
  ok(chatLines[3] !== chatLines[2]);
});

test('no line returns within the last eight talks', () => {
  for (const site of [['site'], ['s1', 's2', 's3']]) {
    const greet = Array.from({ length: 20 }, (_, i) => `g${i}`);
    const spoken = collectAutomatic(
      talkLines(greet, ['chat'], { castle: site }), seeded(123), 2000, 'castle');
    const gap = smallestRepeatGap(spoken);
    ok(Number.isFinite(gap) && gap > 8, `smallest repeat gap was ${gap}`);
  }
});

test('ask answers immediately, interrupts another talk, and ignores cooldowns', () => {
  const people = [person('a', 1), person('b', 0.5)];
  const talk = createTalk(talkLines(), seeded());
  talk.update(0, [people[0]], 0, 0, null);
  eq(talk.speaker, 'a');
  ok(talk.ask(people, 0, 0, null));
  eq(talk.speaker, 'b');
  eq(talk.text, 'chat');

  const recent = createTalk(talkLines(), seeded());
  recent.update(0, [people[0]], 0, 0, null);
  recent.update(3, [people[0]], 0, 0, null);
  ok(recent.ask([people[0]], 0, 0, null));
  eq(recent.speaker, 'a');
  eq(recent.text, 'chat');

  const none = createTalk(talkLines(), seeded());
  none.update(0, [people[0]], 0, 0, null);
  eq(none.ask([person('far', 5)], 0, 0, null), false);
  eq(none.speaker, 'a');
  eq(none.text, 'hello');

  const emptyChat = createTalk(talkLines(['hello'], []), seeded());
  emptyChat.update(0, [people[0]], 0, 0, null);
  eq(emptyChat.ask([people[0]], 0, 0, null), false);
  eq(emptyChat.speaker, 'a');
  eq(emptyChat.text, 'hello');
});

test('one-line lists and a very long frame are safe', () => {
  const talk = createTalk(talkLines(['only'], ['only chat']), seeded());
  const people = [person('a')];
  talk.update(0, people, 0, 0, null);
  eq(talk.text, 'only');
  talk.update(5, people, 0, 0, null);
  eq(talk.speaker, null);
  eq(talk.text, null);
  ok(talk.ask(people, 0, 0, null));
  eq(talk.text, 'only chat');
  ok(talk.ask(people, 0, 0, null));
  eq(talk.text, 'only chat');

  const longFrame = createTalk(talkLines(), seeded());
  longFrame.update(5, people, 0, 0, null);
  eq(longFrame.speaker, null);
  eq(longFrame.text, null);
});

test('unseen people neither start automatically nor consume asked lines', () => {
  const talk = createTalk(talkLines(['hello'], ['first', 'second']), () => 0.99);
  const hidden = person('hidden', 3);
  hidden.seen = false;
  talk.update(0, [hidden], 0, 0, null);
  eq(talk.speaker, null);
  eq(talk.ask([hidden], 0, 0, null), false);
  hidden.seen = true;
  ok(talk.ask([hidden], 0, 0, null));
  eq(talk.text, 'first');
});

test('ask chooses a visible person instead of a nearer unseen person', () => {
  const near = person('near', 1);
  near.seen = false;
  const far = person('far', 4);
  far.seen = true;
  const talk = createTalk(talkLines(), seeded());
  ok(talk.ask([near, far], 0, 0, null));
  eq(talk.speaker, 'far');
});

test('an unseen person continues an existing talk', () => {
  const talk = createTalk(talkLines(['hello']), seeded());
  const speaking = person('speaker', 3);
  speaking.seen = true;
  talk.update(0, [speaking], 0, 0, null);
  eq(talk.speaker, 'speaker');
  speaking.seen = false;
  talk.update(1, [speaking], 0, 0, null);
  eq(talk.speaker, 'speaker');
  eq(talk.text, 'hello');
});

test('people without a seen field count as seen', () => {
  const unmarked = person('unmarked', 3);
  const automatic = createTalk(talkLines(), seeded());
  automatic.update(0, [unmarked], 0, 0, null);
  eq(automatic.speaker, 'unmarked');

  const asked = createTalk(talkLines(), seeded());
  ok(asked.ask([unmarked], 0, 0, null));
  eq(asked.speaker, 'unmarked');
});

function walker(id, x = 0, z = 0, speed = 1, aside = 0) {
  return {
    id, x, z, speed, aside, vx: 0, vz: 0, placed: true,
    target: { x, z, yaw: 0 }
  };
}

function walkingPerson(id, x, z, speed, vx, vz) {
  const result = walker(id, x, z, speed);
  result.vx = vx;
  result.vz = vz;
  if (vx !== 0 || vz !== 0) result.target.yaw = Math.atan2(-vx, -vz);
  result.target.vx = vx;
  result.target.vz = vz;
  return result;
}

const freeEverywhere = () => true;

test('sideOffset ignores people who are not in the way', () => {
  const me = walker('me');
  const scenarios = [
    [me],
    [me, walker('behind', 0, 1)],
    [me, walker('far', 0, -5)],
    [me, { ...walker('hidden', 0, -2), placed: false }]
  ];
  for (const people of scenarios) eq(sideOffset(me, people, 10, freeEverywhere), 0);
  me.aside = 0.6;
  eq(sideOffset(me, [me], 10, freeEverywhere), 0);
});

test('sideOffset chooses the clear side around someone standing ahead', () => {
  const me = walker('me');
  const other = walker('other', 0, -2);
  eq(sideOffset(me, [me, other], 10, freeEverywhere), 0.75);
  other.x = 0.3;
  eq(sideOffset(me, [me, other], 10, freeEverywhere), -0.45);
  other.x = -0.3;
  eq(sideOffset(me, [me, other], 10, freeEverywhere), 0.45);
});

test('sideOffset respects blocked sides and stays centred when none is free', () => {
  const me = walker('me');
  const other = walker('other', 0, -2);
  eq(sideOffset(me, [me, other], 10, x => x <= 0.5), -0.75);
  eq(sideOffset(me, [me, other], 10, () => false), 0);
});

test('sideOffset keeps clear of two people standing side by side', () => {
  const me = walker('me');
  const first = walker('first', 0, -2);
  const second = walker('second', 0.9, -2);
  eq(sideOffset(me, [me, first, second], 10, freeEverywhere), -0.75);
});

test('sideOffset considers closing speed when someone walks away', () => {
  const me = walker('me', 0, 0, 1.2);
  const other = walker('other', 0, -2, 1.2);
  other.vz = -1.2;
  eq(sideOffset(me, [me, other], 10, freeEverywhere), 0);
  other.vz = -0.8;
  eq(sideOffset(me, [me, other], 10, freeEverywhere), 0.75);
});

test('sideOffset limits each change and does nothing with dt zero', () => {
  const other = walker('other', 0, -2);
  for (const initial of [0, 1.2]) {
    const me = walker('me', 0, 0, 1, initial);
    const people = [me, other];
    for (const dt of [0, 0.001, 0.1, 1, 10]) {
      const before = me.aside;
      const result = sideOffset(me, people, dt, freeEverywhere);
      ok(Math.abs(result - before) <= 0.9 * dt + 1e-12,
        `aside changed by ${Math.abs(result - before)} with dt ${dt}`);
      if (dt === 0) eq(result, before);
      me.aside = result;
    }
  }
});

test('sideOffset stays finite with more than eight people in the way', () => {
  const me = walker('me');
  const people = [me];
  for (let i = 0; i < 12; i++) {
    people.push(walker(`other-${i}`, (i % 3 - 1) * 0.4, -1 - i * 0.1));
  }
  ok(Number.isFinite(sideOffset(me, people, 10, freeEverywhere)));
});

function simulateWalk(people, minimum) {
  const dt = 1 / 60;
  let closest = Infinity;
  const previousAside = people.map(current => current.aside);
  const lastSign = people.map(() => 0);
  const turns = people.map(() => 0);
  for (let step = 0; step < 25 * 60; step++) {
    for (const current of people) {
      current.target.x += current.target.vx * dt;
      current.target.z += current.target.vz * dt;
    }
    for (let i = 0; i < people.length; i++) {
      const current = people[i];
      current.aside = sideOffset(current, people, dt, freeEverywhere);
      const change = current.aside - previousAside[i];
      if (Math.abs(change) >= 1e-6) {
        const sign = Math.sign(change);
        if (lastSign[i] !== 0 && sign !== lastSign[i]) turns[i]++;
        lastSign[i] = sign;
      }
      previousAside[i] = current.aside;
      const rightX = Math.cos(current.target.yaw), rightZ = -Math.sin(current.target.yaw);
      const goalX = current.target.x + rightX * current.aside;
      const goalZ = current.target.z + rightZ * current.aside;
      const dx = goalX - current.x, dz = goalZ - current.z;
      const distance = Math.hypot(dx, dz);
      const oldX = current.x, oldZ = current.z;
      if (distance > 0) {
        const amount = Math.min(distance, current.speed * 1.6 * dt);
        current.x += dx / distance * amount;
        current.z += dz / distance * amount;
      }
      current.vx = (current.x - oldX) / dt;
      current.vz = (current.z - oldZ) / dt;
    }
    for (let i = 0; i < people.length; i++) {
      for (let j = i + 1; j < people.length; j++) {
        closest = Math.min(closest, Math.hypot(
          people[i].x - people[j].x, people[i].z - people[j].z));
      }
    }
  }
  ok(closest >= minimum - 1e-9,
    `smallest distance was ${closest}, expected at least ${minimum}`);
  for (let i = 0; i < people.length; i++) {
    const current = people[i];
    const distance = Math.hypot(current.target.x - current.x, current.target.z - current.z);
    ok(distance < 0.05, `${current.id} finished ${distance} m from its target`);
    ok(turns[i] <= 3, `${current.id} changed the direction of aside ${turns[i]} times`);
  }
}

test('walkers step around each other without shaking and still reach their targets', () => {
  simulateWalk([
    walkingPerson('a', 0, 0, 1.2, 1.2, 0),
    walkingPerson('b', 12, 0, 1.2, -1.2, 0)
  ], 0.6);

  simulateWalk([
    walkingPerson('a', 0, 0, 1.4, 1.4, 0),
    walkingPerson('b', 3, 0, 1.0, 1.0, 0)
  ], 0.6);

  simulateWalk([
    walkingPerson('a', 0, 0, 1.2, 1.2, 0),
    walkingPerson('b', 8, 0, 0, 0, 0)
  ], 0.6);
});

done();
