// Where transfers fly: over the globe, or across the first page behind the warden.
const WAY = [0.45, 1.5]; // the shortest and the longest way, in radii
const WIDEST = 120; // degrees of longitude: such a way never runs over the edge of the small map

const RISE = 0.36; // height of the bow for a way as long as the radius of the globe
const BOW = 0.22; // the same on the first page, in heights of the warden

const RAD = Math.PI / 180;
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const between = (low, high) => low + Math.random() * (high - low);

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

/**
 * A field says where a transfer can fly: choose() gives a way or null, at(way, share) the point of it inside the host.
 * under: it flies behind everything else in the host. covers(x, y): is something in front of it there? signs: some of them are signs on the ground.
 * seconds: how long one is on the way. pause: ms between two of them. faint: how strong the drawing is.
 */
export const overGlobe = (host, spot, places) => ({
  host,
  signs: true,
  seconds: 8,
  pause: [11_000, 22_000],
  faint: 1,
  choose: () => chooseWay(places, (point) => spot(point, 0).facing > 0.3),
  at: ({ a, b, angle }, share) => spot(along(a, b, share), Math.sin(Math.PI * share) * angle * RISE),
});

/** From one side of the warden to the other, so the words stay free. box(): where he stands in the host. */
export const acrossPage = (host, box, covers) => ({
  host,
  covers,
  under: true,
  signs: false,
  seconds: 15,
  pause: [14_000, 28_000],
  faint: 0.55,
  choose() {
    const { left, top, width, height } = box();
    const ends = [between(0.02, 0.06), between(0.94, 0.98)].map((x) => ({ x: left + x * width, y: top + between(0.4, 0.85) * height }));
    const [a, b] = Math.random() < 0.5 ? ends : ends.reverse();
    return { a, b, bow: BOW * height };
  },
  at: ({ a, b, bow }, share) => ({
    x: a.x + (b.x - a.x) * share,
    y: a.y + (b.y - a.y) * share - Math.sin(Math.PI * share) * bow,
    front: true,
  }),
});
