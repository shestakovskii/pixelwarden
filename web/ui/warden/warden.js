// PixelWarden: a guard made of cubes who watches the pointer.
import { assemble, loadModel, SLOTS } from "./model.js";
import { readPalette } from "./palette.js";
import { createFlat } from "./flat.js";

const YAW = 0.72;
const PITCH_UP = 0.36;
const PITCH_DOWN = 0.24;
const HEAD_DELAY = 120;
const BODY_DELAY = 240;
const REST = 6000;
const REACTION = { tap: 700, ok: 950, refused: 1100 };
const WORD = "warden";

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
  canvas.style.cssText = "display:block;width:100%;height:100%;transition:opacity .5s";
  container.append(canvas);
  return canvas;
}

export async function createWarden(container, options = {}) {
  const model = await loadModel();
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const outfit = Object.fromEntries(SLOTS.map((slot) => [slot, null]));
  const events = new AbortController();
  const listen = (target, name, handler, extra) =>
    target.addEventListener(name, handler, { signal: events.signal, ...extra });

  let ownColor = null;
  let mode = "hero";
  let onSecret = null;
  let canvas = addCanvas(container);
  let view;
  let flat = true;
  if (hasWebGL()) {
    try {
      const { createScene } = await import("./scene.js");
      view = createScene(canvas, model.tones.length);
      flat = false;
    } catch (error) {
      console.warn("Warden: 3D is not available, showing a still picture.", error);
      canvas.remove();
      canvas = addCanvas(container);
    }
  }
  view ??= createFlat(canvas);

  // --- Looks ---
  const dress = () => view.setCubes(assemble(model, outfit));
  const paint = () => view.setPalette(readPalette(container, model.tones, ownColor));
  let width = 0;
  let height = 0;
  function measure() {
    width = container.clientWidth;
    height = container.clientHeight;
    if (width && height) view.resize(width, height);
    wake();
  }

  // --- Where to look ---
  const eyes = { x: new Spring(26), y: new Spring(26) };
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
  function lookAt(clientX, clientY) {
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return;
    const box = canvas.getBoundingClientRect();
    const area = view.headArea();
    const dx = clientX - (box.left + box.width * area.x);
    const dy = box.top + box.height * area.y - clientY;
    lastPointer = performance.now();
    aim(Math.tanh(dx / (innerWidth * 0.38)), Math.tanh(dy / (innerHeight * 0.45)), lastPointer);
  }

  // --- Reactions ---
  let reaction = null;
  let blinkStart = -Infinity;
  let nextBlink = performance.now() + 2500;
  let waveAt = [0, 2, 16];
  function react(kind) {
    if (!(kind in REACTION)) return;
    const time = performance.now();
    reaction = { kind, start: time };
    if (kind === "tap") blinkStart = time;
    wake();
  }

  // --- Drawing ---
  const start = performance.now();
  let frame = 0;
  let before = 0;
  let onScreen = true;
  let lost = false;

  const wake = () => {
    if (!frame && !flat && !lost && onScreen && !document.hidden && !events.signal.aborted) {
      before = 0;
      frame = requestAnimationFrame(tick);
    }
  };

  function tick(time) {
    frame = 0;
    if (!onScreen || document.hidden || lost || events.signal.aborted) return;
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
    const eyeX = eyes.x.step(now.x, seconds);
    const eyeY = eyes.y.step(now.y, seconds);
    const headX = head.x.step(forHead.x, seconds);
    const headY = head.y.step(forHead.y, seconds);
    const bodyX = body.x.step(forBody.x, seconds);

    if (!quiet && time > nextBlink) {
      blinkStart = time;
      nextBlink = time + 3500 + Math.random() * 4500;
    }
    const blinking = clamp((time - blinkStart) / 170, 0, 1);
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

    // The eyes stay on the target: they give back what the head has already turned.
    view.draw({
      headYaw: clamp(headX * YAW * calm + shake, -0.8, 0.8),
      headPitch: clamp(-headY * (headY > 0 ? PITCH_UP : PITCH_DOWN) * calm + nod, -0.42, 0.3),
      headRoll: -headX * headY * 0.08 * calm,
      bodyYaw: bodyX * 0.2 * calm,
      bodyRoll: 0,
      gazeX: clamp(eyeX * 1.1 + (eyeX - headX) * 1.6 - shake * 2, -1.9, 1.9),
      gazeY: clamp(eyeY * 0.5 + (eyeY - headY) * 0.9, -0.9, 0.5),
      blink: Math.max(1 - Math.sin(Math.PI * blinking), 0.14),
      breath: quiet ? 0 : Math.sin((time - start) / 1500) * 0.45 * calm,
      danger,
      wave,
      waveAt,
    });

    const busy =
      reaction || blinking < 1 || trail.at(-1).time > time - BODY_DELAY ||
      eyes.x.moving(now.x) || eyes.y.moving(now.y) ||
      head.x.moving(now.x) || head.y.moving(now.y) || body.x.moving(now.x);
    if (!quiet || busy) frame = requestAnimationFrame(tick);
  }

  // --- Input ---
  listen(window, "pointermove", (event) => {
    if (event.pointerType !== "touch") lookAt(event.clientX, event.clientY);
  }, { passive: true });
  listen(window, "pointerdown", (event) => lookAt(event.clientX, event.clientY), { passive: true });

  let taps = [];
  listen(container, "click", (event) => {
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const area = view.headArea();
    const reach = area.radius * box.width;
    const dx = (event.clientX - box.left - area.x * box.width) / reach;
    const dy = (area.y * box.height - (event.clientY - box.top)) / reach;
    if (Math.hypot(dx, dy / 1.25) > 1) return;
    waveAt = [dx * 15, 2 + dy * 15, 14];
    react("tap");
    const time = performance.now();
    taps = [...taps.filter((tap) => time - tap < 3000), time];
    if (taps.length >= 5) {
      taps = [];
      onSecret?.();
    }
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
  let spare = null;
  listen(canvas, "webglcontextlost", () => {
    lost = true;
    const shown = addCanvas(container);
    canvas.style.display = "none";
    shown.style.opacity = canvas.style.opacity;
    spare = { canvas: shown, view: createFlat(shown) };
    spare.view.resize(width, height);
    spare.view.setPalette(readPalette(container, model.tones, ownColor));
    spare.view.setCubes(assemble(model, outfit));
  });
  listen(canvas, "webglcontextrestored", () => {
    lost = false;
    spare?.canvas.remove();
    spare = null;
    canvas.style.display = "block";
    measure();
  });

  const warden = {
    setOutfit(next = {}) {
      for (const slot of SLOTS) if (slot in next) outfit[slot] = next[slot] || null;
      dress();
      wake();
    },
    setColor(color) {
      ownColor = color || null;
      paint();
      wake();
    },
    lookAt,
    react,
    setMode(next) {
      mode = next === "background" ? "background" : "hero";
      // Only a little: the page dims and moves the container itself.
      canvas.style.opacity = mode === "background" ? "0.75" : "1";
      wake();
    },
    onSecret(callback) {
      onSecret = callback;
    },
    destroy() {
      events.abort();
      cancelAnimationFrame(frame);
      sizes.disconnect();
      sight.disconnect();
      view.destroy();
      canvas.remove();
      spare?.canvas.remove();
    },
  };

  if (options.color) ownColor = options.color;
  if (options.outfit) for (const slot of SLOTS) outfit[slot] = options.outfit[slot] || null;
  paint();
  dress();
  measure();
  if (options.mode) warden.setMode(options.mode);
  return warden;
}
