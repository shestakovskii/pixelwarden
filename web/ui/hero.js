// The first page behind him: the shield of the logo in large squares, on one axis with his head.
// The squares of its edge are bright, white at the left and his colour at the right as on him; inside they get smaller.
// It breathes, a slow light runs over it, and a press makes it grow: each square when the ring of the backdrop gets to it.
import { $ } from "./dom.js";
import { createPace, still } from "./motion.js";
import { ringOfNow, wayAfter } from "./presses.js";

const SIDE = 32; // squares of the logo
const DEEP = 6; // squares from the edge until nothing is left inside
const ROOM = 1.24; // the canvas is this much larger than the shield, so there is room to grow; see #hero-shield in slides.css
const FRAME = 36; // ms, as the backdrop
const FAINT = 0.34;
const BAND = 46; // px: so wide is the ring where it passes
const GROW = 0.035; // of its size with each press...
const MOST = 0.16; // ...until here
const CALM = 1.6; // seconds until a third of that is left

/** The outline of the logo: in each row all from its first square to its last. */
function shieldOf(logo) {
  const rows = Array.from({ length: SIDE }, () => [SIDE, -1]);
  for (const path of logo.querySelectorAll("path")) {
    let [x, y] = [0, 0];
    for (const [, big, dx, dy, wide] of path.getAttribute("d").matchAll(/([Mm])(-?\d+) ?(-?\d+)h(\d+)/g)) {
      // After "z" the pen is back where this square began.
      [x, y] = big === "M" ? [Number(dx), Number(dy)] : [x + Number(dx), y + Number(dy)];
      rows[y][0] = Math.min(rows[y][0], x);
      rows[y][1] = Math.max(rows[y][1], x + Number(wide) - 1);
    }
  }
  return rows;
}

/** Its squares: { x, y } from the middle of the shield, { size, isLeft }. All in squares of the logo. */
function squaresOf(rows) {
  const has = (x, y) => Boolean(rows[y]) && x >= rows[y][0] && x <= rows[y][1];
  const depth = (x, y) => {
    for (let far = 1; far <= DEEP; far++) {
      for (let i = -far; i <= far; i++) if (!has(x + i, y - far) || !has(x + i, y + far) || !has(x - far, y + i) || !has(x + far, y + i)) return far;
    }
    return DEEP + 1;
  };
  const squares = [];
  for (let y = 0; y < SIDE; y++) {
    for (let x = rows[y][0]; x <= rows[y][1]; x++) {
      const deep = depth(x, y);
      if (deep > DEEP) continue;
      squares.push({ x: x + 0.5 - SIDE / 2, y: y + 0.5 - SIDE / 2, size: deep === 1 ? 0.8 : 0.5 * (1 - (deep - 1) / DEEP), isLeft: x < SIDE / 2 });
    }
  }
  return squares;
}

export function drawShield(store, canvas = $("hero-shield")) {
  const squares = squaresOf(shieldOf(document.querySelector(".logo svg")));
  const context = canvas.getContext("2d");
  const pace = createPace();
  let colours = [];
  let rings = []; // { x, y, reach, start }
  let grown = 0;
  let before = 0;

  function measure() {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
    paint();
  }
  function paint() {
    const style = getComputedStyle(document.documentElement);
    colours = ["--ink", "--blue"].map((name) => style.getPropertyValue(name).trim());
    draw(performance.now());
  }
  function draw(now) {
    const { left, top, width } = canvas.getBoundingClientRect();
    if (!width) return;
    const quiet = still.matches;
    const time = now / 1000;
    const scale = canvas.width / width;
    const side = (width / ROOM / SIDE) * (1 + (quiet ? 0 : grown + 0.008 * Math.sin(time * 1.1)));
    const middle = [width / 2, canvas.clientHeight / 2];
    rings = quiet ? [] : rings.filter(({ start }) => wayAfter(now - start) < 1);
    const fronts = rings.map(({ x, y, reach, start }) => {
      const share = wayAfter(now - start);
      return { x: x - left, y: y - top, far: share * reach, light: 1 - share ** 2 };
    });
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, width, canvas.clientHeight);
    for (const { x, y, size, isLeft } of squares) {
      const at = [middle[0] + x * side, middle[1] + y * side];
      let hit = 0;
      for (const front of fronts) {
        const gap = (Math.hypot(at[0] - front.x, at[1] - front.y) - front.far) / BAND;
        hit += Math.exp(-gap * gap) * front.light;
      }
      hit = Math.min(hit, 1);
      // A slow light from the upper left to the lower right.
      const light = quiet ? 0 : Math.max(Math.sin((x + y) * 0.11 - time * 0.9), 0) ** 4;
      const wide = Math.min(size * (1 + light * 0.18 + hit * 0.9), 1.05) * side;
      context.globalAlpha = Math.min(FAINT + light * 0.16 + hit * 0.6, 1);
      context.fillStyle = colours[isLeft ? 0 : 1];
      context.fillRect(at[0] - wide / 2, at[1] - wide / 2, wide, wide);
    }
  }
  function tick(now) {
    grown *= Math.exp(-Math.min((now - before) / 1000, 0.1) / CALM);
    before = now;
    if (canvas.checkVisibility({ visibilityProperty: true })) draw(now);
    pace.next(tick, FRAME, now);
  }
  function update() {
    pace.stop();
    grown = 0;
    draw(performance.now());
    if (!still.matches && !document.hidden) pace.next(tick);
  }
  function press() {
    const ring = ringOfNow();
    if (!ring || still.matches || document.documentElement.dataset.chapter !== "hero" || document.querySelector("dialog[open]")) return;
    rings = [...rings, { ...ring, start: performance.now() }].slice(-6);
    grown = Math.min(grown + GROW, MOST);
  }
  // As in backdrop.js: a finger that lands to scroll is not a press.
  addEventListener("pointerdown", ({ pointerType, button }) => pointerType !== "touch" && !button && press(), { passive: true });
  addEventListener("click", ({ pointerType }) => pointerType === "touch" && press(), { passive: true });
  new ResizeObserver(measure).observe(canvas);
  store.addEventListener("change", paint);
  addEventListener("pw:theme", paint);
  still.addEventListener("change", update);
  document.addEventListener("visibilitychange", update);
  measure();
  update();
}
