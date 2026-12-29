// The QR code of a card: light grains on a dark plate, and the shield in a round hole in the middle.
// Light on dark is how it was wanted. Not every program looks for that: the link beside it says the same.
// What phones need of it: a great contrast; everything they find their way by stays whole squares; no grain is thinner than MIN of its place; the empty rim is as wide as the standard asks;
// and what the hole takes away is far less than the code can repair.
export const RIM = 4; // modules of nothing around the code
export const HOLE = 4.6; // modules from the middle: nothing is painted nearer than that
const MIN = 0.86;
const PLAIN = 41; // modules along a side: up to here there is no small eye under the hole
const EYE = 7;
const LINE = 6; // the row and the column that count the modules
const SMALL = 2; // modules from the middle of a small eye to its edge
const PLATE = "#0b0e1a";
const LIGHT = "#f5f7ff";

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
/** Is this module one of those that carry no text, but tell where the others are and how to read them? */
export function isGuide(x, y, size) {
  const [far, middle] = [size - EYE, (size - 1) / 2];
  if (x === LINE || y === LINE) return true;
  // The eyes, and the marks along them.
  if ((x <= EYE + 1 && y <= EYE + 1) || (x >= far - 1 && y <= EYE + 1) || (x <= EYE + 1 && y >= far - 1)) return true;
  if (size > PLAIN && ((x >= far - 4 && y < LINE) || (y >= far - 4 && x < LINE))) return true;
  const eyes = size > PLAIN ? [LINE, middle, far] : [far];
  const near = (at) => eyes.some((eye) => Math.abs(at - eye) <= SMALL);
  return near(x) && near(y);
}
const chance = (x, y) => Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;

/** Paints the shield of the header, `width` wide, in the colours it has there, or in these two. */
export function paintLogo(context, left, top, width, [bright, deep] = []) {
  const svg = document.querySelector(".logo svg");
  context.save();
  context.translate(left, top);
  context.scale(width / svg.viewBox.baseVal.width, width / svg.viewBox.baseVal.width);
  const own = bright && [bright, bright, bright, `color-mix(in srgb, ${bright} 38%, ${deep})`, deep];
  for (const [i, part] of svg.querySelectorAll("path").entries()) {
    context.fillStyle = own ? own[i] : getComputedStyle(part).fill;
    context.fill(new Path2D(part.getAttribute("d")));
  }
  context.restore();
}

/**
 * Paints the code into a square of the canvas, its empty rim included. rows: see modulesOf().
 * colours: his light, bright and deep; the grains on the right have the bright one.
 */
export function paintCode(context, rows, { x: left, y: top, width, colours }) {
  const size = rows.length;
  const to = colours[0];
  const cell = Math.floor(width / (size + 2 * RIM)); // whole pixels, or the eyes would have soft edges
  const start = Math.round((width - size * cell) / 2);
  const middle = width / 2;
  context.save();
  context.translate(left, top);
  context.fillStyle = PLATE;
  context.fillRect(0, 0, width, width);
  const ink = context.createLinearGradient(start, 0, start + size * cell, 0);
  for (const [at, colour] of [[0, LIGHT], [0.35, LIGHT], [0.75, to], [1, to]]) ink.addColorStop(at, colour);
  context.fillStyle = ink;
  rows.forEach((row, y) => row.forEach((on, x) => {
    if (!on || inHole(x, y, size)) return;
    const [px, py] = [start + x * cell, start + y * cell];
    if (isGuide(x, y, size)) return context.fillRect(px, py, cell, cell);
    context.beginPath();
    context.arc(px + cell / 2, py + cell / 2, ((MIN + (1 - MIN) * chance(x, y)) * cell) / 2, 0, 2 * Math.PI);
    context.fill();
    // Dust around the grain, still in its own place.
    context.globalAlpha = 0.6;
    const speck = Math.max(cell * 0.16, 1);
    for (let i = 1; i <= 3; i++) context.fillRect(px + chance(x, y + i * 7) * (cell - speck), py + chance(x + i * 5, y) * (cell - speck), speck, speck);
    context.globalAlpha = 1;
  }));
  context.strokeStyle = ink;
  context.lineWidth = cell * 0.4;
  context.beginPath();
  context.arc(middle, middle, (HOLE - 0.75) * cell, 0, 2 * Math.PI);
  context.stroke();
  const shield = 6.4 * cell;
  paintLogo(context, middle - shield / 2, middle - shield / 2, shield, [to, PLATE]);
  context.restore();
}
