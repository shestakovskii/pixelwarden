// Pictures without WebGL: the same shapes seen from the front, painted as squares.
import { slice } from "./figure.js";

const BOTTOM = -52;
const WIDTH = 71;
const SUN = [-0.72, 0.5, 0.52].map((value) => value / Math.hypot(0.72, 0.5, 0.52));

const css = (rgb) => `rgb(${rgb.map((value) => Math.round(Math.min(value, 1) * 255)).join(" ")})`;
const between = (from, to, share) => from.map((value, i) => value + (to[i] - value) * share);

/** How far he himself comes to the front at this place. What lies behind it, such as the back of a hat, he covers. */
function faceOf(x, y) {
  const { wide, deep, centre } = slice(y);
  return y <= 23 && Math.abs(x) < wide ? centre + deep * Math.sqrt(1 - (x / wide) ** 2) : -Infinity;
}

const fronts = new WeakMap();
/** Of the cubes behind each other only the first one is seen. */
function frontOf(cubes) {
  if (!fronts.has(cubes)) {
    const nearest = new Map();
    for (const cube of cubes) {
      const key = `${cube.x}:${cube.y}`;
      if (!(nearest.get(key)?.z > cube.z)) nearest.set(key, cube);
    }
    fronts.set(cubes, [...nearest.values()].filter(({ x, y, z }) => z > faceOf(x, y) - 1.5));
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
const [cp, sp] = [Math.cos(ICON_PITCH), Math.sin(ICON_PITCH)];
/** The sides of a cube that can be seen from above: which way they look, and their corners from its middle. */
const SIDES = [
  { to: [0, 1, 0], corners: [[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]] },
  { to: [0, 0, 1], corners: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
  { to: [1, 0, 0], corners: [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]] },
  { to: [0, 0, -1], corners: [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]] },
  { to: [-1, 0, 0], corners: [[-1, -1, -1], [-1, 1, -1], [-1, 1, 1], [-1, -1, 1]] },
];
/** How bright a side is. The light comes from above and from the left. */
const lightOn = (up, right) => (up ? 1.12 : 0.73 - right * 0.25);
const GAP = 0.53; // half a side of a cube, a little more than half, or lines of light would show between them

const shells = new WeakMap();
/** The sides with no other cube on them, measured from the axis the thing turns about; and the room it needs for a whole turn. */
function shellOf(cubes) {
  if (shells.has(cubes)) return shells.get(cubes);
  const middleOf = (axis) => (Math.min(...cubes.map((cube) => cube[axis])) + Math.max(...cubes.map((cube) => cube[axis]))) / 2;
  const [mx, mz] = [middleOf("x"), middleOf("z")];
  const taken = new Set(cubes.map(({ x, y, z }) => `${x}:${y}:${z}`));
  const sides = cubes.flatMap((cube) => SIDES
    .filter(({ to }) => !taken.has(`${cube.x + to[0]}:${cube.y + to[1]}:${cube.z + to[2]}`))
    .map(({ to, corners }) => ({ cube, to, at: [cube.x - mx, cube.y, cube.z - mz], corners: corners.map(([a, b, c]) => [cube.x - mx + a * GAP, cube.y + b * GAP, cube.z - mz + c * GAP]) })));
  // A corner goes round in a circle, which is seen from above as an ellipse.
  const circles = sides.flatMap(({ corners }) => corners).map(([x, y, z]) => [Math.hypot(x, z), y * cp]);
  const most = (reach) => circles.reduce((far, circle) => Math.max(far, reach(circle)), -Infinity);
  const radius = most(([r]) => r);
  const shell = { sides, across: [-radius, radius], up: [-most(([r, y]) => r * sp - y), most(([r, y]) => r * sp + y)] };
  shells.set(cubes, shell);
  return shell;
}
/** The sides that can be seen with their corners on the picture, the far ones first. turn: radians from the way it is shown. */
function seenOf(cubes, turn) {
  const [cy, sy] = [Math.cos(ICON_YAW + turn), Math.sin(ICON_YAW + turn)];
  const across = ([x, , z]) => x * cy + z * sy;
  const towards = ([x, y, z]) => (z * cy - x * sy) * cp + y * sp;
  const flat = (spot) => [across(spot), spot[1] * cp - (spot[2] * cy - spot[0] * sy) * sp];
  return shellOf(cubes).sides
    .filter(({ to }) => towards(to) > 0)
    .map(({ cube, to, at, corners }) => ({ cube, light: lightOn(to[1], across(to)), near: towards(at) + to[1] * 0.1, corners: corners.map(flat) }))
    .sort((a, b) => a.near - b.near);
}
const solids = new WeakMap();
/** The way it is shown when it stands, and how large all of it is then. */
function solidOf(cubes) {
  if (solids.has(cubes)) return solids.get(cubes);
  const sides = seenOf(cubes, 0);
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

/** One piece of clothing in the middle of the canvas; tiny ones stay small. turn: radians, for one that turns; null: it stands. */
export function paintIcon(canvas, cubes, palette, turn = null) {
  const context = canvas.getContext("2d");
  const { width, height } = canvas;
  // What turns keeps its axis in the middle and is as large as it can be from every side.
  const { sides, across: [left, right], up: [low, high] } = turn === null ? solidOf(cubes) : { ...shellOf(cubes), sides: seenOf(cubes, turn) };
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
