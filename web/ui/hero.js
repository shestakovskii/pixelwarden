// The first page behind him: the shield of the logo, on one axis with his head, white at the left and his colour at the right
// as on him. Its frame is metal, and inwards it goes over into the signs of the backdrop. One can see through all of it. It
// breathes, a light runs over it, and a press makes it grow: each part when the ring of the backdrop gets to it.
// Whoever does nothing for a while sees it fly apart, until only he is left. The first movement brings it back.
import { LETTERS } from "./backdrop/glyphs.js";
import { $ } from "./dom.js";
import { createPace, still } from "./motion.js";
import { ringOfNow, wayAfter } from "./presses.js";

const SIDE = 32; // squares of the logo
const ROOM = 1.24; // the canvas is this much larger than the shield, so there is room to grow; see #hero-shield in slides.css
const FRAME = 36; // ms, as the backdrop
const BAND = 46; // px: so wide is the ring where it passes
const GROW = 0.035; // of its size with each press...
const MOST = 0.16; // ...until here
const CALM = 1.6; // seconds until a third of that is left

const IDLE = 10_000; // ms without any movement of the visitor, then it flies apart...
const AWAY = 5200; // ...in this time...
const BACK = 900; // ...and is together again in this one
const WAIT = 0.6; // the last part sets out after this share of the time

const near = (value, width) => Math.exp(-((value / width) ** 2));
/** The same for the same part, from 0 to 1. */
const chance = (x, y) => Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
/**
 * The two layers of it. fine: parts for one square of the logo. size(depth): how large a part is that lies so many parts from
 * the edge, 0: none. light(part, time): how much brighter it is now, 0 to 1. faint: how much of it is seen without light.
 */
const LAYERS = [
  // The frame: bands of light move across it.
  {
    fine: 3, faint: 0.34, gleam: 0.42, size: (deep) => (deep <= 5 ? 1 : deep === 7 ? 0.5 : 0),
    // Brushed: each column has a light of its own. Its two edges are brighter than what lies between them.
    light: ({ x, y, deep }, time) => 0.22 * chance(Math.round(x * 3), 3) + (deep === 1 || deep === 5 ? 0.3 : 0) + 0.75 * near(Math.sin((x * 0.8 + y) * 0.16 - time * 0.5 + (deep > 3 ? 0.7 : 0)) - 1, 0.35),
  },
  // The signs, fewer and fainter towards the middle.
  {
    fine: 1.7, faint: 0.42, gleam: 0.45, isText: true, size: (deep) => (deep < 5 ? 0 : Math.max(1.05 - (deep - 5) * 0.075, 0)),
    light: ({ x, y }, time) => Math.max(Math.sin(x * 0.35 - y * 0.22 + time * 0.9), 0) ** 3,
  },
];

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

/** Parts of one layer: { x, y } from the middle of the shield in squares of the logo, { deep, size, isLeft }, and { late, dx, dy }: when and where to it flies. */
function partsOf(rows, layer) {
  const { fine, size } = layer;
  const count = Math.round(SIDE * fine);
  // Between two rows of the logo its edge runs straight on.
  const edges = Array.from({ length: count }, (_, y) => {
    const at = (y + 0.5) / fine - 0.5;
    const [above, below] = [Math.floor(at), Math.ceil(at)].map((row) => rows[Math.min(Math.max(row, 0), SIDE - 1)]);
    if (above[1] < above[0] || below[1] < below[0]) return null;
    const between = (i) => above[i] + (below[i] - above[i]) * (at - Math.floor(at));
    return [Math.round(between(0) * fine), Math.round((between(1) + 1) * fine) - 1];
  });
  const has = (x, y) => Boolean(edges[y]) && x >= edges[y][0] && x <= edges[y][1];
  // How many parts it is to the edge: the nearest one outside, looked for in both directions.
  const deep = Array.from({ length: count }, () => new Float32Array(count));
  const read = (x, y) => (has(x, y) ? deep[y][x] : 0);
  for (const way of [1, -1]) {
    for (let i = 0; i < count * count; i++) {
      const at = way > 0 ? i : count * count - 1 - i;
      const [x, y] = [at % count, Math.floor(at / count)];
      if (!has(x, y)) continue;
      const found = Math.min(read(x - way, y) + 1, read(x, y - way) + 1, read(x - way, y - way) + 1.41, read(x + way, y - way) + 1.41);
      deep[y][x] = way > 0 ? found : Math.min(found, deep[y][x]);
    }
  }
  const parts = [];
  for (let y = 0; y < count; y++) {
    for (let x = 0; x < count; x++) {
      if (!has(x, y)) continue;
      const depth = Math.round(deep[y][x]);
      const wide = size(depth);
      if (wide < 0.1) continue;
      const [right, down] = [(x + 0.5) / fine - SIDE / 2, (y + 0.5) / fine - SIDE / 2];
      const [one, two] = [chance(x + 1, y), chance(y, x + 7)];
      // Up and outwards, those at the top first: as if a wind took them.
      const late = WAIT * Math.min(Math.max(0.55 * one + 0.45 * (y / count), 0), 1);
      parts.push({ layer, x: right, y: down, deep: depth, size: wide / fine, isLeft: right < 0, late, dx: Math.sign(right) * (2 + 7 * two), dy: -(2 + 8 * one) });
    }
  }
  return parts;
}

export function drawShield(store, canvas = $("hero-shield")) {
  const outline = shieldOf(document.querySelector(".logo svg"));
  const parts = LAYERS.flatMap((layer) => partsOf(outline, layer));
  const context = canvas.getContext("2d");
  const pace = createPace();
  let colours = [];
  let rings = []; // { x, y, reach, start }
  let grown = 0;
  let before = 0;
  let gone = 0; // 0: all of it is there, 1: only he is
  let active = performance.now(); // when the visitor last did something
  let pointer = "";

  function measure() {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
    paint();
  }
  function paint() {
    const page = getComputedStyle(document.documentElement);
    colours = ["--ink", "--blue"].map((name) => page.getPropertyValue(name).trim());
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
    if (gone === 1) return;
    context.textAlign = "center";
    context.textBaseline = "middle";
    let layer = null;
    for (const part of parts) {
      const { x, y, size, isLeft, late, dx, dy } = part;
      const flown = gone ? Math.min(Math.max((gone - late) / (1 - WAIT), 0), 1) : 0;
      if (flown === 1) continue;
      if (layer !== part.layer) {
        layer = part.layer;
        if (layer.isText) context.font = `700 ${(side / layer.fine) * 1.3}px "JetBrains Mono Variable", Consolas, monospace`;
      }
      const far = flown ** 1.7;
      const at = [middle[0] + (x + dx * far) * side, middle[1] + (y + dy * far + Math.sin(far * 5 + late * 20) * far) * side];
      let hit = 0;
      for (const front of fronts) {
        const gap = (Math.hypot(at[0] - front.x, at[1] - front.y) - front.far) / BAND;
        hit += Math.exp(-gap * gap) * front.light;
      }
      hit = Math.min(hit, 1);
      const light = Math.min(layer.light(part, quiet ? 0 : time), 1);
      context.globalAlpha = Math.min(layer.faint * (layer.isText ? size * layer.fine : 1) + light * layer.gleam + hit * 0.5, 1) * (1 - flown);
      context.fillStyle = colours[isLeft ? 0 : 1];
      if (layer.isText) context.fillText(LETTERS[Math.min(Math.floor((size * layer.fine * 0.6 + light * 0.3 + hit * 0.4) * LETTERS.length), LETTERS.length - 1)], at[0], at[1]);
      else {
        // On whole points of the screen, so no lines are seen between parts that touch. One that flies is only a grain.
        const wide = size * (1 - 0.45 * Math.min(flown * 4, 1)) * side;
        const [from, to] = [-0.5, 0.5].map((half) => at.map((place) => Math.round((place + half * wide) * scale) / scale));
        context.fillRect(...from, to[0] - from[0], to[1] - from[1]);
      }
    }
  }
  function tick(now) {
    grown *= Math.exp(-Math.min((now - before) / 1000, 0.1) / CALM);
    const passed = Math.min(now - before, 100);
    before = now;
    gone = now - active > IDLE ? Math.min(gone + passed / AWAY, 1) : Math.max(gone - passed / BACK, 0);
    if (canvas.checkVisibility({ visibilityProperty: true })) draw(now);
    pace.next(tick, FRAME, now);
  }
  function update() {
    pace.stop();
    grown = gone = 0;
    active = before = performance.now();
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
  const stay = () => (active = performance.now());
  for (const name of ["pointerdown", "keydown", "wheel", "scroll", "touchmove"]) addEventListener(name, stay, { capture: true, passive: true });
  // The browser also tells of a pointer that rests while something moves under it.
  addEventListener("pointermove", ({ screenX, screenY }) => {
    if (pointer !== (pointer = `${screenX}:${screenY}`)) stay();
  }, { passive: true });
  addEventListener("pw:theme", paint);
  still.addEventListener("change", update);
  document.addEventListener("visibilitychange", update);
  measure();
  update();
}
