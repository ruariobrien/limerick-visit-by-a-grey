export const RIVER_STEPS = [
  {
    name: 'Thomond Bridge', origin: [-62.17, -73.39],
    along: [-0.1705, -0.9854], out: [-0.9854, 0.1705]
  },
  {
    name: 'Treaty Stone', origin: [-179.91, -31.22],
    along: [0.1909, 0.9816], out: [0.9816, -0.1909]
  },
  {
    name: 'Sarsfield Bridge', origin: [-258.98, 530.61],
    along: [0.7196, -0.6944], out: [-0.6944, -0.7196]
  },
  // The flight on the downstream side of the bridge's city end, down towards Harvey's Quay.
  // It runs the other way along the bank, so its two axes are mirrored.
  {
    name: "Harvey's Quay", origin: [-272.35, 544.06],
    along: [0.5145, 0.8575], out: [-0.8575, 0.5145]
  },
  {
    name: 'Hunt Museum', origin: [29.19, 361.23],
    along: [-0.2853, 0.9585], out: [-0.9585, -0.2853]
  }
];

export const STEPS = { top: 2, foot: 6.8, end: 16.8, width: 2.4, low: -2.72 };

export function toWorld(place, s, t) {
  return [
    place.origin[0] + s * place.along[0] + t * place.out[0],
    place.origin[1] + s * place.along[1] + t * place.out[1]
  ];
}

export function toLocal(place, x, z) {
  const dx = x - place.origin[0];
  const dz = z - place.origin[1];
  const a = place.along;
  const o = place.out;
  const determinant = a[0] * o[1] - a[1] * o[0];
  return [
    (dx * o[1] - dz * o[0]) / determinant,
    (a[0] * dz - a[1] * dx) / determinant
  ];
}

export function stepRoads() {
  return RIVER_STEPS.map(place => ({
    p: [toWorld(place, 0, 1.1), toWorld(place, STEPS.end, 1.1)],
    w: 2.6, b: 1, k: 'steps'
  }));
}

export function stepEntrances() {
  return RIVER_STEPS.map(place => ({
    p: [toWorld(place, 1, -0.6), toWorld(place, 1, 0.6)],
    w: 1.6, k: 'steps'
  }));
}

function rectangle(place, s0, s1, t0, t1) {
  return [
    toWorld(place, s0, t0), toWorld(place, s1, t0),
    toWorld(place, s1, t1), toWorld(place, s0, t1)
  ];
}

export function stepRailings() {
  const result = [];
  const rectangles = [
    [2, 17.1, -0.12, -0.02],
    [-0.12, -0.02, -0.02, 2.5],
    [-0.12, 16.8, 2.4, 2.5],
    [16.8, 16.9, -0.1, 2.5]
  ];
  for (const place of RIVER_STEPS) {
    for (const r of rectangles) {
      result.push({ p: rectangle(place, ...r), low: true });
    }
  }
  return result;
}

export function heightAt(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 0;
  for (let i = 0; i < RIVER_STEPS.length; i++) {
    const place = RIVER_STEPS[i];
    const dx = x - place.origin[0];
    const dz = z - place.origin[1];
    if (dx * dx + dz * dz > 900) continue;

    const a = place.along;
    const o = place.out;
    const determinant = a[0] * o[1] - a[1] * o[0];
    const s = (dx * o[1] - dz * o[0]) / determinant;
    const t = (a[0] * dz - a[1] * dx) / determinant;
    if (t >= -0.07 && t <= 2.5 && s >= 2 && s <= 16.9) {
      const height = Math.max(STEPS.low,
        (STEPS.top - s) / (STEPS.foot - STEPS.top) * -STEPS.low);
      return height === 0 ? 0 : height;
    }
    if (t > 2.5 && t <= 10 && s >= 2 && s <= 24.8) return STEPS.low;
  }
  return 0;
}
