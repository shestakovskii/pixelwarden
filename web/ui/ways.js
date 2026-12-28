// The ways from the visitor's region to the nearest nodes, drawn over the big Earth. The same ways are on the small map.
import { along, angleOf, onGlobe } from "./flights.js";
import { element } from "./dom.js";
import { createPace, still } from "./motion.js";

const STEP = 0.035; // radians from one dot to the next
const RISE = 0.3; // height of a bow for a way as long as the radius of the globe
const LOWEST = 0.012; // so that a short way does not lie in the ground
const REGION = 0.11; // radians: about 700 km, a time zone says no more than that
const REGION_DOTS = 26;
const RUN = 2.6; // seconds a light needs for a way
const TAIL = 0.16; // of the way
const FRAME = 28; // ms, as he does while nobody touches anything
const SHADE = 9; // px: a band in the colour of the page under each way, so it is seen over the white land and the nodes too

/** Points of the unit globe on a circle around one of them. */
export function around([x, y, z], radius, count) {
  // Two directions along the ground there.
  const flat = Math.hypot(x, z) || 1;
  const east = [z / flat, 0, -x / flat];
  const north = [-y * east[2], z * east[0] - x * east[2], y * east[0]].map((value, i) => (i === 1 ? value : -value));
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * 2 * Math.PI;
    const [a, b] = [Math.cos(angle) * Math.sin(radius), Math.sin(angle) * Math.sin(radius)];
    return [x, y, z].map((value, k) => value * Math.cos(radius) + east[k] * a + north[k] * b);
  });
}

/**
 * host: the layer over the page. area(): the part of it where the globe is, { left, top, width, height }.
 * spot(point, height): see flights.js. from: the region, to: the nodes, in degrees.
 */
export function createWays({ host, area, spot, from, to }) {
  const canvas = element("canvas", "", { class: "earth-ways", "aria-hidden": "true" });
  const context = canvas.getContext("2d");
  host.append(canvas);
  const you = onGlobe(from);
  const circle = around(you, REGION, REGION_DOTS);
  const ways = to.map((place, i) => {
    const b = onGlobe(place);
    const angle = angleOf(you, b);
    const count = Math.max(Math.round(angle / STEP), 4);
    const dots = Array.from({ length: count + 1 }, (_, k) => k / count)
      .filter((share) => share * angle > REGION)
      .map((share) => ({ share, point: along(you, b, share), height: LOWEST + Math.sin(Math.PI * share) * angle * RISE }));
    return { dots, phase: i / to.length };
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

  /** A line through these places; it is broken where the Earth hides it. */
  function trace(places) {
    context.beginPath();
    places.forEach(({ x, y, front }, i) => (i && front && places[i - 1].front ? context.lineTo(x, y) : context.moveTo(x, y)));
  }

  function draw(time) {
    context.clearRect(box.left, box.top, box.width, box.height);
    context.globalAlpha = 0.72;
    context.fillStyle = context.strokeStyle = colours.page;
    context.lineWidth = SHADE;
    const edge = circle.map((point) => spot(point, 0)).map((at) => ({ ...at, front: at.facing > 0 }));
    if (edge.every(({ front }) => front)) {
      trace(edge);
      context.fill();
    }
    const seen = edge.filter(({ front }) => front);
    for (const at of seen) square(at, 4, colours.ink, 1);
    for (const { dots, phase } of ways) {
      const head = still.matches ? 9 : ((time / 1000 / RUN + phase) % 1.6) - 0.1; // it rests a little before the next one
      const places = dots.map(({ share, point, height }) => ({ at: spot(point, height), behind: (head - share) / TAIL }));
      context.globalAlpha = 0.72;
      trace(places.map(({ at }) => at));
      context.stroke();
      for (const { at, behind } of places) {
        if (!at.front) continue;
        const lit = behind >= 0 && behind < 1;
        square(at, lit ? 6 - behind * 3 : 3, lit ? colours.ink : colours.blue, 1);
      }
    }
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
