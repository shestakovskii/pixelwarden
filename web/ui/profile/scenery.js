// What stands behind him on a picture: the same as behind the page (backdrop/backdrop.js), painted once and at rest.
import flowersUrl from "../backdrop/flowers.webp";
import { LETTERS, loadPicture } from "../backdrop/glyphs.js";

let flowers = null;
let loading = null;
/** Without the picture there is simply nothing behind him. */
export const loadScenery = () =>
  (loading ??= loadPicture(flowersUrl).then(
    (picture) => (flowers = picture),
    (error) => console.warn(`The flowers on the pictures are off: ${error.message}`),
  ));

const random = (x, y) => {
  const value = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return value - Math.floor(value);
};

/** For every cell how light the flowers are there, from 0 to 1. The picture covers the whole field. */
function flowerField(columns, rows, [wide, high]) {
  if (!flowers) return () => 0;
  const { naturalWidth: width, naturalHeight: height } = flowers;
  const share = Math.max((columns * wide) / width, (rows * high) / height);
  const [w, h] = [(columns * wide) / share, (rows * high) / share];
  const context = new OffscreenCanvas(columns, rows).getContext("2d");
  context.imageSmoothingQuality = "high";
  context.drawImage(flowers, (width - w) / 2, (height - h) / 2, w, h, 0, 0, columns, rows);
  const { data } = context.getImageData(0, 0, columns, rows);
  return (x, y) => data[(y * columns + x) * 4] / 255;
}

const FIELDS = {
  flowers: flowerField,
  stars: () => (x, y) => (random(x, y) > 0.975 ? 0.35 + 0.65 * random(x + 11, y + 11) : 0),
  grid: () => (x, y) => (x % 13 && y % 8 ? 0 : x % 13 || y % 8 ? 0.45 : 0.8),
  plain: () => () => 0,
  ledger: () => (x, y) => {
    if (y % 3) return 0;
    const entry = Math.floor(x / 11);
    return x % 11 > 8 || random(entry + 5, y) < 0.4 ? 0 : 0.25 + 0.45 * random(x, y);
  },
  rain: () => (x, y) => {
    if (random(x, 1) < 0.55) return 0;
    const behind = (random(x, 2) * 60 - y + 600) % 60;
    return Math.max(1 - behind / (8 + 14 * random(x, 3)), 0) * 0.8;
  },
  waves: (columns, rows) => (x, y) =>
    (0.5 + 0.5 * Math.sin((y / rows) * 34 + 1.5 * Math.sin((x / columns) * 7) + 0.6 * Math.sin((x / columns) * 15 + 1))) ** 6 * 0.75,
  // Seen from the side: circles around the middle, pressed flat and leaning.
  orbit: (columns, rows, [wide, high]) => (x, y) => {
    const size = rows * high;
    const [dx, dy] = [((x + 0.5) * wide - (columns * wide) / 2) / size, ((y + 0.5) * high) / size - 0.5];
    const [along, across] = [dx * 0.94 - dy * 0.34, (dx * 0.34 + dy * 0.94) * 2.4];
    const far = Math.hypot(along, across);
    const line = (0.55 * high / size) * (Math.hypot(along, across * 2.4) / far);
    return [0.42, 0.68, 0.98, 1.32].some((ring) => Math.abs(far - ring) < line) ? 0.5 : 0;
  },
};

/** (columns, rows, cell) => (x, y) => how light this background is there. */
export const fieldOf = (name) => FIELDS[name];

/** A background as a small sign of nine by nine squares. */
const SIGNS = {
  flowers: ["...o.....", "..o#o....", "...o...o.", "...|..o#o", ".o.|...o.", "o#o|...|.", ".o.|.|.|.", ".|.||..|.", ".|.|...|."],
  stars: ["........o", ".o.......", ".....#...", "....###..", ".....#...", "o........", "......o..", "..#......", "........."],
  plain: ["#########", "#.......#", "#.......#", "#.......#", "#.......#", "#.......#", "#.......#", "#.......#", "#########"],
  grid: ["|..|..|..", "#||#||#||", "|..|..|..", "|..|..|..", "#||#||#||", "|..|..|..", "|..|..|..", "#||#||#||", "|..|..|.."],
  ledger: [".........", "o.||||.||", ".........", "o.||.||||", ".........", "o.|||||..", ".........", "o.###.###", "........."],
  rain: ["|.....|..", "|..|..|..", "o..|..|.|", "#..|..o.|", "...o..#.|", ".|.#....|", ".|...|..o", ".o...|..#", ".#...o..."],
  waves: [".........", ".oo....oo", "o..o..o..", "....oo...", ".||....||", "|..|..|..", "....||...", ".##....##", "#..##.#.."],
  orbit: ["......o..", "..||||||.", ".|.....||", "|..###..|", "|.#####.|", "|..###..|", "||.....|.", ".||||||..", "..o......"],
};
export function drawSign(canvas, name) {
  const context = canvas.getContext("2d");
  const style = getComputedStyle(document.documentElement);
  const step = Math.floor(canvas.width / 9);
  const edge = Math.floor((canvas.width - step * 9) / 2);
  SIGNS[name].forEach((line, y) => [...line].forEach((sign, x) => {
    if (sign === ".") return;
    context.fillStyle = style.getPropertyValue({ "#": "--ink", o: "--blue", "|": "--soft" }[sign]);
    context.fillRect(x * step + edge, y * step + edge, step - 1, step - 1);
  }));
}

/**
 * Letters over the whole canvas, over what is there. cell: the size of a letter; colours: [most of them, the brightest];
 * strength(share of the width): how clear they are there, from 0 to 1.
 */
export function paintBackdrop(context, name, { cell, colours: [most, brightest], strength = () => 1 }) {
  const { width, height } = context.canvas;
  const [columns, rows] = [Math.ceil(width / cell[0]), Math.ceil(height / cell[1])];
  const lightAt = FIELDS[name](columns, rows, cell);
  context.save();
  context.font = `700 ${Math.round(cell[1] * 0.92)}px "JetBrains Mono Variable", Consolas, monospace`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const light = lightAt(x, y);
      if (light < 0.03) continue;
      const letter = LETTERS[Math.min(Math.round(light * 1.15 * (LETTERS.length - 1)), LETTERS.length - 1)];
      context.globalAlpha = Math.min(0.25 + light, 1) * strength(x / columns);
      context.fillStyle = light > 0.6 ? brightest : most;
      context.fillText(letter, (x + 0.5) * cell[0], (y + 0.54) * cell[1]);
    }
  }
  context.restore();
}
