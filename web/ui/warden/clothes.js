// The warden's clothes as things: they drift by in cages of dots, can be caught and put on him,
// pulled off, swung in the hand and thrown away. On him and off him they go as a stream of grains,
// so nothing solid is ever pushed through him.
import { Euler, Matrix4, Quaternion, Vector3 } from "three";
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
const STREAM = { on: 720, off: 460, dust: 900 }; // ms
const IN_HAND = 0.62; // a thing in the hand is smaller than on him, so it never covers the page...
const HAND_RADIUS = 14; // ...and the big ones are smaller still
const HAND_DEPTH = 36; // in front of everything he has
const GROW = 420; // ms: a caught thing takes the size it has in the hand
const BEHIND = -26; // the depth where things drift by
const CAGE = 13; // cubes
const FAINT = 0.62; // what drifts by stays in the background until the pointer comes near

// What may be in the air at once: two things to catch and two empty cages. The first crossing is given,
// so there is something to see at once; `at` is where in it they begin. Sides: 0 left, 1 right, 2 bottom, 3 top.
const LANES = [
  { thing: true, size: 0.92, spin: 0.35, from: [0, 0.84], to: [1, 0.55], at: 0.83 },
  { thing: true, size: 0.85, spin: -0.3, from: [3, 0.24], to: [2, 0.12], at: 0.3 },
  { thing: false, size: 0.38, spin: 0.7, from: [2, 0.92], to: [3, 0.7], at: 0.25 },
  { thing: false, size: 0.3, spin: -0.8, from: [1, 0.3], to: [0, 0.4], at: 0.72 },
];
const PACE = [0.7, 1.15]; // cubes per second, the slowest and the fastest
const PAUSE = [7, 20]; // seconds until the next one sets out

const AXIS = new Vector3(0, 0, 1);
const ONE = new Vector3(1, 1, 1);
const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
const between = ([low, high]) => low + Math.random() * (high - low);

/** In which order the grains of a thing set out, from 0 to 1. */
const ORDER = {
  hat: ({ y }) => (y - 5) / 34,
  glasses: ({ x }) => (x + 17) / 34,
  earrings: ({ y }) => (y + 13) / 13,
  // Around the neck from the knot, then the tail comes down.
  scarf: ({ x, y, z }) => (x < -3 && z > 6 && y < -31 ? 0.72 + (-31 - y) / 60 : (Math.abs(Math.atan2(x, z + 2) + 0.5) / Math.PI) * 0.62),
  suit: ({ x }) => 1 - Math.abs(x) / 36, // it closes from the shoulders to the buttons
};
/** The bow of the way through the air: hats come down from above, the rest from the front. */
const ARC = {
  hat: new Vector3(0, 17, 9), glasses: new Vector3(0, 0, 15), earrings: new Vector3(0, 2, 12),
  scarf: new Vector3(0, 0, 10), suit: new Vector3(0, 0, 18),
};

/**
 * view: the scene; parts: cubes by "slot.value"; onWear(slot, value or null): the visitor changed the
 * outfit by hand; onDrop(slot, value, x, y): it was let go there, true when the page has taken it; onPop(x, y): something has just appeared on him at this point of the page.
 */
export function createClothes({ view, parts, canHave, onWear, onPop, onDrop }) {
  const worn = Object.fromEntries(SLOTS.map((slot) => [slot, null]));
  const home = { head: new Matrix4(), body: new Matrix4() };
  const homeOf = (item) => (ON_HEAD.has(item.slot) ? home.head : home.body);
  let falling = [];
  let leaving = []; // taken off by a button: they go to dust on him
  let held = null;
  let hovered = null;
  let locked = false; // he keeps on what he wears
  let hidden = false; // while he is the Earth there is nobody to dress
  const lanes = LANES.map((lane) => ({
    ...lane, item: null, cage: view.addCage(), way: null, rest: 0, grown: 0, radius: 0, place: new Vector3(),
  }));

  // --- One thing ---
  const measures = {};
  /** The size of a thing is needed for every copy of it, but found once. */
  function measure(name) {
    if (measures[name]) return measures[name];
    const low = new Vector3(Infinity, Infinity, Infinity);
    const high = low.clone().negate();
    for (const cube of parts[name]) {
      low.min(cube);
      high.max(cube);
    }
    const centre = low.clone().add(high).divideScalar(2);
    return (measures[name] = { low, centre, top: high.y, radius: high.distanceTo(low) / 2 });
  }

  function make(slot, value) {
    const name = `${slot}.${value}`;
    const { low, centre, top, radius } = measure(name);
    const mesh = view.addCloth(name, parts[name], ORDER[slot]);
    mesh.userData.arc = ARC[slot];
    mesh.userData.wrap = slot === "scarf" ? 1 : 0;
    return {
      slot, value, cubes: parts[name], centre, top, radius, mesh,
      hand: Math.min(IN_HAND, HAND_RADIUS / radius),
      size: 1,
      // Hats grow from the head up, the rest from its middle.
      root: slot === "hat" ? new Vector3(centre.x, low.y + 4, centre.z) : centre,
      pop: null, // { start, share } share: how much smaller it begins
      flow: null, // { share, dir, ms, done } share: 0 loose, 1 on him
    };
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

  function drop(item, speed, spin) {
    item.flow = null;
    item.mesh.userData.flow = -1;
    falling.push({
      item, speed, spin,
      start: performance.now(),
      place: item.centre.clone().applyMatrix4(item.mesh.matrix),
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
      if (item && animate) startFlow(item, 0, 1, STREAM.dust, true, arrive(item));
    }
  }

  // --- The hand ---
  /** The worn cube under a point of the page, or null. */
  function hit(x, y, slack) {
    hovered = null;
    if (hidden) return null;
    let best = null;
    const point = new Vector3();
    for (const slot of locked ? [] : SLOTS) {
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
    return best ?? hitLane(x, y, slack);
  }

  /** A thing that drifts by, unless it is behind him just now. */
  function hitLane(x, y, slack) {
    const point = view.toWorld(x, y, 0);
    if (point.y < 23 && Math.abs(point.x) < slice(Math.max(point.y, -60)).wide + 1) return null;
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

  /** How big something in the hand is, so that it looks as big as `size` would at his own depth. */
  const nearer = (size) => size * (view.toPage({ x: 0, y: 0, z: 0 }).size / view.toPage({ x: 0, y: 0, z: HAND_DEPTH }).size);

  function grab(x, y, pointer, slack) {
    if (held) return false;
    const found = hit(x, y, slack);
    if (!found) return false;
    const { item, lane, cell } = found;
    const turn = turnOf(item);
    const size = nearer(item.hand);
    const arm = item.centre.clone().sub(cell).applyQuaternion(turn).multiplyScalar(size);
    const long = Math.hypot(arm.x, arm.y);
    const angle = long < 2 ? 0 : Math.atan2(arm.x, -arm.y); // 0 = hangs straight down
    held = {
      item, cell, pointer, turn, angle, size, x, y,
      near: lane ? NEAR_FROM_AIR : NEAR_HOME,
      pulled: Boolean(lane), // a worn thing stays on him until the hand moves
      begin: [x, y],
      first: angle,
      arm: Math.max(long, ARM),
      spin: 0,
      place: view.toWorld(x, y, HAND_DEPTH),
      speed: 0,
      trail: [{ time: performance.now(), x, y }],
    };
    if (lane) {
      item.pop = null;
      const now = lane.radius / item.radius;
      const seen = view.toPage(lane.place).size / view.toPage({ x: 0, y: 0, z: HAND_DEPTH }).size;
      held.grow = { start: performance.now(), from: now * seen };
      item.mesh.userData.faint = 0;
      item.mesh.userData.thin = false;
      send(lane);
      onPop(x, y); // the cage breaks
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
    held.item.mesh.userData.loose.copy(held.item.mesh.matrix); // the hand may open before the next frame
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

  /** Opens the hand: close to its place the item goes back on, anywhere else it flies. */
  function letGo({ cancelled = false } = {}) {
    const { item, cell, near, spin, x, y, pulled } = held;
    if (!pulled) {
      held = null;
      return;
    }
    const place = view.toWorld(x, y, HAND_DEPTH);
    const speed = cancelled ? new Vector3() : speedOfHand();
    const target = view.toPage(cell.clone().applyMatrix4(homeOf(item)));
    const close = !locked && !cancelled && Math.hypot(target.x - x, target.y - y) < near * target.size && speed.length() < THROW;
    const wasWorn = worn[item.slot] === item;
    held = null;
    if (close || (cancelled && wasWorn)) {
      item.mesh.userData.loose.copy(item.flow ? item.mesh.userData.loose : item.mesh.matrix);
      startFlow(item, item.flow?.share ?? 0, 1, STREAM.on, false, arrive(item));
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
    const arm = item.centre.clone().applyMatrix4(item.mesh.matrix).sub(place);
    speed.x -= spin * arm.y;
    speed.y += spin * arm.x;
    drop(item, speed, clamp(spin - speed.x * 0.01, -9, 9));
    if (!wasWorn) return;
    worn[item.slot] = null;
    onWear(item.slot, null);
  }

  // --- What drifts by ---
  /** Another thing that he does not wear and that is not in the air already, or nothing. */
  function choose() {
    const busy = new Set(lanes.map(({ item }) => item && `${item.slot}.${item.value}`));
    for (const slot of SLOTS) if (worn[slot]) busy.add(`${slot}.${worn[slot].value}`);
    const free = Object.keys(parts).filter((name) => !busy.has(name) && canHave(name));
    if (!free.length) return null;
    const [slot, value] = free[Math.floor(Math.random() * free.length)].split(".");
    const item = make(slot, value);
    item.mesh.userData.faint = FAINT;
    item.mesh.userData.thin = true; // small and far away
    return item;
  }

  /** The lane has nothing now; the next thing sets out after a while. */
  function send(lane) {
    lane.item = null;
    lane.way = null;
    lane.grown = 0;
    lane.rest = between(PAUSE);
  }

  /** A straight way from one side of the air to another. The left side runs through the words. */
  function plan(lane, time, quiet) {
    let { from, to, at } = lane;
    let [a, b] = ends(lane);
    for (let i = 0; lane.known && i < 20; i++) {
      const sides = [0, 1, 2, 3].sort(() => Math.random() - 0.5);
      [from, to] = [[sides[0], between([0.12, 0.88])], [sides[1], between([0.12, 0.88])]];
      [a, b] = ends({ from, to });
      if (!quiet) at = 0;
      else {
        // When nothing moves, it is simply there, and not behind him.
        at = between([0.2, 0.8]);
        const { x, y } = view.toPage(place.lerpVectors(a, b, at));
        const seen = view.toWorld(x, y, 0);
        if (seen.y < 32 && Math.abs(seen.x) < 38) continue;
      }
      break;
    }
    lane.known = true;
    lane.way = { from, to, start: 0, pace: between(PACE), phase: Math.random() * 9 };
    lane.way.start = time - (at * a.distanceTo(b)) / lane.way.pace;
    if (lane.thing) lane.item = choose();
  }

  /** The two ends of a way in his world. The window may have changed since it was planned. */
  function ends({ from, to }) {
    const { left, right, low, high } = view.air(BEHIND);
    const point = ([side, share]) =>
      side < 2
        ? new Vector3(side ? right : left, low + (high - low) * share, BEHIND)
        : new Vector3(left + (right - left) * share, side === 3 ? high : low, BEHIND);
    return [point(from), point(to)];
  }

  const tilt = new Euler();
  const turn = new Quaternion();
  function drift({ time, quiet }, seconds) {
    for (const lane of lanes) {
      if (!lane.way) {
        lane.rest -= seconds;
        lane.cage.visible = false;
        lane.radius = 0;
        if (lane.known && lane.rest > 0 && !quiet) continue;
        plan(lane, time, quiet);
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
      const wanted = hidden || (lane.thing && !item) ? 0 : clamp((Math.min(share, 1 - share) * length) / 7, 0, 1);
      lane.grown += quiet ? wanted - lane.grown : clamp(wanted - lane.grown, -seconds * 3, seconds * 3);
      const size = lane.grown * lane.size;
      lane.place.lerpVectors(a, b, share);
      lane.place.y += Math.sin(time * 0.35 + way.phase) * 1.6;
      lane.radius = size * CAGE * 0.62;
      const turned = way.phase + time * lane.spin * 0.5;
      turn.setFromEuler(tilt.set(0.35 + Math.sin(turned * 0.7) * 0.25, turned, 0.12));
      lane.cage.visible = size > 0.01;
      lane.cage.matrix.compose(lane.place, turn, scale.setScalar(Math.max(size * CAGE, 0.001)));
      lane.cage.matrixWorldNeedsUpdate = true;
      const faint = hovered === lane ? 0 : FAINT;
      const state = lane.cage.userData;
      state.faint += (faint - state.faint) * (quiet ? 1 : Math.min(seconds * 7, 1));
      if (!item) continue;
      item.mesh.userData.faint = state.faint;
      item.mesh.visible = size > 0.01;
      turn.setFromEuler(tilt.set(0.08, Math.sin(turned) * 0.7, Math.sin(turned * 0.6) * 0.12));
      put(item, lane.place, turn, item.centre, scale.setScalar(Math.max((size * CAGE * 0.5) / item.radius, 0.001)));
    }
  }

  // --- Every frame ---

  function swing(seconds) {
    const { item, cell, arm, grow } = held;
    const next = view.toWorld(held.x, held.y, HAND_DEPTH);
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
    turn.setFromAxisAngle(AXIS, held.angle - held.first).multiply(held.turn);
    item.size = held.size;
    if (grow) {
      const share = clamp((performance.now() - grow.start) / GROW, 0, 1);
      item.size = grow.from + (held.size - grow.from) * share * share * (3 - 2 * share);
      if (share === 1) held.grow = null;
    }
    put(item, next, turn, cell, scale.setScalar(item.size));
    if (!item.flow) return;
    item.mesh.userData.loose.copy(item.mesh.matrix);
    stream(item, seconds);
  }

  function settle(item, seconds, time) {
    const matrix = homeOf(item);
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
    const { item } = flight;
    flight.speed.y -= FALL * seconds;
    flight.place.addScaledVector(flight.speed, seconds);
    flight.turn.premultiply(turn.setFromAxisAngle(AXIS, flight.spin * seconds));
    put(item, flight.place, flight.turn, item.centre, scale.setScalar(item.size));
    const seen = view.toPage(flight.place);
    const reach = item.radius * item.size * seen.size;
    const gone = seen.x < -reach || seen.x > innerWidth + reach || seen.y > innerHeight + reach;
    if (!gone && time - flight.start < LONGEST_FLIGHT) return true;
    view.removeCloth(item.mesh);
    return false;
  }

  return {
    setOutfit, grab, move, letGo, hit,
    prepare: (name) => view.prepare(name, parts[name], ORDER[name.split(".")[0]]),
    /** Every thing there is falls from the sky at once. */
    rain() {
      const { left, right } = view.air(0);
      for (const name of Object.keys(parts).filter(canHave)) {
        const [slot, value] = name.split(".");
        const item = make(slot, value);
        item.size = item.hand;
        const start = new Vector3(left + Math.random() * (right - left), 40 + Math.random() * 60, HAND_DEPTH);
        put(item, start, turn.identity(), item.centre, scale.setScalar(item.size));
        drop(item, new Vector3((Math.random() - 0.5) * 20, 20, 0), (Math.random() - 0.5) * 5);
      }
    },
    set locked(value) {
      locked = value;
    },
    set hidden(value) {
      hidden = value;
    },
    /** Call after the pose has changed. */
    step(seconds, time, now) {
      view.poseMatrix(now, 1, home.head);
      view.poseMatrix(now, 0, home.body);
      for (const slot of SLOTS) if (worn[slot] && !(held?.pulled && worn[slot] === held.item)) settle(worn[slot], seconds, time);
      for (const { item } of leaving) settle(item, seconds, time);
      if (held?.pulled) swing(seconds);
      drift(now, seconds);
      falling = falling.filter((flight) => fly(flight, seconds, time));
    },
    get held() {
      return held && { pointer: held.pointer };
    },
    /** True while something may be outside his own box. */
    get loose() {
      return Boolean(held?.pulled || falling.length || SLOTS.some((slot) => worn[slot]?.flow));
    },
    get moving() {
      return Boolean(held || this.loose || leaving.length || SLOTS.some((slot) => worn[slot]?.pop));
    },
    get height() {
      return Math.max(0, ...SLOTS.map((slot) => (worn[slot] && worn[slot] !== held?.item ? worn[slot].top : 0)));
    },
    /** The scarf hides the collar ring of the space suit. */
    get ring() {
      return !worn.scarf || (worn.scarf === held?.item && held.pulled);
    },
    /** Ends every flight at once, for example when the picture is lost. */
    stop() {
      if (held) letGo({ cancelled: true });
      for (const { item } of [...falling, ...leaving]) view.removeCloth(item.mesh);
      falling = [];
      leaving = [];
    },
  };
}
