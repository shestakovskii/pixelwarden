// The warden himself: one smooth faceless shape, described by its outline and strewn with dust.
import { unpack } from "../map/geo.js";

/** Height, half width, back and front of the shape, from the crown down. Clothes are cut to the same numbers. */
const PROFILE = [
  [23.5, 0, 1, 1], [23, 4, -4, 6], [21.5, 8, -8, 9.5], [18.5, 12, -11.5, 13.2], [14, 14.6, -13.5, 15.3],
  [8, 15.6, -14, 16.4], [2, 15.2, -13.5, 16.2], [-3, 13.7, -12, 15.2], [-8, 10.8, -9.5, 13],
  [-11, 8.6, -7.8, 10], [-14, 7.4, -7, 7.2], [-18, 7.3, -6.8, 6.3], [-22, 8.6, -7, 6.3],
  [-25, 12, -7.5, 6.6], [-28, 18.6, -8, 7.8], [-31, 25, -8.4, 8.8], [-34.5, 29.6, -8.8, 9.8],
  [-39, 31.8, -9, 10.8], [-46, 32, -9, 11.4], [-54, 31.2, -8.8, 11], [-64, 30.6, -8.6, 10.4],
];

/** Everything a mood can switch on, each from 0 to 1. warden.js says which mood uses what. */
export const EFFECTS = ["globe", "orbit", "scan", "scatter", "stream", "ripple", "read", "halo", "sleep", "dust"];

const TOP = PROFILE[0][0];
const END = PROFILE.at(-1)[0];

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

/** The same row of random numbers every time (mulberry32), so he looks the same after a reload. */
export function dice(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** Grains strewn evenly over the surface: place, direction of the surface, three random numbers each. */
export function dust(count) {
  const random = dice(28);
  const places = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3);

  // Thin rings from the crown down, and how much surface lies above each of them.
  const STEP = 0.1;
  const rings = [];
  let area = 0;
  for (let y = TOP - STEP / 2; y > END; y -= STEP) {
    const here = slice(y);
    const above = slice(Math.min(y + STEP / 2, TOP));
    const below = slice(y - STEP / 2);
    const rate = (name) => (above[name] - below[name]) / STEP;
    const slope = { wide: rate("wide"), deep: rate("deep"), centre: rate("centre") };
    const { wide, deep } = here;
    const around = Math.PI * (3 * (wide + deep) - Math.sqrt((3 * wide + deep) * (wide + 3 * deep)));
    area += around * Math.hypot(1, Math.max(Math.abs(slope.wide), Math.abs(slope.deep)));
    rings.push({ y, ...here, slope, area });
  }

  for (let i = 0; i < count; ) {
    const want = random() * area;
    let [low, high] = [0, rings.length - 1];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (rings[middle].area < want) low = middle + 1;
      else high = middle;
    }
    const { y, wide, deep, centre: middle, slope } = rings[low];
    const angle = random() * Math.PI * 2;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    // Flat ovals would get too many grains at their narrow ends.
    if (random() * Math.max(wide, deep) > Math.hypot(wide * s, deep * c)) continue;
    const normal = [
      c / wide,
      -((c * c * slope.wide) / wide + (s * s * slope.deep) / deep + (s * slope.centre) / deep),
      s / deep,
    ];
    const length = Math.hypot(...normal);
    if (normal[2] / length < -0.6) continue; // his back is never seen
    places.set([c * wide, y + (random() - 0.5) * STEP, middle + s * deep], i * 3);
    normals.set(normal.map((value) => value / length), i * 3);
    seeds.set([random(), random(), random()], i * 3);
    i++;
  }
  return { places, normals, seeds };
}

/** The plain solid under the grains: it hides what is behind him. */
export function solid(sides = 56) {
  const places = [];
  const faces = [];
  const heights = [TOP - 0.3, TOP - 0.8, TOP - 1.6];
  for (let y = TOP - 2.6; y > END; y -= 0.9) heights.push(y);
  heights.forEach((y, row) => {
    const { wide, deep, centre: middle } = slice(y);
    for (let i = 0; i < sides; i++) {
      const angle = (i / sides) * Math.PI * 2;
      places.push(Math.cos(angle) * Math.max(wide - 0.4, 0), y, middle + Math.sin(angle) * Math.max(deep - 0.4, 0));
      if (row === 0) continue;
      const here = row * sides + i;
      const next = row * sides + ((i + 1) % sides);
      faces.push(here, here - sides, next, next, here - sides, next - sides);
    }
  });
  return { places, faces };
}

/**
 * Where the same grains go when he turns into the Earth: a point of the unit globe, and what it is
 * (0 sea, 1 land, 2 a place with nodes of the network).
 */
export function globe(count, { grid, places }) {
  const random = dice(7);
  const spots = new Float32Array(count * 4);
  const land = [];
  for (let row = 0; row < grid.rows; row++) {
    const lat = grid.north - ((row + 0.5) / grid.rows) * (grid.north - grid.south);
    const cells = unpack(grid.cells[row]);
    for (let col = 0; col < grid.cols; col++) if (cells[col] === "1") land.push([row, col, Math.cos((lat * Math.PI) / 180)]);
  }
  const put = (i, lon, lat, kind) => {
    const [a, b] = [(lon * Math.PI) / 180, (lat * Math.PI) / 180];
    spots.set([Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b), kind], i * 4);
  };
  for (let i = 0; i < count; i++) {
    const kind = random();
    if (kind < 0.07) {
      const [lon, lat] = places[Math.floor(random() * places.length)];
      const [away, angle] = [random() * 2.2, random() * Math.PI * 2];
      put(i, lon + (Math.cos(angle) * away) / Math.cos((lat * Math.PI) / 180), lat + Math.sin(angle) * away, 2);
    } else if (kind < 0.72) {
      let spot;
      do spot = land[Math.floor(random() * land.length)];
      while (random() > spot[2]); // cells near the poles are smaller
      const lon = ((spot[1] + random()) / grid.cols) * 360 - 180;
      const lat = grid.north - ((spot[0] + random()) / grid.rows) * (grid.north - grid.south);
      put(i, lon, lat, 1);
    } else {
      put(i, random() * 360 - 180, (Math.asin(random() * 2 - 1) * 180) / Math.PI, 0);
    }
  }
  return spots;
}
