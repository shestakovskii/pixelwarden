// Which side of the Earth is seen: turned by hand, by a press on the small map, by the arrow keys, or slowly by itself.
import { Spring } from "./spring.js";

const GLIDE = 3.2; // stiffness: how soon it stops after a push, and how fast it goes to a place
const TILT = 0.38; // it is seen a little from the north at first
const STEEPEST = 1.45; // nearly the pole
const SWAY = 0.9; // how far it turns by itself, to both sides
const SWAY_SPEED = 0.12;
const REST = 6; // seconds it stands still after somebody has turned it
const FRESH = 90; // ms: an older movement of the hand gives no push

const RAD = Math.PI / 180;
const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
/** The same angle between -PI and PI. */
const wrap = (angle) => angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI));

export function createPlanet(longitude) {
  const yaw = new Spring(GLIDE);
  const tilt = new Spring(GLIDE);
  yaw.value = -longitude * RAD;
  tilt.value = TILT;
  const goal = { yaw: yaw.value, tilt: TILT };
  let sway = 0; // phase of its own slow turning
  let eager = 1; // 0 to 1: that turning starts softly
  let rest = 0;
  let mark = null; // the chosen place
  let glow = 0;
  let hand = null; // { pointer, x, y, time, radius }

  const drift = () => Math.sin(sway) * SWAY;
  /** Somebody turns it, so its own turning stops where it is. */
  function settle() {
    yaw.value = wrap(yaw.value + drift());
    goal.yaw = yaw.value;
    goal.tilt = tilt.value;
    sway = eager = 0;
    rest = REST;
  }

  return {
    get held() {
      return hand;
    },
    get moving() {
      return Boolean(hand) || yaw.moving(goal.yaw) || tilt.moving(goal.tilt) || Math.abs(glow - (mark ? 1 : 0)) > 0.01;
    },
    get yaw() {
      return yaw.value + drift();
    },
    get tilt() {
      return tilt.value;
    },
    /** The chosen place as a point of the unit globe, and how bright it is. */
    get mark() {
      return mark ? [...mark, glow] : [0, 0, 1, 0];
    },
    /** The middle of the side that is seen, in degrees. */
    get facing() {
      return [wrap(-this.yaw) / RAD, tilt.value / RAD];
    },
    /** A point of the unit globe as it is turned now: x to the right, y up, z to the visitor. The same as in the shader. */
    turned([x, y, z]) {
      const [cs, sn] = [Math.cos(this.yaw), Math.sin(this.yaw)];
      const [ct, st] = [Math.cos(tilt.value), Math.sin(tilt.value)];
      const near = z * cs - x * sn;
      return [x * cs + z * sn, y * ct - near * st, y * st + near * ct];
    },
    /** radius: of the globe on the page, so the ground stays under the hand. */
    grab(pointer, x, y, radius) {
      settle();
      mark = null;
      yaw.speed = tilt.speed = 0;
      hand = { pointer, x, y, radius, time: performance.now() };
    },
    drag(x, y) {
      const time = performance.now();
      const seconds = Math.max((time - hand.time) / 1000, 0.004);
      const turn = (x - hand.x) / hand.radius;
      const lift = clamp(tilt.value + (y - hand.y) / hand.radius, -STEEPEST, STEEPEST) - tilt.value;
      yaw.value += turn;
      tilt.value += lift;
      const share = Math.min(seconds / 0.05, 1);
      yaw.speed += (clamp(turn / seconds, -9, 9) - yaw.speed) * share;
      tilt.speed += (clamp(lift / seconds, -9, 9) - tilt.speed) * share;
      Object.assign(hand, { x, y, time });
    },
    letGo(push = true) {
      if (!push || performance.now() - hand.time > FRESH) yaw.speed = tilt.speed = 0;
      hand = null;
      // With this goal the spring only runs out, it never comes back.
      goal.yaw = yaw.value + yaw.speed / GLIDE;
      goal.tilt = clamp(tilt.value + tilt.speed / GLIDE, -STEEPEST, STEEPEST);
      rest = REST;
    },
    /** Turns the shorter way round until this place is in the middle. */
    turnTo(lon, lat) {
      hand = null;
      settle();
      goal.yaw = yaw.value + wrap(-lon * RAD - yaw.value);
      goal.tilt = clamp(lat * RAD, -STEEPEST, STEEPEST);
      const [a, b] = [lon * RAD, lat * RAD];
      mark = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)];
      glow = 0;
    },
    step(seconds, quiet) {
      if (quiet) {
        yaw.speed = tilt.speed = 0;
        if (!hand) Object.assign(yaw, { value: goal.yaw });
        if (!hand) Object.assign(tilt, { value: goal.tilt });
        glow = mark ? 1 : 0;
        return;
      }
      if (hand) return;
      yaw.step(goal.yaw, seconds);
      tilt.step(goal.tilt, seconds);
      glow += ((mark ? 1 : 0) - glow) * (1 - Math.exp(-5 * seconds));
      rest = Math.max(rest - seconds, 0);
      if (rest) return;
      eager += (1 - eager) * (1 - Math.exp(-0.5 * seconds));
      sway += SWAY_SPEED * eager * seconds;
    },
  };
}
