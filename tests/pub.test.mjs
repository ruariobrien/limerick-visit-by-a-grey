import { test, eq, ok, near, done } from './harness.mjs';
import {
  PUB, PUB_SOLIDS, toWorld, doorPoint, leavePoint, nearDoor, earshot,
  parseBars, TUNES, arrange, frequency, SIPS, MENU, createTab, createPubTalk,
  createChats, SONG, arrangeSong, lineSeconds
} from '../src/pub-logic.js';
import { memories, farewellText } from '../src/farewell.js';
import { pointInRing } from '../src/collision.js';

test('the pub front faces the river', () => {
  const inFront = toWorld(0, 5);
  ok(inFront.x > PUB.x, 'the river lies to the east of the door');
  near(Math.hypot(inFront.x - PUB.x, inFront.z - PUB.z), 5, 1e-9);
});

test('the door is free, between the two halves of the terrace', () => {
  const door = doorPoint();
  ok(nearDoor(door.x, door.z));
  for (const solid of PUB_SOLIDS) ok(!pointInRing(door.x, door.z, solid.p), 'door inside the terrace');
  const out = leavePoint();
  for (const solid of PUB_SOLIDS) ok(!pointInRing(out.x, out.z, solid.p), 'way out inside the terrace');
  const table = toWorld(3, 1.5);
  ok(pointInRing(table.x, table.z, PUB_SOLIDS[0].p) || pointInRing(table.x, table.z, PUB_SOLIDS[1].p));
  ok(!nearDoor(door.x + 10, door.z));
});

test('the music fades with distance from the door', () => {
  const door = doorPoint();
  near(earshot(door.x, door.z), 1);
  ok(earshot(door.x + 20, door.z) < earshot(door.x + 5, door.z));
  eq(earshot(door.x + 200, door.z), 0);
  eq(earshot(NaN, 0), 0);
});

test('tune notation gives pitches, lengths and positions', () => {
  const bar = parseBars('G3 GAB|d2 z F', 'F');
  eq(bar.length, 10);
  eq(bar.notes.map(note => note.midi), [67, 67, 69, 71, 74, 66]);
  eq(bar.notes.map(note => note.at), [0, 3, 4, 5, 6, 9]);
  eq(bar.notes[0].length, 3);
  eq(parseBars("c'C,", '').notes.map(note => note.midi), [84, 48]);
  near(frequency(69), 440);
  let threw = false;
  try { parseBars('G?'); } catch { threw = true; }
  ok(threw, 'an unknown sign must be refused');
});

test('every tune fills whole bars', () => {
  for (const tune of TUNES) {
    const bar = tune.beat * 2;
    for (const part of tune.parts) eq(parseBars(part, tune.sharps).length % bar, 0);
    const whole = arrange(tune);
    eq(whole.length % (bar * 8), 0);
    ok(whole.notes.every((note, index) => index === 0 || note.at >= whole.notes[index - 1].at));
  }
});

test('the song keeps three beats to the bar and claps after "never"', () => {
  const song = arrangeSong();
  eq(song.length % 3, 0);
  eq(song.cues.length, 16);
  eq(song.cues.filter(cue => cue.crowd).length, 8);
  eq(song.claps.length, 8);
  const chorus = song.cues.find(cue => cue.crowd);
  ok(song.claps[0] > chorus.at && song.claps[0] < chorus.at + 18);
  eq(song.chords.length, song.length / 3);
  ok(SONG.sections.every(section => section.lines.length === 4));
});

test('a pint is poured, sipped empty and poured again', () => {
  const tab = createTab();
  eq(tab.pint().kind, 'poured');
  eq(tab.level, SIPS);
  for (let i = 0; i < SIPS; i++) eq(tab.pint().kind, 'sip');
  eq(tab.level, 0);
  eq(tab.pint().kind, 'poured');
  eq(tab.pints, 2);
  ok(tab.status().includes('Pint'));
});

test('food comes dish by dish and is eaten bite by bite', () => {
  const tab = createTab();
  ok(tab.status().includes('nothing to eat yet'));
  for (const dish of MENU) {
    eq(tab.food().kind, 'served');
    eq(tab.dish, dish);
    for (let i = 0; i < dish.bites; i++) eq(tab.food().kind, 'bite');
    eq(tab.bites, 0);
  }
  eq(tab.dishes, MENU.length);
  eq(tab.food().kind, 'served');
  eq(tab.dish, MENU[0]);
});

test('pub lines do not repeat until all are used', () => {
  const talk = createPubTalk(['a', 'b', 'c'], () => 0.5);
  const first = [talk.next(), talk.next(), talk.next()];
  eq(first.slice().sort(), ['a', 'b', 'c']);
  ok(talk.next() !== first[2], 'no line twice in a row');
  eq(createPubTalk([]).next(), null);
  ok(lineSeconds('x') >= 3 && lineSeconds('x'.repeat(500)) <= 8);
});

test('a chat goes question, answer, reply, and on to the next question', () => {
  const chats = createChats([{ turns: [
    { ask: 'Q1', options: [{ say: 'A', reply: 'RA' }, { say: 'B', reply: 'RB' }] },
    { ask: 'Q2', options: [{ say: 'C', reply: 'RC' }] }
  ] }]);
  eq(chats.stage, 'idle');
  eq(chats.options, []);
  eq(chats.start(), 'Q1');
  eq(chats.options, ['A', 'B']);
  eq(chats.choose(5), null);
  eq(chats.choose(1), { say: 'B', reply: 'RB' });
  eq(chats.stage, 'reply');
  eq(chats.choose(0), null);
  eq(chats.next(), 'Q2');
  eq(chats.choose(0), { say: 'C', reply: 'RC' });
  eq(chats.next(), null);
  eq(chats.stage, 'idle');
  eq(chats.start(), 'Q1');
  chats.drop();
  eq(chats.stage, 'idle');
  eq(createChats([]).start(), null);
});

test('the farewell remembers the pub', () => {
  const quiet = { found: 3, total: 15, pints: 0, dishes: 0, songs: 0 };
  ok(memories(quiet).some(line => line.includes('Next time')));
  ok(!farewellText(quiet).includes('pub'));
  const full = { found: 15, total: 15, pints: 1, dishes: 2, songs: 1 };
  const list = memories(full);
  ok(list[0].startsWith('All 15'));
  ok(list.some(line => line.startsWith('1 pint ')));
  ok(list.some(line => line.startsWith('2 plates')));
  ok(farewellText(full).includes('the pub'));
});

done();
