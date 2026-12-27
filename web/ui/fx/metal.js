// One hidden WebGL canvas makes the metal; every visible .metal button gets a 2D copy of it as its rim.
// Without WebGL the CSS gradient from style.css stays.

const FRAME = 1000 / 30;
const WIDTH = 320;
const HEIGHT = 80;
const MAX_ACTIVE = 3;

const rims = new Map(); // button -> { canvas, context }
const visible = new Set();

function parse(color) {
  const context = document.createElement("canvas").getContext("2d");
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  return [...context.getImageData(0, 0, 1, 1).data].map((value) => value / 255);
}

function readPalette() {
  const style = getComputedStyle(document.documentElement);
  return ["--brand-1", "--brand-2"].map((name) => style.getPropertyValue(name).trim());
}

const tints = ([one, two]) => ({ u_colorBack: parse(one), u_colorTint: parse(two) });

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

  let clock = 4000;
  let last = 0;
  let raf = 0;
  let lost = false;

  // The shader's black would look like holes in the rim, so nothing gets darker than the palette,
  // and its white is kept slightly tinted to stay visible on a light page.
  function copyTo({ canvas, context }) {
    const { width, height } = canvas;
    if (!width) return;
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

  function paint() {
    if (lost || !visible.size) return;
    // The copy has to happen in the same task as the drawing: WebGL clears its buffer afterwards.
    mount.setFrame(clock);
    let left = MAX_ACTIVE;
    for (const button of visible) {
      if (left-- === 0) break;
      copyTo(rims.get(button));
    }
  }

  function frame(time) {
    raf = requestAnimationFrame(frame);
    if (time - last < FRAME) return;
    clock += Math.min(time - last, 100);
    last = time;
    paint();
  }

  // Paints once, and keeps going only if someone can see it and motion is welcome.
  function update() {
    cancelAnimationFrame(raf);
    raf = 0;
    paint();
    if (visible.size && !lost && !document.hidden && !reduced.matches) raf = requestAnimationFrame(frame);
  }

  const seen = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting && rims.has(target)) visible.add(target);
      else visible.delete(target);
    }
    update();
  });
  const sized = new ResizeObserver((entries) => {
    const scale = Math.min(devicePixelRatio || 1, 2);
    for (const { target, contentRect } of entries) {
      target.width = Math.round(contentRect.width * scale);
      target.height = Math.round(contentRect.height * scale);
    }
    paint();
  });

  function dress() {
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
  new MutationObserver(dress).observe(document.body, { childList: true, subtree: true });
  document.addEventListener("visibilitychange", update);
  reduced.addEventListener("change", update);
  addEventListener("pw:theme", () => {
    colors = readPalette();
    mount.setUniforms(tints(colors));
    paint();
  });
  mount.canvasElement.addEventListener("webglcontextlost", () => {
    lost = true;
    update();
    for (const { canvas } of rims.values()) canvas.hidden = true;
  });
}
