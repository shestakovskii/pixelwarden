// Now and then a transfer flies by, or a sign comes up on the Earth. Whoever stops it gets a thing for the warden.
// This is a drawing, the page says so too: nothing here is a payment.
import { element } from "./dom.js";
import { burst } from "./fx/fx.js";
import { createPace, still } from "./motion.js";

const FRAME = 28; // ms, as the Earth under it
const FIRST = 2500; // ms after the page has come
const STAY = 13; // seconds a sign is there
const SIGNS = 0.3; // how many of all are signs
const HOLD = 0.2; // under the pointer it nearly waits
const DOTS = 72;
const TRAIL = 0.3; // of the way
const BOX = 30; // px along a side of the box that flies
const SHADE = 5; // px around a grain that are darkened, so it is seen over the white land too
const BOX_DOTS = 6; // grains along that side

const between = ([low, high]) => low + Math.random() * (high - low);

/** The edges of a box as grains, each a point between -0.5 and 0.5. */
const EDGES = Array.from({ length: BOX_DOTS + 1 }, (_, i) => i / BOX_DOTS - 0.5).flatMap((along) =>
  [[-0.5, -0.5], [-0.5, 0.5], [0.5, -0.5], [0.5, 0.5]].flatMap(([a, b]) => [[along, a, b], [a, along, b], [a, b, along]]),
);

/**
 * fields: name -> function that gives the field to fly in, see flights.js. keys: name -> the element on which Enter
 * stops what is flying there.
 * onStop(kind): it was stopped, "transfer" or "sign"; gives back [slot, value], what was inside.
 * drawIcon(canvas, slot, value): draws that thing.
 */
export function createTransfers({ fields, keys, onStop, drawIcon }) {
  const canvas = element("canvas", "", { class: "flights", "aria-hidden": "true" });
  const context = canvas.getContext("2d");
  // Only for the pointer: from the keyboard it is Enter on the map, or the focus would vanish together with it.
  const button = element("span", "", { class: "flyer", "aria-hidden": "true" });
  let active = null; // the name of the field that is on the page now
  const due = {}; // name of a field -> when the next one may come there
  let timer = 0;
  const pace = createPace();
  let before = 0;
  let now = null; // { place, kind, field, way, share, age, x, y, seen }
  let over = false; // the pointer is on it

  function wait(least = 0) {
    clearTimeout(timer);
    if (active && !still.matches && !document.hidden) timer = setTimeout(begin, Math.max((due[active] ?? 0) - performance.now(), least));
  }

  function begin() {
    const field = fields[active]();
    const { top, bottom } = field.host.getBoundingClientRect();
    const way = field.choose();
    if (!way || bottom < 80 || top > innerHeight - 80) {
      wait(3000);
      return;
    }
    now = { place: active, kind: Math.random() < SIGNS ? "sign" : "transfer", field, way, share: 0, age: 0, x: 0, y: 0, seen: false };
    over = false;
    button.dataset.kind = now.kind;
    button.replaceChildren(now.kind === "sign" ? "!" : "");
    field.host.append(canvas, button);
    before = performance.now();
    step(before); // at once, or it would stand where the last one was
  }

  /** It is gone, stopped or not. */
  function end() {
    const { place, field } = now;
    pace.stop();
    canvas.remove();
    button.remove();
    now = null;
    due[place] = performance.now() + between(field.pause);
    wait();
  }

  function step(time) {
    const seconds = Math.min(Math.max(time - before, 0) / 1000, 0.05) * (over ? HOLD : 1);
    before = time;
    now.age += seconds;
    const flies = now.kind === "transfer";
    now.share = flies ? now.age / now.field.seconds : 0.5;
    if (now.field.host !== fields[active]().host || (flies ? now.share >= 1 : now.age > STAY)) {
      end();
      return;
    }
    draw(time, flies ? now.field.seconds : STAY);
    pace.next(step, FRAME, time);
  }

  function clear(host) {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const [width, height] = [Math.round(host.clientWidth * ratio), Math.round(host.clientHeight * ratio)];
    context.setTransform(1, 0, 0, 1, 0, 0);
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    else context.clearRect(0, 0, width, height);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
  }
  let colours = {};
  /** A grain like those of the land under it. */
  function square({ x, y, front }, size, colour, alpha) {
    if (!front) return;
    context.globalAlpha = alpha;
    context.fillStyle = colour;
    context.fillRect(x - size / 2, y - size / 2, size, size);
  }

  /** What flies is a box of grains that turns, the same as around the things on the other pages. */
  function drawBox({ x, y, front }, time) {
    const angle = time / 1500;
    const [cs, sn, ct, st] = [Math.cos(angle), Math.sin(angle), Math.cos(0.5), Math.sin(0.5)];
    const side = BOX * (over ? 1.25 : 1);
    const spots = EDGES.map(([a, b, c]) => {
      const near = c * cs - a * sn;
      const corner = Math.abs(a) + Math.abs(b) + Math.abs(c) > 1.45;
      return { x: x + (a * cs + c * sn) * side, y: y - (b * ct - near * st) * side, front, corner, depth: b * st + near * ct + 0.5 };
    });
    for (const spot of spots) square(spot, 3 + 2 * SHADE, colours.page, 0.3);
    for (const spot of spots) square(spot, spot.corner ? 4 : 3, spot.corner || over ? colours.ink : colours.blue, 0.6 + 0.4 * spot.depth);
  }

  /** The place on the ground sends out squares, the sign stands above it. */
  function drawSign({ field, way }, time) {
    const { x, y, front } = field.at(way, 0);
    const wave = (time / 1400) % 1;
    square({ x, y, front }, 26, colours.page, 0.6);
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      square({ x: x + dx * (4 + wave * 14), y: y + dy * (4 + wave * 7), front }, 4, colours.blue, 1 - wave * 0.8);
    }
    return { x, y: y - 30 + Math.sin(time / 320) * 3, front };
  }

  /** The whole way in faint dots, a bright tail behind the cube. */
  function drawWay({ field, way, share }) {
    const at = (part) => field.at(way, part);
    for (let i = 0; i <= DOTS; i++) {
      const behind = (share - i / DOTS) / TRAIL;
      if ((behind < 0 || behind >= 1) && i % 3 === 0) square(at(i / DOTS), 2, colours.blue, 0.4);
    }
    for (let i = 0; i <= DOTS; i++) {
      const behind = (share - i / DOTS) / TRAIL;
      if (behind < 0 || behind >= 1) continue;
      square(at(i / DOTS), 3 + SHADE, colours.page, 0.6 - behind * 0.4);
      square(at(i / DOTS), behind < 0.4 ? 4 : 3, colours.blue, 1 - behind * 0.5);
    }
    square(at(0), 4, colours.ink, 0.7);
    square(at(1), 4, colours.ink, 0.7);
    return at(share);
  }

  function draw(time, life) {
    clear(now.field.host);
    const style = getComputedStyle(canvas);
    colours = { blue: style.getPropertyValue("--blue"), ink: style.getPropertyValue("--ink"), page: style.getPropertyValue("--bg") };
    const { x, y, front } = now.kind === "sign" ? drawSign(now, time) : drawWay(now);
    if (now.kind === "transfer") drawBox({ x, y, front }, time);
    Object.assign(now, { x, y, seen: front });
    button.style.translate = `${x}px ${y}px`;
    button.style.visibility = front ? "" : "hidden";

    // It comes and goes softly.
    const strength = Math.min(now.age * 3, (life - now.age) * 3, 1);
    canvas.style.opacity = strength;
    button.style.opacity = strength;
  }

  /** The box opens, what was inside turns out of it, shows itself from both sides and is gone. */
  function show([slot, value], { x, y, field }) {
    const icon = element("canvas", "", { class: "flyer-gift", "aria-hidden": "true", width: 128, height: 128 });
    drawIcon(icon, slot, value);
    const box = element("span", "", { class: "flyer-box", "aria-hidden": "true" });
    field.host.append(box, icon);
    const at = `translate(${x}px, ${y}px) perspective(260px)`;
    const pose = (up, turn, size) => `${at} translateY(${-up}px) rotateY(${turn}deg) scale(${size})`;
    box.animate(
      [{ transform: `${at} rotateY(0) scale(1)`, opacity: 1 }, { transform: `${at} rotateY(70deg) scale(1.9)`, opacity: 0 }],
      { duration: 420, easing: "ease-out", fill: "both" },
    ).onfinish = () => box.remove();
    icon.animate(
      [
        { transform: pose(0, -220, 0.15), opacity: 0, easing: "cubic-bezier(0.18, 0.9, 0.3, 1)" },
        { transform: pose(30, 14, 1.3), opacity: 1, offset: 0.26, easing: "ease-in-out" },
        { transform: pose(38, -24, 1.2), opacity: 1, offset: 0.52, easing: "ease-in-out" },
        { transform: pose(40, 10, 1.2), opacity: 1, offset: 0.78, easing: "ease-in" },
        { transform: pose(74, 60, 0.7), opacity: 0 },
      ],
      { duration: 2300, delay: 90, fill: "both" },
    ).onfinish = () => icon.remove();
  }

  function stop() {
    if (!now?.seen) return;
    const caught = now;
    const box = caught.field.host.getBoundingClientRect();
    end();
    burst(box.x + caught.x, box.y + caught.y);
    show(onStop(caught.kind), caught);
  }

  // The stage under it would take the pointer for turning the Earth, and the click with it.
  button.addEventListener("pointerdown", (event) => event.stopPropagation());
  button.addEventListener("click", stop);
  button.addEventListener("pointerenter", () => (over = true));
  button.addEventListener("pointerleave", () => (over = false));
  for (const [name, node] of Object.entries(keys)) {
    node.addEventListener("keydown", (event) => {
      if (!now || active !== name || event.repeat || !["Enter", " "].includes(event.key)) return;
      event.preventDefault();
      stop();
    });
  }

  // Nothing sets out while nobody looks. What is on its way waits by itself.
  document.addEventListener("visibilitychange", () => !now && wait(FIRST));
  // Without movement nothing flies.
  still.addEventListener("change", () => {
    if (now) end();
    wait(FIRST);
  });

  return {
    /** The field that is on the page now, with nothing over it, or null. */
    setActive(name) {
      if (name === active) return;
      active = name;
      if (now) end();
      wait(FIRST);
    },
  };
}
