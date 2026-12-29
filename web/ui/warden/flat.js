// Pictures without WebGL: the same shapes seen from the front, painted as squares.
import { slice } from "./figure.js";

const BOTTOM = -52;
const WIDTH = 71;
const SUN = [-0.72, 0.5, 0.52].map((value) => value / Math.hypot(0.72, 0.5, 0.52));

const css = (rgb) => `rgb(${rgb.map((value) => Math.round(Math.min(value, 1) * 255)).join(" ")})`;
const between = (from, to, share) => from.map((value, i) => value + (to[i] - value) * share);

const fronts = new WeakMap();
/** Of the cubes behind each other only the first one is seen. */
function frontOf(cubes) {
  if (!fronts.has(cubes)) {
    const nearest = new Map();
    for (const cube of cubes) {
      const key = `${cube.x}:${cube.y}`;
      if (!(nearest.get(key)?.z > cube.z)) nearest.set(key, cube);
    }
    fronts.set(cubes, [...nearest.values()]);
  }
  return fronts.get(cubes);
}

/** Paints the front cubes of a piece; middle and zero: where the point (0, 0) lands. */
function paintCubes(context, cubes, palette, step, middle, zero) {
  for (const { x, y, tone, open, normal } of frontOf(cubes)) {
    const facing = normal.reduce((sum, value, i) => sum + value * SUN[i], 0);
    const light = Math.min(Math.max((facing + 0.5) / 1.5, 0), 1) * (0.5 + open / 2);
    context.fillStyle = css(between(palette.shadow[tone], palette.lit[tone], light));
    const left = Math.round(middle + (x - 0.5) * step);
    const top = Math.round(zero - (y + 0.5) * step);
    context.fillRect(left, top, Math.round(middle + (x + 0.5) * step) - left, Math.round(zero - (y - 0.5) * step) - top);
  }
}

// A thing by itself is seen from the side and from above, so its cubes are cubes.
const ICON_YAW = -0.55; // radians
const ICON_PITCH = 0.42;
/** A cube has three sides that can be seen: which way they look, their corners from its middle, how bright they are. */
const SIDES = [
  { to: [0, 1, 0], corners: [[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]], light: 1.12 },
  { to: [0, 0, 1], corners: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], light: 0.86 },
  { to: [1, 0, 0], corners: [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]], light: 0.52 },
];
const GAP = 0.53; // half a side of a cube, a little more than half, or lines of light would show between them

const solids = new WeakMap();
/** The sides that can be seen with their corners on the picture, the far ones first; and how large all of it is. */
function solidOf(cubes) {
  if (solids.has(cubes)) return solids.get(cubes);
  const [cy, sy, cp, sp] = [Math.cos(ICON_YAW), Math.sin(ICON_YAW), Math.cos(ICON_PITCH), Math.sin(ICON_PITCH)];
  const flat = ([x, y, z]) => [x * cy + z * sy, y * cp - (z * cy - x * sy) * sp];
  const taken = new Set(cubes.map(({ x, y, z }) => `${x}:${y}:${z}`));
  const sides = [];
  for (const cube of cubes) {
    const { x, y, z } = cube;
    const near = (z * cy - x * sy) * cp + y * sp;
    for (const { to, corners, light } of SIDES) {
      if (taken.has(`${x + to[0]}:${y + to[1]}:${z + to[2]}`)) continue;
      sides.push({ cube, light, near: near + to[1] * 0.1, corners: corners.map(([a, b, c]) => flat([x + a * GAP, y + b * GAP, z + c * GAP])) });
    }
  }
  sides.sort((a, b) => a.near - b.near);
  const spots = sides.flatMap(({ corners }) => corners);
  const range = (axis) => spots.reduce(([low, high], spot) => [Math.min(low, spot[axis]), Math.max(high, spot[axis])], [Infinity, -Infinity]);
  const solid = { sides, across: range(0), up: range(1) };
  solids.set(cubes, solid);
  return solid;
}

/** How wide and how high that picture is, in cubes. */
export function iconSize(cubes) {
  const { across: [left, right], up: [low, high] } = solidOf(cubes);
  return { width: right - left, height: high - low };
}

/** One piece of clothing in the middle of the canvas; tiny ones stay small. */
export function paintIcon(canvas, cubes, palette) {
  const context = canvas.getContext("2d");
  const { width, height } = canvas;
  const { sides, across: [left, right], up: [low, high] } = solidOf(cubes);
  const step = Math.min(width / Math.max(right - left, 14), height / Math.max(high - low, 14));
  const middle = width / 2 - ((left + right) / 2) * step;
  const zero = height / 2 + ((low + high) / 2) * step;
  context.clearRect(0, 0, width, height);
  for (const { cube: { tone, open }, light, corners } of sides) {
    const bright = light * (0.62 + open * 0.38);
    context.fillStyle = css(between(palette.shadow[tone], palette.lit[tone], Math.min(bright, 1)).map((value) => value * Math.max(bright, 0.8)));
    context.beginPath();
    for (const [x, y] of corners) context.lineTo(middle + x * step, zero - y * step);
    context.fill();
  }
}

/** The whole warden, standing still. portrait: a small round picture, so there is no need to fit him in full. */
export function createFlat(canvas, { portrait = false } = {}) {
  const context = canvas.getContext("2d");
  let pieces = [];
  let palette;
  let size = [1, 1];

  function paint() {
    if (!palette) return;
    const ratio = portrait ? 1 : Math.min(devicePixelRatio || 1, 2);
    const [width, height] = size.map((value) => Math.max(1, Math.round(value * ratio)));
    canvas.width = width;
    canvas.height = height;
    const top = portrait ? 40 : Math.max(27, ...pieces.flat().map((cube) => cube.y + 4));
    const step = portrait ? 1 : Math.max(1, Math.floor(Math.min(width / WIDTH, height / (top - BOTTOM))));
    const middle = Math.round(width / 2);
    // He stands on the lower edge of the picture; the small portrait is cut around his face.
    const zero = portrait ? Math.round((height + (top + BOTTOM) * step) / 2) : height + (BOTTOM + 1) * step;
    for (let y = 23; y > BOTTOM; y--) {
      const { wide } = slice(y);
      for (let x = -Math.round(wide); x <= Math.round(wide); x++) {
        const noise = Math.abs(Math.sin(x * 12.99 + y * 78.23) * 43758.55) % 1;
        const rim = Math.min(Math.abs(x) / Math.max(wide, 1), 1) ** 7 * (0.4 + noise * 0.6);
        context.fillStyle = css(between(palette.page, x > 0 ? palette.blue : palette.ink, Math.max(rim, noise * (portrait ? 0.5 : 0.22))));
        context.fillRect(middle + (x - 0.5) * step, zero - (y + 0.5) * step, step, step);
      }
    }
    for (const cubes of pieces) paintCubes(context, cubes, palette, step, middle, zero);
  }

  return {
    setPieces(list) {
      pieces = list;
      paint();
    },
    setPalette(next) {
      palette = next;
      paint();
    },
    resize(width, height) {
      size = [width, height];
      paint();
    },
  };
}
