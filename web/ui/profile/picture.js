// The card of a warden as a picture: who he is, what he has done, the code that leads to him, he himself and what stands behind him.
import { drawing } from "../dom.js";
import { getLocale, t } from "../i18n/i18n.js";
import { daysOnDuty, packCard } from "./card.js";
import { loadCode, modulesOf, paintCode, paintLogo } from "./code.js";
import { nameOfCountry } from "./countries.js";
import { loadScenery, paintBackdrop } from "./scenery.js";
import { COLOURS, SLOTS, keyOfLook, lookNamed } from "./things.js";

const [WIDTH, HEIGHT] = [1200, 630]; // what sites show of a link, too
const FIGURE = { x: 676, y: 40, width: 500, height: 584 };
const LEFT = 60;
const ROOM = 610; // px for the words
const EDGE = 6; // px of the frame
const CODE = { x: LEFT, y: 264, width: 318 }; // the QR code: 6 px for a module of most cards, or a messenger smears it
const PIXELS = '"Pixelify Sans", system-ui, sans-serif';
const MONO = '"JetBrains Mono Variable", Consolas, monospace';
const ALL = Object.values(SLOTS).flat().length;

export const nameOnCard = (card) => card.plate || "PixelWarden";

/** What the card says: [number, words] of each fact that there is. */
function factsOf({ since, checks, watches, sent, found }) {
  const number = (value) => new Intl.NumberFormat(getLocale()).format(value);
  const days = daysOnDuty(since);
  return [
    [days && number(days), "picture.days"],
    [checks && number(checks), "picture.checks"],
    [watches && number(watches), "picture.watches"],
    [sent && number(sent), "picture.sent"],
    [found && `${found}/${ALL}`, "picture.found"],
  ].filter(([value]) => value).map(([value, key]) => [value, t(key)]);
}
const linesOf = (card) => {
  const look = lookNamed(card.outfit);
  return { look: look ? t("wardrobe.complete", { look: t(keyOfLook(look)) }) : "", from: [card.company, nameOfCountry(card.country, getLocale())].filter(Boolean).join(", ") };
};

/** Words in two lines, broken where the longer one is shortest. One word stays as it is. */
function inTwo(words) {
  const breaks = [...words.matchAll(/[ -]/g)].map(({ index }) => [words.slice(0, index + 1).trim(), words.slice(index + 1)]);
  const longer = (pair) => Math.max(...pair.map((line) => line.length));
  return breaks.length ? breaks.reduce((best, pair) => (longer(pair) < longer(best) ? pair : best)) : [words];
}

/** The same for those who cannot see it. */
function wordsOf(card) {
  const { look, from } = linesOf(card);
  return [nameOnCard(card), look, from, ...factsOf(card).map((fact) => fact.join(" "))].filter(Boolean).join(", ");
}

const styleOf = (names) => {
  const style = getComputedStyle(document.documentElement);
  return names.map((name) => style.getPropertyValue(name).trim());
};
const isLight = () => document.documentElement.dataset.theme === "light";
const lampOf = (card) => COLOURS[card.colour][isLight() ? 1 : 0];

/** Where the QR code of a card leads. A page on this computer is no place for a phone, so there it is the public one. */
function addressOf(card) {
  const main = new URL("./", location.href).href; // a card opens on the main page, also when it was made on the page Wallet
  const isLocal = ["localhost", "127.0.0.1"].includes(location.hostname);
  return ((isLocal && document.querySelector('meta[property="og:url"]')?.content) || main) + packCard(card);
}

/** The QR code alone, as large as its canvas. */
export function createCode() {
  const canvas = document.createElement("canvas");
  Object.assign(canvas, { width: 640, height: 640, className: "card-code" });
  canvas.setAttribute("role", "img");
  let wanted = null;
  /** False: there is no code to show. */
  async function show(card) {
    wanted = card;
    canvas.setAttribute("aria-label", t("share.codeWords"));
    const qrcode = await loadCode();
    if (!qrcode) return false;
    if (wanted !== card) return true;
    const rows = modulesOf(qrcode, addressOf(card));
    paintCode(canvas.getContext("2d"), rows, { x: 0, y: 0, width: canvas.width, colours: COLOURS[card.colour] });
    return true;
  }
  return { canvas, show };
}

/**
 * A canvas that shows a card. paintFigure(canvas, outfit, colour): paints him, or gives back false while he is not there.
 * whole: the picture is going to carry the whole profile, and says so. It is not for others, so it has no QR code.
 */
export function createPicture(paintFigure, { whole = false } = {}) {
  const canvas = document.createElement("canvas");
  Object.assign(canvas, { width: WIDTH, height: HEIGHT, className: "card-picture" });
  canvas.setAttribute("role", "img");
  const context = canvas.getContext("2d");
  const figure = drawing(FIGURE.width, FIGURE.height);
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

  function paint(card, rows) {
    const [bg, ink, soft] = styleOf(["--bg", "--ink", "--soft"]);
    const light = isLight();
    const lamp = lampOf(card);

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

    paintLogo(context, LEFT, 40, 40);
    context.textBaseline = "alphabetic";
    write("PixelWarden", 68, { size: 32, font: PIXELS, color: ink, x: LEFT + 52 });

    const { look: complete, from } = linesOf(card);
    write(nameOnCard(card), 168, { size: 84, font: PIXELS, color: ink });
    write(t("picture.hook"), 214, { size: 21, font: MONO, weight: 500, color: ink });
    write([from, complete].filter(Boolean).join(" · "), 252, { size: 21, font: MONO, weight: 500, color: lamp });

    // The numbers stand beside the code, or in its place.
    const facts = factsOf(card);
    const x = rows ? CODE.x + CODE.width + 20 : LEFT;
    const right = LEFT + ROOM;
    const wide = Math.max(...facts.map(([value]) => ((context.font = `700 34px ${MONO}`), context.measureText(value).width)), 0) + 14;
    const room = right - x - wide;
    context.font = `500 17px ${MONO}`;
    const lines = facts.map(([, words]) => (context.measureText(words).width > room ? inTwo(words) : [words]));
    // All words as large as the longest line of them can be.
    const small = Math.min(17, ...lines.flat().map((line) => Math.floor((17 * room) / context.measureText(line).width)));
    facts.forEach(([value], i) => {
      const top = CODE.y + 50 + i * 46;
      write(value, top, { size: 34, font: MONO, color: lamp, x }); // the pixel letters make 2 look like 8
      const first = top - (lines[i].length > 1 ? 14 : 2);
      lines[i].forEach((line, k) => write(line, first + k * (small + 2), { size: small, font: MONO, weight: 500, color: soft, x: x + wide, room }));
    });
    if (rows) {
      paintCode(context, rows, { ...CODE, colours: COLOURS[card.colour] });
      write(t("picture.scan"), CODE.y + CODE.width - 18, { size: 17, font: MONO, weight: 500, color: ink, x, room: right - x });
    }
    write(t(whole ? "picture.whole" : "picture.card"), 604, { size: 15, font: MONO, weight: 500, color: whole ? ink : soft });

    context.strokeStyle = lamp;
    context.lineWidth = EDGE;
    context.strokeRect(EDGE / 2, EDGE / 2, WIDTH - EDGE, HEIGHT - EDGE);
    // Corners with a step, like every frame of the page.
    for (const [x0, y0] of [[0, 0], [WIDTH - 12, 0], [0, HEIGHT - 12], [WIDTH - 12, HEIGHT - 12]]) context.clearRect(x0, y0, 12, 12);
    context.fillStyle = lamp;
    for (const [x0, y0] of [[6, 6], [WIDTH - 12, 6], [6, HEIGHT - 12], [WIDTH - 12, HEIGHT - 12]]) context.fillRect(x0, y0, 6, 6);
  }

  /** Paints the card once the letters are there. Of several calls in a row only the last one counts. */
  async function show(card) {
    wanted = card;
    const words = wordsOf(card);
    canvas.setAttribute("aria-label", words);
    const [qrcode] = await Promise.all([whole ? null : loadCode(), loadScenery(), document.fonts.load(`700 92px ${PIXELS}`, words), document.fonts.load(`500 25px ${MONO}`, words)]);
    if (wanted === card) paint(card, qrcode && modulesOf(qrcode, addressOf(card)));
  }
  return { canvas, show };
}
