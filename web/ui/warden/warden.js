// PixelWarden: a faceless guard made of squares who watches the pointer.
import { createFlat, paintIcon } from "./flat.js";
import { loadModel, RING, SLOTS, UNDER_RING } from "./model.js";
import { readPalette } from "./palette.js";

const YAW = 0.78;
const PITCH_UP = 0.36;
const PITCH_DOWN = 0.26;
const LEAN = 0.13;
const HEAD_DELAY = 120;
const BODY_DELAY = 240;
const REST = 6000;
const REACTION = { tap: 700, ok: 950, refused: 1100 };
const WORD = "warden";
const TOUCH_SLACK = 12; // px around a cube that still count as the cube
const AT_HOME = "display:block;width:100%;height:100%;transition:opacity .5s;pointer-events:none";
const OVER_PAGE = "display:block;position:fixed;inset:0;width:100%;height:100%;z-index:10;pointer-events:none";

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);

/** Critically damped spring, exact for any frame length. */
class Spring {
  value = 0;
  speed = 0;
  constructor(stiffness) {
    this.stiffness = stiffness;
  }
  step(target, seconds) {
    const offset = this.value - target;
    const push = (this.speed + this.stiffness * offset) * seconds;
    const fade = Math.exp(-this.stiffness * seconds);
    this.value = target + (offset + push) * fade;
    this.speed = (this.speed - this.stiffness * push) * fade;
    return this.value;
  }
  moving(target) {
    return Math.abs(this.value - target) > 0.0005 || Math.abs(this.speed) > 0.0005;
  }
}

function hasWebGL() {
  try {
    const context = document.createElement("canvas").getContext("webgl2");
    context?.getExtension("WEBGL_lose_context")?.loseContext();
    return Boolean(context);
  } catch {
    return false;
  }
}

function addCanvas(container) {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = AT_HOME;
  container.append(canvas);
  return canvas;
}

/**
 * outfit: what he wears from the start, by slot.
 * onWear(slot, value or null): the visitor dressed or undressed him by hand.
 * onPop(x, y): a piece of clothing has just appeared at this point of the page.
 */
export async function createWarden(container, { outfit: first = {}, onWear = () => {}, onPop = () => {} } = {}) {
  const model = await loadModel();
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const outfit = Object.fromEntries(SLOTS.map((slot) => [slot, first[slot] || null]));
  const events = new AbortController();
  const listen = (target, name, handler, extra) =>
    target.addEventListener(name, handler, { signal: events.signal, ...extra });

  let mode = "hero";
  let onSecret = null;
  let canvas = addCanvas(container);
  let view = null;
  let clothes = null;
  if (hasWebGL()) {
    try {
      const [{ createScene }, { createClothes }] = await Promise.all([import("./scene.js"), import("./clothes.js")]);
      view = createScene(canvas, model.tones.length);
      clothes = createClothes({ view, parts: model.parts, onWear, onPop });
    } catch (error) {
      console.warn("Warden: 3D is not available, showing a still picture.", error);
      view = clothes = null;
      canvas.remove();
      canvas = addCanvas(container);
    }
  }
  // The still picture: instead of 3D, or while the graphics driver has lost it.
  let flat = view ? null : { canvas, view: createFlat(canvas) };

  // --- Looks ---
  let dressed = false;
  function dress() {
    // What he already wore when the page opened is simply there.
    clothes?.setOutfit(outfit, dressed && !flat);
    dressed = true;
    flat?.view.setPieces(
      SLOTS.filter((slot) => outfit[slot]).toReversed().map((slot) =>
        model.parts[`${slot}.${outfit[slot]}`].filter((cube) => cube.ring !== (outfit.scarf ? RING : UNDER_RING)),
      ),
    );
  }
  function paint() {
    const palette = readPalette(container, model.tones);
    view?.setPalette(palette);
    flat?.view.setPalette(palette);
  }
  const crown = new Spring(12); // the top of the picture: it makes room for tall hats
  let overPage = false;
  function place() {
    const { left, top, width, height } = container.getBoundingClientRect();
    if (!width || !height) return;
    flat?.view.resize(width, height);
    view?.place({ left, top, width, height }, overPage, crown.value);
  }
  function measure() {
    place();
    wake();
  }
  /** While a thing is in the hand or in the air, the picture covers the whole window. */
  function spread(wanted) {
    if (overPage === wanted) return;
    overPage = wanted;
    canvas.style.cssText = wanted ? OVER_PAGE : AT_HOME;
    if (wanted) document.body.append(canvas);
    else container.prepend(canvas);
    fade();
  }
  // Only a little: the page dims and moves the container itself.
  function fade() {
    for (const shown of [canvas, flat?.canvas]) if (shown) shown.style.opacity = mode === "background" ? "0.75" : "1";
  }

  // --- Where to look ---
  const lamp = { x: new Spring(26), y: new Spring(26) };
  const head = { x: new Spring(10), y: new Spring(10) };
  const body = { x: new Spring(6) };
  let trail = [{ time: 0, x: 0, y: 0 }]; // where he was asked to look, newest last
  let lastPointer = performance.now();
  let nextGlance = 0;

  // x and y from -1 to 1; y above 0 = up.
  function aim(x, y, time = performance.now()) {
    trail.push({ time, x, y });
    const old = trail.findLastIndex((point) => point.time <= time - BODY_DELAY);
    if (old > 0) trail = trail.slice(old);
    wake();
  }
  function trailAt(time) {
    return trail.findLast((point) => point.time <= time) ?? trail[0];
  }
  /** Middle and radius of the head on the page. */
  function headArea() {
    if (view && !flat) {
      const { x, y, size } = view.toPage({ x: 0, y: 5, z: 0 });
      return { x, y, radius: size * 17 };
    }
    const { left, top, width, height } = container.getBoundingClientRect();
    return { x: left + width / 2, y: top + height * 0.35, radius: width * 0.25 };
  }
  function lookAt(clientX, clientY) {
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return;
    const head = headArea();
    lastPointer = performance.now();
    aim(
      Math.tanh((clientX - head.x) / (innerWidth * 0.38)),
      Math.tanh((head.y - clientY) / (innerHeight * 0.45)),
      lastPointer,
    );
  }

  // --- Reactions ---
  let reaction = null;
  let waveAt = [0, 2, 16];
  function react(kind) {
    if (!(kind in REACTION)) return;
    reaction = { kind, start: performance.now() };
    wake();
  }

  // --- Drawing ---
  const start = performance.now();
  let frame = 0;
  let before = 0;
  let onScreen = true;

  const wake = () => {
    if (!frame && !flat && onScreen && !document.hidden && !events.signal.aborted) {
      before = 0;
      frame = requestAnimationFrame(tick);
    }
  };

  function tick(time) {
    frame = 0;
    if (!onScreen || document.hidden || flat || events.signal.aborted) return;
    const seconds = before ? clamp((time - before) / 1000, 0.001, 0.05) : 1 / 60;
    before = time;
    const quiet = still.matches;
    const calm = mode === "background" ? 0.55 : 1;

    if (!quiet && time - lastPointer > REST && time > nextGlance) {
      nextGlance = time + 1600 + Math.random() * 2200;
      const home = Math.random() < 0.3;
      aim(home ? 0 : Math.random() * 1.8 - 0.9, home ? 0 : Math.random() * 0.8 - 0.3, time);
    }
    const now = trailAt(time);
    const forHead = trailAt(time - HEAD_DELAY);
    const forBody = trailAt(time - BODY_DELAY);
    const lampX = lamp.x.step(now.x, seconds);
    const lampY = lamp.y.step(now.y, seconds);
    const headX = head.x.step(forHead.x, seconds);
    const headY = head.y.step(forHead.y, seconds);
    const bodyX = body.x.step(forBody.x, seconds);

    let nod = 0;
    let shake = 0;
    let danger = 0;
    let wave = 0;
    if (reaction) {
      const share = (time - reaction.start) / REACTION[reaction.kind];
      if (share >= 1) reaction = null;
      else if (share >= 0) {
        const fade = Math.sin(Math.PI * share);
        if (reaction.kind === "refused") danger = fade;
        if (!quiet) {
          if (reaction.kind === "tap") wave = Math.max(share, 0.001);
          if (reaction.kind === "ok") nod = Math.sin(share * Math.PI * 4) * fade * 0.2;
          if (reaction.kind === "refused") shake = Math.sin(share * Math.PI * 6) * fade * 0.3;
        }
      }
    }

    const pose = {
      head: [
        clamp(headX * YAW * calm + shake, -0.85, 0.85),
        clamp(-headY * (headY > 0 ? PITCH_UP : PITCH_DOWN) * calm + nod, -0.42, 0.32),
        -headX * LEAN * calm,
      ],
      body: [bodyX * 0.24 * calm, 0, 0],
      lamp: [lampX * 1.1, lampY * 0.9, 0.7], // he has no eyes: a soft light on him follows the pointer
      breath: quiet ? 0 : Math.sin((time - start) / 1500) * 0.45 * calm,
      danger,
      wave,
      waveAt,
    };
    // Not while something is in the hand: the picture would slide under it.
    const room = clothes.held ? crown.value : clothes.height + 4;
    crown.step(room, seconds);
    spread(clothes.loose);
    place();
    clothes.step(seconds, time, pose);
    view.draw(pose, clothes.ring);

    const busy =
      reaction || clothes.moving || overPage || crown.moving(room) || trail.at(-1).time > time - BODY_DELAY ||
      lamp.x.moving(now.x) || lamp.y.moving(now.y) ||
      head.x.moving(now.x) || head.y.moving(now.y) || body.x.moving(now.x);
    if (!quiet || busy) frame = requestAnimationFrame(tick);
  }

  // --- Input ---
  listen(window, "pointermove", (event) => {
    if (event.pointerType !== "touch") lookAt(event.clientX, event.clientY);
  }, { passive: true });
  listen(window, "pointerdown", (event) => lookAt(event.clientX, event.clientY), { passive: true });

  let taps = [];
  function tapAt(x, y) {
    const head = headArea();
    const dx = (x - head.x) / head.radius;
    const dy = (head.y - y) / head.radius;
    if (Math.hypot(dx, dy / 1.25) > 1) return;
    waveAt = [dx * 15, 5 + dy * 15, 14];
    react("tap");
    const time = performance.now();
    taps = [...taps.filter((tap) => time - tap < 3000), time];
    if (taps.length >= 5) {
      taps = [];
      onSecret?.();
    }
  }

  // --- Pulling clothes off, or taking them from the shelf ---
  let from = null; // where the hand closed; null once it has moved away from there
  let pulled = false;
  const showHand = (shown) => document.documentElement.classList.toggle("is-dragging", shown);
  listen(container, "pointerdown", (event) => {
    pulled = false;
    if (!clothes || flat || event.button !== 0) return;
    const slack = event.pointerType === "touch" ? TOUCH_SLACK : 2;
    if (!clothes.grab(event.clientX, event.clientY, event.pointerId, slack)) return;
    from = [event.clientX, event.clientY];
    container.setPointerCapture(event.pointerId);
    showHand(true);
    wake();
  });
  // A finger on his hat pulls the hat; anywhere else it scrolls the page.
  listen(container, "touchstart", (event) => {
    if (clothes?.held) event.preventDefault();
  }, { passive: false });
  listen(container, "mousedown", (event) => {
    if (clothes?.held) event.preventDefault(); // no text selection
  });
  listen(window, "pointermove", (event) => {
    if (clothes?.held?.pointer === event.pointerId) {
      if (from && Math.hypot(event.clientX - from[0], event.clientY - from[1]) > 6) {
        from = null;
        pulled = true;
      }
      clothes.move(event.clientX, event.clientY);
      wake();
    } else if (clothes && !flat && event.target === container) {
      container.style.cursor = clothes.hit(event.clientX, event.clientY, 2) ? "grab" : "";
    }
  }, { passive: true });
  function release(event, cancelled) {
    if (clothes?.held?.pointer !== event.pointerId) return;
    clothes.letGo({ cancelled });
    showHand(false);
    // The prevented touchstart also takes the click away, so the tap is counted here.
    if (from && event.pointerType === "touch" && !cancelled) tapAt(event.clientX, event.clientY);
    from = null;
    wake();
  }
  listen(window, "pointerup", (event) => release(event, false));
  listen(window, "pointercancel", (event) => release(event, true));
  // After a switch to another window the release may never arrive.
  listen(window, "blur", () => {
    if (!clothes?.held) return;
    clothes.letGo({ cancelled: true });
    showHand(false);
    from = null;
    wake();
  });

  listen(container, "click", (event) => {
    if (!pulled) tapAt(event.clientX, event.clientY);
    pulled = false;
  });

  let typed = "";
  listen(window, "keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    if (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]")) return;
    const want = WORD[typed.length];
    // The key's place on the keyboard counts too, so it works in any layout.
    const pressed = [event.key?.toLowerCase(), event.code?.replace("Key", "").toLowerCase()];
    if (pressed.includes(want)) typed += want;
    else typed = pressed.includes(WORD[0]) ? WORD[0] : "";
    if (typed === WORD) {
      typed = "";
      onSecret?.();
    }
  });

  listen(window, "pw:theme", () => {
    paint();
    wake();
  });
  listen(document, "visibilitychange", wake);
  listen(still, "change", wake);
  listen(window, "resize", measure); // also fires when the zoom, and so the pixel ratio, changes
  const sizes = new ResizeObserver(measure);
  sizes.observe(container);
  const sight = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    wake();
  });
  sight.observe(container);

  // If the graphics driver drops the picture, show the still one until it returns.
  if (view) {
    listen(canvas, "webglcontextlost", () => {
      clothes.stop();
      showHand(false);
      spread(false);
      canvas.style.display = "none";
      const spare = addCanvas(container);
      flat = { canvas: spare, view: createFlat(spare) };
      fade();
      place();
      paint();
      dress();
    });
    listen(canvas, "webglcontextrestored", () => {
      flat?.canvas.remove();
      flat = null;
      canvas.style.display = "block";
      measure();
    });
  }

  const warden = {
    setOutfit(next = {}) {
      for (const slot of SLOTS) if (slot in next) outfit[slot] = next[slot] || null;
      dress();
      showHand(Boolean(clothes?.held)); // a reset may have taken the thing out of the hand
      wake();
    },
    lookAt,
    react,
    setMode(next) {
      mode = next === "background" ? "background" : "hero";
      fade();
      wake();
    },
    onSecret(callback) {
      onSecret = callback;
    },
    /** Puts a thing from the shelf into the hand. False: there is no 3D, so nothing can be dragged. */
    take(slot, value, event) {
      if (!clothes || flat) return false;
      from = null;
      clothes.take(slot, value, event.clientX, event.clientY, event.pointerId);
      showHand(true);
      wake();
      return true;
    },
    drawIcon(target, slot, value) {
      const cubes = model.parts[`${slot}.${value}`];
      // One earring, or both would be two dots far apart.
      paintIcon(target, slot === "earrings" ? cubes.filter(({ x }) => x > 0) : cubes, readPalette(container, model.tones));
    },
    destroy() {
      events.abort();
      cancelAnimationFrame(frame);
      sizes.disconnect();
      sight.disconnect();
      clothes?.stop();
      view?.destroy();
      canvas.remove();
      flat?.canvas.remove();
    },
  };

  crown.value = 27;
  paint();
  dress();
  measure();
  return warden;
}
