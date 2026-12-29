// What happens to him when somebody presses again and again. Each of these is only a way to move what he has already:
// his head, his shoulders and the effects of figure.js. At its first and at its last moment each one leaves him as he was.
const FIRST = [6, 10]; // the presses in a row that set something off...
const EVERY = 5; // ...and from there on each fifth
const ROUND = Math.PI * 2;

const smooth = (share) => share * share * (3 - 2 * share);
const part = (share, from, to) => smooth(Math.min(Math.max((share - from) / (to - from), 0), 1));
/** Up, a while there, and down again. */
const hold = (share, up = 0.15, down = 0.8) => part(share, 0, up) * (1 - part(share, down, 1));
const swing = (share, times) => Math.sin(share * ROUND * times);
/** A number from -1 to 1 that jumps to another one that many times. */
const jump = (share, times, seed) => {
  const value = Math.sin(Math.floor(share * times) * 12.9898 + seed) * 43758.5453;
  return (value - Math.floor(value)) * 2 - 1;
};

/**
 * ms: how long it takes. signs: what the name plate says meanwhile, the same in every language.
 * act(share), share from 0 to 1: head and body, turns to add: to the side, down, tilted; lift: how far the head leaves
 * the shoulders; danger, wave, morph and effects as in the pose of warden.js.
 */
export const POKES = {
  // Like a top. Head and shoulders turn alike, or the neck would be wrung.
  spin: { ms: 1900, signs: "@@@@@", act: (share) => {
    const turned = part(share, 0, 0.9) * ROUND * 3;
    const tilt = swing(share, 3) * hold(share, 0.3, 0.6) * 0.12;
    return { head: [turned, 0, tilt], body: [turned, 0, tilt * 0.5] };
  } },
  // Like an owl: the shoulders stay, the head snaps far to one side, to the other, and lies on its side to look.
  owl: { ms: 2600, signs: "(O,O)", act: (share) => {
    const [first, second, over] = [[0, 0.06, 0.24, 0.3], [0.24, 0.32, 0.5, 0.56], [0.58, 0.66, 0.86, 0.94]].map(([a, b, c, d]) => part(share, a, b) - part(share, c, d));
    return { head: [(second - first) * 1.1, 0, (first - second) * 0.12 + over * 0.6] };
  } },
  dizzy: { ms: 2800, signs: "@_@", act: (share) => {
    const much = hold(share, 0.2, 0.6);
    return { head: [swing(share, 3) * 0.2 * much, 0.1 * much, Math.cos(share * ROUND * 3) * 0.22 * much], body: [0, 0, swing(share, 3) * 0.05 * much], effects: { orbit: much } };
  } },
  angry: { ms: 1700, signs: ">:-[", act: (share) => {
    const much = hold(share);
    return { head: [swing(share, 13) * 0.09 * much, 0.16 * much, 0], body: [swing(share, 13) * -0.03 * much, 0, 0], danger: much };
  } },
  laugh: { ms: 1900, signs: "XDDD", act: (share) => {
    const much = hold(share);
    return { head: [0, (Math.sin(share * ROUND * 8) * 0.12 - 0.16) * much, swing(share, 2) * 0.1 * much], lift: Math.abs(swing(share, 4)) * 2.6 * much };
  } },
  burst: { ms: 1500, signs: "*.:*:.*", act: (share) => ({ morph: share }) },
  crumble: { ms: 2600, signs: "###::..", act: (share) => ({ head: [-0.25 * hold(share, 0.3, 0.7), 0, 0], effects: { scatter: hold(share, 0.35, 0.6) } }) },
  glitch: { ms: 1500, signs: "0x?!#%", act: (share) => {
    const much = hold(share, 0.05, 0.9);
    const on = jump(share, 17, 3) > -0.2 ? 1 : 0;
    return { head: [jump(share, 14, 1) * 0.3 * much, jump(share, 11, 2) * 0.1 * much, jump(share, 9, 4) * 0.12 * much], effects: { read: on * much } };
  } },
  // He drops his head at once and starts up from it.
  faint: { ms: 2900, signs: "x_x", act: (share) => {
    const down = part(share, 0, 0.12) * (1 - part(share, 0.78, 0.88));
    return { head: [swing(share, 9) * 0.14 * hold(Math.max(share * 5 - 4, 0), 0.2, 0.5), 0.3 * down, 0.2 * down], effects: { sleep: down } };
  } },
  rings: { ms: 2100, signs: "((o))", act: (share) => ({ wave: share < 1 ? (share * 3) % 1 : 0, effects: { ripple: hold(share) } }) },
  // His head jumps up like a jack-in-the-box and comes to rest.
  spring: { ms: 1800, signs: "/\\/\\/\\", act: (share) => ({ lift: Math.sin(share * ROUND * 4) * (1 - share) ** 2 * 9 }) },
  // He draws his head in like a turtle, and looks to both sides before he comes out.
  hide: { ms: 2500, signs: "__n__", act: (share) => {
    const down = part(share, 0, 0.1) * (1 - part(share, 0.75, 1));
    return { head: [swing(Math.min(Math.max((share - 0.25) / 0.45, 0), 1), 1) * 0.5, 0, 0], lift: -9 * down };
  } },
};

/** Which of them belong to a way of pressing, see fx/press.js. */
export const WAYS = {
  hop: ["spring", "laugh", "hide", "owl"],
  blast: ["burst", "crumble", "faint"],
  pull: ["spin", "dizzy", "rings"],
  glitch: ["glitch", "angry"],
};

/** onPoke(signs, ms): something begins to happen to him. */
export function createPokes(onPoke = () => {}, random = Math.random) {
  let now = null; // { name, start }
  let due = FIRST[0];
  const left = {}; // by the way: all of them come once before any comes again
  let last = null;

  function next(way) {
    if (!left[way]?.length) left[way] = WAYS[way];
    const others = left[way].filter((name) => name !== last);
    const name = others[Math.floor(random() * others.length)];
    left[way] = left[way].filter((other) => other !== name);
    return name;
  }

  const pokes = {
    get acting() {
      return Boolean(now);
    },
    begin(name, time) {
      if (!Object.hasOwn(POKES, name)) return;
      now = { name, start: time };
      last = name;
      onPoke(POKES[name].signs, POKES[name].ms);
    },
    /** count: this is so many presses in a row, way: one of WAYS. While something happens to him, the next thing waits for a later press. */
    press(count, time, way) {
      if (count === 1) due = FIRST[0];
      if (now || count < due) return;
      due = count < FIRST[1] ? FIRST[1] : count + EVERY;
      pokes.begin(next(way), time);
    },
    stop() {
      now = null;
    },
    /** What to add to his pose at this moment, or null. */
    at(time) {
      if (!now) return null;
      const { ms, act } = POKES[now.name];
      const share = Math.max((time - now.start) / ms, 0);
      if (share >= 1) {
        now = null;
        return null;
      }
      return { head: [0, 0, 0], body: [0, 0, 0], lift: 0, danger: 0, wave: 0, morph: 0, effects: {}, ...act(share) };
    },
  };
  return pokes;
}
