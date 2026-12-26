import { test, eq, ok, near, done } from './harness.mjs';
import {
  createWaterDistance,
  fade,
  footfall,
  voiceOf,
  syllables,
  createBells
} from '../src/sound-logic.js';

test('water distance handles open and closed rings and segment endpoints', () => {
  const open = [{ p: [[0, 0], [10, 0], [10, 10], [0, 10]] }];
  const closed = [{ p: [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]] }];
  for (const water of [open, closed]) {
    const distance = createWaterDistance(water);
    eq(distance(5, 5), 0);
    eq(distance(0, 5), 0);
    eq(distance(10, 10), 0);
    near(distance(-3, 5), 3);
    near(distance(5, -4), 4);
    near(distance(-3, -4), 5);
    near(distance(15, 15), Math.hypot(5, 5));
  }
});

test('water distance rejects missing, unusable, and non-finite input', () => {
  eq(createWaterDistance([])(0, 0), Infinity);
  eq(createWaterDistance(null)(0, 0), Infinity);
  eq(createWaterDistance([{ p: [] }])(0, 0), Infinity);
  eq(createWaterDistance([{ p: [[0, 0], [1, 1]] }])(0, 0), Infinity);
  const distance = createWaterDistance([{ p: [[0, 0], [2, 0], [0, 2]] }]);
  eq(distance(NaN, 0), Infinity);
  eq(distance(0, Infinity), Infinity);
  eq(distance(0, -Infinity), Infinity);
});

test('fade has exact endpoints and a quadratic middle', () => {
  eq(fade(0, 30, 350), 1);
  eq(fade(30, 30, 350), 1);
  eq(fade(350, 30, 350), 0);
  eq(fade(351, 30, 350), 0);
  near(fade(190, 30, 350), 0.25);
  near(fade(110, 30, 350), 0.5625);
  eq(fade(Infinity, 30, 350), 0);
  eq(fade(NaN, 30, 350), 0);
});

test('footfall detects both feet, speed threshold, and long frames', () => {
  eq(footfall(0.49, 0.5, 0.3), 2);
  eq(footfall(0.5, 0.6, 0.3), 0);
  eq(footfall(0.9, 0.1, 0.3), 1);
  eq(footfall(0.8, 0.2, 0.3), 1);
  eq(footfall(0.2, 0.8, 0.3), 2);
  eq(footfall(0.49, 0.5, 0.299), 0);
  eq(footfall(0.9, 0.1, 0.299), 0);
  eq(footfall(0.2, 0.3, 0.3), 0);
});

test('footfall counts one hundred complete cycles at sixty steps a second', () => {
  let phase = 0, left = 0, right = 0;
  for (let cycle = 0; cycle < 100; cycle++) {
    for (let step = 0; step < 60; step++) {
      const before = phase;
      phase = (step + 1) / 60;
      if (phase === 1) phase = 0;
      const event = footfall(before, phase, 1);
      if (event === 1) left++;
      if (event === 2) right++;
    }
  }
  eq(left, 100);
  eq(right, 100);
});

test('voiceOf is deterministic, bounded, mixed, and distinct for locals', () => {
  const first = voiceOf('local-1'), second = voiceOf('local-2');
  eq(first, voiceOf('local-1'));
  ok(first >= 105 && first <= 250);
  ok(second >= 105 && second <= 250);
  ok(Math.abs(first - second) > 30);
  ok(voiceOf('abc') !== voiceOf('acb'));
});

test('syllables respects empty text and both count borders', () => {
  eq(syllables('', () => 0), []);
  eq(syllables('   ', () => 0), []);
  eq(syllables('one', () => 0).length, 3);
  eq(syllables('one two', () => 0).length, 3);
  eq(syllables('one two three four five six seven eight nine ten', () => 0).length, 14);
  eq(syllables('one two three four five six seven eight nine ten eleven', () => 0).length, 14);
});

test('syllables orders times, pauses after four, and sets final pitch', () => {
  const result = syllables('one two three four five', () => 0);
  const times = [0, 0.13, 0.26, 0.39, 0.64, 0.77, 0.90];
  eq(result.length, times.length);
  for (let i = 0; i < result.length; i++) {
    near(result[i].at, times[i]);
    near(result[i].length, 0.08);
    if (i < result.length - 1) near(result[i].pitch, 0.88);
  }
  near(result[result.length - 1].pitch, 0.8);
  const question = syllables('Is this ready?', () => 1);
  near(question[question.length - 1].pitch, 1.35);
  for (let i = 0; i < question.length - 1; i++) {
    ok(question[i].length >= 0.08 && question[i].length <= 0.13 + 1e-9);
    ok(question[i].pitch >= 0.88 && question[i].pitch <= 1.14 + 1e-9);
  }
});

test('bells ring three strokes two point six seconds apart', () => {
  const bells = createBells([{ x: 0, z: 0, pitch: 220 }], () => 0);
  const times = [];
  eq(bells.update(0, 0, 0), null);
  for (let i = 0; i < 1080; i++) {
    const event = bells.update(1 / 60, 0, 0);
    if (event) {
      times.push((i + 1) / 60);
      eq(event.pitch, 220);
      near(event.loud, 1);
    }
  }
  eq(times.length, 3);
  near(times[0], 12, 1 / 60 + 1e-9);
  near(times[1] - times[0], 2.6, 1 / 60 + 1e-9);
  near(times[2] - times[1], 2.6, 1 / 60 + 1e-9);
});

test('bells keep the first place and remeasure loudness at each stroke', () => {
  const bells = createBells([
    { x: 0, z: 0, pitch: 180 },
    { x: 100, z: 0, pitch: 240 }
  ], () => 0);
  const first = bells.update(12, 0, 0);
  eq(first.pitch, 180);
  near(first.loud, 1);
  const second = bells.update(2.6, 100, 0);
  eq(second.pitch, 180);
  near(second.loud, fade(100, 30, 350));
  ok(second.loud < first.loud);
  const third = bells.update(2.6, 200, 0);
  eq(third.pitch, 180);
  ok(third.loud < second.loud);

  const silent = createBells([{ x: 0, z: 0, pitch: 200 }], () => 0);
  eq(silent.update(12, 400, 0), null);
  const next = silent.update(2.6, 0, 0);
  ok(next);
  near(next.loud, 1);
});

test('bells wait seventy five to one hundred twenty seconds and handle long steps', () => {
  for (const [random, wait] of [[() => 0, 75], [() => 1, 120]]) {
    const bells = createBells([{ x: 0, z: 0, pitch: 200 }], random);
    bells.update(12, 0, 0);
    bells.update(2.6, 0, 0);
    bells.update(2.6, 0, 0);
    eq(bells.update(wait - 1, 0, 0), null);
    ok(bells.update(1, 0, 0));
  }
  const bells = createBells([{ x: 0, z: 0, pitch: 200 }], () => 0);
  eq(bells.update(0, 0, 0), null);
  ok(bells.update(1000, 0, 0));
  eq(bells.update(0, 0, 0), null);
  const empty = createBells([], () => 0);
  eq(empty.update(1000, 0, 0), null);
});

done();
