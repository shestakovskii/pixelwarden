// One hidden WebGL canvas makes the metal; every visible .metal button gets a 2D copy of it as its rim.
// The frames of the page (.rim-line) are copies of the same metal, smaller and painted in turns.
// Without WebGL the CSS gradients from styles/colours.css stay.

import { rgba } from "../colour.js";
import { inWindow } from "../dom.js";
import { createPace } from "../motion.js";

const FRAME = 30; // ms
const CALM = 4000; // the moment of its own time that is seen while nothing moves
const WIDTH = 320;
const HEIGHT = 80;
const MAX_ACTIVE = 3;
const SPEED = 0.55; // of the time on the clock: calm
const RUSH = 7; // times faster after a shake of full strength...
const RUSH_LIFE = 600; // ms, ...and how fast that wears off

const FRAMES_AT_ONCE = 2; // however many frames there are, only so many are painted in one step
const REST = 2; // and only in every second step
const FINE = 4; // CSS pixels of a frame for one of its canvas: its line is thin and the metal is soft
const LIVELY = ".panel"; // as wide as the rim of a button, so it moves in every one of these steps
const MOST = 200; // canvas pixels along a side
const HOUSE = 0.3; // so much of a new picture is laid over the last one: the small metal of a house flows, it does not flicker

// What always has a moving frame, and what gets one while it is pointed at.
// As in styles/buttons.css, but for the button of a whole look: it has no face of its own, so the metal would cover its picture.
const SILVER = 'main button:not(.metal, .quiet, .example, .fit-arrow), dialog button:not(.quiet, .close, .thing, .fit-arrow, .looks button, [role="tab"])';
const FRAMED = `#profile-open, .figure, .house, [data-dither], [data-metal], #own-file, #passport:not(:empty), .notice, .panel, .glide, ${SILVER}`;
const WHOLE = `.house, .panel, .glide, #profile-open, ${SILVER}`; // the metal lies under all of these, of the others only the edge is painted
const EDGE = 2; // canvas pixels: whatever happens to the clip-path in styles/buttons.css, no words are ever covered
const TOUCHED = ".thing:not(.is-missing), .looks li, .tabs:not(.pages) button, .fit-row";

const rims = new Map(); // button -> { canvas, context }
const visible = new Set();
const frames = new Map(); // framed element -> { canvas, context }
const framesSeen = new Set();
let touched = null;

function readPalette() {
  const style = getComputedStyle(document.documentElement);
  return ["--button", "--rim"].map((name) => style.getPropertyValue(name).trim());
}

const tints = ([one, two]) => ({ u_colorBack: rgba(one), u_colorTint: rgba(two) });

async function mountShader(colors) {
  const { ShaderMount, liquidMetalFragmentShader, LiquidMetalShapes, ShaderFitOptions } = await import(
    "@paper-design/shaders"
  );
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText =
    `position:fixed;left:0;top:0;width:${WIDTH}px;height:${HEIGHT}px;opacity:0;pointer-events:none;z-index:-1`;
  document.documentElement.append(host);
  const uniforms = {
    ...tints(colors),
    u_repetition: 3,
    u_softness: 0.25,
    u_shiftRed: 0.2,
    u_shiftBlue: 0.3,
    u_distortion: 0.12,
    u_contour: 0.4,
    u_angle: 70,
    u_shape: LiquidMetalShapes.none,
    u_isImage: false,
    u_fit: ShaderFitOptions.contain,
    u_scale: 1,
    u_rotation: 0,
    u_originX: 0.5,
    u_originY: 0.5,
    u_offsetX: 0,
    u_offsetY: 0,
    u_worldWidth: 0,
    u_worldHeight: 0,
  };
  try {
    // Speed 0: the loop below asks for each frame, and only while a button can be seen.
    return new ShaderMount(host, liquidMetalFragmentShader, uniforms, undefined, 0, 4000, 1, WIDTH * HEIGHT * 4);
  } catch (error) {
    host.remove();
    throw error;
  }
}

export async function startMetal(reduced) {
  if (matchMedia("(forced-colors: active)").matches) return;
  let colors = readPalette();
  let mount;
  try {
    mount = await mountShader(colors);
  } catch (error) {
    console.warn(`Metal buttons use the plain gradient: ${error.message}`);
    return;
  }

  let clock = CALM;
  let last = 0;
  let step = 0;
  let rush = 0; // see the event pw:shake
  const pace = createPace();
  let lost = false;

  // The shader's black would look like holes in the rim, so nothing gets darker than the palette,
  // and its white is kept slightly tinted to stay visible on a light page.
  function copyTo({ canvas, context }) {
    const { width, height } = canvas;
    if (!width || !height) return;
    const source = mount.canvasElement;
    const edge = source.height * 0.06;
    context.globalCompositeOperation = "source-over";
    context.drawImage(source, edge, edge, source.width - 2 * edge, source.height - 2 * edge, 0, 0, width, height);
    const base = context.createLinearGradient(0, 0, width, 0);
    base.addColorStop(0, colors[0]);
    base.addColorStop(1, colors[1]);
    context.globalCompositeOperation = "lighten";
    context.fillStyle = base;
    context.fillRect(0, 0, width, height);
    context.globalCompositeOperation = "multiply";
    context.fillStyle = "#dfe4ff";
    context.fillRect(0, 0, width, height);
  }

  const anySeen = () => visible.size + framesSeen.size > 0;

  // Reading from the graphics card is the dear part, so the frames share one small copy in the memory of the computer.
  const sheen = document.createElement("canvas");
  [sheen.width, sheen.height] = [WIDTH / 2, HEIGHT / 2];
  const shared = { canvas: sheen, context: sheen.getContext("2d", { willReadFrequently: true }) };

  /** A house has the part of the metal that the frame around it has in that corner, at the same moment. */
  function paintHouse(house, figure) {
    const { canvas, context } = frames.get(house);
    if (!canvas.width || !canvas.height) return;
    const [wide, high] = [(sheen.width * house.clientWidth) / figure.clientWidth, (sheen.height * house.clientHeight) / figure.clientHeight];
    context.globalAlpha = reduced.matches || !canvas.dataset.painted ? 1 : HOUSE;
    context.drawImage(sheen, sheen.width - wide, sheen.height - high, wide, high, 0, 0, canvas.width, canvas.height);
    canvas.dataset.painted = "";
  }

  /** The next few frames in the row; those that were painted go to its end. */
  function paintFrames(count) {
    if (!framesSeen.size) return;
    copyTo(shared);
    const row = [...framesSeen].filter((element) => !element.matches(".house"));
    const lively = row.filter((element) => element.matches(LIVELY));
    const others = row.filter((element) => !element.matches(LIVELY));
    for (const element of [...lively, ...others.slice(0, count)]) {
      const { canvas, context } = frames.get(element);
      if (canvas.width && canvas.height) context.drawImage(sheen, 0, 0, canvas.width, canvas.height);
      if (!element.matches(WHOLE)) context.clearRect(EDGE, EDGE, canvas.width - 2 * EDGE, canvas.height - 2 * EDGE);
      const house = element.querySelector(":scope > .house");
      if (house && frames.has(house)) paintHouse(house, element);
      framesSeen.delete(element);
      framesSeen.add(element);
    }
  }

  function paint(count) {
    if (lost || !anySeen()) return;
    // The copy has to happen in the same task as the drawing: WebGL clears its buffer afterwards.
    mount.setFrame(clock);
    let left = MAX_ACTIVE;
    for (const button of visible) {
      if (left-- === 0) break;
      copyTo(rims.get(button));
    }
    if (count) paintFrames(count);
  }
  const paintAll = () => paint(Infinity);

  function tick(time) {
    pace.next(tick, FRAME, time);
    const passed = Math.min(time - last, 100);
    clock += passed * SPEED * (1 + RUSH * rush);
    rush = rush < 0.01 ? 0 : rush * Math.exp(-passed / RUSH_LIFE);
    last = time;
    paint(step++ % REST ? 0 : FRAMES_AT_ONCE);
  }

  // Paints once, and keeps going only if someone can see it and motion is welcome.
  function update() {
    pace.stop();
    paintAll();
    if (anySeen() && !lost && !document.hidden && !reduced.matches) pace.next(tick);
  }

  const seen = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      const [known, shown] = frames.has(target) ? [frames, framesSeen] : [rims, visible];
      if (isIntersecting && known.has(target)) shown.add(target);
      else shown.delete(target);
    }
    update();
  });
  const sized = new ResizeObserver((entries) => {
    const scale = Math.min(devicePixelRatio || 1, 2);
    for (const { target, contentRect } of entries) {
      target.width = Math.round(contentRect.width * scale);
      target.height = Math.round(contentRect.height * scale);
    }
    paintAll();
  });
  const framesSized = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      const canvas = frames.get(target)?.canvas;
      if (!canvas) continue;
      const [width, height] = [target.clientWidth, target.clientHeight];
      const fine = target.matches(".house") ? 1 : target.matches(LIVELY) ? FINE / 2 : FINE;
      canvas.width = Math.min(Math.ceil(width / fine), MOST);
      canvas.height = Math.min(Math.ceil(height / fine), MOST);
      delete canvas.dataset.painted;
    }
    paintAll();
  });

  function unframe(element) {
    seen.unobserve(element);
    framesSized.unobserve(element);
    framesSeen.delete(element);
    frames.get(element).canvas.remove();
    frames.delete(element);
  }

  function dressFrames() {
    const wanted = new Set(document.querySelectorAll(FRAMED));
    if (touched?.isConnected) wanted.add(touched);
    for (const element of frames.keys()) if (!wanted.has(element)) unframe(element);
    for (const element of wanted) {
      let frame = frames.get(element);
      if (!frame) {
        const canvas = document.createElement("canvas");
        canvas.className = "rim-line";
        canvas.setAttribute("aria-hidden", "true");
        frame = { canvas, context: canvas.getContext("2d", { willReadFrequently: true }) };
        frames.set(element, frame);
        framesSized.observe(element);
        seen.observe(element);
      }
      if (frame.canvas.parentNode === element) continue;
      // New content throws the canvas out; put it back.
      element.append(frame.canvas);
    }
  }

  function touch({ target }) {
    const next = target.closest?.(TOUCHED) ?? null;
    if (next === touched) return;
    touched = next;
    dressFrames();
  }

  function dress() {
    dressFrames();
    for (const [button, { canvas }] of rims) {
      if (button.isConnected) continue;
      seen.unobserve(button);
      sized.unobserve(canvas);
      visible.delete(button);
      rims.delete(button);
    }
    for (const button of document.querySelectorAll(".metal")) {
      let rim = rims.get(button);
      if (!rim) {
        const canvas = document.createElement("canvas");
        canvas.setAttribute("aria-hidden", "true");
        rim = { canvas, context: canvas.getContext("2d") };
        rims.set(button, rim);
        sized.observe(canvas);
        seen.observe(button);
      }
      // A new label set with textContent throws the canvas out; put it back.
      if (rim.canvas.parentNode !== button) button.prepend(rim.canvas);
    }
  }

  dress();
  // The page that comes now has its metal before it is uncovered.
  addEventListener("pw:page", () => {
    for (const [known, shown] of [[rims, visible], [frames, framesSeen]]) {
      shown.clear();
      for (const element of known.keys()) if (inWindow(element)) shown.add(element);
    }
    update();
  });
  addEventListener("pw:shake", ({ detail }) => (rush = Math.max(rush, detail)));
  document.addEventListener("pointerover", touch);
  document.addEventListener("focusin", touch);
  const watcher = new MutationObserver(dress);
  watcher.observe(document.body, { childList: true, subtree: true });
  document.addEventListener("visibilitychange", update);
  reduced.addEventListener("change", () => {
    clock = CALM;
    update();
  });
  addEventListener("pw:theme", () => {
    colors = readPalette();
    mount.setUniforms(tints(colors));
    paintAll();
  });
  mount.canvasElement.addEventListener("webglcontextlost", () => {
    lost = true;
    update();
    watcher.disconnect();
    document.removeEventListener("pointerover", touch);
    document.removeEventListener("focusin", touch);
    touched = null;
    for (const { canvas } of [...rims.values(), ...frames.values()]) canvas.hidden = true;
  });
}
