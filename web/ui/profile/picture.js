// The card of a warden as a picture: who he is, what he has done, he himself and what stands behind him.
import { getLocale, t } from "../i18n/i18n.js";
import { daysOnDuty } from "./card.js";
import { nameOfCountry } from "./countries.js";
import { loadScenery, paintBackdrop } from "./scenery.js";
import { COLOURS, SLOTS, keyOfLook, lookNamed } from "./things.js";

const [WIDTH, HEIGHT] = [1200, 630]; // what sites show of a link, too
const FIGURE = { x: 676, y: 40, width: 500, height: 584 };
const LEFT = 60;
const ROOM = 610; // px for the words
const EDGE = 6; // px of the frame
const PIXELS = '"Pixelify Sans", system-ui, sans-serif';
const MONO = '"JetBrains Mono Variable", Consolas, monospace';
const ALL = Object.values(SLOTS).flat().length;

export const nameOnCard = (card) => card.plate || "PixelWarden";


/** What the card says: [number, words] of each fact that there is. */
function factsOf({ since, checks, watches, found }) {
  const number = (value) => new Intl.NumberFormat(getLocale()).format(value);
  const days = daysOnDuty(since);
  return [
    [days && number(days), "picture.days"],
    [checks && number(checks), "picture.checks"],
    [watches && number(watches), "picture.watches"],
    [found && `${found}/${ALL}`, "picture.found"],
  ].filter(([value]) => value).map(([value, key]) => [value, t(key)]);
}
const linesOf = (card) => {
  const look = lookNamed(card.outfit);
  return { look: look ? t("wardrobe.complete", { look: t(keyOfLook(look)) }) : "", from: [card.company, nameOfCountry(card.country, getLocale())].filter(Boolean).join(", ") };
};

/** The same for those who cannot see it. */
export function wordsOf(card) {
  const { look, from } = linesOf(card);
  return [nameOnCard(card), look, from, ...factsOf(card).map((fact) => fact.join(" "))].filter(Boolean).join(", ");
}

/**
 * A canvas that shows a card. paintFigure(canvas, outfit, colour): paints him, or gives back false while he is not there.
 * whole: the picture is going to carry the whole profile, and says so.
 */
export function createPicture(paintFigure, { whole = false } = {}) {
  const canvas = document.createElement("canvas");
  Object.assign(canvas, { width: WIDTH, height: HEIGHT, className: "card-picture" });
  canvas.setAttribute("role", "img");
  const context = canvas.getContext("2d");
  const figure = new OffscreenCanvas(FIGURE.width, FIGURE.height);
  let painted = ""; // the look that is on `figure`
  let wanted = null;

  /** As large as it fits, never larger than `size`. */
  function write(text, y, { size, font, weight = 700, color, x = LEFT, room = ROOM }) {
    const use = (px) => (context.font = `${weight} ${px}px ${font}`);
    use(size);
    const wide = context.measureText(text).width;
    if (wide > room) use(Math.floor((size * room) / wide));
    context.fillStyle = color;
    context.fillText(text, x, y);
  }

  function paint(card) {
    const style = getComputedStyle(document.documentElement);
    const [bg, ink, soft] = ["--bg", "--ink", "--soft"].map((name) => style.getPropertyValue(name).trim());
    const light = document.documentElement.dataset.theme === "light";
    const lamp = COLOURS[card.colour][light ? 1 : 0];

    context.fillStyle = bg;
    context.fillRect(0, 0, WIDTH, HEIGHT);
    // Quiet under the words, clear around him.
    const strength = (at) => (light ? 0.8 : 0.7) * Math.min(Math.max((at - 0.45) / 0.25, 0.12), 1);
    paintBackdrop(context, card.backdrop, { cell: [10, 16], colours: [lamp, ink], strength });

    const look = JSON.stringify([card.outfit, card.colour, light]);
    if (painted !== look) {
      figure.getContext("2d").clearRect(0, 0, FIGURE.width, FIGURE.height);
      painted = paintFigure(figure, card.outfit, card.colour) === false ? "" : look;
    }
    context.drawImage(figure, FIGURE.x, FIGURE.y);

    context.save();
    context.translate(LEFT, 52);
    context.scale(1.25, 1.25);
    // The mark of the header, in the colours it has there.
    for (const part of document.querySelectorAll(".logo path")) {
      context.fillStyle = getComputedStyle(part).fill;
      context.fill(new Path2D(part.getAttribute("d")));
    }
    context.restore();
    context.textBaseline = "alphabetic";
    write("PixelWarden", 80, { size: 32, font: PIXELS, color: ink, x: LEFT + 52 });

    const { look: complete, from } = linesOf(card);
    write(nameOnCard(card), 218, { size: 92, font: PIXELS, color: ink });
    let y = 268;
    for (const [text, color] of [[from, ink], [complete, lamp]]) {
      if (!text) continue;
      write(text, y, { size: 25, font: MONO, weight: 500, color });
      y += 40;
    }
    factsOf(card).forEach(([value, words], i) => {
      const [x, top] = [LEFT + (i % 2) * 310, 400 + Math.floor(i / 2) * 104];
      write(value, top, { size: 48, font: MONO, color: lamp, x, room: 280 }); // the pixel letters make 2 look like 8
      write(words, top + 32, { size: 21, font: MONO, weight: 500, color: soft, x, room: 290 });
    });
    write(t(whole ? "picture.whole" : "picture.card"), 588, { size: 17, font: MONO, weight: 500, color: whole ? ink : soft });

    context.strokeStyle = lamp;
    context.lineWidth = EDGE;
    context.strokeRect(EDGE / 2, EDGE / 2, WIDTH - EDGE, HEIGHT - EDGE);
    // Corners with a step, like every frame of the page.
    for (const [x, y0] of [[0, 0], [WIDTH - 12, 0], [0, HEIGHT - 12], [WIDTH - 12, HEIGHT - 12]]) context.clearRect(x, y0, 12, 12);
    context.fillStyle = lamp;
    for (const [x, y0] of [[6, 6], [WIDTH - 12, 6], [6, HEIGHT - 12], [WIDTH - 12, HEIGHT - 12]]) context.fillRect(x, y0, 6, 6);
  }

  /** Paints the card once the letters are there. Of several calls in a row only the last one counts. */
  async function show(card) {
    wanted = card;
    const words = wordsOf(card);
    canvas.setAttribute("aria-label", words);
    await Promise.all([loadScenery(), document.fonts.load(`700 92px ${PIXELS}`, words), document.fonts.load(`500 25px ${MONO}`, words)]);
    if (wanted === card) paint(card);
  }
  return { canvas, show };
}
