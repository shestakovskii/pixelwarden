// Where transfers fly: over the globe.
const WAY = [0.45, 1.5]; // the shortest and the longest way, in radii
const WIDEST = 120; // degrees of longitude: such a way never runs over the edge of the small map

const RISE = 0.36; // height of the bow for a way as long as the radius of the globe

const RAD = Math.PI / 180;
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** A place in degrees as a point of the unit globe. */
export const onGlobe = ([lon, lat]) => [
  Math.sin(lon * RAD) * Math.cos(lat * RAD), Math.sin(lat * RAD), Math.cos(lon * RAD) * Math.cos(lat * RAD),
];
export const angleOf = (a, b) => Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));

/** The point after this share of the shortest way from a to b, both on the unit globe. */
export function along(a, b, share) {
  const angle = angleOf(a, b);
  if (angle < 1e-6) return a;
  const [p, q] = [Math.sin((1 - share) * angle) / Math.sin(angle), Math.sin(share * angle) / Math.sin(angle)];
  return a.map((value, i) => value * p + b[i] * q);
}

/** Two places that can be seen and are neither too near nor too far, or null. */
export function chooseWay(places, isSeen) {
  for (let i = 0; i < 60; i++) {
    const [from, to] = [pick(places), pick(places)];
    if (Math.abs(from[0] - to[0]) > WIDEST) continue;
    const [a, b] = [onGlobe(from), onGlobe(to)];
    const angle = angleOf(a, b);
    if (angle >= WAY[0] && angle <= WAY[1] && isSeen(a) && isSeen(b)) return { a, b, angle };
  }
  return null;
}

/**
 * A field says where a transfer can fly: choose() gives a way or null, at(way, share) the point of it inside the host.
 * seconds: how long one is on the way. pause: ms between two of them.
 */
export const overGlobe = (host, spot, places) => ({
  host,
  seconds: 8,
  pause: [11_000, 22_000],
  choose: () => chooseWay(places, (point) => spot(point, 0).facing > 0.3),
  at: ({ a, b, angle }, share) => spot(along(a, b, share), Math.sin(Math.PI * share) * angle * RISE),
});
