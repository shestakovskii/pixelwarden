// The visitor's point and the ways from it to the nearest nodes, drawn over the big Earth. The same ways are on the small map.
import { along, angleOf, onGlobe } from "./flights.js";
import { element } from "./dom.js";
import { createPace, still } from "./motion.js";

const STEP = 0.02; // radians from one measured place of a way to the next
const RISE = 0.3; // height of a bow for a way as long as the radius of the globe
const LOWEST = 0.012; // so that a short way does not lie in the ground
const GAP = 8; // px from one square of a line to the next, however it is seen
const FREE = 10; // px at the end without a rim, or it would cut the node to pieces
const RUN = 2.6; // seconds a light needs for a way
const TAIL = 0.16; // of the way
const FRAME = 28; // ms, as he does while nobody touches anything
const RIM = 2; // px around each square in the colour of the page, so it is seen over the white land and the nodes too
const POINT = 9; // px: the visitor
const BEAT = 2400; // ms from one ring around that point to the next

/** Squares along these places of a line, evenly on the screen; where the Earth hides it there are none. */
export function spread(places, gap) {
  const dots = [];
  let run = 0; // how far it is on the screen
  let next = 0;
  for (let i = 1; i < places.length; i++) {
    const [a, b] = [places[i - 1], places[i]];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (!a.front || !b.front) {
      next = run; // it begins anew where it comes out again
      continue;
    }
    for (; length && next <= run + length; next += gap) {
      const part = (next - run) / length;
      dots.push({ x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part, share: a.share + (b.share - a.share) * part, far: next });
    }
    run += length;
  }
  return dots.map((dot) => ({ ...dot, left: run - dot.far }));
}

/**
 * host: the layer over the page. area(): the part of it where the globe is, { left, top, width, height }.
 * spot(point, height): see flights.js. from: the visitor, to: the nodes, in degrees.
 */
export function createWays({ host, area, spot, from, to }) {
  const canvas = element("canvas", "", { class: "earth-ways", "aria-hidden": "true" });
  const context = canvas.getContext("2d");
  host.append(canvas);
  const you = onGlobe(from);
  const ways = to.map((place, i) => {
    const b = onGlobe(place);
    const angle = angleOf(you, b);
    const count = Math.max(Math.round(angle / STEP), 8);
    const points = Array.from({ length: count + 1 }, (_, k) => k / count)
      .map((share) => ({ share, point: along(you, b, share), height: LOWEST + Math.sin(Math.PI * share) * angle * RISE }));
    return { points, phase: i / to.length };
  });
  let active = false;
  const pace = createPace();
  let box = { left: 0, top: 0, width: 0, height: 0 };
  let colours = {};

  function resize() {
    box = area();
    const ratio = Math.min(devicePixelRatio || 1, 2);
    Object.assign(canvas, { width: Math.round(box.width * ratio), height: Math.round(box.height * ratio) });
    Object.assign(canvas.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
    context.setTransform(ratio, 0, 0, ratio, -box.left * ratio, -box.top * ratio);
  }
  function paint() {
    const style = getComputedStyle(canvas);
    const read = (name) => style.getPropertyValue(name).trim();
    colours = { blue: read("--blue"), ink: read("--ink"), page: read("--bg") };
  }
  function square({ x, y }, size, colour, alpha) {
    context.globalAlpha = alpha;
    context.fillStyle = colour;
    context.fillRect(x - size / 2, y - size / 2, size, size);
  }

  function draw(time) {
    context.clearRect(box.left, box.top, box.width, box.height);
    const lines = ways.map(({ points, phase }) => ({
      dots: spread(points.map(({ share, point, height }) => ({ ...spot(point, height), share })), GAP),
      head: still.matches ? 9 : ((time / 1000 / RUN + phase) % 1.6) - 0.1, // it rests a little before the next one
    }));
    const sizeOf = (behind) => (behind >= 0 && behind < 1 ? 7 - behind * 3 : 4);
    // All rims first, so that no line covers another.
    for (const { dots, head } of lines) {
      for (const dot of dots) if (dot.left > FREE) square(dot, sizeOf((head - dot.share) / TAIL) + 2 * RIM, colours.page, 0.8);
    }
    for (const { dots, head } of lines) {
      for (const dot of dots) {
        const behind = (head - dot.share) / TAIL;
        square(dot, sizeOf(behind), behind >= 0 && behind < 1 ? colours.ink : colours.blue, 1);
      }
    }
    const here = spot(you, 0);
    if (here.facing <= 0) return;
    const beat = still.matches ? 0.4 : (time / BEAT) % 1;
    const wide = POINT + 4 + beat * 20;
    context.globalAlpha = 1 - beat;
    context.strokeStyle = colours.blue;
    context.lineWidth = 3;
    context.strokeRect(here.x - wide / 2, here.y - wide / 2, wide, wide);
    square(here, POINT + 6, colours.page, 1);
    square(here, POINT, colours.ink, 1);
  }
  function tick(time) {
    pace.next(tick, FRAME, time);
    draw(time);
  }
  function update() {
    pace.stop();
    if (!active || !canvas.getClientRects().length) return; // on a narrow page it is not shown
    draw(performance.now());
    if (!document.hidden && !still.matches) pace.next(tick);
  }

  addEventListener("resize", () => {
    resize();
    update();
  });
  addEventListener("pw:theme", () => {
    paint();
    update();
  });
  document.addEventListener("visibilitychange", update);
  still.addEventListener("change", update);

  return {
    /** Is the Earth there now, with nothing over it? */
    setActive(next) {
      if (next === active) return;
      active = next;
      canvas.classList.toggle("is-on", active);
      if (active) {
        resize();
        paint();
      }
      update();
    },
    /** It was turned while nothing else moves. */
    turned() {
      if (active && !pace.waiting) draw(performance.now());
    },
  };
}
