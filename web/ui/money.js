// 5 XLM on their way from the payer to the shop, drawn in squares over the line between them.
import { $, element } from "./dom.js";
import { t } from "./i18n/i18n.js";
import { createPace, still } from "./motion.js";

const SQUARE = 3; // px
const WAY = 1500; // ms until it is known what becomes of the money
const AFTER = 700; // ms for what follows: the coins come back, the sparks go out
const WORD = 2600; // ms the word stays
const COUNT = 5; // one for each XLM
// 1 is the tone of the payment, 2 the light of the metal, 3 the colour of the page, 4 the edge of what turns.
// A coin with the two strokes of the Stellar network.
const COIN = [
  "0000111110000", "0011222221100", "0122222222210", "0122222223310", "1222222332221", "1222233222331", "1223322233221",
  "1332223322221", "1222332222221", "0133222222210", "0122222222210", "0011222221100", "0000111110000",
];

/** What becomes of a payment: the word, and whether the money passes. */
const ENDS = {
  paid: { word: "money.paid", passes: true, tone: "--blue" },
  refused: { word: "money.kept", passes: false, tone: "--blue" },
  gone: { word: "money.gone", passes: true, tone: "--danger" },
};

const THICK = 2; // squares, seen from the side
/** A flat picture turned about its middle by so many radians: narrower, and with an edge. 4 is the colour of the edge. */
function turned(rows, angle) {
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
const TURNS = 2; // of a coin on its way
const GAP = 0.12; // of the way between one coin and the next
const HIGH = [-10, 7, -7, 10, -4]; // squares: each coin flies a bow of its own
const HIT = 0.5; // of its way: a coin that is refused is at the shield by then
const TAIL = 5; // dots behind a coin that flies fast
const smooth = (share) => share * share * (3 - 2 * share);
/** Thrown: fast out of the mouth, slower in the middle, drawn in at the end. */
const thrown = (share) => share + Math.sin(share * 2 * Math.PI) * 0.09;

/** Sparks around a point, they fall a little; share: how far they are gone. */
function sparks({ dot }, x, y, share, tone, count = 14, wide = 1) {
  if (share <= 0 || share >= 1) return;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + (i % 3);
    const far = (4 + (i % 4) * 3) * Math.sqrt(share) * wide;
    const size = share < 0.35 && i % 3 === 0 ? 2 : 1;
    if (share < 0.6 || i % 2) dot(x + Math.cos(angle) * far, y + Math.sin(angle) * far * 0.8 + share * share * 7, i % 4 ? tone : "--rim", size);
  }
}

/** Where coin number i is after this share of its way: { x, y, angle, speed }. */
function flight(i, own, { wide, middle, wall, half }, passes) {
  // All of it is still behind the picture of the payer when it sets out.
  const along = (share, end) => share * (end + half) - half;
  if (passes) {
    const x = along(thrown(own), wide);
    return { x, y: middle + Math.sin(own * Math.PI) * HIGH[i], angle: own * TURNS * 2 * Math.PI, speed: Math.cos(own * 2 * Math.PI) };
  }
  if (own < HIT) {
    const share = own / HIT;
    return { x: along(share ** 1.4, wall), y: middle + Math.sin(share * Math.PI) * HIGH[i] * 0.6, angle: share * TURNS * 2 * Math.PI, speed: share };
  }
  // Off the shield and home in three hops, each lower than the one before.
  const share = (own - HIT) / (1 - HIT);
  const hop = Math.abs(Math.sin(share * Math.PI * 3)) * (1 - share) * (11 + (i % 3) * 2);
  return { x: along(1 - smooth(share), wall), y: middle + 5 * smooth(share) - hop, angle: -share * TURNS * 3 * Math.PI, speed: 0 };
}

/** One moment. way: 0 to 1 until the outcome is known; after: the same for what follows. Gives back how many coins have got there. */
function draw(board, rows, { way, after, passes }) {
  const { wide, middle, picture, dot, tone } = board;
  const gap = wide / 2 - 9; // where the line is broken
  const half = rows[0].length / 2;
  const place = { wide, middle, wall: gap - half, half };
  let there = 0;
  const total = way + (after * AFTER) / WAY;
  for (let i = 0; i < COUNT; i++) {
    const own = (total - i * GAP) / (1 - (COUNT - 1) * GAP * (passes ? 1 : 0.35));
    if (own <= 0) continue;
    const goal = passes ? 1 : HIT;
    if (own >= goal) there++;
    sparks(board, passes ? wide - 5 : gap, middle, (own - goal) / 0.42, tone, passes ? 12 : 16, passes ? 1 : 1.3);
    if (!passes && own > HIT && own < HIT + 0.3) {
      // The shield rings where it was hit.
      const share = (own - HIT) / 0.3;
      for (let y = -18; y <= 18; y++) {
        const far = Math.abs(y) / 18;
        if (Math.abs(far - share) < 0.16) dot(gap + 2 - far * far * 5, middle + y, "--rim");
      }
    }
    if (own >= 1) continue;
    const { x, y, angle, speed } = flight(i, own, place, passes);
    for (let k = 1; k <= TAIL; k++) {
      if (speed < 0.35 || (k + i + Math.round(x)) % 2) continue;
      const before = flight(i, Math.max(own - k * 0.022, 0), place, passes);
      dot(before.x - rows[0].length / 2, before.y + ((k * 7 + i * 3) % 7) - 3, tone, k < 3 ? 2 : 1);
    }
    picture(turned(rows, angle), x, y, own * 60 + i * 9);
  }
  return there;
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
  let now = null; // what is on the line: { end, place }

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
      dot: (x, y, colour, size = 1) => box(x, y, size, size, colour),
      /** glint: a light that runs over the face, from corner to corner. */
      picture(rows, x, y, glint) {
        const [left, top] = [Math.round(x - rows[0].length / 2), Math.round(y - rows.length / 2)];
        rows.forEach((row, down) => [...row].forEach((ink, along) => box(left + along, top + down, 1, 1, ink === "2" && Math.abs(((along + down - glint) % 26) + 13) < 1.5 ? "--ink" : inks[ink])));
      },
    };
  }

  function stop() {
    now = null;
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

  // In the middle of the way: other words, other colours, or no movement any more.
  window.addEventListener("pw:locale", () => {
    if (now && word.textContent) word.textContent = t(ENDS[now.end].word);
  });
  window.addEventListener("pw:theme", () => {
    if (now?.place) now.place = board(ENDS[now.end].tone);
  });
  still.addEventListener("change", () => {
    if (!now || !still.matches) return;
    pace.stop();
    context.clearRect(0, 0, canvas.width, canvas.height);
    say(ENDS[now.end]);
  });

  return {
    stop,
    play(end) {
      stop();
      const { passes, tone } = ENDS[end];
      now = { end, place: null };
      timer = setTimeout(stop, (still.matches ? 0 : WAY) + WORD);
      if (still.matches) return say(ENDS[end]);
      now.place = board(tone);
      const rows = COIN;
      const start = performance.now();
      const shop = $("figure-shop");
      let landed = 0;
      const step = (at) => {
        const time = Math.max(at - start, 0);
        context.clearRect(0, 0, canvas.width, canvas.height);
        const there = draw(now.place, rows, { way: clamp(time / WAY), after: clamp((time - WAY) / AFTER), passes });
        // Each coin that arrives gives the picture of the shop a small push, and the mouth at its edge goes with it.
        if (passes && there > landed) {
          const push = (node, high, more) => node.animate(["0", "5px", "0"].map((far) => ({ translate: `${far} ${high}` })), { duration: 170, easing: "steps(4)", ...more });
          push(shop, "0");
          push(beam, "-50%", { pseudoElement: "::after" });
        }
        landed = there;
        // A payment that is refused is over in the middle of the way.
        if (time > (passes ? WAY : WAY * 0.62)) say(ENDS[end]);
        if (time < WAY + AFTER) pace.next(step, 16, at);
      };
      pace.next(step);
    },
  };
}
