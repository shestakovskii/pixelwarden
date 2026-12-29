// The QR code of a card: grains of his light, and the shield in a round hole in the middle.
// What phones need of it: the three eyes stay whole squares, no grain is thinner than MIN of its place, the empty rim
// around it is as wide as the standard asks, and what the hole takes away is far less than the code can repair.
export const RIM = 4; // modules of nothing around the code
export const HOLE = 4.6; // modules from the middle: nothing is painted nearer than that
const MIN = 0.86;
const PLAIN = 41; // modules along a side: up to here there is no small eye under the hole
const EYE = 7;

let making = null;
/** The generator is only fetched for a card that is looked at. null when that fails: a card without its code is still a card. */
export const loadCode = () =>
  (making ??= import("qrcode-generator").then((module) => module.default, (error) => {
    console.warn(`No QR code: ${error.message}`);
    making = null;
    return null;
  }));

/** Rows of true and false. The strongest repair as long as the code stays coarse, the next one for longer texts. */
export function modulesOf(qrcode, text) {
  const make = (repair) => {
    const code = qrcode(0, repair);
    code.addData(text, "Byte");
    code.make();
    return code;
  };
  const strong = make("Q");
  const code = strong.getModuleCount() <= PLAIN ? strong : make("M");
  const size = code.getModuleCount();
  return Array.from({ length: size }, (_, y) => Array.from({ length: size }, (_, x) => code.isDark(y, x)));
}

/** Is this module under the shield? */
export const inHole = (x, y, size) => Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) < HOLE;
const inEye = (x, y, size) => (x < EYE && y < EYE) || (x >= size - EYE && y < EYE) || (x < EYE && y >= size - EYE);
const chance = (x, y) => Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;

/** Paints the shield of the header, `width` wide, in the colours it has there. */
export function paintLogo(context, left, top, width) {
  const svg = document.querySelector(".logo svg");
  context.save();
  context.translate(left, top);
  context.scale(width / svg.viewBox.baseVal.width, width / svg.viewBox.baseVal.width);
  for (const part of svg.querySelectorAll("path")) {
    context.fillStyle = getComputedStyle(part).fill;
    context.fill(new Path2D(part.getAttribute("d")));
  }
  context.restore();
}

/**
 * Paints the code into a square of the canvas, its empty rim included. rows: see modulesOf().
 * page: the colour under it; from, to: the colours of the grains on the left and on the right.
 */
export function paintCode(context, rows, { x: left, y: top, width, page, from, to }) {
  const size = rows.length;
  const cell = Math.floor(width / (size + 2 * RIM)); // whole pixels, or the eyes would have soft edges
  const start = Math.round((width - size * cell) / 2);
  const middle = width / 2;
  context.save();
  context.translate(left, top);
  context.fillStyle = page;
  context.fillRect(0, 0, width, width);
  const light = context.createLinearGradient(start, 0, start + size * cell, 0);
  for (const [at, colour] of [[0, from], [0.35, from], [0.75, to], [1, to]]) light.addColorStop(at, colour);
  context.fillStyle = light;
  rows.forEach((row, y) => row.forEach((on, x) => {
    if (!on || inHole(x, y, size)) return;
    const [px, py] = [start + x * cell, start + y * cell];
    if (inEye(x, y, size)) return context.fillRect(px, py, cell, cell);
    context.beginPath();
    context.arc(px + cell / 2, py + cell / 2, ((MIN + (1 - MIN) * chance(x, y)) * cell) / 2, 0, 2 * Math.PI);
    context.fill();
    // Dust around the grain, still in its own place.
    context.globalAlpha = 0.6;
    const speck = Math.max(cell * 0.16, 1);
    for (let i = 1; i <= 3; i++) context.fillRect(px + chance(x, y + i * 7) * (cell - speck), py + chance(x + i * 5, y) * (cell - speck), speck, speck);
    context.globalAlpha = 1;
  }));
  context.strokeStyle = light;
  context.lineWidth = cell * 0.4;
  context.beginPath();
  context.arc(middle, middle, (HOLE - 0.75) * cell, 0, 2 * Math.PI);
  context.stroke();
  const shield = 6.4 * cell;
  paintLogo(context, middle - shield / 2, middle - shield / 2, shield);
  context.restore();
}
