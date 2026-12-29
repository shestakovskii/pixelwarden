// 5 XLM on their way from the payer to the shop, drawn in squares over the line between them.
// How it looks is a choice, see choices.js: coins that fly one by one, a plug, or one coin that hops.
import { choices } from "./choices.js";
import { $, element } from "./dom.js";
import { t } from "./i18n/i18n.js";
import { createPace, still } from "./motion.js";

const SQUARE = 4; // px
const WAY = 1500; // ms until it is known what becomes of the money
const AFTER = 700; // ms for what follows: the coins come back, the sparks go out
const WORD = 2600; // ms the word stays
const COINS = 5;
const COIN = ["01110", "12221", "12321", "12221", "01110"];
const BIG = ["0011100", "0122210", "1223221", "1233321", "1223221", "0122210", "0011100"];

/** What becomes of a payment: the word, and whether the money passes. */
const ENDS = {
  paid: { word: "money.paid", passes: true, tone: "--blue" },
  refused: { word: "money.kept", passes: false, tone: "--danger" },
  gone: { word: "money.gone", passes: true, tone: "--danger" },
};

const clamp = (value) => Math.min(Math.max(value, 0), 1);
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

/** Each kind draws one moment. way: 0 to 1 until the outcome is known; after: the same for what follows. */
const KINDS = {
  coins(board, { way, after, passes }) {
    const { wide, middle, picture, tone } = board;
    const wall = wide / 2 - 9;
    for (let i = 0; i < COINS; i++) {
      const own = clamp((way * (1 + COINS * 0.13) - i * 0.13) / 1);
      if (own <= 0) continue;
      const hop = Math.sin(own * Math.PI * 3) * 1.6;
      if (passes) {
        if (own < 1) picture(COIN, own * wide, middle + hop);
        continue;
      }
      // The first ones wait for nobody: each bounces where the line is broken and goes home.
      const out = own / 0.62;
      const at = out < 1 ? wall * smooth(out) : wall * (1 - clamp((own - 0.62) / 0.38 + after));
      if (at > 1 || out < 1) picture(COIN, at, middle + (out < 1 ? hop : -Math.sin(clamp((own - 0.62) / 0.38) * Math.PI) * 9));
    }
    sparks({ ...board, tone }, passes ? wide - 4 : wall + 3, middle, passes ? after : clamp((way - 0.45) * 2.4), 18);
  },
  plug(board, { way, after, passes }) {
    const { wide, middle, box, tone } = board;
    const centre = wide / 2;
    const close = smooth(clamp(way / 0.6));
    const apart = passes ? 0 : smooth(clamp((way - 0.62) / 0.3));
    const gap = (1 - close) * wide * 0.2 + apart * wide * 0.16 - 2; // at the end the pins are inside
    const joined = passes && way > 0.6;
    const wire = joined || !passes ? tone : "--soft";
    const [left, right] = [centre - gap - 1, centre + gap + 1];
    box(0, middle - 1, left - 9, 2, wire);
    box(left - 9, middle - 4, 6, 8, joined ? tone : "--ink");
    box(left - 3, middle - 3, 4, 2, "--rim");
    box(left - 3, middle + 1, 4, 2, "--rim");
    box(right + 1, middle - 5, 7, 10, joined ? tone : "--ink");
    box(right + 8, middle - 1, wide - right - 8, 2, wire);
    if (joined) for (let i = 0; i < COINS; i++) {
      const at = ((way - 0.6) / 0.4 + after) * wide * 1.3 - i * 9;
      if (at > 0 && at < wide) box(at, middle - 1, 4, 2, "--rim");
    }
    sparks(board, centre, middle, clamp((way - 0.6) * 2.5), 20);
  },
  bounce(board, { way, after, passes }) {
    const { wide, middle, picture, box, tone } = board;
    const wall = wide / 2 - 6;
    const arc = (share, hops, high) => -Math.abs(Math.sin(share * Math.PI * hops)) * high;
    if (passes) {
      if (way < 1) picture(BIG, way * (wide - 4), middle + arc(way, 3, 14));
      sparks({ ...board, tone }, wide - 4, middle, after, 18);
      return;
    }
    const hit = way > 0.5;
    const back = clamp((way - 0.5) * 1.1 + after * 0.45);
    for (let y = -9; y < 10; y += 3) box(wide / 2 - 1 + (hit && way < 0.6 ? 1 : 0), middle + y, 2, 2, tone);
    picture(BIG, hit ? wall * (1 - back) : way * 2 * wall, middle + (hit ? arc(back, 2.5, 10 * (1 - back)) : arc(way * 2, 1.5, 14)));
    sparks({ ...board, tone }, wall + 4, middle, clamp((way - 0.5) * 3), 16);
  },
};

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
    const { clientWidth, clientHeight } = beam;
    canvas.width = Math.max(Math.round(clientWidth / SQUARE), 1);
    canvas.height = Math.max(Math.round(clientHeight / SQUARE), 1);
    const style = getComputedStyle(document.documentElement);
    const colours = Object.fromEntries(["--blue", "--danger", "--ink", "--soft", "--rim", "--bg"].map((name) => [name, style.getPropertyValue(name)]));
    const box = (x, y, width, height, colour) => {
      if (!colour || width <= 0) return;
      context.fillStyle = colours[colour];
      context.fillRect(Math.round(x), Math.round(y), Math.round(width), height);
    };
    const inks = [null, tone, "--rim", "--bg"];
    return {
      wide: canvas.width,
      middle: Math.round(canvas.height / 2),
      tone,
      box,
      dot: (x, y, colour) => box(x, y, 1, 1, colour),
      picture(rows, x, y) {
        const [left, top] = [Math.round(x - rows.length / 2), Math.round(y - rows.length / 2)];
        rows.forEach((row, down) => [...row].forEach((ink, along) => box(left + along, top + down, 1, 1, inks[ink])));
      },
    };
  }

  function stop() {
    pace.stop();
    clearTimeout(timer);
    context.clearRect(0, 0, canvas.width, canvas.height);
    delete beam.dataset.money;
    word.textContent = "";
  }

  function say({ word: key, tone }) {
    if (word.textContent) return;
    word.textContent = t(key === "money.paid" && choices.money === "plug" ? "money.linked" : key);
    word.style.color = `var(${tone})`;
  }

  return {
    stop,
    play(end) {
      stop();
      const { passes, tone, ...rest } = ENDS[end];
      timer = setTimeout(stop, (still.matches ? 0 : WAY) + WORD);
      if (still.matches) return say({ tone, ...rest });
      beam.dataset.money = choices.money;
      const place = board(tone);
      const draw = KINDS[choices.money];
      const start = performance.now();
      const step = (now) => {
        const time = Math.max(now - start, 0);
        context.clearRect(0, 0, canvas.width, canvas.height);
        draw(place, { way: clamp(time / WAY), after: clamp((time - WAY) / AFTER), passes });
        // A payment that is refused is over in the middle of the way.
        if (time > (passes ? WAY : WAY * 0.62)) say({ tone, ...rest });
        if (time < WAY + AFTER) pace.next(step, 33);
        else if (choices.money !== "plug") delete beam.dataset.money;
      };
      pace.next(step);
    },
  };
}
