// Ways over the globe: pure helpers for transfers.js.
const WAY = [0.45, 1.5]; // the shortest and the longest way, in radii
const WIDEST = 120; // degrees of longitude: such a way never runs over the edge of the small map

const RAD = Math.PI / 180;
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** A place in degrees as a point of the unit globe. */
export const onGlobe = ([lon, lat]) => [
  Math.sin(lon * RAD) * Math.cos(lat * RAD), Math.sin(lat * RAD), Math.cos(lon * RAD) * Math.cos(lat * RAD),
];
const angleOf = (a, b) => Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));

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
