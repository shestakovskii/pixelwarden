// Now and then a transfer flies by, or a sign comes up on the Earth. Whoever stops it gets a thing for the warden.
// This is a drawing, the page says so too: nothing here is a payment.
import { element } from "./dom.js";
import { burst } from "./fx/fx.js";
import { still } from "./motion.js";

const FIRST = 2500; // ms after the page has come
const STAY = 13; // seconds a sign is there, and a transfer when nothing may move
const SIGNS = 0.3; // how many of all are signs
const HOLD = 0.2; // under the pointer it nearly waits
const DOTS = 72;
const TRAIL = 0.3; // of the way
const BOX = 24; // px along a side of the box that flies
const BOX_DOTS = 5; // grains along that side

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
  let frame = 0;
  let before = 0;
  let now = null; // { place, kind, field, way, share, age, x, y, seen }
  let over = false; // the pointer is on it

  function wait(least = 0) {
    clearTimeout(timer);
    if (active) timer = setTimeout(begin, Math.max((due[active] ?? 0) - performance.now(), least));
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
    cancelAnimationFrame(frame);
    canvas.remove();
    button.remove();
    now = null;
    due[place] = performance.now() + between(field.pause);
    wait();
  }

  function step(time) {
    const seconds = Math.min(Math.max(time - before, 0) / 1000, still.matches ? 1 : 0.05) * (over ? HOLD : 1);
    before = time;
    now.age += seconds;
    const flies = now.kind === "transfer" && !still.matches;
    now.share = flies ? now.age / now.field.seconds : 0.5;
    if (now.field.host !== fields[active]().host || (flies ? now.share >= 1 : now.age > STAY)) {
      end();
      return;
    }
    draw(time, flies ? now.field.seconds : STAY);
    frame = requestAnimationFrame(step);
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
    const angle = still.matches ? 0.6 : time / 1500;
    const [cs, sn, ct, st] = [Math.cos(angle), Math.sin(angle), Math.cos(0.5), Math.sin(0.5)];
    const side = BOX * (over ? 1.25 : 1);
    for (const [a, b, c] of EDGES) {
      const near = c * cs - a * sn;
      const spot = { x: x + (a * cs + c * sn) * side, y: y - (b * ct - near * st) * side, front };
      const corner = Math.abs(a) + Math.abs(b) + Math.abs(c) > 1.45;
      square(spot, corner ? 3 : 2, corner || over ? colours.ink : colours.blue, 0.55 + 0.45 * (b * st + near * ct + 0.5));
    }
  }

  /** The place on the ground sends out squares, the sign stands above it. */
  function drawSign({ field, way }, time) {
    const { x, y, front } = field.at(way, 0);
    const wave = still.matches ? 0.5 : (time / 1400) % 1;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      square({ x: x + dx * (4 + wave * 14), y: y + dy * (4 + wave * 7), front }, 4, colours.blue, 1 - wave * 0.8);
    }
    return { x, y: y - 30 + (still.matches ? 0 : Math.sin(time / 320) * 3), front };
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
      if (behind >= 0 && behind < 1) square(at(i / DOTS), behind < 0.4 ? 3 : 2, colours.blue, 0.9 - behind * 0.5);
    }
    square(at(0), 4, colours.ink, 0.7);
    square(at(1), 4, colours.ink, 0.7);
    return at(share);
  }

  function draw(time, life) {
    clear(now.field.host);
    const style = getComputedStyle(canvas);
    colours = { blue: style.getPropertyValue("--blue"), ink: style.getPropertyValue("--ink") };
    const { x, y, front } = now.kind === "sign" ? drawSign(now, time) : drawWay(now);
    if (now.kind === "transfer") drawBox({ x, y, front }, time);
    Object.assign(now, { x, y, seen: front });
    button.style.translate = `${x}px ${y}px`;
    button.style.visibility = front ? "" : "hidden";

    // It comes and goes softly.
    const strength = still.matches ? 1 : Math.min(now.age * 3, (life - now.age) * 3, 1);
    canvas.style.opacity = strength;
    button.style.opacity = strength;
  }

  /** What was inside comes out and fades. */
  function show([slot, value], { x, y, field }) {
    if (still.matches) return;
    const icon = element("canvas", "", { class: "flyer-gift", "aria-hidden": "true", width: 128, height: 128 });
    drawIcon(icon, slot, value);
    field.host.append(icon);
    const at = `translate(${x}px, ${y}px)`;
    icon.animate(
      [
        { transform: `${at} scale(0.2)`, opacity: 0 },
        { transform: `${at} translateY(-18px) scale(1.15)`, opacity: 1, offset: 0.22 },
        { transform: `${at} translateY(-22px)`, opacity: 1, offset: 0.7 },
        { transform: `${at} translateY(-60px) scale(0.9)`, opacity: 0 },
      ],
      { duration: 1700, easing: "ease-out", fill: "both" },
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
