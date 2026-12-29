// The warden's clothes as things: now and then one drifts by, folded. It can be caught and put on him, pulled off,
// swung in the hand and thrown away. On him and off him they go as a stream of grains, which unfolds them on the way
// to him and folds them on the way back, so nothing solid is ever pushed through him.
import { Color, Euler, Matrix4, Quaternion, Vector3 } from "three";
import { slice } from "./figure.js";
import { ON_HEAD, SLOTS } from "./model.js";

const FALL = 230; // cubes per second squared
const SWING = 300;
const SWING_LOSS = 3.4;
const ARM = 7; // the shortest pendulum, in cubes
const POP = 520; // ms
const NEAR_HOME = 14;
const NEAR_FROM_AIR = 34; // a scarf let go on his face counts too
const THROW = 130; // faster than this is a throw even close to him
const LONGEST_FLIGHT = 6000;
const PULL = 6; // px: less than this is a touch, not a pull
const STREAM = { on: 860, off: 640, dust: 900, clasp: 640 }; // ms
const IN_HAND = 0.85; // a thing in the hand is smaller than on him, so it never covers the page...
const HAND_RADIUS = 13; // ...and the big ones are smaller still
const HAND_DEPTH = 36; // in front of everything he has
const GLIDE = 620; // ms: a caught thing comes to the hand and turns to the viewer
const FOLLOW = 26; // how closely a thing keeps to the pointer, per second
const DRAWN = 11; // how fast a place on a heading draws it out of the hand, per second
const BEHIND = -26; // the depth where things drift by
const IN_AIR = 7.5; // cubes: half the size of what drifts by
const BOX = 14.5; // cubes: the box around it
const FAINT = 0.62; // what drifts by stays in the background until the pointer comes near

// What may be in the air at once.
const LANES = [
  { size: 1, spin: 0.35 },
  { size: 0.9, spin: -0.3, late: true }, // the second one comes only after a while
];
const SIDES = [0, 1, 2, 3]; // left, right, bottom, top
const FIRST = [0.25, 0.6]; // how far on its way a thing is when the page opens, so there is something to see at once
const RING = 31; // cubes: the ring around him, see moteVertex in scene.js. What drifts by goes around it
const RING_AT = { x: 0, y: 1, z: -14 };
const PUSH = 46; // cubes per second: how fast quick presses send a thing away...
const PUSH_FAR = 40; // ...cubes from the pointer, where it is half of that
const PUSH_MOST = 120;
const PUSH_LOSS = 1.1; // it flies on and slows down, per second
const CLEAR = BOX * 0.6; // cubes of air between him and what drifts by
const ASIDE = 70; // cubes per second squared: what comes behind him all the same is led out again
const TRIES = 24; // ways to choose from: the first that does not pass behind him
// The box around a thing: its colour, how strong it is, how often it beats in a second (never more than twice) and how deep.
const KINDS = {
  common: { color: null, strength: 0.5, beat: [0, 0] },
  uncommon: { color: new Color(0x6fbf73), strength: 0.7, beat: [0.3, 0.3] },
  rare: { color: new Color(0x4c9dff), strength: 0.85, beat: [0.5, 0.45] },
  epic: { color: new Color(0xb06cff), strength: 1, beat: [0.8, 0.55] },
  legendary: { color: new Color(0xffc53d), strength: 1, beat: [1.2, 0.65] },
  secret: { color: new Color(0xff5fa8), strength: 1, beat: [1.6, 0.6], rainbow: 1 },
};
const TARGET = 3; // cubes of air in the box that shows where the thing in the hand belongs on him
const TARGET_DOTS = 26; // along an edge of it
const GONE = 1.8; // so faint that nothing is left
const WATER = 95; // cubes per second squared: how hard the lower edge of the page pushes a thing up
const WATER_LOSS = 3.2;
const SWIM = 1500; // ms it bobs there before it rises into the air again
const RISE = 1100; // ms to come from there to the depth where things drift
const PACE = [0.8, 1.3]; // cubes per second, the slowest and the fastest
const PAUSE = [70, 150]; // seconds until the next one sets out
const BACK = [0.5, 5]; // the same after a time without movement

const AXIS = new Vector3(0, 0, 1);
const ONE = new Vector3(1, 1, 1);
const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
const between = ([low, high]) => low + Math.random() * (high - low);

/** In which order the grains of a thing set out, from 0 to 1. */
const ORDER = {
  hat: ({ y }) => (y - 5) / 34,
  glasses: ({ x }) => (x + 17) / 34,
  nose: ({ x }) => (x + 13) / 26,
  earrings: ({ y }) => (y + 13) / 13,
  // Around the neck from the knot, then the tail comes down.
  scarf: ({ x, y, z }) => (x < -3 && z > 6 && y < -31 ? 0.72 + (-31 - y) / 60 : (Math.abs(Math.atan2(x, z + 2) + 0.5) / Math.PI) * 0.62),
  suit: ({ y }) => (-20 - y) / 42, // from the collar down
};
/** These hang around the neck: they begin in front, go round on both sides and are closed behind. */
const CLOSED_BEHIND = new Set(["scarf.chain", "scarf.medal", "scarf.garland", "scarf.tie", "scarf.lock"]);
const fromTheFront = ({ x, z }) => (Math.abs(Math.atan2(x, z + 2)) / Math.PI) * 0.8;
const orderOf = (name) => {
  const [plain] = name.split("@");
  return CLOSED_BEHIND.has(plain) ? fromTheFront : ORDER[plain.split(".")[0]];
};
/** The bow of the way through the air: hats come down from above, the rest from the front. */
const ARC = {
  hat: new Vector3(0, 17, 9), glasses: new Vector3(0, 0, 15), nose: new Vector3(0, -2, 15), earrings: new Vector3(0, 2, 12),
  scarf: new Vector3(0, 0, 10), suit: new Vector3(0, 9, 15),
};

/**
 * view: the scene; model: his clothes, see loadModel(); often(name): how often a thing drifts by,
 * compared with the others; rarityOf(name): see KINDS; onSplash(x, y, strength): it fell on the lower edge of the window;
 * onWear(slot, value or null): the visitor changed the
 * outfit by hand; seek(slot, value, x, y): the place of the page that draws it out of a hand there, { x, y, width } or null; onDrop(slot, value, x, y): it was let go there, true when the page has taken it; onPop(x, y): something has just appeared on him at this point of the page.
 */
export function createClothes({ view, model, canHave, often, rarityOf, onWear, onPop, onDrop, onSplash, seek, floor = () => innerHeight }) {
  const { parts, packed } = model;
  const worn = Object.fromEntries(SLOTS.map((slot) => [slot, null]));
  const home = { head: new Matrix4(), body: new Matrix4() };
  const homeOf = (item) => (ON_HEAD.has(item.slot) ? home.head : home.body);
  let falling = [];
  let leaving = []; // taken off by a button: they go to dust on him
  let held = null;
  let lastSide = null; // where the last thing came from
  let hovered = null;
  const target = { frame: view.addFrame(TARGET_DOTS), item: null, ghost: null, lit: 0 }; // where on him the thing in the hand belongs
  target.frame.visible = false;
  let locked = false; // he keeps on what he wears
  let outlined = true; // the thing in the hand shows where on him it belongs
  let hidden = false; // while he is the Earth there is nobody to dress
  let resting = false; // movement is not wanted
  let empty = false; // nothing drifts by: there are words where he stands
  let clock = 0; // his own time, as in step()
  const lanes = LANES.map((lane) => ({
    ...lane, item: null, way: null, known: Boolean(lane.late), rest: lane.late ? between(PAUSE) : 0, grown: 0, radius: 0, faint: FAINT,
    place: new Vector3(), pushed: new Vector3(), speed: new Vector3(), frame: view.addFrame(),
  }));

  // --- One thing ---
  const measures = {};
  /** The size of a thing is needed for every copy of it, but found once. */
  function measure(name) {
    const sizeOf = (cubes) => {
      const low = new Vector3(Infinity, Infinity, Infinity);
      const high = low.clone().negate();
      for (const cube of cubes) {
        low.min(cube);
        high.max(cube);
      }
      const centre = low.clone().add(high).divideScalar(2);
      return { low, centre, size: high.clone().sub(low), top: high.y, radius: high.distanceTo(low) / 2 };
    };
    return (measures[name] ??= { ...sizeOf(model.cubesOf(name)), folded: sizeOf(foldedOf(name)) });
  }

  const foldedOf = (name) => packed[name.split("@")[0]];
  const shapeOf = (name) => ({ worn: model.cubesOf(name), folded: foldedOf(name) });
  /** suit: what it is worn over. */
  function make(slot, value, suit = null) {
    const name = model.fitted(slot, value, suit);
    const { low, centre, size, top, radius, folded } = measure(name);
    const mesh = view.addCloth(name, shapeOf(name), orderOf(name));
    const closes = CLOSED_BEHIND.has(`${slot}.${value}`);
    mesh.userData.arc = ARC[slot];
    mesh.userData.wrap = closes ? 2 : slot === "scarf" ? 1 : 0;
    return {
      slot, value, name, closes, cubes: model.cubesOf(name), centre, worn: size, top, radius, mesh, folded,
      grip: new Vector3(folded.centre.x, folded.top - 1, folded.centre.z), // where the hand holds it
      hand: Math.min(IN_HAND, HAND_RADIUS / folded.radius),
      size: 1,
      // Hats grow from the head up, the rest from its middle.
      root: slot === "hat" ? new Vector3(centre.x, low.y + 4, centre.z) : centre,
      pop: null, // { start, share } share: how much smaller it begins
      flow: null, // { share, dir, ms, done } share: 0 loose, 1 on him
    };
  }

  /** Which suit lies under the things around his neck. One that goes to dust is there until it is gone. */
  const suitOn = () => (held?.pulled && held.item === worn.suit ? null : worn.suit?.value ?? leaving.find(({ item }) => item.slot === "suit")?.item.value ?? null);
  /** The same thing cut for another suit, in the middle of whatever it is doing. */
  function refit(item, suit) {
    if (model.fitted(item.slot, item.value, suit) === item.name) return;
    const { name, cubes, centre, worn: size, top, radius, root, mesh } = make(item.slot, item.value, suit);
    Object.assign(mesh.userData, item.mesh.userData);
    mesh.matrix.copy(item.mesh.matrix);
    view.removeCloth(item.mesh);
    Object.assign(item, { name, cubes, centre, worn: size, top, radius, root, mesh });
  }

  const scale = new Vector3();
  const place = new Vector3();
  const spare = new Matrix4();
  /** Fills a matrix so that the item's own point `origin` lands on `place`. */
  const pose = (target, place, turn, origin, size) =>
    target.compose(place, turn, size).multiply(spare.makeTranslation(-origin.x, -origin.y, -origin.z));
  function put(item, place, turn, origin, size = ONE) {
    pose(item.mesh.matrix, place, turn, origin, size);
    item.mesh.matrixWorldNeedsUpdate = true;
  }

  // An item may be caught in the middle of its pop, so its size has to be taken out first.
  function turnOf(item) {
    const result = new Quaternion();
    item.mesh.matrix.decompose(new Vector3(), result, new Vector3());
    return result;
  }

  const popUp = (item, share) => {
    item.pop = { start: performance.now(), share, told: false };
  };

  // --- The stream of grains between him and the hand, or the air ---
  function startFlow(item, share, dir, ms, dusty, done) {
    item.pop = null;
    item.flow = { share, dir, ms, done };
    const state = item.mesh.userData;
    state.flow = share;
    state.scatter = dusty ? 1 : 0;
    state.folded = !dusty;
    state.home.copy(homeOf(item));
    if (dusty) {
      // A cloud around the place it has on him.
      state.loose.makeTranslation(item.centre.x, item.centre.y + 7, item.centre.z + 12)
        .multiply(spare.makeScale(1.5, 1.5, 1.2)).multiply(spare.makeTranslation(-item.centre.x, -item.centre.y, -item.centre.z))
        .premultiply(homeOf(item));
    }
  }

  function stream(item, seconds) {
    const { flow } = item;
    const state = item.mesh.userData;
    flow.share = clamp(flow.share + ((seconds * 1000) / flow.ms) * flow.dir, 0, 1);
    state.flow = flow.share;
    state.home.copy(homeOf(item));
    if (flow.share !== (flow.dir > 0 ? 1 : 0)) return;
    item.flow = null;
    state.flow = -1;
    state.folded = flow.dir < 0;
    flow.done?.();
  }

  const arrive = (item) => () => popUp(item, 0.1);

  function leave(item) {
    const gone = { item };
    leaving.push(gone);
    startFlow(item, item.flow?.share ?? 1, -1, STREAM.dust, true, () => {
      leaving = leaving.filter((other) => other !== gone);
      view.removeCloth(item.mesh);
    });
  }

  function drop(item, speed, spin, rain = false) {
    item.flow = null;
    item.mesh.userData.on = false;
    item.mesh.userData.flow = -1;
    item.mesh.userData.folded = true;
    falling.push({
      item, speed, spin, rain,
      wet: 0, // when it fell into the water
      start: performance.now(),
      place: item.folded.centre.clone().applyMatrix4(item.mesh.matrix),
      turn: turnOf(item),
    });
  }

  function setOutfit(next, animate) {
    for (const slot of SLOTS) {
      if (!(slot in next)) continue;
      const value = next[slot] || null;
      const old = worn[slot];
      if ((old?.value ?? null) === value) continue;
      if (old) {
        if (held?.item === old) held = null;
        if (animate) leave(old);
        else view.removeCloth(old.mesh);
      }
      const item = (worn[slot] = value ? make(slot, value) : null);
      if (item && animate) startFlow(item, 0, 1, item.closes ? STREAM.clasp : STREAM.dust, true, arrive(item));
    }
  }

  // --- The hand ---
  /** The worn cube under a point of the page, or the thing that drifts by there, or null. */
  function hit(x, y, slack) {
    hovered = null;
    if (hidden) return null;
    return (locked ? null : hitWorn(x, y, slack)) ?? hitLane(x, y, slack);
  }

  /** Is this point of the page on him, without his clothes? */
  function onBody(x, y) {
    const point = view.toWorld(x, y, 0);
    return point.y < 23 && Math.abs(point.x) < slice(Math.max(point.y, -60)).wide + 1;
  }

  function hitWorn(x, y, slack) {
    let best = null;
    const point = new Vector3();
    for (const slot of SLOTS) {
      const item = worn[slot];
      if (!item || item === held?.item || item.flow) continue;
      const middle = view.toPage(point.copy(item.centre).applyMatrix4(item.mesh.matrix));
      if (Math.hypot(middle.x - x, middle.y - y) > item.radius * middle.size * 1.2 + slack) continue;
      const { elements: m } = item.mesh.matrix;
      for (const cube of item.cubes) {
        const [a, b, c] = cube.normal;
        if (m[2] * a + m[6] * b + m[10] * c < -0.1) continue; // it faces away
        point.copy(cube).applyMatrix4(item.mesh.matrix);
        if (best && point.z <= best.depth) continue;
        const seen = view.toPage(point);
        const reach = seen.size * 0.6 + slack;
        if (Math.abs(seen.x - x) <= reach && Math.abs(seen.y - y) <= reach) {
          best = { item, cell: new Vector3().copy(cube), depth: point.z };
        }
      }
    }
    return best;
  }

  /** A thing that drifts by, unless it is behind him just now. */
  function hitLane(x, y, slack) {
    if (onBody(x, y)) return null;
    for (const lane of lanes) {
      if (!lane.item || !lane.radius) continue;
      const seen = view.toPage(lane.place);
      if (Math.hypot(seen.x - x, seen.y - y) < lane.radius * seen.size + slack) {
        hovered = lane;
        return { item: lane.item, cell: lane.item.centre.clone(), lane };
      }
    }
    return null;
  }

  const UPRIGHT = new Quaternion();
  /** How big something in the hand is, so that it looks as big as `size` would at his own depth. */
  const nearer = (size) => size * (view.toPage({ x: 0, y: 0, z: 0 }).size / view.toPage({ x: 0, y: 0, z: HAND_DEPTH }).size);

  function grab(x, y, pointer, slack) {
    if (held) return false;
    const found = hit(x, y, slack);
    if (!found) return false;
    const { item, lane, cell } = found;
    const size = nearer(item.hand);
    held = {
      item, cell, pointer, size, x, y,
      angle: 0, // it hangs straight down
      near: lane ? NEAR_FROM_AIR : NEAR_HOME,
      pulled: Boolean(lane), // a worn thing stays on him until the hand moves
      begin: [x, y],
      arm: Math.max((item.grip.y - item.folded.centre.y) * size, ARM),
      spin: 0,
      place: view.toWorld(x, y, HAND_DEPTH),
      goal: null, drawn: 0, // see drawIn()
      speed: 0,
      trail: [{ time: performance.now(), x, y }],
    };
    if (lane) {
      item.mesh.userData.thin = false;
      held.glide = {
        start: performance.now(),
        place: item.grip.clone().applyMatrix4(item.mesh.matrix),
        turn: turnOf(item),
        size: item.mesh.matrix.getMaxScaleOnAxis(),
        faint: item.mesh.userData.faint,
      };
      send(lane);
    }
    return true;
  }

  function move(x, y) {
    held.x = x;
    held.y = y;
    const time = performance.now();
    held.trail = [...held.trail.filter((point) => time - point.time < 90), { time, x, y }];
    if (held.pulled || Math.hypot(x - held.begin[0], y - held.begin[1]) <= PULL) return;
    held.pulled = true;
    held.item.mesh.userData.on = false;
    held.place = view.toWorld(x, y, HAND_DEPTH);
    pose(held.item.mesh.userData.loose, held.place, UPRIGHT, held.item.grip, scale.setScalar(held.size)); // the hand may open before the next frame
    startFlow(held.item, 1, -1, STREAM.off, false);
  }

  function speedOfHand() {
    const time = performance.now();
    const recent = held.trail.filter((point) => time - point.time < 90);
    if (recent.length < 2) return new Vector3();
    const [first, last] = [recent[0], recent.at(-1)];
    const seconds = Math.max((time - first.time) / 1000, 0.016);
    return view.toWorld(last.x, last.y, HAND_DEPTH).sub(view.toWorld(first.x, first.y, HAND_DEPTH)).divideScalar(seconds);
  }

  /** Is the hand close to the place this thing has on him? */
  function overHome({ item, cell, near, x, y }) {
    const target = view.toPage(cell.clone().applyMatrix4(homeOf(item)));
    return !locked && Math.hypot(target.x - x, target.y - y) < near * target.size;
  }

  /** Opens the hand: close to its place the item goes back on, anywhere else it flies. */
  function letGo({ cancelled = false } = {}) {
    const { item, spin, x, y, pulled, place: at } = held;
    seek();
    if (!pulled) {
      held = null;
      return;
    }
    const speed = cancelled ? new Vector3() : speedOfHand();
    const close = !cancelled && overHome(held) && speed.length() < THROW;
    const wasWorn = worn[item.slot] === item;
    held = null;
    item.mesh.userData.faint = 0; // the hand may open before the thing has fully come into it
    if (close || (cancelled && wasWorn)) {
      item.mesh.userData.loose.copy(item.flow ? item.mesh.userData.loose : item.mesh.matrix);
      startFlow(item, item.flow?.share ?? 0, 1, item.closes ? STREAM.clasp : STREAM.on, false, arrive(item));
      if (wasWorn) return;
      if (worn[item.slot]) leave(worn[item.slot]);
      worn[item.slot] = item;
      onWear(item.slot, item.value);
      return;
    }
    if (!cancelled && onDrop(item.slot, item.value, x, y)) {
      item.flow = null;
      view.removeCloth(item.mesh);
      if (wasWorn) {
        worn[item.slot] = null;
        onWear(item.slot, null);
      }
      return;
    }
    if (item.flow) item.mesh.matrix.copy(item.mesh.userData.loose);
    // Its middle also has the speed of the swing.
    const arm = item.folded.centre.clone().applyMatrix4(item.mesh.matrix).sub(at);
    speed.x -= spin * arm.y;
    speed.y += spin * arm.x;
    drop(item, speed, clamp(spin - speed.x * 0.01, -9, 9));
    if (!wasWorn) return;
    worn[item.slot] = null;
    onWear(item.slot, null);
  }

  // --- What drifts by ---
  function ready(name) {
    const [slot, value] = name.split(".");
    const item = make(slot, value);
    item.mesh.userData.folded = true;
    item.mesh.userData.faint = FAINT;
    item.mesh.userData.thin = true; // small and far away
    return item;
  }
  /** Something else is in this lane now, so its box shows how rare that is. */
  function box(lane, item) {
    lane.item = item;
    if (!item) return;
    const { color, strength, beat, rainbow = 0 } = KINDS[rarityOf(`${item.slot}.${item.value}`)] ?? KINDS.common;
    Object.assign(lane.frame.userData, { color, strength, beat, rainbow });
  }

  /** Another thing that he does not wear and that is not in the air already, or nothing. */
  function choose() {
    const busy = new Set(lanes.map(({ item }) => item && `${item.slot}.${item.value}`));
    for (const slot of SLOTS) if (worn[slot]) busy.add(`${slot}.${worn[slot].value}`);
    const free = Object.keys(parts).filter((name) => !busy.has(name) && canHave(name));
    if (!free.length) return null;
    // Some things come often, some seldom.
    let ticket = Math.random() * free.reduce((sum, name) => sum + often(name), 0);
    return ready(free.find((name) => (ticket -= often(name)) < 0) ?? free.at(-1));
  }

  /** The lane has nothing now; the next thing sets out after a while. */
  function send(lane) {
    lane.item = null;
    lane.way = null;
    lane.glide = null;
    lane.grown = 0;
    lane.pushed.set(0, 0, 0);
    lane.speed.set(0, 0, 0);
    lane.rest = between(PAUSE);
  }

  /** Whether a thing in its box would lie in front of the words. */
  function overWords(point) {
    const { x, size } = view.toPage(point);
    return x - size * BOX * 0.8 < view.wordsEnd;
  }

  /** A straight way from one side of the air to another, never from the side the last one came from. */
  function plan(lane, time) {
    let best = null;
    for (let i = 0; i < TRIES && best?.hidden !== 0; i++) {
      const [side, other] = SIDES.filter((one) => one !== lastSide).sort(() => Math.random() - 0.5);
      const way = { from: [side, between([0.06, 0.94])], to: [other, between([0.06, 0.94])] };
      const hidden = behindHim(way);
      if (!best || hidden < best.hidden) best = { ...way, hidden };
    }
    const { from, to } = best;
    lastSide = from[0];
    const [a, b] = ends(best);
    lane.way = { from, to, start: 0, pace: between(PACE), phase: Math.random() * 9 };
    lane.way.start = time - ((lane.known ? 0 : between(FIRST)) * a.distanceTo(b)) / lane.way.pace;
    lane.known = true;
    box(lane, lane.wanted ? ready(lane.wanted) : choose());
    lane.wanted = null;
  }

  /** The lane that is free, or the one whose thing has been there longest, free now. */
  function emptyLane() {
    const lane = lanes.find(({ item }) => !item) ?? lanes.toSorted((a, b) => a.way.start - b.way.start)[0];
    if (lane.item) view.removeCloth(lane.item.mesh);
    if (hovered === lane) hovered = null;
    send(lane);
    return lane;
  }

  /** A thing that has fallen rises out of the water and drifts on, in a box again. */
  function rise(flight, time) {
    const { item } = flight;
    const lane = emptyLane();
    const { left, right } = air();
    const seen = view.toPage(flight.place);
    const share = clamp((view.toWorld(seen.x, seen.y, BEHIND).x - left) / (right - left), 0.05, 0.95);
    lane.known = true;
    const to = Math.random() < 0.5 ? [3, between([0.65, 0.88])] : [share < 0.5 ? 1 : 0, between([0.3, 0.8])];
    lane.way = { from: [2, share], to, start: time - 5, pace: PACE[1] * 1.6, phase: Math.random() * 9 };
    lane.grown = 1;
    lane.faint = 0;
    lane.glide = { start: performance.now(), place: flight.place.clone(), turn: flight.turn.clone(), size: item.size };
    box(lane, item);
    item.mesh.userData.thin = true;
  }

  /** This thing drifts by next, and at once: in place of the older one, from where its lane is in sight. */
  function release(name) {
    const lane = emptyLane();
    lane.known = false;
    lane.wanted = name;
  }

  /** Where things drift: from the end of the words to the right end of the window. */
  function air() {
    const { left, right, low, high } = view.air(BEHIND);
    return { left: Math.max(left, view.toWorld(view.wordsEnd, 0, BEHIND).x + BOX * 0.8), right, low, high };
  }
  /** The two ends of a way in his world. The window may have changed since it was planned. */
  function ends({ from, to }) {
    const { left, right, low, high } = air();
    const point = ([side, share]) =>
      side < 2
        ? new Vector3(side ? right : left, low + (high - low) * share, BEHIND)
        : new Vector3(left + (right - left) * share, side === 3 ? high : low, BEHIND);
    return [point(from), point(to)];
  }

  /** How much of him a thing at this place has in front of it: 0 none, more towards the middle of him, in cubes. */
  function coveredAt(at) {
    const seen = view.toPage(at);
    const point = view.toWorld(seen.x, seen.y, 0);
    if (point.y > 23 + CLEAR) return 0;
    return Math.max(slice(clamp(point.y, -60, 20)).wide + CLEAR - Math.abs(point.x), 0);
  }
  /** The share of a way on which he hides the thing. */
  function behindHim(way) {
    const [a, b] = ends(way);
    let count = 0;
    for (let i = 1; i < 20; i++) if (coveredAt(place.lerpVectors(a, b, i / 20))) count++;
    return count / 19;
  }

  /** Quick presses send away what drifts by, the nearer the faster, and it does not come back. */
  function push(x, y, strength = 1) {
    const from = view.toWorld(x, y, BEHIND);
    for (const { item, place: at, speed } of lanes) {
      if (!item) continue;
      const gap = at.clone().sub(from).setZ(0);
      const force = 1 / (1 + (gap.length() / PUSH_FAR) ** 2);
      speed.addScaledVector(gap.normalize(), PUSH * strength * force).clampLength(0, PUSH_MOST);
    }
  }
  /** Around the ring a thing goes in a bow, just as wide as it has to be. */
  function goAround(at, a, b, strength) {
    const middle = view.toPage(RING_AT);
    const centre = view.toWorld(middle.x, middle.y, BEHIND);
    const need = ((RING * middle.size) / view.toPage(at).size + BOX * 0.75) * strength;
    const way = b.clone().sub(a).normalize();
    const [dx, dy] = [at.x - centre.x, at.y - centre.y];
    const along = dx * way.x + dy * way.y;
    const beside = dy * way.x - dx * way.y; // how far to the left of the middle it passes
    const lack = need - Math.abs(beside);
    if (lack <= 0) return;
    const out = lack * Math.exp(-((along / (need * 1.1)) ** 2)) * (beside < 0 ? -1 : 1);
    at.x -= way.y * out;
    at.y += way.x * out;
  }

  const tilt = new Euler();
  const turn = new Quaternion();
  function drift({ time, effects }, seconds) {
    clock = time;
    for (const lane of lanes) {
      lane.frame.visible = false;
      // While nothing moves there is nothing in the air. It comes back soon after.
      if (resting || empty) {
        if (lane.item) view.removeCloth(lane.item.mesh);
        if (hovered === lane) hovered = null;
        send(lane);
        lane.rest = between(lane.late ? PAUSE : BACK);
        lane.radius = 0;
        continue;
      }
      if (!lane.way) {
        lane.rest -= seconds;
        lane.radius = 0;
        if (lane.known && lane.rest > 0 && !lane.wanted) continue;
        plan(lane, time);
      }
      const { item, way } = lane;
      const [a, b] = ends(way);
      const length = a.distanceTo(b);
      const share = ((time - way.start) * way.pace) / length;
      const doubled = item && worn[item.slot]?.value === item.value;
      if (share >= 1 || doubled) {
        if (item) view.removeCloth(item.mesh);
        send(lane);
        continue;
      }
      // It appears from nothing at one side and is gone at the other.
      let inside = Math.min(lane.glide ? 1 : share, 1 - share) * length;
      const { left, right, low, high } = air();
      if (lane.pushed.lengthSq() > 1) {
        // It has left its way, so the edges of the air count, and its time still runs out at the end of the way.
        inside = Math.min((1 - share) * length, right - lane.place.x, high - lane.place.y, lane.place.y - low);
        if (inside < 0 && lane.grown < 0.02) {
          if (item) view.removeCloth(item.mesh);
          send(lane);
          continue;
        }
      }
      const wanted = hidden || !item ? 0 : clamp(inside / 7, 0, 1);
      lane.grown += clamp(wanted - lane.grown, -seconds * 3, seconds * 3);
      lane.faint += ((hovered === lane ? 0 : FAINT) - lane.faint) * Math.min(seconds * 7, 1);
      const size = lane.grown * lane.size * (1.12 - (lane.faint / FAINT) * 0.12) * IN_AIR; // it comes a little nearer under the pointer
      lane.place.lerpVectors(a, b, share);
      lane.place.y += Math.sin(time * 0.35 + way.phase) * 1.6;
      const ring = Math.max(effects?.halo ?? 0, effects?.orbit ?? 0);
      if (ring > 0) goAround(lane.place, a, b, ring);
      lane.pushed.addScaledVector(lane.speed, seconds);
      lane.speed.multiplyScalar(Math.exp(-PUSH_LOSS * seconds));
      lane.place.add(lane.pushed);
      if (!hidden && coveredAt(lane.place)) {
        // To the nearer side, but not to the left where there is no room between him and the words.
        const onLeft = view.toWorld(view.toPage(lane.place).x, 0, 0).x < 0;
        const room = onLeft && !coveredAt(place.set(left, lane.place.y, BEHIND));
        lane.speed.x += (room ? -1 : 1) * ASIDE * Math.min(seconds, 0.05);
      }
      if (lane.place.x < left) {
        // Never over the words: there it turns back.
        lane.pushed.x += left - lane.place.x;
        lane.speed.x = Math.abs(lane.speed.x) * 0.5;
        lane.place.x = left;
      }
      lane.radius = size * 1.1;
      const turned = way.phase + time * lane.spin * 0.5;
      if (!item) continue;
      item.mesh.userData.faint = lane.faint;
      item.mesh.visible = size > 0.05;
      turn.setFromEuler(tilt.set(0.08, Math.sin(turned) * 0.7, Math.sin(turned * 0.6) * 0.12));
      let own = Math.max(size / item.folded.radius, 0.001);
      let boxed = 1;
      if (lane.glide) {
        // Out of the water: from there to its lane, and the box comes around it.
        const passed = clamp((performance.now() - lane.glide.start) / RISE, 0, 1);
        const part = passed * passed * (3 - 2 * passed);
        place.lerpVectors(lane.glide.place, lane.place, part);
        turn.slerp(lane.glide.turn, 1 - part);
        own = lane.glide.size + (own - lane.glide.size) * part;
        boxed = part;
        if (passed === 1 && share * length > 7) lane.glide = null;
      } else place.copy(lane.place);
      put(item, place, turn, item.folded.centre, scale.setScalar(own));
      const { frame } = lane;
      frame.visible = size > 0.05 && boxed > 0.05;
      frame.userData.faint = lane.faint;
      frame.matrix.compose(place, turn, scale.setScalar((size / IN_AIR) * BOX * boxed));
      frame.matrixWorldNeedsUpdate = true;
    }
  }

  // --- Every frame ---

  /** Near a place on a heading the thing leaves the hand and lies down there, so one sees where it will be. */
  function drawIn(seconds) {
    const { item, x, y } = held;
    const goal = overHome(held) ? null : seek(item.slot, item.value, x, y);
    if (!goal) seek();
    else held.goal = goal;
    held.drawn += ((goal ? 1 : 0) - held.drawn) * (1 - Math.exp(-DRAWN * seconds));
    if (!held.goal || held.drawn < 0.001) return;
    const there = view.toWorld(held.goal.x, held.goal.y, HAND_DEPTH);
    const fit = held.goal.width / (item.folded.radius * 1.7 * view.toPage(there).size);
    item.size += (Math.min(fit, item.size) - item.size) * held.drawn;
    turn.slerp(UPRIGHT, held.drawn);
    // It is held by its top, but its middle has to come there.
    there.y += (item.grip.y - item.folded.centre.y) * item.size;
    place.lerp(there, held.drawn);
  }

  function dropGhost() {
    if (target.ghost) view.removeCloth(target.ghost.mesh);
    target.ghost = null;
  }
  /** Where the thing in the hand belongs on him: its pale shape there, in a box of dots. Both are brighter when the hand may open. */
  function showTarget(seconds, time) {
    const wanted = held?.pulled && outlined && !locked && !hidden ? held.item : null;
    if (wanted && wanted !== target.item) {
      dropGhost();
      target.item = wanted;
      const { slot, value } = wanted;
      // Over something else he wears there it would only be a muddle.
      if (!worn[slot] || worn[slot] === wanted) target.ghost = make(slot, value, suitOn());
    }
    const goal = wanted ? 1 : 0;
    target.lit = resting ? goal : target.lit + (goal - target.lit) * (1 - Math.exp(-9 * seconds));
    const { frame, item, ghost, lit } = target;
    frame.visible = lit > 0.02;
    if (!frame.visible) {
      dropGhost();
      target.item = null;
      return;
    }
    const near = wanted && overHome(held);
    Object.assign(frame.userData, { color: view.lamp, strength: lit * (near ? 1.8 : 1.2), beat: near || resting ? [0, 0] : [0.9, 0.5] });
    frame.matrix.copy(homeOf(item))
      .multiply(spare.makeTranslation(item.centre.x, item.centre.y, item.centre.z))
      .multiply(spare.makeScale(item.worn.x + TARGET, item.worn.y + TARGET, item.worn.z + TARGET));
    frame.matrixWorldNeedsUpdate = true;
    if (!ghost) return;
    const beat = near || resting ? 0 : 0.2 * Math.sin(time / 180);
    Object.assign(ghost.mesh.userData, { thin: true, faint: Math.max(GONE - lit * (near ? GONE - FAINT : 1) - beat * lit, FAINT) });
    ghost.mesh.matrix.copy(homeOf(item));
    ghost.mesh.matrixWorldNeedsUpdate = true;
  }

  function swing(seconds) {
    const { item, arm, glide } = held;
    // It follows the hand like something with a weight.
    const next = held.place.clone().lerp(view.toWorld(held.x, held.y, HAND_DEPTH), 1 - Math.exp(-FOLLOW * seconds));
    const speed = held.speed + ((next.x - held.place.x) / seconds - held.speed) * 0.5;
    const push = clamp((speed - held.speed) / seconds, -1800, 1800);
    held.speed = speed;
    held.place = next;
    // Two half steps keep the pendulum steady when frames are slow.
    for (let i = 0; i < 2; i++) {
      const pull = -(SWING * Math.sin(held.angle) + push * Math.cos(held.angle)) / arm - SWING_LOSS * held.spin;
      held.spin = clamp(held.spin + (pull * seconds) / 2, -14, 14);
      held.angle += (held.spin * seconds) / 2;
    }
    turn.setFromAxisAngle(AXIS, held.angle);
    item.size = held.size;
    place.copy(next);
    if (glide) {
      const passed = clamp((performance.now() - glide.start) / GLIDE, 0, 1);
      const share = 1 - (1 - passed) ** 3;
      item.size = glide.size + (held.size - glide.size) * share;
      item.mesh.userData.faint = glide.faint * (1 - share);
      place.lerpVectors(glide.place, next, share);
      turn.slerp(glide.turn, 1 - share);
      if (passed === 1) held.glide = null;
    }
    drawIn(seconds);
    put(item, place, turn, item.grip, scale.setScalar(item.size));
    if (!item.flow) return;
    item.mesh.userData.loose.copy(item.mesh.matrix);
    stream(item, seconds);
  }

  function settle(item, seconds, time) {
    const matrix = homeOf(item);
    item.mesh.userData.on = true;
    turn.setFromRotationMatrix(matrix);
    if (item.flow) stream(item, seconds);
    const share = item.pop ? clamp((time - item.pop.start) / POP, 0, 1) : 1;
    place.copy(item.root).applyMatrix4(matrix);
    if (share < 1) {
      const fade = Math.exp(-5.5 * share) * item.pop.share;
      const side = Math.max(1 - fade * Math.cos(share * 13), 0.001);
      scale.set(side, Math.max(1 - fade * Math.cos(share * 10), 0.001), side);
      if (!item.pop.told) {
        item.pop.told = true;
        const seen = view.toPage(item.centre.clone().applyMatrix4(matrix));
        onPop(seen.x, seen.y);
      }
    } else {
      item.pop = null;
      scale.set(1, 1, 1);
    }
    put(item, place, turn, item.root, scale);
  }

  function fly(flight, seconds, time) {
    const { item, speed } = flight;
    // The lower edge of the window is water: what falls there goes under, comes up and swims for a moment.
    const own = item.folded.radius * item.size;
    const level = view.toWorld(0, floor(), flight.place.z).y;
    const deep = level + own * 0.35 - flight.place.y;
    speed.y -= FALL * seconds;
    // Nobody is here to catch it any more, or it would rise in front of the words.
    const sinks = (hidden || empty || resting || overWords(flight.place)) && flight.wet && time - flight.wet > SWIM;
    if (deep > 0 && !sinks) {
      if (!flight.wet) {
        flight.wet = time;
        const seen = view.toPage(flight.place);
        if (!flight.rain || Math.random() < 0.3) onSplash(seen.x, floor(), clamp(-speed.y / 160, 0.4, 1.2));
        speed.y *= 0.45;
      }
      speed.y += (FALL + Math.min(deep / own, 1.5) * WATER) * seconds;
      speed.multiplyScalar(Math.exp(-WATER_LOSS * seconds));
      flight.spin *= Math.exp(-WATER_LOSS * seconds);
    }
    flight.place.addScaledVector(speed, seconds);
    flight.turn.premultiply(turn.setFromAxisAngle(AXIS, flight.spin * seconds));
    if (flight.wet && !flight.rain) flight.turn.slerp(UPRIGHT, 1 - Math.exp(-2.5 * seconds));
    put(item, flight.place, flight.turn, item.folded.centre, scale.setScalar(item.size));
    const seen = view.toPage(flight.place);
    const reach = own * seen.size;
    const gone = seen.x < -reach || seen.x > innerWidth + reach || (sinks && seen.y > floor() + reach) || (flight.rain && flight.wet && time - flight.wet > 260);
    if (flight.wet && !flight.rain && !gone && !sinks && time - flight.wet > SWIM) {
      rise(flight, clock);
      return false;
    }
    if (!gone && time - flight.start < LONGEST_FLIGHT) return true;
    view.removeCloth(item.mesh);
    return false;
  }

  /** The page was turned down while something fell or swam: it falls through to the new page, from the top. */
  function fallThrough() {
    for (const flight of falling) {
      if (flight.rain) continue;
      const seen = view.toPage(flight.place);
      const top = -flight.item.folded.radius * flight.item.size * seen.size;
      flight.place.y = view.toWorld(seen.x, top, flight.place.z).y;
      flight.speed.y = Math.max(flight.speed.y, -70);
      flight.wet = 0;
      flight.start = performance.now();
    }
  }

  return {
    setOutfit, grab, move, letGo, hit, release, push, fallThrough,
    /** The middle of a thing that drifts by, as a point of the page, or null. */
    get inSight() {
      const seen = lanes.filter(({ item, grown }) => item && grown > 0.8).map(({ place }) => view.toPage(place));
      return seen[Math.floor(Math.random() * seen.length)] ?? null;
    },
    prepare: (name) => view.prepare(name, shapeOf(name), orderOf(name)),
    /** These clothes for view.picture(), and how high they reach. */
    modelsOf(look) {
      const names = SLOTS.filter((slot) => look[slot]).map((slot) => ({ slot, name: model.fitted(slot, look[slot], look.suit) }));
      return {
        things: names.map(({ slot, name }) => ({ name, shape: shapeOf(name), rank: orderOf(name), onHead: ON_HEAD.has(slot) })),
        highest: Math.max(0, ...names.map(({ name }) => measure(name).top)) + 4,
      };
    },
    /** Every thing there is falls from the sky at once. */
    rain() {
      const { left, right } = view.air(0);
      for (const name of Object.keys(parts).filter(canHave)) {
        const [slot, value] = name.split(".");
        const item = make(slot, value);
        item.size = item.hand;
        const start = new Vector3(left + Math.random() * (right - left), 40 + Math.random() * 60, HAND_DEPTH);
        put(item, start, turn.identity(), item.folded.centre, scale.setScalar(item.size));
        drop(item, new Vector3((Math.random() - 0.5) * 20, 20, 0), (Math.random() - 0.5) * 5, true);
      }
    },
    set locked(value) {
      locked = value;
    },
    set outlined(value) {
      outlined = value;
    },
    set hidden(value) {
      hidden = value;
    },
    set empty(value) {
      empty = value;
    },
    /** Call after the pose has changed. */
    step(seconds, time, now) {
      view.poseMatrix(now, 1, home.head);
      view.poseMatrix(now, 0, home.body);
      if (worn.scarf && !(held?.pulled && worn.scarf === held.item)) refit(worn.scarf, suitOn());
      for (const slot of SLOTS) if (worn[slot] && !(held?.pulled && worn[slot] === held.item)) settle(worn[slot], seconds, time);
      for (const { item } of leaving) settle(item, seconds, time);
      if (held?.pulled) swing(seconds);
      resting = now.quiet;
      showTarget(seconds, time);
      drift(now, seconds);
      falling = falling.filter((flight) => fly(flight, seconds, time));
    },
    get held() {
      return held && { pointer: held.pointer, slot: held.item.slot };
    },
    /** Is he, or something he wears, at this point of the page? */
    covers: (x, y) => !hidden && (onBody(x, y) || Boolean(hitWorn(x, y, 2))),
    /** True while something may be outside his own box. */
    get loose() {
      return Boolean(held?.pulled || falling.length || SLOTS.some((slot) => worn[slot]?.flow));
    },
    get moving() {
      return Boolean(held || this.loose || target.lit > 0.02 || leaving.length || SLOTS.some((slot) => worn[slot]?.pop));
    },
    get height() {
      return Math.max(0, ...SLOTS.map((slot) => (worn[slot] && worn[slot] !== held?.item ? worn[slot].top : 0)));
    },
    /** A scarf hides the collar ring of the space suit and the bow of the tuxedo. */
    get ring() {
      return !worn.scarf || (worn.scarf === held?.item && held.pulled) || model.trimmed(suitOn(), worn.scarf.value);
    },
    /** Ends every flight at once, for example when the picture is lost. */
    stop() {
      if (held) letGo({ cancelled: true });
      for (const { item } of [...falling, ...leaving]) view.removeCloth(item.mesh);
      dropGhost();
      falling = [];
      leaving = [];
    },
  };
}
