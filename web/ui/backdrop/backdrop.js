// The flowers behind the page: a small grey picture (tools/flowers/build.py) drawn as letters that shimmer.
import { still } from "../motion.js";
import flowersUrl from "./flowers.webp";

const LETTERS = " .,:;-~+=*<>xo%&#@";
const CELL = [8, 13]; // CSS pixels
const FRAME = 1000 / 24;

const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0., 1.); }`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uFlowers, uLetters;
uniform vec2 uSize, uCell, uPointer;
uniform float uTime, uCount, uStrength, uScroll, uCalm;
uniform vec3 uInk, uBlue;
out vec4 color;

float random(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  vec2 pixel = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y);
  vec2 cell = floor(pixel / uCell);
  vec2 middle = (cell + .5) * uCell;

  // The picture covers the window and drifts a little while the page scrolls.
  vec2 at = middle / uSize;
  float wide = uSize.x / uSize.y / (16. / 9.);
  vec2 cover = wide > 1. ? vec2(1., 1. / wide) : vec2(wide, 1.);
  vec2 uv = (at - .5) * cover * .9 + .5 + vec2(0., uScroll * .05);
  uv += .0035 * vec2(sin(uv.y * 14. + uTime * .7), cos(uv.x * 12. + uTime * .55)); // petals sway
  float light = texture(uFlowers, uv).r;

  // Two slow waves run over the flowers: one lifts the light, the other the colour.
  float seed = random(cell);
  float wave = .5 + .5 * sin(at.x * 7. + at.y * 4. - uTime * .55 + light * 2.5);
  float tide = .5 + .5 * sin(at.x * 5. - at.y * 9. + uTime * .37);
  float near = exp(-dot(middle - uPointer, middle - uPointer) / 26000.);
  float spark = step(.985, random(cell + floor(uTime * 1.5 + seed * 9.))) * step(.08, light);
  float glow = light * (.5 + .5 * wave) + near * light * .7 + spark * .4;

  float index = clamp(glow * 1.15 + (random(cell + floor(uTime * 2. + seed * 20.)) - .5) * .12, 0., 1.);
  index = light < .03 ? 0. : floor(index * (uCount - 1.) + .5);
  vec2 inside = fract(pixel / uCell);
  float letter = texture(uLetters, vec2((index + inside.x) / uCount, inside.y)).a;

  // Quiet under the words on the left, clearer around him.
  float place = mix(uCalm, 1., smoothstep(.3, .62, at.x)) * smoothstep(0., .07, at.y);
  vec3 tint = mix(uBlue, uInk, smoothstep(.45, .95, tide * .6 + glow * .55));
  float alpha = letter * clamp(.25 + glow, 0., 1.) * place * uStrength;
  color = vec4(tint * alpha, alpha);
}`;

function drawLetters(cell) {
  const canvas = document.createElement("canvas");
  canvas.width = cell[0] * LETTERS.length;
  canvas.height = cell[1];
  const context = canvas.getContext("2d");
  context.font = `700 ${Math.round(cell[1] * 0.92)}px "JetBrains Mono Variable", Consolas, monospace`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = "#fff";
  [...LETTERS].forEach((letter, i) => context.fillText(letter, (i + 0.5) * cell[0], cell[1] * 0.54));
  return canvas;
}

function readColor(name) {
  const context = new OffscreenCanvas(1, 1).getContext("2d");
  context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  context.fillRect(0, 0, 1, 1);
  return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).map((value) => value / 255);
}

export async function startBackdrop(canvas) {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, powerPreference: "low-power" });
  if (!gl) return;
  const flowers = new Image();
  flowers.src = flowersUrl;
  await Promise.all([flowers.decode(), document.fonts.load('700 12px "JetBrains Mono Variable"')]);

  let at = {};
  // Kept here, because asking the page for them in every frame makes it lay itself out again.
  let ratio = 1;
  let scrolled = 0;
  const readScroll = () => (scrolled = scrollY / innerHeight);
  let cell = [1, 1];
  function setUp() {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(gl.getProgramInfoLog(program) || "the flowers did not link");
    }
    gl.useProgram(program);
    at = new Proxy({}, { get: (known, name) => (known[name] ??= gl.getUniformLocation(program, name)) });
    for (const unit of [0, 1]) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, unit ? gl.CLAMP_TO_EDGE : gl.MIRRORED_REPEAT);
      for (const size of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, size, unit ? gl.NEAREST : gl.LINEAR);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, flowers);
    gl.uniform1i(at.uFlowers, 0);
    gl.uniform1i(at.uLetters, 1);
    gl.uniform1f(at.uCount, LETTERS.length);
    resize();
    paint();
  }

  function resize() {
    ratio = Math.min(devicePixelRatio || 1, 2);
    readScroll();
    cell = CELL.map((side) => Math.round(side * ratio));
    canvas.width = Math.round(innerWidth * ratio);
    canvas.height = Math.round(innerHeight * ratio);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(at.uSize, canvas.width, canvas.height);
    gl.uniform2f(at.uCell, ...cell);
    gl.activeTexture(gl.TEXTURE1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, drawLetters(cell));
    gl.uniform1f(at.uCalm, innerWidth > 760 ? 0.34 : 0.45);
    draw();
  }

  function paint() {
    gl.uniform3f(at.uInk, ...readColor("--ink"));
    gl.uniform3f(at.uBlue, ...readColor("--blue"));
    const strength = Number(getComputedStyle(document.documentElement).getPropertyValue("--flowers")) || 0.4;
    gl.uniform1f(at.uStrength, innerWidth > 860 ? strength : strength * 0.5); // on a phone the words lie over all of it
    draw();
  }

  const pointer = { x: -9999, y: -9999, wantX: -9999, wantY: -9999 };
  let time = 40; // the first frame is already in the middle of the movement
  let before = 0;
  let frame = 0;
  function draw() {
    if (gl.isContextLost()) return;
    gl.uniform1f(at.uTime, time);
    gl.uniform1f(at.uScroll, scrolled);
    gl.uniform2f(at.uPointer, pointer.x * ratio, pointer.y * ratio);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function tick(now) {
    frame = requestAnimationFrame(tick);
    if (now - before < FRAME) return;
    time += Math.min((now - before) / 1000, 0.1);
    before = now;
    pointer.x += (pointer.wantX - pointer.x) * 0.14;
    pointer.y += (pointer.wantY - pointer.y) * 0.14;
    draw();
  }
  function update() {
    cancelAnimationFrame(frame);
    draw();
    if (!document.hidden && !still.matches) frame = requestAnimationFrame(tick);
  }

  setUp();
  addEventListener("pointermove", (event) => {
    if (pointer.wantX < -999) [pointer.x, pointer.y] = [event.clientX, event.clientY];
    [pointer.wantX, pointer.wantY] = [event.clientX, event.clientY];
  }, { passive: true });
  addEventListener("resize", () => {
    resize();
    paint();
  });
  addEventListener("scroll", () => {
    readScroll();
    if (still.matches) draw();
  }, { passive: true });
  addEventListener("pw:theme", paint);
  document.addEventListener("visibilitychange", update);
  still.addEventListener("change", update);
  canvas.addEventListener("webglcontextlost", (event) => event.preventDefault());
  canvas.addEventListener("webglcontextrestored", setUp);
  update();
}
