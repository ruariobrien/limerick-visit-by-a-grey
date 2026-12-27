// The way home: a lap of the city, then up. Pure rules, no drawing.

export const LIFT_SECONDS = 4.2, TOUR_SECONDS = 34, SPACE_FAREWELL = 11;

// Where the saucer flies on its lap: [x, height, z, what is below].
export const TOUR = [
  [-125, 46, -42, 'Thomond Bridge'],
  [-215, 60, 190, 'the Shannon'],
  [-330, 62, 455, 'Sarsfield Bridge'],
  [-150, 72, 655, "O'Connell Street"],
  [225, 74, 680, 'the Milk Market'],
  [500, 105, 745, "St John's Cathedral"],
  [345, 84, 400, "Baal's Bridge"],
  [150, 78, 170, "St Mary's Cathedral"],
  [0, 95, 5, "King John's Castle"],
  [-170, 300, -190, null]
];

// Slow away from the pad, steady round the city.
export function tourProgress(seconds) {
  const t = Math.max(0, Math.min(1, seconds / TOUR_SECONDS));
  const ramp = 0.18;
  // Constant speed after a smooth start: the integral of a ramp, then a line.
  const total = 1 - ramp / 2;
  return (t < ramp ? t * t / (2 * ramp) : t - ramp / 2) / total;
}

// Which stage of the way home it is, `seconds` after take-off began.
export function departureStage(seconds) {
  if (seconds < LIFT_SECONDS) return 'lift';
  if (seconds < LIFT_SECONDS + TOUR_SECONDS) return 'tour';
  return 'space';
}

// Longitude and latitude to a point on a three.js sphere of the given radius,
// for a texture that runs from 180 W on its left edge to 180 E on its right.
export function onGlobe(longitude, latitude, radius = 1) {
  const phi = (longitude + 180) / 360 * Math.PI * 2, theta = (90 - latitude) / 180 * Math.PI;
  return [-radius * Math.cos(phi) * Math.sin(theta), radius * Math.cos(theta), radius * Math.sin(phi) * Math.sin(theta)];
}
