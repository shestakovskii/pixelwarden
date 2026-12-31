// What happens to him when somebody presses again and again. Each of these is only a way to move what he has already:
// his head, his shoulders and the effects of figure.js. At its first and at its last moment each one leaves him as he was.
const STAGES = [6, 10, 15]; // the presses in a row that set something off: one of WAYS, then STORY
const STAY = [Infinity, 700, 1500]; // ms: so long at least the one before is seen, however fast the presses come
const FADE = 320; // ms from the one into the next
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
};

/** What the first presses set off, by the way of pressing, see fx/press.js. */
export const WAYS = {
  hop: ["laugh", "rings"],
  blast: ["burst", "crumble"],
  pull: ["rings", "laugh", "crumble"],
  glitch: ["glitch", "angry", "laugh"],
};
/** Whoever does not stop: his head begins to turn, and then he goes down. */
export const STORY = ["dizzy", "faint"];

const REST = { head: [0, 0, 0], body: [0, 0, 0], lift: 0, danger: 0, wave: 0, morph: 0, effects: {} };
const mix = (from, to, share) => from + (to - from) * share;
/** Between two poses. */
function blend(from, to, share) {
  const names = new Set([...Object.keys(from.effects), ...Object.keys(to.effects)]);
  return {
    ...Object.fromEntries(["head", "body"].map((limb) => [limb, to[limb].map((value, i) => mix(from[limb][i], value, share))])),
    ...Object.fromEntries(["lift", "danger", "wave", "morph"].map((name) => [name, mix(from[name], to[name], share)])),
    effects: Object.fromEntries([...names].map((name) => [name, mix(from.effects[name] ?? 0, to.effects[name] ?? 0, share)])),
  };
}

/** onPoke(signs, ms): something begins to happen to him. */
export function createPokes(onPoke = () => {}, random = Math.random) {
  let now = null; // { name, start, from }: from is the pose it began in
  const row = { count: 0, before: 0, way: "blast" }; // before: these presses belong to a story that is over
  let stage = 0;
  const left = {}; // by the way: all of them come once before any comes again
  let last = null;

  function next(way) {
    if (!left[way]?.length) left[way] = WAYS[way];
    const others = left[way].filter((name) => name !== last);
    const name = others[Math.floor(random() * others.length)];
    left[way] = left[way].filter((other) => other !== name);
    return name;
  }
  function poseAt(time) {
    const { name, start, from } = now;
    const pose = { ...REST, ...POKES[name].act(Math.min(Math.max((time - start) / POKES[name].ms, 0), 1)) };
    return from && time - start < FADE ? blend(from, pose, smooth(Math.max(time - start, 0) / FADE)) : pose;
  }
  /** The next part of the story, if there were presses enough for it and the one before was seen. */
  function goOn(time) {
    if (stage === STAGES.length || row.count - row.before < STAGES[stage] || (now && time - now.start < STAY[stage])) return;
    pokes.begin(stage ? STORY[stage - 1] : next(row.way), time);
    stage++;
  }

  const pokes = {
    get acting() {
      return Boolean(now);
    },
    begin(name, time) {
      if (!Object.hasOwn(POKES, name)) return;
      now = { name, start: time, from: now && poseAt(time) };
      last = name;
      onPoke(POKES[name].signs, POKES[name].ms);
    },
    /** count: this is so many presses in a row, way: one of WAYS. */
    press(count, time, way) {
      if (count === 1) {
        row.before = 0;
        stage = 0;
      }
      // He got up again: the story begins anew.
      if (stage === STAGES.length && !now) {
        row.before = count - 1;
        stage = 0;
      }
      Object.assign(row, { count, way });
      goOn(time);
    },
    stop() {
      now = null;
      stage = 0;
      row.count = row.before = 0;
    },
    /** What to add to his pose at this moment, or null. */
    at(time) {
      if (!now) return null;
      if (time - now.start >= POKES[now.name].ms) now = null;
      goOn(time);
      return now && poseAt(time);
    },
  };
  return pokes;
}
