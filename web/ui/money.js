// 5 XLM on their way from the payer to the shop, drawn in squares over the line between them.
// What flies is a choice, see choices.js: tokens of the network, notes, signs of a dollar or plain coins.
import { choices } from "./choices.js";
import { $, element } from "./dom.js";
import { t } from "./i18n/i18n.js";
import { createPace, still } from "./motion.js";

const SQUARE = 4; // px
const WAY = 1500; // ms until it is known what becomes of the money
const AFTER = 700; // ms for what follows: the coins come back, the sparks go out
const WORD = 2600; // ms the word stays
const COUNT = 5; // one for each XLM
// 1 is the tone of the payment, 2 the light of the metal, 3 the colour of the page, 4 the edge of what turns.
const PICTURES = {
  // A coin with the two strokes of the Stellar network.
  xlm: ["001111100", "012222210", "122222331", "122233221", "123322331", "132233221", "123322221", "012222210", "001111100"],
  notes: ["1111111111111", "1322223222231", "1222232322221", "1222322232221", "1222232322221", "1322223222231", "1111111111111"],
  dollar: ["003333300", "033323330", "332222233", "322323223", "322323333", "332222233", "333323223", "322323223", "332222233", "033323330", "003333300"],
  coins: ["01110", "12221", "12321", "12221", "01110"],
};

/** What becomes of a payment: the word, and whether the money passes. */
const ENDS = {
  paid: { word: "money.paid", passes: true, tone: "--blue" },
  refused: { word: "money.kept", passes: false, tone: "--danger" },
  gone: { word: "money.gone", passes: true, tone: "--danger" },
};

const THICK = 2; // squares, seen from the side
/** A flat picture turned about its middle by so many radians: narrower, and with an edge. 4 is the colour of the edge. */
export function turned(rows, angle) {
  const wide = rows[0].length;
  const face = Math.max(Math.round(wide * Math.abs(Math.cos(angle))), 1);
  const edge = Math.round(THICK * Math.abs(Math.sin(angle)));
  const isLeft = Math.sin(angle) * Math.cos(angle) < 0; // on which side the edge is seen
  return rows.map((row) => {
    const front = Array.from({ length: face }, (_, i) => row[Math.floor(((i + 0.5) / face) * wide)]).join("");
    // The edge follows the outline: it stands beside the last square of this row.
    const from = front.search(/[^0]/);
    if (from < 0) return "0".repeat(face + edge);
    const to = front.length - [...front].reverse().findIndex((ink) => ink !== "0");
    const body = front.slice(from, to);
    return isLeft
      ? "0".repeat(from) + "4".repeat(edge) + body + "0".repeat(face - to)
      : "0".repeat(from) + body + "4".repeat(edge) + "0".repeat(face - to);
  });
}

const clamp = (value) => Math.min(Math.max(value, 0), 1);
const TURNS = 2.5; // of a coin on its way
const smooth = (share) => share * share * (3 - 2 * share);

/** Sparks around a point; share: how far they are gone. */
function sparks({ dot, tone }, x, y, share, count = 14) {
  if (share <= 0 || share >= 1) return;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + (i % 3);
    const far = (4 + (i % 4) * 2.5) * Math.sqrt(share);
    dot(x + Math.cos(angle) * far, y + Math.sin(angle) * far, share > 0.6 && i % 2 ? null : tone);
  }
}

/** One moment. way: 0 to 1 until the outcome is known; after: the same for what follows. */
function draw(board, rows, { way, after, passes }) {
  const { wide, middle, picture, tone } = board;
  const gap = wide / 2 - 7; // where the line is broken
  const wall = gap - rows[0].length / 2;
  for (let i = 0; i < COUNT; i++) {
    const own = clamp(way * (1 + COUNT * 0.13) - i * 0.13);
    if (own <= 0) continue;
    const hop = Math.sin(own * Math.PI * 3) * 1.6;
    const coin = turned(rows, (own + after) * TURNS * 2 * Math.PI + i * 0.7);
    if (passes) {
      if (own < 1) picture(coin, own * wide, middle + hop);
      continue;
    }
    // The first ones wait for nobody: each bounces where the line is broken and goes home.
    const out = own / 0.62;
    const at = out < 1 ? wall * smooth(out) : wall * (1 - clamp((own - 0.62) / 0.38 + after));
    if (at > 1 || out < 1) picture(coin, at, middle + (out < 1 ? hop : -Math.sin(clamp((own - 0.62) / 0.38) * Math.PI) * 9));
  }
  sparks({ ...board, tone }, passes ? wide - 4 : gap, middle, passes ? after : clamp((way - 0.45) * 2.4), 18);
}

/** play(end): "paid", "refused" or "gone". */
export function createMoney() {
  const beam = $("beam");
  const canvas = element("canvas");
  const word = element("span", "", { class: "beam-word" });
  beam.append(canvas, word);
  const context = canvas.getContext("2d");
  const pace = createPace();
  let timer = 0;

  function board(tone) {
    const { clientWidth, clientHeight } = canvas;
    canvas.width = Math.max(Math.round(clientWidth / SQUARE), 1);
    canvas.height = Math.max(Math.round(clientHeight / SQUARE), 1);
    const style = getComputedStyle(document.documentElement);
    const colours = Object.fromEntries(["--blue", "--danger", "--ink", "--soft", "--rim", "--bg"].map((name) => [name, style.getPropertyValue(name)]));
    const box = (x, y, width, height, colour) => {
      if (!colour || width <= 0) return;
      context.fillStyle = colours[colour];
      context.fillRect(Math.round(x), Math.round(y), Math.round(width), height);
    };
    const inks = [null, tone, "--rim", "--bg", "--soft"];
    return {
      wide: canvas.width,
      middle: Math.round(canvas.height / 2),
      tone,
      box,
      dot: (x, y, colour) => box(x, y, 1, 1, colour),
      picture(rows, x, y) {
        const [left, top] = [Math.round(x - rows[0].length / 2), Math.round(y - rows.length / 2)];
        rows.forEach((row, down) => [...row].forEach((ink, along) => box(left + along, top + down, 1, 1, inks[ink])));
      },
    };
  }

  function stop() {
    pace.stop();
    clearTimeout(timer);
    context.clearRect(0, 0, canvas.width, canvas.height);
    word.textContent = "";
  }

  function say({ word: key, tone }) {
    if (word.textContent) return;
    word.textContent = t(key);
    word.style.color = `var(${tone})`;
  }

  return {
    stop,
    play(end) {
      stop();
      const { passes, tone, ...rest } = ENDS[end];
      timer = setTimeout(stop, (still.matches ? 0 : WAY) + WORD);
      if (still.matches) return say({ tone, ...rest });
      const place = board(tone);
      const rows = PICTURES[choices.money];
      const start = performance.now();
      const step = (now) => {
        const time = Math.max(now - start, 0);
        context.clearRect(0, 0, canvas.width, canvas.height);
        draw(place, rows, { way: clamp(time / WAY), after: clamp((time - WAY) / AFTER), passes });
        // A payment that is refused is over in the middle of the way.
        if (time > (passes ? WAY : WAY * 0.62)) say({ tone, ...rest });
        if (time < WAY + AFTER) pace.next(step, 33);
      };
      pace.next(step);
    },
  };
}
