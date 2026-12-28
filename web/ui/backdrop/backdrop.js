// The flowers behind the page: a small grey picture (tools/flowers/build.py) drawn as letters that shimmer.
import { still } from "../motion.js";
import { BACKDROPS } from "../profile/things.js";
import { isTinting } from "../tint.js";
import flowersUrl from "./flowers.webp";
import { drawGl, loadPicture, openGl, readColor, resizeGl, setUpGl } from "./glyphs.js";

const CELL = [8, 13]; // CSS pixels
const FRAME = 1000 / 24;
const RINGS = 5; // presses that can be seen at once
const RING_LIFE = 1.7; // seconds

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uPicture, uLetters;
uniform vec2 uSize, uCell, uPointer;
uniform float uTime, uScale, uWide, uCount, uStrength, uScroll, uCalm;
uniform vec4 uKind; // how much of the flowers, the stars, the grid and nothing at all; together 1
uniform vec3 uInk, uBlue, uQuiet;
uniform vec3 uRings[${RINGS}]; // a press: where, and how many seconds ago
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
  float seed = random(cell);
  // Stars: few, each with a size and a rhythm of its own. They pass slower than the page.
  vec2 far = floor(cell + vec2(0., uScroll * 14.));
  float star = step(.982, random(far)) * (.35 + .65 * random(far + 11.)) * (.7 + .3 * sin(uTime * (.4 + random(far + 7.) * 1.1) + random(far + 3.) * 40.));
  // The grid: thin lines with brighter crossings, and a slow light over it.
  vec2 square = mod(cell + vec2(0., floor(uScroll * 6.)), vec2(13., 8.));
  float lines = max(step(square.x, .5), step(square.y, .5));
  float net = lines * (.2 + .22 * sin(at.x * 5. + at.y * 6. - uTime * .5)) + step(square.x + square.y, .5) * .45;
  float light = texture(uPicture, uv).r * uKind.x + star * uKind.y + max(net, 0.) * uKind.z;

  // Two slow waves run over the flowers: one lifts the light, the other the colour.
  float wave = .5 + .5 * sin(at.x * 7. + at.y * 4. - uTime * .55 + light * 2.5);
  float tide = .5 + .5 * sin(at.x * 5. - at.y * 9. + uTime * .37);
  float near = exp(-dot(middle - uPointer, middle - uPointer) / 26000.);
  float spark = step(.985, random(cell + floor(uTime * 1.5 + seed * 9.))) * step(.08, light);
  // A press sends a ring through the letters, also where there is no flower.
  float ring = 0.;
  for (int i = 0; i < ${RINGS}; i++) {
    float age = uRings[i].z;
    if (age < 0.) continue;
    float share = age / ${RING_LIFE.toFixed(1)};
    float gap = (distance(middle, uRings[i].xy) / uScale - 640. * (1. - pow(1. - share, 2.))) / 34.;
    ring += (exp(-gap * gap) + .35 * exp(-(gap + 3.2) * (gap + 3.2))) * (1. - share);
  }
  ring = min(ring, 1.);
  float glow = light * (.5 + .5 * wave) + near * light * .7 + spark * .4 + ring * (.27 + light * .42);

  float index = clamp(glow * 1.15 + (random(cell + floor(uTime * 2. + seed * 20.)) - .5) * .12, 0., 1.);
  index = light < .03 && ring < .08 ? 0. : floor(index * (uCount - 1.) + .5);
  vec2 inside = fract(pixel / uCell);
  float letter = texture(uLetters, vec2((index + inside.x) / uCount, inside.y)).a;

  // Quiet under the words on the left, clearer around him.
  float open = smoothstep(.36, .62, at.x);
  float place = mix(uCalm, 1., open) * smoothstep(0., .07, at.y);
  place = max(place, ring * .5) * (1. + ring * .65);
  vec3 tint = mix(uBlue, uInk, smoothstep(.45, .95, tide * .6 + glow * .55));
  tint = mix(tint, uBlue, ring * .42);
  tint = mix(uQuiet, tint, max(uWide > .5 ? open : .25, ring * .5));
  float alpha = letter * clamp(.25 + glow, 0., 1.) * place * uStrength;
  color = vec4(tint * alpha, alpha);
}`;

/** first: a name from BACKDROPS, see profile/things.js. Gives back show(name): one goes over into the other. */
export async function startBackdrop(canvas, first) {
  const gl = openGl(canvas);
  if (!gl) return null;
  const flowers = await loadPicture(flowersUrl);

  let at = {};
  // Kept here, because asking the page for them in every frame makes it lay itself out again.
  let ratio = 1;
  let scrolled = 0;
  const readScroll = () => (scrolled = scrollY / innerHeight);
  function setUp() {
    at = setUpGl(gl, FRAGMENT, flowers);
    resize();
    paint();
  }

  function resize() {
    readScroll();
    ratio = resizeGl(gl, at, [innerWidth, innerHeight], CELL);
    gl.uniform1f(at.uCalm, innerWidth > 760 ? 0.26 : 0.4);
    gl.uniform1f(at.uWide, innerWidth > 760 ? 1 : 0);
    draw();
  }

  function paint() {
    gl.uniform3f(at.uInk, ...readColor("--ink"));
    gl.uniform3f(at.uBlue, ...readColor("--blue"));
    gl.uniform3f(at.uQuiet, ...readColor("--flowers-quiet"));
    const strength = Number(getComputedStyle(document.documentElement).getPropertyValue("--flowers")) || 0.4;
    gl.uniform1f(at.uStrength, innerWidth > 860 ? strength : strength * 0.5); // on a phone the words lie over all of it
    draw();
  }

  let kind = BACKDROPS.indexOf(first);
  const shares = BACKDROPS.map((_, i) => (i === kind ? 1 : 0));
  const pointer = { x: -9999, y: -9999, wantX: -9999, wantY: -9999 };
  let rings = []; // { x, y, start } newest last
  let time = 40; // the first frame is already in the middle of the movement
  let before = 0;
  let frame = 0;
  function draw() {
    if (gl.isContextLost()) return;
    gl.uniform4f(at.uKind, ...shares);
    gl.uniform1f(at.uTime, time);
    gl.uniform1f(at.uScroll, scrolled);
    gl.uniform2f(at.uPointer, pointer.x * ratio, pointer.y * ratio);
    rings = rings.filter(({ start }) => time - start < RING_LIFE);
    const values = new Float32Array(RINGS * 3).fill(-1);
    rings.forEach(({ x, y, start }, i) => values.set([x * ratio, y * ratio, time - start], i * 3));
    gl.uniform3fv(at.uRings, values);
    drawGl(gl);
  }
  function tick(now) {
    frame = requestAnimationFrame(tick);
    if (now - before < FRAME) return;
    const seconds = Math.min((now - before) / 1000, 0.1);
    time += seconds;
    before = now;
    shares.forEach((share, i) => (shares[i] += ((i === kind ? 1 : 0) - share) * Math.min(seconds * 5, 1)));
    if (isTinting()) paint();
    pointer.x += (pointer.wantX - pointer.x) * 0.14;
    pointer.y += (pointer.wantY - pointer.y) * 0.14;
    draw();
  }
  function update() {
    cancelAnimationFrame(frame);
    if (still.matches) rings = []; // or the last one would stand on the page
    draw();
    if (!document.hidden && !still.matches) frame = requestAnimationFrame(tick);
  }

  setUp();
  addEventListener("pointermove", (event) => {
    if (pointer.wantX < -999) [pointer.x, pointer.y] = [event.clientX, event.clientY];
    [pointer.wantX, pointer.wantY] = [event.clientX, event.clientY];
  }, { passive: true });
  function press({ clientX, clientY }) {
    if (!still.matches) rings = [...rings, { x: clientX, y: clientY, start: time }].slice(-RINGS);
  }
  // A finger that lands to scroll is not a press, so touch waits for the click.
  addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "touch" && event.button === 0) press(event);
  }, { passive: true });
  addEventListener("click", (event) => {
    if (event.pointerType === "touch") press(event);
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
  return (name) => {
    kind = BACKDROPS.indexOf(name);
    if (!still.matches) return;
    shares.forEach((_, i) => (shares[i] = i === kind ? 1 : 0));
    draw();
  };
}
