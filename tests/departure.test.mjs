import { test, eq, ok, near, done } from './harness.mjs';
import { LIFT_SECONDS, TOUR_SECONDS, TOUR, tourProgress, departureStage, onGlobe } from '../src/departure-logic.js';

test('the way home goes lift, lap, space', () => {
  eq(departureStage(0), 'lift');
  eq(departureStage(LIFT_SECONDS + 1), 'tour');
  eq(departureStage(LIFT_SECONDS + TOUR_SECONDS + 0.1), 'space');
});

test('the lap starts slowly, never goes backwards and ends at the end', () => {
  near(tourProgress(0), 0);
  near(tourProgress(TOUR_SECONDS), 1);
  near(tourProgress(TOUR_SECONDS * 3), 1);
  let last = -1;
  for (let s = 0; s <= TOUR_SECONDS; s += 0.5) {
    const now = tourProgress(s);
    ok(now > last);
    last = now;
  }
  ok(tourProgress(1) < 1 / TOUR_SECONDS, 'slow away from the pad');
});

test('the lap stays above the roofs and ends high', () => {
  for (const [, height] of TOUR) ok(height >= 45);
  ok(TOUR[TOUR.length - 1][1] > 200);
  eq(TOUR[TOUR.length - 1][3], null);
});

test('places land on the globe where the map puts them', () => {
  const north = onGlobe(0, 90, 2);
  near(north[1], 2);
  // Greenwich on the equator: the middle of the texture.
  const [x, y, z] = onGlobe(0, 0, 1);
  near(x, 1); near(y, 0); near(z, 0);
  // East is towards -z, so that the map is not mirrored when seen from outside.
  ok(onGlobe(90, 0, 1)[2] < -0.99);
});

done();
