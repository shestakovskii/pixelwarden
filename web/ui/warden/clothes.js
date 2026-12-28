// The warden's clothes as things: they pop onto him, can be pulled off, swing in the hand and fly away.
import { Matrix4, Quaternion, Vector3 } from "three";
import { ON_HEAD, SLOTS } from "./model.js";

const FALL = 230; // cubes per second squared
const SWING = 300;
const SWING_LOSS = 3.4;
const ARM = 7; // the shortest pendulum, in cubes
const POP = 520; // ms
const RETURN = 170;
const NEAR_HOME = 14;
const NEAR_FROM_SHELF = 22;
const THROW = 130; // faster than this is a throw even close to him
const LONGEST_FLIGHT = 6000;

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
    return best;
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
    if (found) hold(found.item, found.cell, found.depth, pointer, x, y, NEAR_HOME);
    return Boolean(found);
  }

  /** Takes an item from the shelf; if he wears it, it comes off him. */
  function take(slot, value, x, y, pointer) {
    if (held) return;
    const item = worn[slot]?.value === value ? worn[slot] : make(slot, value);
    item.mesh.matrix.identity();
    hold(item, item.centre.clone(), 20, pointer, x, y, NEAR_FROM_SHELF);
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
    put(item, next, turn, cell);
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
    setOutfit, grab, take, move, letGo, hit,
    /** Call after the pose has changed. */
    step(seconds, time, pose) {
      view.poseMatrix(pose, 1, home.head);
      view.poseMatrix(pose, 0, home.body);
      for (const slot of SLOTS) if (worn[slot] && worn[slot] !== held?.item) settle(worn[slot], time);
      if (held) swing(seconds);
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
      return this.loose || SLOTS.some((slot) => worn[slot]?.pop);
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
