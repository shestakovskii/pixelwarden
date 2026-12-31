// The first page behind him: the shield of the logo, on one axis with his head, white at the left and his colour at the right
// as on him. It breathes, a light runs over it, and a press makes it grow: each part when the ring of the backdrop gets to it.
// How it is drawn is a choice, see choices.js.
import { LETTERS } from "./backdrop/glyphs.js";
import { choices } from "./choices.js";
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

const near = (value, width) => Math.exp(-((value / width) ** 2));
/**
 * fine: parts for one square of the logo. size(depth): how large a part is that lies so many parts from the edge, 0: none.
 * light(part, time): how much brighter it is now, 0 to 1. faint: how much of it is seen without light.
 */
const STYLES = {
  // Three outlines, one in the other. A light runs along each, every one the other way round.
  lines: {
    fine: 3, faint: 0.4, size: (deep) => (deep <= 2 ? 0.86 : deep === 9 ? 0.7 : deep === 17 ? 0.6 : 0),
    light({ angle, deep }, time) {
      const way = deep === 9 ? -1 : 1;
      const turn = (((angle * way - time * 0.55 - deep * 0.4) / (2 * Math.PI)) % 1 + 1) % 1;
      return turn ** 7 + (turn > 0.5 ? 0 : (0.5 - turn) ** 7 * 40);
    },
  },
  // A broad frame of metal: bands of light move across it.
  metal: {
    isClosed: true, fine: 3, faint: 0.46, size: (deep) => (deep <= 7 ? 1 : deep === 11 ? 0.6 : 0),
    light: ({ x, y, deep }, time) => near(Math.sin((x * 0.8 + y) * 0.16 - time * 0.5 + (deep > 4 ? 0.7 : 0)) - 1, 0.35) * (deep === 1 || deep === 7 ? 1 : 0.75),
  },
  // Of the signs that the backdrop and the name are made of, thinner towards the middle.
  letters: {
    fine: 1.3, faint: 0.3, isText: true, size: (deep) => Math.max(1.15 - deep * 0.075, 0),
    light: ({ x, y }, time) => Math.max(Math.sin(x * 0.35 - y * 0.22 + time * 0.9), 0) ** 3,
  },
  // Large squares, those of the edge the largest.
  squares: {
    fine: 1, faint: 0.34, size: (deep) => (deep === 1 ? 0.8 : Math.max(0.5 * (1 - (deep - 1) / 6), 0)),
    light: ({ x, y }, time) => Math.max(Math.sin((x + y) * 0.11 - time * 0.9), 0) ** 4,
  },
};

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

/** Its parts: { x, y } from the middle of the shield in squares of the logo, { deep, size, angle, isLeft }. */
function partsOf(rows, { fine, size }) {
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
      parts.push({ x: right, y: down, deep: depth, size: wide / fine, angle: Math.atan2(down, right), isLeft: right < 0 });
    }
  }
  return parts;
}

export function drawShield(store, canvas = $("hero-shield")) {
  const outline = shieldOf(document.querySelector(".logo svg"));
  let style = null; // none: nothing is drawn
  let parts = [];
  let known = "";
  const context = canvas.getContext("2d");
  const pace = createPace();
  let colours = [];
  let rings = []; // { x, y, reach, start }
  let grown = 0;
  let before = 0;

  function choose() {
    if (known === choices.shield) return;
    known = choices.shield;
    style = STYLES[known] ?? null;
    parts = style ? partsOf(outline, style) : [];
    draw(performance.now());
  }
  function measure() {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
    paint();
  }
  function paint() {
    const page = getComputedStyle(document.documentElement);
    colours = ["--ink", "--blue", "--bg"].map((name) => page.getPropertyValue(name).trim());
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
    if (!style) return;
    if (style.isText) {
      context.font = `700 ${(side / style.fine) * 1.3}px "JetBrains Mono Variable", Consolas, monospace`;
      context.textAlign = "center";
      context.textBaseline = "middle";
    }
    // The name stretched over the page ends where the shield begins.
    if (["tall", "two"].includes(choices.name)) {
      context.globalAlpha = 1;
      context.fillStyle = colours[2];
      outline.forEach(([from, to], y) => to >= from && context.fillRect(middle[0] + (from - SIDE / 2) * side, middle[1] + (y - SIDE / 2) * side, (to - from + 1) * side, side + 1));
    }
    for (const part of parts) {
      const { x, y, size, isLeft } = part;
      const at = [middle[0] + x * side, middle[1] + y * side];
      let hit = 0;
      for (const front of fronts) {
        const gap = (Math.hypot(at[0] - front.x, at[1] - front.y) - front.far) / BAND;
        hit += Math.exp(-gap * gap) * front.light;
      }
      hit = Math.min(hit, 1);
      const light = Math.min(style.light(part, quiet ? 0 : time), 1);
      const wide = size * (1 + (style.isClosed ? 0 : light * 0.15 + hit * 0.7)) * side;
      context.globalAlpha = Math.min(style.faint * (style.isText ? size * style.fine : 1) + light * 0.45 + hit * 0.5, 1);
      context.fillStyle = colours[isLeft ? 0 : 1];
      if (style.isText) context.fillText(LETTERS[Math.min(Math.floor((size * style.fine * 0.6 + light * 0.3 + hit * 0.4) * LETTERS.length), LETTERS.length - 1)], at[0], at[1]);
      else {
        // On whole points of the screen, so no lines are seen between parts that touch.
        const [from, to] = [-0.5, 0.5].map((half) => at.map((place) => Math.round((place + half * wide) * scale) / scale));
        context.fillRect(...from, to[0] - from[0], to[1] - from[1]);
      }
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
  choices.addEventListener("change", choose);
  addEventListener("pw:theme", paint);
  still.addEventListener("change", update);
  document.addEventListener("visibilitychange", update);
  choose();
  measure();
  update();
}
