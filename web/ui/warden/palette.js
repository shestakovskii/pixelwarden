// Turns the page's CSS variables into the warden's colours.
const FALLBACK = { "--brand-1": "#3557ff", "--brand-2": "#a35bff", "--accent": "#ff7a4d", "--danger": "#d92d20", "--bg": "#ffffff" };

const mix = (a, b, share) => a.map((value, i) => value + (b[i] - value) * share);
const luminance = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const WHITE = [1, 1, 1];
const NIGHT = [0.05, 0.06, 0.16];

let probe;
/** Any CSS colour to [r, g, b] from 0 to 1, or null when it is not a colour. */
export function parseColor(text) {
  if (!text || !CSS.supports("color", text)) return null;
  probe ??= new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = text;
  probe.fillRect(0, 0, 1, 1);
  return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3).map((value) => value / 255);
}

/** tones: for every tone name its shadow side and its light side. */
export function readPalette(element, tones, ownColor) {
  const style = getComputedStyle(element);
  const read = (name) => parseColor(style.getPropertyValue(name).trim()) ?? parseColor(FALLBACK[name]);
  const dark = luminance(read("--bg")) < 0.4;
  const own = parseColor(ownColor);
  const one = own ? mix(own, NIGHT, 0.35) : read("--brand-1");
  const two = own ? mix(own, WHITE, 0.15) : read("--brand-2");
  const accent = read("--accent");
  const deep = mix(one, NIGHT, dark ? 0.45 : 0.6);
  const cloth = mix(one, NIGHT, dark ? 0.55 : 0.72);
  const ink = mix(NIGHT, one, dark ? 0.3 : 0.12);
  const pale = mix(WHITE, two, 0.12);

  const pairs = {
    skin: [one, two],
    hair: [ink, deep],
    hairLight: [deep, mix(deep, two, 0.35)],
    brow: [ink, ink],
    mouth: [ink, deep],
    uniform: [cloth, mix(cloth, two, 0.25)],
    trim: [one, mix(two, WHITE, 0.25)],
    badge: [accent, mix(accent, WHITE, 0.15)],
    eye: [WHITE, WHITE],
    pupil: [NIGHT, NIGHT],
    glint: [WHITE, WHITE],
    hat: [ink, mix(cloth, two, 0.18)],
    hatBand: [one, two],
    frame: [ink, mix(ink, two, 0.2)],
    lens: [ink, mix(deep, two, 0.4)],
    metal: [mix(WHITE, two, 0.4), WHITE],
    scarf: [accent, accent],
    scarfStripe: [mix(accent, WHITE, 0.7), mix(accent, WHITE, 0.85)],
    tux: [ink, mix(ink, two, 0.12)],
    satin: [mix(ink, one, 0.35), mix(ink, two, 0.45)],
    shirt: [mix(pale, one, 0.2), WHITE],
    space: [mix(pale, one, 0.42), WHITE],
    spaceTrim: [one, two],
    light: [mix(two, WHITE, 0.75), WHITE],
  };
  return {
    dark,
    danger: read("--danger"),
    rim: mix(two, WHITE, 0.35),
    shadow: tones.map((name) => pairs[name][0]),
    lit: tones.map((name) => pairs[name][1]),
  };
}
