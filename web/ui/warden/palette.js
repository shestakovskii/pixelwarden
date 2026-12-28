// Turns the page's CSS variables into the colours of the warden and his clothes.
const FALLBACK = { "--blue": "#4c82ff", "--danger": "#ff6b6b", "--ink": "#f2f3f5", "--bg": "#000000" };

const mix = (a, b, share) => a.map((value, i) => value + (b[i] - value) * share);
const WHITE = [1, 1, 1];
const NIGHT = [0.03, 0.035, 0.05];
const COAL = [0.1, 0.105, 0.125];
const ASH = [0.3, 0.315, 0.36];

let probe;
const parsed = new Map(); // reading a pixel is slow, and the same few colours are asked for again and again
/** Any CSS colour to [r, g, b] from 0 to 1, or null when it is not a colour. */
function parseColor(text) {
  if (!parsed.has(text)) parsed.set(text, parse(text));
  return parsed.get(text);
}
function parse(text) {
  if (!text || !CSS.supports("color", text)) return null;
  probe ??= new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = text;
  probe.fillRect(0, 0, 1, 1);
  return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3).map((value) => value / 255);
}

/** tones: for every tone name its shadow side and its light side. colour: [on black, on white] instead of the page's blue. */
export function readPalette(element, tones, colour = null) {
  const style = getComputedStyle(element);
  const read = (name) => parseColor(style.getPropertyValue(name).trim()) ?? parseColor(FALLBACK[name]);
  const light = read("--bg")[0] > 0.5;
  const blue = colour ? parseColor(colour[light ? 1 : 0]) : read("--blue");
  const deep = mix(blue, NIGHT, 0.55);

  const pairs = {
    badge: [blue, mix(blue, WHITE, 0.2)],
    hat: [COAL, ASH],
    hatBand: [deep, blue],
    frame: [mix(ASH, WHITE, 0.35), WHITE],
    lens: [NIGHT, blue],
    metal: [mix(ASH, WHITE, 0.5), WHITE],
    scarf: [deep, blue],
    scarfStripe: [mix(ASH, WHITE, 0.45), WHITE],
    tux: [NIGHT, mix(COAL, ASH, 0.55)],
    satin: [COAL, mix(ASH, WHITE, 0.15)],
    shirt: [mix(ASH, WHITE, 0.45), WHITE],
    space: [mix(ASH, WHITE, 0.3), WHITE],
    spaceTrim: [deep, blue],
    light: [mix(blue, WHITE, 0.7), WHITE],
    gold: [[0.36, 0.2, 0.03], [1, 0.8, 0.34]],
  };
  return {
    blue,
    danger: read("--danger"),
    ink: read("--ink"),
    page: read("--bg"),
    light,
    shadow: tones.map((name) => pairs[name][0]),
    lit: tones.map((name) => pairs[name][1]),
  };
}
