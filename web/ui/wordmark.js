// The name behind him on the first page, as wide as the page. Its letters are made of the background he stands before, so each
// background has an ending of its own.
import { LETTERS } from "./backdrop/glyphs.js";
import { choices } from "./choices.js";
import { inWindow } from "./dom.js";
import { createPace, still } from "./motion.js";
import { fieldOf, loadScenery } from "./profile/scenery.js";

const WORD = "PixelWarden";
const COLUMNS = 190; // squares along the name on a wide page...
const LARGE = 130; // ...and when it is stretched over all of it
const LEAST = 5; // px: a square on a narrow one
const EDGE = 22; // px above and below the stretched name
const FRAME = 70; // ms
/** Squares a second in which each background moves through the name. */
const WAYS = { rain: [0, 9], ledger: [0, 0.6], waves: [2.4, 0], flowers: [1.2, 0], stars: [0, 0], grid: [1.5, 0], orbit: [0, 0], plain: [0, 0] };

export async function createWordmark(canvas, store) {
  await Promise.all([document.fonts.load('700 100px "Pixelify Sans"', WORD), document.fonts.load('700 12px "JetBrains Mono Variable"'), loadScenery()]);
  const context = canvas.getContext("2d");
  const pace = createPace();
  let mask = [];
  let size = 8;
  let columns = 0;
  let rows = 0;
  let light = () => 0;
  let colours = ["#fff", "#fff"];

  function measure() {
    const width = canvas.clientWidth;
    if (!width) return;
    // As lines from edge to edge; stretched, they fill the height of the page as well.
    const words = choices.name === "two" ? ["Pixel", "Warden"] : [WORD];
    const isLarge = ["tall", "two"].includes(choices.name);
    size = Math.max(width / (isLarge ? LARGE : COLUMNS), LEAST);
    columns = Math.floor(width / size);
    const most = Math.floor((canvas.parentElement.clientHeight - 2 * EDGE) / size);
    const pen = new OffscreenCanvas(columns, Math.max(columns, most)).getContext("2d", { willReadFrequently: true });
    pen.font = '700 100px "Pixelify Sans"';
    rows = 0;
    for (const word of words) {
      const whole = pen.measureText(word);
      const scale = columns / (whole.actualBoundingBoxLeft + whole.actualBoundingBoxRight);
      const high = whole.actualBoundingBoxAscent + whole.actualBoundingBoxDescent;
      const own = isLarge ? Math.floor(most / words.length) - (words.length - 1) * 2 : Math.ceil(high * scale);
      pen.setTransform(scale, 0, 0, own / high, 0, rows);
      pen.fillText(word, whole.actualBoundingBoxLeft, whole.actualBoundingBoxAscent);
      rows += own + (word === words.at(-1) ? 0 : 4);
    }
    const { data } = pen.getImageData(0, 0, columns, rows);
    mask = [];
    for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) if (data[(y * columns + x) * 4 + 3] > 110) mask.push([x, y]);
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(rows * size * ratio);
    canvas.style.aspectRatio = `${canvas.width} / ${canvas.height}`;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    choose();
  }
  function choose() {
    light = fieldOf(store.data.backdrop)(columns, rows, [size, size]);
    const style = getComputedStyle(document.documentElement);
    colours = ["--blue", "--ink"].map((name) => style.getPropertyValue(name).trim());
    draw();
  }
  function draw() {
    const time = still.matches ? 0 : performance.now() / 1000;
    const name = store.data.backdrop;
    const [right, down] = WAYS[name];
    const [dx, dy] = [Math.floor(time * right), Math.floor(time * down)];
    context.clearRect(0, 0, columns * size, rows * size);
    context.font = `700 ${size * 1.25}px "JetBrains Mono Variable", Consolas, monospace`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    for (const [x, y] of mask) {
      const inside = light((((x - dx) % columns) + columns) % columns, (((y - dy) % rows) + rows) % rows);
      const wave = 0.5 + 0.5 * Math.sin(x * 0.07 + y * 0.12 - time * 0.9);
      const bright = Math.min(0.2 + 0.18 * wave + inside * (0.5 + 0.4 * wave), 1);
      context.globalAlpha = 0.3 + bright * 0.7;
      context.fillStyle = colours[inside > 0.55 ? 1 : 0];
      if (name === "plain") context.fillRect((x + 0.2) * size, (y + 0.2) * size, size * 0.6, size * 0.6);
      else context.fillText(LETTERS[Math.min(Math.round((0.35 + bright * 0.65) * (LETTERS.length - 1)), LETTERS.length - 1)], (x + 0.5) * size, (y + 0.55) * size);
    }
  }
  function tick(time) {
    if (inWindow(canvas) && canvas.checkVisibility({ visibilityProperty: true })) draw();
    pace.next(tick, FRAME, time);
  }
  function update() {
    pace.stop();
    draw();
    if (!still.matches && !document.hidden) pace.next(tick);
  }
  new ResizeObserver(measure).observe(canvas.parentElement);
  measure();
  update();
  store.addEventListener("change", choose);
  choices.addEventListener("change", measure);
  addEventListener("pw:theme", choose);
  still.addEventListener("change", update);
  document.addEventListener("visibilitychange", update);
}
