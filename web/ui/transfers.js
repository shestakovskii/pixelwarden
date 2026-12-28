// Now and then a transfer flies over the Earth, or a sign comes up on it. Whoever stops it gets a thing for the warden.
// This is a drawing, the page says so too: nothing here is a payment.
import { element, pixels } from "./dom.js";
import { along, chooseWay } from "./flights.js";
import { burst } from "./fx/fx.js";
import { still } from "./motion.js";

const FIRST = 2500; // ms after the Earth has come
const PAUSE = [11_000, 22_000]; // ms between two of them
const FLIGHT = 8; // seconds on the way
const STAY = 13; // seconds a sign is there, and a transfer when nothing may move
const SIGNS = 0.3; // how many of all are signs
const HOLD = 0.2; // under the pointer it nearly waits
const RISE = 0.36; // height of the bow for a way as long as the radius of the Earth
const DOTS = 72;
const TRAIL = 0.3; // of the way
const CUBE = "M3 0h4v1H3zM1 1h2v1H1zM7 1h2v1H7zM0 2h1v6H0zM9 2h1v6H9zM1 3h2v1H1zM7 3h2v1H7zM3 4h4v1H3zM4 5h2v4H4zM1 8h2v1H1zM7 8h2v1H7zM3 9h4v1H3z";

const between = ([low, high]) => low + Math.random() * (high - low);

/**
 * ground(): where they fly now, { host, spot(point, height) }: spot gives { x, y, front, facing } inside the host.
 * places: [longitude, latitude] of dry land. keys: Enter on this element stops what is flying.
 * onStop(kind): it was stopped, "transfer" or "sign"; gives back [slot, value], what was inside.
 * drawIcon(canvas, slot, value): draws that thing.
 */
export function createTransfers({ ground, places, keys, onStop, drawIcon }) {
  const canvas = element("canvas", "", { class: "flights", "aria-hidden": "true" });
  const context = canvas.getContext("2d");
  // Only for the pointer: from the keyboard it is Enter on the map, or the focus would vanish together with it.
  const button = element("span", "", { class: "flyer", "aria-hidden": "true" });
  let active = false;
  let due = 0; // when the next one may come
  let timer = 0;
  let frame = 0;
  let before = 0;
  let now = null; // { kind, field, way, share, age, x, y, seen }
  let over = false; // the pointer is on it

  function wait(least = 0) {
    clearTimeout(timer);
    if (active) timer = setTimeout(begin, Math.max(due - performance.now(), least));
  }

  function begin() {
    const field = ground();
    const { top, bottom } = field.host.getBoundingClientRect();
    const way = chooseWay(places, (point) => field.spot(point, 0).facing > 0.3);
    if (!way || bottom < 80 || top > innerHeight - 80) {
      wait(3000);
      return;
    }
    now = { kind: Math.random() < SIGNS ? "sign" : "transfer", field, way, share: 0, age: 0, x: 0, y: 0, seen: false };
    over = false;
    button.dataset.kind = now.kind;
    button.replaceChildren(now.kind === "sign" ? "!" : pixels(CUBE, 10));
    field.host.append(canvas, button);
    before = performance.now();
    frame = requestAnimationFrame(step);
  }

  /** It is gone, stopped or not. */
  function end() {
    cancelAnimationFrame(frame);
    canvas.remove();
    button.remove();
    now = null;
    due = performance.now() + between(PAUSE);
    wait();
  }

  function step(time) {
    const seconds = Math.min(Math.max(time - before, 0) / 1000, 0.05) * (over ? HOLD : 1);
    before = time;
    now.age += seconds;
    const flies = now.kind === "transfer" && !still.matches;
    now.share = flies ? now.age / FLIGHT : 0.5;
    if (now.field.host !== ground().host || (flies ? now.share >= 1 : now.age > STAY)) {
      end();
      return;
    }
    draw(time, flies ? FLIGHT : STAY);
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
  /** Every square has a rim in the colour of the page, or it would be lost among the grains of the land. */
  function square({ x, y, front }, size, colour, alpha) {
    if (!front) return;
    const [left, top] = [Math.round(x - size / 2), Math.round(y - size / 2)];
    context.globalAlpha = alpha;
    context.fillStyle = colours.page;
    context.fillRect(left - 2, top - 2, size + 4, size + 4);
    context.fillStyle = colour;
    context.fillRect(left, top, size, size);
  }

  /** The place on the ground sends out squares, the sign stands above it. */
  function drawSign({ field, way }, time) {
    const { x, y, front } = field.spot(way.a, 0);
    const wave = still.matches ? 0.5 : (time / 1400) % 1;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      square({ x: x + dx * (4 + wave * 14), y: y + dy * (4 + wave * 7), front }, 4, colours.blue, 1 - wave * 0.8);
    }
    return { x, y: y - 30 + (still.matches ? 0 : Math.sin(time / 320) * 3), front };
  }

  /** The whole way in faint dots, a bright tail behind the cube. */
  function drawWay({ field, way, share }) {
    const at = (part) => field.spot(along(way.a, way.b, part), Math.sin(Math.PI * part) * way.angle * RISE);
    for (let i = 0; i <= DOTS; i++) {
      const behind = (share - i / DOTS) / TRAIL;
      if ((behind < 0 || behind >= 1) && i % 3 === 0) square(at(i / DOTS), 3, colours.blue, 0.75);
    }
    for (let i = 0; i <= DOTS; i++) {
      const behind = (share - i / DOTS) / TRAIL;
      if (behind >= 0 && behind < 1) square(at(i / DOTS), behind < 0.4 ? 6 : 4, colours.blue, 1 - behind * 0.6);
    }
    square(at(0), 8, colours.ink, 1);
    square(at(1), 8, colours.ink, 1);
    return at(share);
  }

  function draw(time, life) {
    clear(now.field.host);
    const style = getComputedStyle(canvas);
    colours = { blue: style.getPropertyValue("--blue"), ink: style.getPropertyValue("--ink"), page: style.getPropertyValue("--bg") };
    const { x, y, front } = now.kind === "sign" ? drawSign(now, time) : drawWay(now);
    Object.assign(now, { x, y, seen: front });
    button.style.translate = `${x}px ${y}px`;
    button.style.visibility = front ? "" : "hidden";
    // It comes and goes softly.
    canvas.style.opacity = button.style.opacity = still.matches ? 1 : Math.min(now.age * 3, (life - now.age) * 3, 1);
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
  keys.addEventListener("keydown", (event) => {
    if (!now || event.repeat || !["Enter", " "].includes(event.key)) return;
    event.preventDefault();
    stop();
  });

  return {
    /** Is the Earth on the page now, with nothing over it? */
    setActive(wanted) {
      if (wanted === active) return;
      active = wanted;
      if (now) end();
      wait(FIRST);
    },
  };
}
