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

/** One piece of clothing in the middle of the canvas; tiny ones stay small. */
export function paintIcon(canvas, cubes, palette) {
  const context = canvas.getContext("2d");
  const { width, height } = canvas;
  const xs = cubes.map((cube) => cube.x);
  const ys = cubes.map((cube) => cube.y);
  const [left, right, low, high] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const step = Math.min(width / Math.max(right - left + 1, 14), height / Math.max(high - low + 1, 14));
  context.clearRect(0, 0, width, height);
  paintCubes(
    context, cubes, palette, step,
    width / 2 - ((left + right) / 2) * step,
    height / 2 + ((low + high) / 2) * step,
  );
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
