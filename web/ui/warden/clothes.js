// The warden's clothes as things: they drift by in cages of dots, can be caught and put on him,
// pulled off, swung in the hand and thrown away.
import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import { slice } from "./figure.js";
import { ON_HEAD, SLOTS } from "./model.js";

const FALL = 230; // cubes per second squared
const SWING = 300;
const SWING_LOSS = 3.4;
const ARM = 7; // the shortest pendulum, in cubes
const POP = 520; // ms
const RETURN = 170;
const NEAR_HOME = 14;
const NEAR_FROM_AIR = 24;
const THROW = 130; // faster than this is a throw even close to him
const LONGEST_FLIGHT = 6000;
const GROW = 260; // ms: a caught thing takes its real size
const BEHIND = -26; // the depth where things drift by
const CAGE = 13; // cubes

// Height, crossings per second, where the crossing starts, size, turning. One lane per slot, the rest are empty cages.
const LANES = [
  { y: 13, speed: 0.013, phase: 0.1, size: 1, spin: 0.5 },
  { y: -6, speed: -0.017, phase: 0.9, size: 0.85, spin: -0.7 },
  { y: -9, speed: 0.015, phase: 0.13, size: 0.8, spin: 0.6 },
  { y: 17, speed: -0.012, phase: 0.86, size: 0.9, spin: 0.4 },
  { y: -27, speed: -0.011, phase: 0.92, size: 1.05, spin: -0.4 },
  { y: 5, speed: 0.021, phase: 0.27, size: 0.36, spin: 1.1 },
  { y: 2, speed: -0.024, phase: 0.72, size: 0.3, spin: -1.3 },
  { y: -30, speed: 0.019, phase: 0.95, size: 0.42, spin: 0.9 },
];

const AXIS = new Vector3(0, 0, 1);
const clamp = (value, low, high) => Math.min(Math.max(value, low), high);

/**
 * view: the scene; parts: cubes by "slot.value"; onWear(slot, value or null): the visitor changed the
 * outfit by hand; onPop(x, y): something has just appeared on him at this point of the page.
 */
export function createClothes({ view, parts, onWear, onPop }) {
  const worn = Object.fromEntries(SLOTS.map((slot) => [slot, null]));
  const home = { head: new Matrix4(), body: new Matrix4() };
  const homeOf = (item) => (ON_HEAD.has(item.slot) ? home.head : home.body);
  let falling = [];
  let held = null;
  let hidden = false; // while he is the Earth there is nobody to dress
  const lanes = LANES.map((lane, i) => ({
    ...lane, slot: SLOTS[i] ?? null, item: null, last: -1, cage: view.addCage(), lap: null, radius: 0,
    place: new Vector3(), from: 0,
  }));

  function make(slot, value) {
    const cubes = parts[`${slot}.${value}`];
    const low = new Vector3(Infinity, Infinity, Infinity);
    const high = low.clone().negate();
    for (const cube of cubes) {
      low.min(cube);
      high.max(cube);
    }
    const centre = low.clone().add(high).divideScalar(2);
    return {
      slot, value, cubes, centre,
      top: high.y,
      radius: high.distanceTo(low) / 2,
      // Hats grow from the head up, the rest from its middle.
      root: slot === "hat" ? new Vector3(centre.x, low.y + 4, centre.z) : centre,
      mesh: view.addCloth(cubes),
      pop: null, // { start, share } share: how much smaller it begins
      back: null, // { start, place, turn } on the way back to him
    };
  }

  const scale = new Vector3();
  const spare = new Matrix4();
  /** Puts an item so that its own point `origin` lands on `place`. */
  function put(item, place, turn, origin, size) {
    item.mesh.matrix.compose(place, turn, size ?? scale.set(1, 1, 1));
    item.mesh.matrix.multiply(spare.makeTranslation(-origin.x, -origin.y, -origin.z));
    item.mesh.matrixWorldNeedsUpdate = true;
  }

  // An item may be caught in the middle of its pop, so its size has to be taken out first.
  function turnOf(item) {
    const result = new Quaternion();
    item.mesh.matrix.decompose(new Vector3(), result, new Vector3());
    return result;
  }

  const popUp = (item, share = 1) => {
    item.pop = { start: performance.now(), share, told: false };
  };

  function drop(item, speed, spin) {
    falling.push({
      item, speed, spin,
      start: performance.now(),
      place: item.centre.clone().applyMatrix4(item.mesh.matrix),
      turn: turnOf(item),
    });
  }

  function dropFromHim(item) {
    const side = Math.random() < 0.5 ? -1 : 1;
    drop(item, new Vector3(side * (14 + Math.random() * 12), 55, 30), -side * 1.2);
  }

  function setOutfit(next, animate) {
    for (const slot of SLOTS) {
      if (!(slot in next)) continue;
      const value = next[slot] || null;
      const old = worn[slot];
      if ((old?.value ?? null) === value) continue;
      if (old) {
        if (held?.item === old) held = null;
        if (animate) dropFromHim(old);
        else view.removeCloth(old.mesh);
      }
      worn[slot] = value ? make(slot, value) : null;
      if (value && animate) popUp(worn[slot]);
    }
  }

  // --- The hand ---
  /** The worn cube under a point of the page, or null. */
  function hit(x, y, slack) {
    if (hidden) return null;
    let best = null;
    const point = new Vector3();
    for (const slot of SLOTS) {
      const item = worn[slot];
      if (!item || item === held?.item) continue;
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
    if (point.y < 23 && Math.abs(point.x) < slice(Math.max(point.y, -57)).wide + 1) return null;
    for (const lane of lanes) {
      if (!lane.item || !lane.radius) continue;
      const seen = view.toPage(lane.place);
      if (Math.hypot(seen.x - x, seen.y - y) < lane.radius * seen.size + slack) {
        return { item: lane.item, cell: lane.item.centre.clone(), depth: 20, lane };
      }
    }
    return null;
  }

  function hold(item, cell, depth, pointer, x, y, near) {
    const turn = turnOf(item);
    const arm = item.centre.clone().sub(cell).applyQuaternion(turn);
    const long = Math.hypot(arm.x, arm.y);
    const angle = long < 2 ? 0 : Math.atan2(arm.x, -arm.y); // 0 = hangs straight down
    item.pop = item.back = null;
    held = {
      item, cell, depth, pointer, near, turn, angle,
      x, y,
      first: angle,
      arm: Math.max(long, ARM),
      spin: 0,
      place: view.toWorld(x, y, depth),
      speed: 0,
      trail: [{ time: performance.now(), x, y }],
    };
  }

  function grab(x, y, pointer, slack) {
    if (held) return false;
    const found = hit(x, y, slack);
    if (!found) return false;
    const { item, lane } = found;
    hold(item, found.cell, found.depth, pointer, x, y, lane ? NEAR_FROM_AIR : NEAR_HOME);
    if (lane) {
      item.grow = { start: performance.now(), from: lane.radius / item.radius };
      lane.item = null;
      onPop(x, y); // the cage breaks
    }
    return true;
  }

  // --- What drifts by ---
  /** The next thing of this kind that he does not wear, or nothing. */
  function fill(lane) {
    if (lane.item) view.removeCloth(lane.item.mesh);
    lane.item = null;
    const values = Object.keys(parts).filter((name) => name.startsWith(`${lane.slot}.`)).map((name) => name.split(".")[1]);
    for (let i = 1; i <= values.length; i++) {
      const next = (lane.last + i) % values.length;
      if (values[next] === worn[lane.slot]?.value) continue;
      lane.last = next;
      lane.item = make(lane.slot, values[next]);
      return;
    }
  }

  const tilt = new Euler();
  let first = null;
  function drift(clock, seconds) {
    const time = clock - (first ??= clock); // everything starts next to him, not behind him
    const [left, right] = view.span(BEHIND);
    for (const lane of lanes) {
      const way = lane.phase + time * lane.speed;
      const lap = Math.floor(way);
      const share = way - lap;
      const doubled = lane.item && worn[lane.slot]?.value === lane.item.value;
      if (lane.slot && (lap !== lane.lap || doubled)) fill(lane);
      lane.lap = lap;
      // It appears from nothing at one side and is gone at the other. An empty cage shrinks away.
      const near = Math.min(share, 1 - share);
      const wanted = hidden || (lane.slot && !lane.item) ? 0 : clamp(near / 0.09, 0, 1);
      lane.from += clamp(wanted - lane.from, -seconds * 3, seconds * 3);
      const size = lane.from * lane.size;
      lane.place.set(left + (right - left) * share, lane.y + Math.sin(time * 0.4 + lane.phase * 20) * 1.8, BEHIND);
      lane.radius = size * CAGE * 0.62;
      const turned = lane.phase * 9 + time * lane.spin * 0.5;
      turn.setFromEuler(tilt.set(0.35 + Math.sin(turned * 0.7) * 0.25, turned, 0.12));
      lane.cage.visible = size > 0.01;
      lane.cage.matrix.compose(lane.place, turn, scale.setScalar(Math.max(size * CAGE, 0.001)));
      lane.cage.matrixWorldNeedsUpdate = true;
      if (!lane.item) continue;
      const fit = (size * CAGE * 0.5) / lane.item.radius;
      lane.item.mesh.visible = size > 0.01;
      turn.setFromEuler(tilt.set(0.08, Math.sin(turned) * 0.8, Math.sin(turned * 0.6) * 0.12));
      put(lane.item, lane.place, turn, lane.item.centre, scale.setScalar(Math.max(fit, 0.001)));
    }
  }

  function move(x, y) {
    held.x = x;
    held.y = y;
    const time = performance.now();
    held.trail = [...held.trail.filter((point) => time - point.time < 90), { time, x, y }];
  }

  function speedOfHand() {
    const time = performance.now();
    const recent = held.trail.filter((point) => time - point.time < 90);
    if (recent.length < 2) return new Vector3();
    const [first, last] = [recent[0], recent.at(-1)];
    const seconds = Math.max((time - first.time) / 1000, 0.016);
    return view.toWorld(last.x, last.y, held.depth).sub(view.toWorld(first.x, first.y, held.depth)).divideScalar(seconds);
  }

  /** Opens the hand: close to its place the item goes back on, anywhere else it flies. */
  function letGo({ cancelled = false } = {}) {
    const { item, cell, near, depth, spin, x, y } = held;
    const place = view.toWorld(x, y, depth);
    const speed = cancelled ? new Vector3() : speedOfHand();
    const target = cell.clone().applyMatrix4(homeOf(item));
    const close = Math.hypot(target.x - place.x, target.y - place.y) < near && speed.length() < THROW;
    const wasWorn = worn[item.slot] === item;
    held = null;
    if (close || (cancelled && wasWorn)) {
      item.back = {
        start: performance.now(),
        cell,
        place,
        turn: turnOf(item),
      };
      if (wasWorn) return;
      if (worn[item.slot]) dropFromHim(worn[item.slot]);
      worn[item.slot] = item;
      onWear(item.slot, item.value);
      return;
    }
    // Its middle also has the speed of the swing.
    const arm = item.centre.clone().applyMatrix4(item.mesh.matrix).sub(place);
    speed.x -= spin * arm.y;
    speed.y += spin * arm.x;
    drop(item, speed, clamp(spin - speed.x * 0.01, -9, 9));
    if (!wasWorn) return;
    worn[item.slot] = null;
    onWear(item.slot, null);
  }

  // --- Every frame ---
  const place = new Vector3();
  const turn = new Quaternion();

  function swing(seconds) {
    const { item, cell, arm } = held;
    const next = view.toWorld(held.x, held.y, held.depth);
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
    const grown = item.grow ? clamp((performance.now() - item.grow.start) / GROW, 0, 1) : 1;
    if (grown === 1) item.grow = null;
    put(item, next, turn, cell, scale.setScalar(item.grow ? item.grow.from + (1 - item.grow.from) * grown * (2 - grown) : 1));
  }

  function settle(item, time) {
    const matrix = homeOf(item);
    turn.setFromRotationMatrix(matrix);
    if (item.back) {
      const share = clamp((time - item.back.start) / RETURN, 0, 1);
      place.copy(item.back.cell).applyMatrix4(matrix);
      place.lerpVectors(item.back.place, place, share * (2 - share));
      put(item, place, item.back.turn.clone().slerp(turn, share), item.back.cell);
      if (share < 1) return;
      item.back = null;
      popUp(item, 0.3);
      return;
    }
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
    put(item, flight.place, flight.turn, item.centre);
    const seen = view.toPage(flight.place);
    const reach = item.radius * seen.size;
    const gone = seen.x < -reach || seen.x > innerWidth + reach || seen.y > innerHeight + reach;
    if (!gone && time - flight.start < LONGEST_FLIGHT) return true;
    view.removeCloth(item.mesh);
    return false;
  }

  return {
    setOutfit, grab, move, letGo, hit,
    /** Every thing there is falls from the sky at once. */
    rain() {
      const [left, right] = view.span(0);
      for (const name of Object.keys(parts)) {
        const [slot, value] = name.split(".");
        const item = make(slot, value);
        const start = new Vector3(left + Math.random() * (right - left), 40 + Math.random() * 60, 24);
        put(item, start, turn.identity(), item.centre);
        drop(item, new Vector3((Math.random() - 0.5) * 20, 20, 0), (Math.random() - 0.5) * 5);
      }
    },
    set hidden(value) {
      hidden = value;
    },
    /** Call after the pose has changed. */
    step(seconds, time, pose) {
      view.poseMatrix(pose, 1, home.head);
      view.poseMatrix(pose, 0, home.body);
      for (const slot of SLOTS) if (worn[slot] && worn[slot] !== held?.item) settle(worn[slot], time);
      if (held) swing(seconds);
      drift(pose.time, seconds);
      falling = falling.filter((flight) => fly(flight, seconds, time));
    },
    get held() {
      return held && { pointer: held.pointer };
    },
    /** True while something may be outside his own box. */
    get loose() {
      return Boolean(held || falling.length || SLOTS.some((slot) => worn[slot]?.back));
    },
    get moving() {
      return this.loose || SLOTS.some((slot) => worn[slot]?.pop) || lanes.some((lane) => {
        const full = !hidden && (!lane.slot || lane.item);
        return full ? lane.from === 0 : lane.from > 0;
      });
    },
    get height() {
      return Math.max(0, ...SLOTS.map((slot) => (worn[slot] && worn[slot] !== held?.item ? worn[slot].top : 0)));
    },
    /** The scarf hides the collar ring of the space suit. */
    get ring() {
      return !worn.scarf || worn.scarf === held?.item;
    },
    /** Ends every flight at once, for example when the picture is lost. */
    stop() {
      if (held) letGo({ cancelled: true });
      for (const { item } of falling) view.removeCloth(item.mesh);
      falling = [];
    },
  };
}
