// The warden himself: one smooth faceless shape, described by its outline and covered with squares.

/** Height, half width, back and front of the shape, from the crown down. Clothes are cut to the same numbers. */
export const PROFILE = [
  [23.5, 0, 1, 1], [23, 4, -4, 6], [21.5, 8, -8, 9.5], [18.5, 12, -11.5, 13.2], [14, 14.6, -13.5, 15.3],
  [8, 15.6, -14, 16.4], [2, 15.2, -13.5, 16.2], [-3, 13.6, -12, 15], [-8, 11, -9.5, 12.4],
  [-12, 9, -7.8, 9.6], [-15, 8, -7, 7.3], [-19, 7.7, -6.8, 6.4], [-23, 8.6, -7, 6.3],
  [-26, 12, -7.5, 6.6], [-29, 18.5, -8, 7.6], [-32, 24, -8.3, 8.4], [-36, 28.3, -8.4, 9.2],
  [-41, 31, -8.4, 9.8], [-48, 32, -8.4, 10], [-58, 32, -8.4, 10],
];
const TOP = PROFILE[0][0];
const END = PROFILE.at(-1)[0];
const SPACING = 0.62;

/** A smooth line through the points that never swings past them (Fritsch-Carlson). */
function curve(points) {
  const slope = points.slice(1).map(([x, y], i) => (y - points[i][1]) / (x - points[i][0]));
  const tangent = points.map((_, i) => {
    const [before, after] = [slope[i - 1], slope[i]];
    if (before === undefined || after === undefined) return before ?? after;
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });
  return (x) => {
    let i = points.findIndex((point, k) => k > 0 && x >= point[0]) - 1;
    if (i < 0) i = points.length - 2;
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    const width = x1 - x0;
    const t = (x - x0) / width;
    const u = 1 - t;
    return y0 * (1 + 2 * t) * u * u + tangent[i] * width * t * u * u + y1 * (3 - 2 * t) * t * t - tangent[i + 1] * width * t * t * u;
  };
}

// Squares of the sizes, because near the crown a round top is a straight line there.
const wide2 = curve(PROFILE.map(([y, half]) => [y, half ** 2]));
const deep2 = curve(PROFILE.map(([y, , back, front]) => [y, ((front - back) / 2) ** 2]));
const centre = curve(PROFILE.map(([y, , back, front]) => [y, (front + back) / 2]));

/** The oval cross-section at a height. */
export const slice = (y) => ({
  wide: Math.sqrt(Math.max(wide2(y), 0)),
  deep: Math.sqrt(Math.max(deep2(y), 0)),
  centre: centre(y),
});

const random = (seed) => {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value);
};

/** Squares on the surface: place, direction of the surface, a random number each. */
export function dust() {
  const places = [];
  const normals = [];
  const seeds = [];
  const STEP = 0.02;
  let y = TOP - 0.05;
  while (y > END) {
    const { wide, deep, centre: middle } = slice(y);
    const above = slice(Math.min(y + STEP, TOP));
    const below = slice(y - STEP);
    const rate = (name) => (above[name] - below[name]) / (Math.min(y + STEP, TOP) - y + STEP);
    const [dWide, dDeep, dMiddle] = [rate("wide"), rate("deep"), rate("centre")];
    const around = Math.PI * (3 * (wide + deep) - Math.sqrt((3 * wide + deep) * (wide + 3 * deep)));
    const count = Math.max(3, Math.round(around / SPACING));
    const shift = random(y) * Math.PI * 2;
    for (let i = 0; i < count; i++) {
      const angle = shift + ((i + random(i + y * 7) * 0.6) / count) * Math.PI * 2;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const normal = [
        c / wide,
        -((c * c * dWide) / wide + (s * s * dDeep) / deep + (s * dMiddle) / deep),
        s / deep,
      ];
      const length = Math.hypot(...normal);
      if (normal[2] / length < -0.7) continue; // his back is never seen
      places.push(c * wide, y, middle + s * deep);
      normals.push(...normal.map((value) => value / length));
      seeds.push(random(i * 3.7 + y * 91.3));
    }
    y -= SPACING / Math.hypot(1, Math.max(Math.abs(dWide), Math.abs(dDeep)));
  }
  return { places, normals, seeds };
}

/** The dark solid under the squares: it hides everything behind him. */
export function solid(sides = 56) {
  const places = [];
  const faces = [];
  const heights = [TOP - 0.3, TOP - 0.8, TOP - 1.6];
  for (let y = TOP - 2.6; y > END; y -= 0.9) heights.push(y);
  heights.forEach((y, row) => {
    const { wide, deep, centre: middle } = slice(y);
    for (let i = 0; i < sides; i++) {
      const angle = (i / sides) * Math.PI * 2;
      places.push(Math.cos(angle) * Math.max(wide - 0.3, 0), y, middle + Math.sin(angle) * Math.max(deep - 0.3, 0));
      if (row === 0) continue;
      const here = row * sides + i;
      const next = row * sides + ((i + 1) % sides);
      faces.push(here, here - sides, next, next, here - sides, next - sides);
    }
  });
  return { places, faces };
}
