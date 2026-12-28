// The garden at the end of the page: a meadow (tools/flowers/garden.py) in letters. It grows when it is seen for the
// first time and stays. It sways a little, and leans away from the pointer. It stands in front of the warden and never takes the pointer.
import { still } from "../motion.js";
import { isTinting } from "../tint.js";
import gardenUrl from "./garden.webp";
import { drawGl, loadPicture, openGl, readColor, resizeGl, setUpGl } from "./glyphs.js";

const CELL = [6, 10]; // CSS pixels
const FRAME = 1000 / 24;
const GROWS = 2.4; // seconds
const NARROW = 860; // px: here he is only a shadow behind the words, so the garden is quieter too

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uPicture, uLetters;
uniform vec2 uSize, uCell, uPointer;
uniform float uTime, uScale, uCount, uStrength, uGrown;
uniform vec3 uInk, uBlue;
out vec4 color;

float random(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  vec2 pixel = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y);
  vec2 cell = floor(pixel / uCell);
  vec2 middle = (cell + .5) * uCell;
  float x = middle.x / uSize.y; // in heights of the garden, so it is never stretched
  float high = 1. - middle.y / uSize.y;

  // The higher, the more it sways; under the pointer it gives way.
  vec2 gap = (middle - uPointer) / uScale;
  float near = exp(-dot(gap, gap) / 9000.);
  float lean = (.012 * sin(uTime * .8 + x * 3.) + .006 * sin(uTime * 1.9 + x * 11.) + near * .05 * sign(gap.x)) * high * high * 2.;
  float light = texture(uPicture, vec2((x - uSize.x / uSize.y * .5 - lean) / 4. + .5, 1. - high)).r;

  // Growing: from the ground up, each spot at a pace of its own.
  float tall = uGrown * (1.1 + .5 * random(vec2(floor(x * 16.), 3.)));
  light *= 1. - smoothstep(tall - .1, tall, high + .1);

  light = pow(light, .62); // stems and grass are dark in the picture, letters need more
  float wave = .5 + .5 * sin(x * 3.4 - uTime * .7 + high * 3.);
  float glow = light * (.72 + .28 * wave) + near * light * .5;
  float index = light < .2 ? 0. : floor(clamp(glow * 1.1 + (random(cell + floor(uTime * 2. + random(cell) * 20.)) - .5) * .08, 0., 1.) * (uCount - 1.) + .5);
  vec2 inside = fract(pixel / uCell);
  float letter = texture(uLetters, vec2((index + inside.x) / uCount, inside.y)).a;
  vec3 tint = mix(uBlue, uInk, smoothstep(.55, .9, glow));
  float alpha = letter * clamp(.3 + glow, 0., 1.) * uStrength;
  color = vec4(tint * alpha, alpha);
}`;

export async function startGarden(canvas) {
  const gl = openGl(canvas);
  if (!gl) return;
  const picture = await loadPicture(gardenUrl);

  let at = {};
  let ratio = 1;
  let time = 20;
  let before = 0;
  let frame = 0;
  let seen = false;
  let grown = 0; // 0 to 1, never back
  let box = { left: 0, top: 0 };
  const pointer = { x: -9999, y: -9999 };

  function draw() {
    if (gl.isContextLost()) return;
    gl.uniform1f(at.uTime, time);
    gl.uniform1f(at.uGrown, still.matches ? 1 : 1 - (1 - grown) ** 2);
    gl.uniform2f(at.uPointer, (pointer.x - box.left) * ratio, (pointer.y - box.top) * ratio);
    drawGl(gl);
  }
  function paint() {
    gl.uniform3f(at.uInk, ...readColor("--ink"));
    gl.uniform3f(at.uBlue, ...readColor("--blue"));
    draw();
  }
  function resize() {
    box = canvas.getBoundingClientRect();
    ratio = resizeGl(gl, at, [canvas.clientWidth, canvas.clientHeight], CELL);
    gl.uniform1f(at.uStrength, innerWidth > NARROW ? 0.85 : 0.6);
    draw();
  }
  function setUp() {
    at = setUpGl(gl, FRAGMENT, picture);
    resize();
    paint();
  }
  function tick(now) {
    frame = requestAnimationFrame(tick);
    if (now - before < FRAME) return;
    const seconds = Math.min((now - before) / 1000, 0.1);
    before = now;
    time += seconds;
    grown = Math.min(grown + seconds / GROWS, 1);
    if (isTinting()) paint();
    draw();
  }
  function update() {
    cancelAnimationFrame(frame);
    if (seen && still.matches) grown = 1;
    if (seen) draw();
    if (seen && !document.hidden && !still.matches) frame = requestAnimationFrame(tick);
  }

  setUp();
  new IntersectionObserver(([entry]) => {
    seen = entry.intersectionRatio > 0.2; // not already at its first blade
    box = canvas.getBoundingClientRect();
    update();
  }, { threshold: [0, 0.21] }).observe(canvas);
  new ResizeObserver(resize).observe(canvas);
  addEventListener("pointermove", ({ clientX, clientY }) => Object.assign(pointer, { x: clientX, y: clientY }), { passive: true });
  addEventListener("scroll", () => {
    if (seen) box = canvas.getBoundingClientRect();
  }, { passive: true });
  addEventListener("pw:theme", paint);
  document.addEventListener("visibilitychange", update);
  still.addEventListener("change", update);
  canvas.addEventListener("webglcontextlost", (event) => event.preventDefault());
  canvas.addEventListener("webglcontextrestored", setUp);
}
