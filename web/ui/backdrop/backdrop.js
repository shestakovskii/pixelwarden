// What is behind the page, drawn as letters that shimmer: flowers (a small grey picture, tools/flowers/build.py) or one of the
// others, which are only worked out.
import { colourOf } from "../colour.js";
import { drawing } from "../dom.js";
import { createPace, still } from "../motion.js";
import { RING_LIFE, ringOfNow } from "../presses.js";
import { BACKDROPS } from "../profile/things.js";
import flowersUrl from "./flowers.webp";
import { drawGl, loadPicture, openGl, resizeGl, setUpGl } from "./glyphs.js";

const CELL = [8, 13]; // CSS pixels
const FRAME = 36; // ms: with the next picture of the screen that makes 20 to 24 a second
const RINGS = 8; // that can be seen at once
const CALM = 40; // the second of its own time that is seen while nothing moves

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uPicture, uLetters;
uniform vec2 uSize, uCell, uPointer;
uniform float uTime, uScale, uWide, uCount, uStrength, uCalm, uEven; // uEven: the words take the whole width
uniform vec4 uKind, uMore; // how much of each background, in the order of BACKDROPS; together 1
uniform vec3 uInk, uBlue, uQuiet;
uniform vec4 uRings[${RINGS}]; // a press: where, how many seconds ago, and how many px its ring runs
out vec4 color;

float random(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

// A book of entries, three rows apart. As on the network, every five seconds a new line comes in at the bottom.
float ledger(vec2 cell) {
  float row = mod(cell.y + 3. * floor(uTime / 5.), 600.); // small numbers stay exact on a page that is open for days
  if (mod(row, 3.) > .5) return 0.;
  float entry = floor(cell.x / 11.);
  return mod(cell.x, 11.) > 8.5 || random(vec2(entry + 5., row)) < .4 ? 0. : .4 + .5 * random(vec2(cell.x, row));
}
// Drops with a tail, each column at a speed of its own.
float rain(vec2 cell) {
  float own = random(vec2(cell.x, 1.));
  if (own < .55) return 0.;
  float behind = mod(uTime * (5. + 9. * own) + random(vec2(cell.x, 2.)) * 60. - cell.y, 60.);
  return max(1. - behind / (8. + 14. * random(vec2(cell.x, 3.))), 0.);
}
// Lines of water, one under the other.
float waves(vec2 at) {
  float line = .5 + .5 * sin(at.y * 34. + 1.5 * sin(at.x * 7. + uTime * .5) + .6 * sin(at.x * 15. - uTime * .35) - uTime * .4);
  return pow(line, 6.) * .85;
}
// Circles around him, pressed flat and leaning, with something on its way along each.
float orbit(vec2 middle) {
  vec2 from = (middle - uSize * vec2(uWide > .5 ? .72 : .5, .5)) / uSize.y;
  vec2 way = vec2(from.x * .94 - from.y * .34, (from.x * .34 + from.y * .94) * 2.4);
  float far = length(way);
  float cell = uCell.y / uSize.y * length(vec2(way.x, way.y * 2.4)) / max(far, .001);
  float light = 0.;
  for (int i = 0; i < 4; i++) {
    float ring = .42 + .26 * float(i) + .02 * float(i * i - i);
    float gap = abs(far - ring);
    float angle = atan(way.y, way.x) - uTime * .16 / ring - float(i) * 2.1;
    float body = abs(mod(angle + 3.14159, 6.28318) - 3.14159) * ring;
    light = max(light, .65 * step(gap, cell * .55));
    light = max(light, step(gap, cell * 1.3) * smoothstep(.07, .02, body));
  }
  return light;
}

void main() {
  vec2 pixel = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y);
  vec2 cell = floor(pixel / uCell);
  vec2 middle = (cell + .5) * uCell;

  // The picture covers the window. It stays where it is while the page turns.
  vec2 at = middle / uSize;
  float wide = uSize.x / uSize.y / (16. / 9.);
  vec2 cover = wide > 1. ? vec2(1., 1. / wide) : vec2(wide, 1.);
  vec2 uv = (at - .5) * cover * .9 + .5;
  uv += .0035 * vec2(sin(uv.y * 14. + uTime * .7), cos(uv.x * 12. + uTime * .55)); // petals sway
  float seed = random(cell);
  // Stars: few, each with a size and a rhythm of its own.
  float star = step(.982, seed) * (.35 + .65 * random(cell + 11.)) * (.7 + .3 * sin(uTime * (.4 + random(cell + 7.) * 1.1) + random(cell + 3.) * 40.));
  // The grid: thin lines with brighter crossings, and a slow light over it.
  vec2 square = mod(cell, vec2(13., 8.));
  float lines = max(step(square.x, .5), step(square.y, .5));
  float net = lines * (.2 + .22 * sin(at.x * 5. + at.y * 6. - uTime * .5)) + step(square.x + square.y, .5) * .45;
  float light = texture(uPicture, uv).r * uKind.x + star * uKind.y + max(net, 0.) * uKind.z;
  if (uMore.x > .002) light += ledger(cell) * uMore.x;
  if (uMore.y > .002) light += rain(cell) * uMore.y;
  if (uMore.z > .002) light += waves(at) * uMore.z;
  if (uMore.w > .002) light += orbit(middle) * uMore.w;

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
    float gap = (distance(middle, uRings[i].xy) / uScale - uRings[i].w * (1. - pow(1. - share, 2.))) / 34.;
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
  open = mix(open, .16 + .3 * abs(at.x - .5), uEven);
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
  // The other backdrops need no picture: without it only the flowers are missing.
  const flowers = await loadPicture(flowersUrl).catch((error) => {
    console.warn(`The flowers are off: ${error.message}`);
    return drawing(1, 1);
  });

  let at = {};
  let ratio = 1;
  function setUp() {
    at = setUpGl(gl, FRAGMENT, flowers);
    resize();
    paint();
  }

  function resize() {
    ratio = resizeGl(gl, at, [innerWidth, innerHeight], CELL);
    gl.uniform1f(at.uCalm, innerWidth > 760 ? 0.26 : 0.4);
    gl.uniform1f(at.uWide, innerWidth > 760 ? 1 : 0);
    draw();
  }

  function paint() {
    gl.uniform3f(at.uInk, ...colourOf("--ink"));
    gl.uniform3f(at.uBlue, ...colourOf("--blue"));
    gl.uniform3f(at.uQuiet, ...colourOf("--flowers-quiet"));
    const strength = Number(getComputedStyle(document.documentElement).getPropertyValue("--flowers")) || 0.4;
    gl.uniform1f(at.uStrength, innerWidth > 860 ? strength : strength * 0.5); // on a phone the words lie over all of it
    draw();
  }

  let kind = BACKDROPS.indexOf(first);
  const shares = BACKDROPS.map((_, i) => (i === kind ? 1 : 0));
  const pointer = { x: -9999, y: -9999, wantX: -9999, wantY: -9999 };
  let rings = []; // { x, y, reach, start } newest last
  let time = CALM; // the first frame is already in the middle of the movement
  let before = 0;
  let even = 0;
  const isWide = () => (document.documentElement.hasAttribute("data-loose") ? 1 : 0);
  const pace = createPace();
  function draw() {
    if (gl.isContextLost()) return;
    gl.uniform4f(at.uKind, ...shares.slice(0, 4));
    gl.uniform4f(at.uMore, ...shares.slice(4));
    gl.uniform1f(at.uTime, time);
    gl.uniform1f(at.uEven, even);
    gl.uniform2f(at.uPointer, pointer.x * ratio, pointer.y * ratio);
    rings = rings.filter(({ start }) => time - start < RING_LIFE);
    const values = new Float32Array(RINGS * 4).fill(-1);
    rings.forEach(({ x, y, start, reach }, i) => values.set([x * ratio, y * ratio, time - start, reach], i * 4));
    gl.uniform4fv(at.uRings, values);
    drawGl(gl);
  }
  function tick(now) {
    pace.next(tick, FRAME, now);
    const seconds = Math.min((now - before) / 1000, 0.1);
    time += seconds;
    before = now;
    even += (isWide() - even) * Math.min(seconds * 5, 1);
    shares.forEach((share, i) => (shares[i] += ((i === kind ? 1 : 0) - share) * Math.min(seconds * 5, 1)));
    pointer.x += (pointer.wantX - pointer.x) * 0.14;
    pointer.y += (pointer.wantY - pointer.y) * 0.14;
    draw();
  }
  function update() {
    pace.stop();
    if (still.matches) {
      // The calm look: always the same picture, with no light around the pointer and no ring on its way.
      rings = [];
      even = isWide();
      time = CALM;
      Object.assign(pointer, { x: -9999, y: -9999 });
      shares.forEach((_, i) => (shares[i] = i === kind ? 1 : 0));
    }
    draw();
    if (!document.hidden && !still.matches) pace.next(tick);
  }

  setUp();
  addEventListener("pointermove", (event) => {
    if (pointer.wantX < -999) [pointer.x, pointer.y] = [event.clientX, event.clientY];
    [pointer.wantX, pointer.wantY] = [event.clientX, event.clientY];
  }, { passive: true });
  function press() {
    const ring = ringOfNow();
    if (ring && !still.matches) rings = [...rings, { ...ring, start: time }].slice(-RINGS);
  }
  // A finger that lands to scroll is not a press, so touch waits for the click.
  addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "touch" && event.button === 0) press();
  }, { passive: true });
  addEventListener("click", (event) => {
    if (event.pointerType === "touch") press();
  }, { passive: true });
  addEventListener("resize", () => {
    resize();
    paint();
  });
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
