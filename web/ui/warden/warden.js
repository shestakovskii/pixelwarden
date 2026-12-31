// PixelWarden: a faceless guard made of dust who watches the pointer and acts out what the page tells.
import { TURN, createPace, still } from "../motion.js";
import { ringOfNow, timeTo, wayAfter } from "../presses.js";
import { EFFECTS } from "./figure.js";
import { createFlat, iconSize, paintIcon } from "./flat.js";
import { loadModel, RING, SLOTS, UNDER_RING } from "./model.js";
import { readPalette } from "./palette.js";
import { createPlanet } from "./planet.js";
import { createPokes } from "./pokes.js";
import { Spring } from "./spring.js";

const YAW = 0.78;
const PITCH_UP = 0.36;
const PITCH_DOWN = 0.26;
const LEAN = 0.07;
const HEAD_DELAY = 120;
const BODY_DELAY = 240;
const REST = 14_000; // ms without the pointer until he looks around by himself
const GLANCE = [4200, 9000]; // ms from one look of his own to the next
const GLANCE_MS = 1500; // he turns slowly when nobody asks him to
const SHY = 2500; // ms: when the page opens he looks straight ahead at least this long...
const NOTICE = 1800; // ...and then takes up the pointer slowly
const DEAD = 14; // px: a hand that rests on the mouse trembles, that is no reason to turn
const MORPH = TURN + 60; // ms: he comes apart and together again while the page turns
const COLOURS = 9; // per second, how fast new colours come
const REACTION = { ok: 950, held: 1500, refused: 1100, harm: 1100 };
const ROW = 700; // ms from one press to the next that still belong together
const STARTLE = [0, 0.35, 1]; // by the presses in a row: so strongly what drifts by flies away from there
const BAND = 90; // so far a band of light runs over him, as in scene.js...
const BAND_MS = 1150; // ...and it is over the end of him by then, although the ring outside slows down and stops
const FACE = { y: 5, radius: 15 }; // his outline, roughly: a head...
const HEART = [0, -34, 14]; // the middle of his chest
const CHEST = { side: 27, top: -22, low: -60 }; // ...and shoulders
const CONTROLS = "a, button, input, textarea, summary, label, [role=button], [role=tab], dialog, .panel, #notices, #studio, #map";
const WORD = "warden";
const TAPS = 5;
const QUICK = 10; // ms between two pictures of him at least: more than 60 to 80 a second nobody sees...
const CALM = 28; // ...and while he only breathes, 30 are enough
const CALM_AFTER = 3000; // ms without a pointer, a key or a scroll
const CALM_CLOCK = 20; // the second of his own time that is seen while nothing moves
const SLEEPY = 60_000; // without a pointer or a key

/**
 * What he does in each part of the page. He minds the pointer everywhere alike, or his gaze would jump with every new
 * page; only asleep he does not: look is where his head goes then.
 */
const MOODS = {
  idle: {},
  listening: { ripple: 0.35 },
  scanning: { scan: 1 },
  earth: { globe: 1 },
  guarding: { orbit: 1 },
  fading: { scatter: 1 },
  reading: { read: 1 },
  speaking: { ripple: 1 },
  garden: {},
  portrait: { halo: 1 },
  working: { stream: 1 },
  asleep: { sleep: 1, look: [0.12, -0.5] },
  // He is not on this page: his grains are strewn over all of it, in one of two shapes.
  dust: { dust: 1, form: 0 },
  stream: { dust: 1, form: 1 },
  // The same, thin and even over the whole window: for the pages that are full of something else.
  veil: { dust: 1, veil: 1 },
  // Not here at all: the page lets him fade out where he stands, see setAway.
  none: {},
};
const LOOSE = ["dust", "stream", "veil"];
const GONE = ["earth", "none", ...LOOSE]; // nobody to dress or to touch
const NARROW = 860; // px: here he stands behind the words, except on the first page and while he is dressed
const FADE = 240; // ms: as #stage in styles/warden.css
const APART = ["idle", "asleep", "portrait"];
const BARE = 27; // the top of the picture when he wears no hat
const ROUND = 0.3; // so much of the Earth, and it is still seen as a globe
const HEAD_TOP = 26; // with the grains that hang over it
const TOUCH_SLACK = 12; // px around a cube that still count as the cube
const WHOLE_PAGE = "display:block;position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
const IN_BOX = "display:block;width:100%;height:100%;pointer-events:none";

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);

function hasWebGL() {
  try {
    const context = document.createElement("canvas").getContext("webgl2");
    context?.getExtension("WEBGL_lose_context")?.loseContext();
    return Boolean(context);
  } catch {
    return false;
  }
}

function addCanvas(parent, style) {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = style;
  parent.append(canvas);
  return canvas;
}

/** How he stands in a picture. */
const STILL = {
  head: [-0.3, -0.04, 0.03], body: [-0.12, 0, 0], lamp: [-0.5, 0.35, 0.7], breath: 0, time: 20, spin: 0, tilt: 0, mark: [0, 0, 1, 0],
  effects: Object.fromEntries(EFFECTS.map((name) => [name, 0])), danger: 0, wave: 0, waveAt: [0, 2, 16], morph: 0, whole: 0, form: 0, veil: 0, seeThrough: false,
};

/**
 * container: his place on the page. stage: the layer over the whole window that he and the things move in.
 * world: the grid and the places of the map, for the time when he is the Earth; longitude: which side it shows.
 * outfit: what he wears from the start, by slot. colours: the lights he can have, by name, see things.js.
 * canHave(name): may this thing drift by? often(name): how often, compared with the others. rarityOf(name): how rare it is.
 * onWear(slot, value or null): the visitor dressed or undressed him by hand.
 * onDrop(slot, value, x, y): a thing was let go there; true when the page has taken it.
 * seek(slot, value, x, y): the place of the page that draws a thing out of the hand there, or null.
 * floor(): the lowest line of the window that is his; what falls breaks there.
 * onTop(y): the line of the window where he, his hat or the Earth begins.
 * onPop(x, y): a piece of clothing has just appeared at this point of the page.
 * hasSecret(): is there still a secret behind quick touches? It is found only once.
 * onTaps(left): he was touched; that many touches are left until the secret.
 * onPoke(signs, ms): he was pressed so often that something happens to him; signs: what the name plate says to it.
 * wayOfPress(): how the page answers quick presses now, see WAYS in pokes.js.
 * onTurn(longitude, latitude, led): the Earth shows this side now; led: because somebody has turned it, not by itself.
 * isWhole(outfit): are these clothes a whole set? It changes him a little.
 */
export async function createWarden(container, {
  stage, world, longitude = 0, seeThrough = false, outfit: first = {}, colours = {}, canHave = () => true, often = () => 1, rarityOf = () => "common",
  onWear = () => {}, onDrop = () => false, seek = () => null, onPop = () => {}, hasSecret = () => true, onTaps = () => {}, onPoke = () => {}, wayOfPress = () => "blast", onTurn = () => {}, onTop = () => {}, floor = () => innerHeight, isWhole = () => false,
}) {
  const model = await loadModel();
  const outfit = Object.fromEntries(SLOTS.map((slot) => [slot, first[slot] || null]));
  const listen = (target, name, handler, extra) => target.addEventListener(name, handler, extra);

  let onSecret = null;
  let canvas = addCanvas(stage, WHOLE_PAGE);
  let view = null;
  let clothes = null;
  if (hasWebGL()) {
    try {
      const [{ createScene }, { createClothes }] = await Promise.all([import("./scene.js"), import("./clothes.js")]);
      view = createScene(canvas, model.tones.length, world);
      clothes = createClothes({ view, model, canHave, often, rarityOf, onWear, onPop, onDrop, seek, floor });
    } catch (error) {
      console.warn("Warden: 3D is not available, showing a still picture.", error);
      view = clothes = null;
      canvas.remove();
      canvas = null;
    }
  }
  // The still picture: instead of 3D, or while the graphics driver has lost it.
  const createSpare = () => {
    const spare = addCanvas(container, IN_BOX);
    return { canvas: spare, view: createFlat(spare) };
  };
  if (!view) canvas?.remove();
  let flat = view ? null : createSpare();

  // --- Looks ---
  const chosen = new Map();
  /** Some of the cubes of a thing, always the same list for the same question. */
  function cubesOf(name, which, keep) {
    const key = `${name} ${which}`;
    if (!chosen.has(key)) chosen.set(key, model.cubesOf(name).filter(keep));
    return chosen.get(key);
  }
  const pieces = (look = outfit) => {
    const hidden = model.trimmed(look.suit, look.scarf) ? UNDER_RING : RING;
    return SLOTS.filter((slot) => look[slot]).toReversed()
      .map((slot) => cubesOf(model.fitted(slot, look[slot], look.suit), `without ${hidden}`, (cube) => cube.ring !== hidden));
  };
  let dressed = false;
  function dress() {
    // What he already wore when the page opened is simply there.
    clothes?.setOutfit(outfit, dressed && !flat && !still.matches);
    dressed = true;
    flat?.view.setPieces(pieces());
  }
  let painted = false;
  let colour = null; // the name of his light
  const paletteOf = (name) => readPalette(container, model.tones, colours[name]);
  function paint() {
    const palette = paletteOf(colour);
    view?.setPalette(palette, !painted || still.matches || Boolean(flat));
    painted = true;
    flat?.view.setPalette(palette);
  }
  const crown = new Spring(12); // the top of the picture: it makes room for tall hats
  function place() {
    const { left, top, width, height } = container.getBoundingClientRect();
    if (!width || !height) return;
    flat?.view.resize(width, height);
    view?.place({ left, top, width, height }, crown.value);
  }
  function measure() {
    place();
    wake();
  }
  /** A thing in the hand or in the air is above the words; the page under it still works. */
  let raised = "";
  function raise() {
    const now = clothes.held ? "held" : clothes.loose ? "loose" : "";
    if (now === raised) return;
    raised = now;
    document.documentElement.classList.toggle("is-holding", now === "held");
    document.documentElement.dataset.holds = clothes.held?.slot ?? "";
    stage.style.zIndex = now ? "10" : "";
    stage.style.pointerEvents = now === "loose" ? "none" : "";
  }

  // --- What he is doing ---
  let chapter = "idle";
  let over = null; // set by something more important than the place on the page
  const whole = new Spring(4);
  const form = new Spring(2.4);
  const veil = new Spring(2.4);
  const effects = Object.fromEntries(EFFECTS.map((name) => [name, new Spring(name === "globe" ? 5.2 : 5.5)]));
  const asleep = () => !still.matches && !over && chapter === "idle" && performance.now() - lastSign > SLEEPY;
  const moodName = () => over ?? (asleep() ? "asleep" : chapter);
  const planet = createPlanet(longitude);
  let morph = null; // when it began
  let shape = "idle";
  function change() {
    const name = moodName();
    if (clothes) clothes.hidden = GONE.includes(name);
    if (name !== "earth" && planet.held) dropPlanet(false);
    stage.classList.toggle("is-earth", name === "earth" && Boolean(view));
    // The Earth and the loose grains have their own way of coming and going.
    if (name !== shape && !GONE.includes(name) && !GONE.includes(shape) && !still.matches) morph = performance.now();
    if (name === "earth" && shape !== "earth") planet.begin();
    shape = name;
    wake();
  }

  // --- Where to look ---
  const lamp = { x: new Spring(26), y: new Spring(26) };
  const head = { x: new Spring(10), y: new Spring(10) };
  const body = { x: new Spring(6) };
  let trail = [{ time: 0, x: 0, y: 0 }]; // where he was asked to look, newest last
  let lastPointer = performance.now();
  let lastSign = lastPointer; // the last pointer, key or scroll
  const opened = lastPointer;
  let noticed = null; // when he first took notice of the visitor
  let row = { count: 0, time: 0 }; // presses that follow each other quickly
  const pokes = createPokes(onPoke); // and what comes of it
  let away = false; // he is not on this page
  let lately = MOODS.idle; // what he did when he was last seen: he fades out as he was
  let appears = false; // he comes back on a page where he was not: there he is at once what he is there
  let awaySince = 0;
  let highest = 0; // see onTop
  let nextGlance = 0;
  let glance = null; // { from, to, start }: a slow look of his own
  let resting = { x: -1e4, y: -1e4 }; // where the pointer was when he last minded it

  // x and y from -1 to 1; y above 0 = up. It does not wake him: the frame that is being drawn calls it too.
  function aim(x, y, time = performance.now()) {
    trail.push({ time, x, y });
    const old = trail.findLastIndex((point) => point.time <= time - BODY_DELAY);
    if (old > 0) trail = trail.slice(old);
  }
  const towards = (x, y) => {
    const area = headArea();
    return [Math.tanh((x - area.x) / (innerWidth * 0.38)), Math.tanh((area.y - y) / (innerHeight * 0.45))];
  };
  /** Mostly he looks around a little, sometimes after a thing that drifts by, sometimes at the visitor. */
  function lookAround(time) {
    if (!nextGlance || time > nextGlance) {
      const thing = Math.random() < 0.45 && clothes?.inSight;
      noticed ??= time;
      const to = thing ? towards(thing.x, thing.y) : Math.random() < 0.35 ? [0, 0] : [Math.random() * 1.1 - 0.55, Math.random() * 0.5 - 0.2];
      glance = { from: trail.at(-1), to, start: time };
      nextGlance = time + GLANCE[0] + Math.random() * (GLANCE[1] - GLANCE[0]);
    }
    if (!glance) return;
    const share = Math.min((time - glance.start) / GLANCE_MS, 1);
    const part = share * share * (3 - 2 * share);
    const { from, to } = glance;
    aim(from.x + (to[0] - from.x) * part, from.y + (to[1] - from.y) * part, time);
    if (share === 1) glance = null;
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
  function lookAt(clientX, clientY, pressed = false) {
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return;
    lastSign = performance.now();
    if (pressed || lastSign - opened > SHY) noticed ??= lastSign;
    if (Math.hypot(clientX - resting.x, clientY - resting.y) < DEAD && lastSign - lastPointer > 400) return;
    resting = { x: clientX, y: clientY };
    lastPointer = lastSign;
    glance = null;
    nextGlance = 0;
    aim(...towards(clientX, clientY), lastPointer);
    wake();
  }

  // --- Reactions ---
  let reaction = null;
  let waveAt = [0, 2, 16];
  let bands = []; // { at, gap, size, reach, start }: the rings of the presses, on their way to him or over him; newest last
  /** The newest ring that has got to him: how far it is over him, 0 to 1. */
  function bandAt(time) {
    let now = 0;
    bands = bands.filter(({ at, gap, size, reach, start }) => {
      const since = time - start - timeTo(gap, reach);
      if (since < 0) return true;
      // In step with the ring while that runs; then it goes on by itself.
      const passed = Math.max((reach * wayAfter(time - start) - gap) / size / BAND, since / BAND_MS);
      if (passed >= 1) return false;
      if (passed > 0) [now, waveAt] = [passed, at];
      return true;
    });
    return now;
  }
  function react(kind) {
    if (!(kind in REACTION)) return;
    reaction = { kind, start: performance.now() };
    wake();
  }

  // --- Drawing ---
  let clock = CALM_CLOCK; // seconds of his own time; it stands still when movement is not wanted
  const pace = createPace();
  let before = 0;

  /** He has faded out: from here on there is nothing to draw. */
  const gone = () => away && performance.now() - awaySince > 400;
  const wake = () => {
    if (!pace.waiting && !flat && !gone() && !document.hidden) {
      before = 0;
      pace.next(tick);
    }
  };

  /** Brings a spring nearer to its goal, or puts it there at once. Is it still on its way? */
  function follow(spring, goal, seconds, atOnce) {
    if (atOnce) Object.assign(spring, { value: goal, speed: 0 });
    spring.step(goal, seconds);
    return spring.moving(goal);
  }

  /** What he is made of just now: how strong each effect is, 0 to 1, and whether any of it still changes. */
  function becoming(mood, poke, seconds, sudden) {
    const doing = {};
    let changing = false;
    for (const name of EFFECTS) {
      // A hat would lie right under the band of light that runs over his head.
      const wanted = name === "scan" && outfit.hat ? 0 : (mood[name] ?? 0);
      if (follow(effects[name], wanted, seconds, sudden)) changing = true;
      doing[name] = Math.max(clamp(effects[name].value, 0, 1), poke?.effects[name] ?? 0);
    }
    if (follow(whole, isWhole(outfit) ? 1 : 0, seconds, still.matches)) changing = true;
    // The form and the veil change only while his grains are loose.
    const isFirm = doing.dust < 0.02;
    if (follow(form, mood.form ?? form.value, seconds, sudden || isFirm)) changing = true;
    const wantedVeil = mood.dust ? (mood.veil ?? 0) : isFirm ? 0 : veil.value;
    if (follow(veil, wantedVeil, seconds, sudden || isFirm)) changing = true;
    return [doing, changing];
  }

  /** Where he looks. The light on him goes first, then the head turns, then the body. */
  function looking(mix, time, seconds) {
    const now = mix(trailAt(time));
    const forHead = mix(trailAt(time - HEAD_DELAY));
    const forBody = mix(trailAt(time - BODY_DELAY));
    const turns = [[lamp.x, now.x], [lamp.y, now.y], [head.x, forHead.x], [head.y, forHead.y], [body.x, forBody.x]];
    const [lampX, lampY, headX, headY, bodyX] = turns.map(([spring, goal]) => spring.step(goal, seconds));
    const moving = trail.at(-1).time > time - BODY_DELAY || turns.some(([spring, goal]) => spring.moving(goal));
    return { lampX, lampY, headX, headY, bodyX, moving };
  }

  /** What an answer makes him do. firm: 1 is straight ahead, whatever the pointer does. held: how far he is with holding something up. */
  function reacting(time, quiet) {
    const signs = { nod: 0, shake: 0, danger: 0, firm: 0, held: 0 };
    if (!reaction) return signs;
    const { kind, start } = reaction;
    const share = (time - start) / REACTION[kind];
    if (share >= 1) reaction = null;
    if (share < 0 || share >= 1) return signs;
    const fade = Math.sin(Math.PI * share);
    if (["refused", "harm"].includes(kind)) signs.danger = fade;
    if (quiet) return signs;
    if (kind === "ok") signs.nod = Math.sin(share * Math.PI * 4) * fade * 0.2;
    if (kind === "refused") signs.shake = Math.sin(share * Math.PI * 6) * fade * 0.3;
    // He looks straight ahead, and two bands of light run out of his chest.
    if (kind === "held") Object.assign(signs, { firm: fade ** 0.5, held: share });
    return signs;
  }

  function tick(time) {
    if (document.hidden || flat || gone()) return;
    const seconds = before ? clamp((time - before) / 1000, 0.001, 0.05) : 1 / 60;
    before = time;
    const quiet = still.matches;
    const sudden = quiet || appears;
    appears = false;
    if (!quiet) clock += seconds;
    else clock = CALM_CLOCK;
    if (!away) lately = MOODS[moodName()];
    const mood = lately;
    const since = noticed === null ? 0 : clamp((time - noticed) / NOTICE, 0, 1);
    const minds = quiet ? 0 : since * since * (3 - 2 * since); // without movement he looks straight ahead
    const mix = ({ x, y }) => (mood.look ? { x: mood.look[0], y: mood.look[1] } : { x: x * minds, y: y * minds });
    const earth = moodName() === "earth";
    if (quiet || GONE.includes(moodName())) pokes.stop();
    const poke = pokes.at(time);
    const [doing, changing] = becoming(mood, poke, seconds, sudden);

    if (!quiet && mood !== MOODS.asleep && time - lastPointer > REST) lookAround(time);
    const look = looking(mix, time, seconds);
    const signs = reacting(time, quiet);

    if (quiet) bands = [];
    let wave = bandAt(time);
    if (signs.held) [wave, waveAt] = [Math.max((signs.held * 2) % 1, 0.01), HEART];
    if (poke) wave ||= poke.wave;

    const morphed = morph === null ? 1 : (time - morph) / MORPH;
    if (morphed >= 1) morph = null;
    const fading = view.fade(quiet ? 1 : 1 - Math.exp(-COLOURS * seconds));

    if (earth) {
      planet.step(seconds, quiet);
      onTurn(...planet.facing, quiet || planet.led);
    }

    const free = 1 - signs.firm;
    const added = (turns, extra) => (extra ? turns.map((turn, i) => turn + extra[i]) : turns);
    const pose = {
      head: added([
        clamp(look.headX * YAW * free + signs.shake, -0.85, 0.85),
        clamp(-look.headY * (look.headY > 0 ? PITCH_UP : PITCH_DOWN) * free + signs.nod + doing.sleep * 0.12, -0.42, 0.4),
        -look.headX * LEAN * free + doing.sleep * 0.1,
      ], poke?.head),
      body: added([look.bodyX * 0.24, 0, 0], poke?.body),
      lamp: [look.lampX * 1.1, look.lampY * 0.9, 0.7], // he has no eyes: a soft light on him follows the pointer
      breath: quiet ? 0 : Math.sin(clock / 1.5) * 0.45 + (poke?.lift ?? 0),
      time: clock,
      quiet,
      spin: planet.yaw,
      tilt: planet.tilt,
      mark: planet.mark,
      seeThrough,
      effects: doing,
      danger: Math.max(signs.danger, poke?.danger ?? 0),
      wave,
      waveAt,
      whole: clamp(whole.value, 0, 1),
      form: clamp(form.value, 0, 1),
      veil: clamp(veil.value, 0, 1),
      morph: morph === null ? (poke?.morph ?? 0) : clamp(morphed, 0.001, 1),
    };
    // The Earth wears no hat, and it must not slide while it goes. Nor under something that is in the hand.
    const room = clothes.held ? crown.value : earth || doing.globe > ROUND ? BARE : Math.max(clothes.height + 4, BARE);
    crown.step(room, seconds);
    place();
    tellTop(doing.globe);
    clothes.empty = document.documentElement.dataset.chapter === "hero" || (innerWidth <= NARROW && !APART.includes(moodName()));
    clothes.step(seconds, time, pose);
    raise(); // after the step: without movement the frame in which the last thing lands is the last one
    view.draw(pose, clothes.ring);

    const busy = reaction || poke || bands.length || morph !== null || fading || changing || look.moving || (earth && planet.moving) || clothes.moving || crown.moving(room);
    // Something in this frame may have asked for the next one already. Two of them would draw him twice from then on.
    const calm = !reaction && !poke && !bands.length && morph === null && !changing && !clothes.moving && !planet.held && time - lastSign > CALM_AFTER;
    if (!pace.waiting && (!quiet || busy)) pace.next(tick, calm ? CALM : QUICK, time);
  }

  /** Where he begins: the top of his hat or his head, on the way to the Earth something in between. */
  function tellTop(globe) {
    const own = view.toPage({ x: 0, y: Math.max(crown.value - 4, HEAD_TOP), z: 0 }).y;
    const earth = view.toPage({ x: 0, y: view.planet.y + view.planet.radius, z: 0 }).y;
    const top = own + (earth - own) * globe;
    if (Math.abs(top - highest) < 0.5) return;
    highest = top;
    onTop(top);
  }
  /** A press anywhere on the page: when the ring of the backdrop gets to him, it goes on over him as a band of light. */
  function ripple(x, y) {
    const ring = ringOfNow();
    if (!ring || still.matches || flat || !view || GONE.includes(moodName())) return;
    const { size, x: middle, y: high } = view.toPage({ x: 0, y: FACE.y, z: 0 });
    const [atX, atY] = [(x - middle) / size, FACE.y - (y - high) / size];
    const part = Math.min(FACE.radius / Math.max(Math.hypot(atX, atY - FACE.y), 0.01), 1);
    const onHead = [atX * part, FACE.y + (atY - FACE.y) * part];
    const onChest = [clamp(atX, -CHEST.side, CHEST.side), clamp(atY, CHEST.low, CHEST.top)];
    const [far, spot] = [onHead, onChest].map((near) => [Math.hypot(atX - near[0], atY - near[1]), near]).sort((a, b) => a[0] - b[0])[0];
    if (far * size >= ring.reach) return; // it does not get to him
    bands = [...bands, { at: [...spot, 14], gap: far * size, size, reach: ring.reach, start: performance.now() }].slice(-4);
    wake();
  }
  /** Two presses in a row, three, more: what drifts by flies away from there. Many: see pokes.js. */
  function startle(x, y, count) {
    const strength = STARTLE[Math.min(count, STARTLE.length) - 1];
    if (!strength || still.matches || flat || !view || GONE.includes(moodName())) return;
    const way = wayOfPress();
    clothes.push(x, y, way === "pull" ? -strength : strength);
    pokes.press(count, performance.now(), way);
    wake();
  }

  // --- Input ---
  listen(window, "pointermove", (event) => {
    if (event.pointerType !== "touch") lookAt(event.clientX, event.clientY);
  }, { passive: true });
  const press = ({ button, target, clientX, clientY }) => {
    if (button) return;
    if (target.closest?.(CONTROLS)) return; // the backdrop answers, he does not
    ripple(clientX, clientY);
    const time = performance.now();
    row = { count: time - row.time < ROW ? row.count + 1 : 1, time };
    if (!clothes?.held) startle(clientX, clientY, row.count);
  };
  listen(window, "pointerdown", (event) => {
    lookAt(event.clientX, event.clientY, true);
    if (event.pointerType !== "touch") press(event);
  }, { passive: true });
  // A finger may be about to scroll. Then there is a pointercancel in place of this.
  listen(window, "pointerup", (event) => {
    if (event.pointerType === "touch") press(event);
  }, { passive: true });

  let taps = [];
  function tapAt(x, y) {
    const area = headArea();
    const dx = (x - area.x) / area.radius;
    const dy = (area.y - y) / area.radius;
    if (Math.hypot(dx, dy / 1.25) > 1 || GONE.includes(moodName())) return;
    if (!hasSecret()) return;
    const time = performance.now();
    taps = [...taps.filter((tap) => time - tap < 3000), time];
    onTaps(TAPS - taps.length);
    if (taps.length < TAPS) return;
    taps = [];
    onSecret?.();
  }

  // --- Pulling clothes off, or catching what drifts by ---
  let from = null; // where the hand closed; null once it has moved away from there
  let pulled = false;
  /** The globe on the page, or null while he is himself. */
  function planetArea() {
    if (!view || flat || moodName() !== "earth") return null;
    const { x, y, size } = view.toPage(view.planet);
    return { x, y, radius: size * view.planet.radius };
  }
  function planetAt(x, y) {
    const area = planetArea();
    return area && Math.hypot(x - area.x, y - area.y) <= area.radius ? area : null;
  }
  function dropPlanet(push) {
    planet.letGo(push && !still.matches);
    showHand(false);
    wake();
  }
  const showHand = (shown) => document.documentElement.classList.toggle("is-dragging", shown);
  listen(stage, "pointerdown", (event) => {
    pulled = false;
    if (!clothes || flat || event.button !== 0) return;
    const globe = planet.held ? null : planetAt(event.clientX, event.clientY);
    if (globe) {
      planet.grab(event.pointerId, event.clientX, event.clientY, globe.radius);
      stage.setPointerCapture(event.pointerId);
      showHand(true);
      wake();
      return;
    }
    const slack = event.pointerType === "touch" ? TOUCH_SLACK : 2;
    if (!clothes.grab(event.clientX, event.clientY, event.pointerId, slack)) return;
    from = [event.clientX, event.clientY];
    stage.setPointerCapture(event.pointerId);
    showHand(true);
    wake();
  });
  // A finger on his hat pulls the hat; anywhere else it scrolls the page.
  listen(stage, "touchstart", (event) => {
    if (clothes?.held) event.preventDefault();
  }, { passive: false });
  // Quick clicks on him must not select the words next to him. The field that had the focus loses it, as usual.
  listen(stage, "mousedown", (event) => {
    event.preventDefault();
    if (document.activeElement !== document.body) document.activeElement?.blur();
  });
  listen(window, "pointermove", (event) => {
    if (planet.held?.pointer === event.pointerId) {
      planet.drag(event.clientX, event.clientY);
      wake();
    } else if (clothes?.held?.pointer === event.pointerId) {
      if (from && Math.hypot(event.clientX - from[0], event.clientY - from[1]) > 6) {
        from = null;
        pulled = true;
      }
      clothes.move(event.clientX, event.clientY);
      wake();
    } else if (clothes && !flat && event.pointerType !== "touch" && stage.contains(event.target)) {
      stage.classList.toggle("is-near", Boolean(planetAt(event.clientX, event.clientY) ?? clothes.hit(event.clientX, event.clientY, 2)));
    }
  }, { passive: true });
  function release(event, cancelled) {
    if (planet.held?.pointer === event.pointerId) dropPlanet(!cancelled);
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
    if (planet.held) dropPlanet(false);
    if (!clothes?.held) return;
    clothes.letGo({ cancelled: true });
    showHand(false);
    from = null;
    wake();
  });

  listen(stage, "click", (event) => {
    if (!pulled) tapAt(event.clientX, event.clientY);
    pulled = false;
  });

  let typed = "";
  listen(window, "scroll", () => {
    lastSign = performance.now();
    wake();
  }, { passive: true });
  listen(window, "keydown", (event) => {
    lastSign = performance.now();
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
  new ResizeObserver(measure).observe(container);

  // If the graphics driver drops the picture, show the still one until it returns.
  if (view) {
    listen(canvas, "webglcontextlost", () => {
      if (planet.held) dropPlanet(false);
      clothes.stop();
      showHand(false);
      raise();
      canvas.style.display = "none";
      flat = createSpare();
      place();
      paint();
      dress();
    });
    listen(canvas, "webglcontextrestored", () => {
      flat?.canvas.remove();
      flat = null;
      canvas.style.display = "block";
      measure();
      dispatchEvent(new Event("pw:theme")); // the pictures of him that were painted meanwhile are coarse
    });
  }

  const warden = {
    setOutfit(next = {}) {
      for (const slot of SLOTS) if (slot in next) outfit[slot] = next[slot] || null;
      dress();
      showHand(Boolean(clothes?.held)); // a reset may have taken the thing out of the hand
      wake();
    },
    setColour(name) {
      if (name === colour) return;
      colour = name;
      paint();
      wake();
    },
    /** While locked, nobody pulls anything off him or puts anything on him. */
    setLocked(locked) {
      if (clothes) clothes.locked = locked;
    },
    /** Whether the thing in the hand shows its place on him. */
    setOutlined(outlined) {
      if (clothes) clothes.outlined = outlined;
    },
    react,
    /** One of POKES happens to him now. */
    poke(name) {
      if (still.matches || flat || !view || GONE.includes(moodName())) return;
      pokes.begin(name, performance.now());
      wake();
    },
    /** The page has no room for him: he is drawn no more until he comes back. */
    setAway(next) {
      if (next === away) return;
      if (away) appears = performance.now() - awaySince > FADE;
      away = next;
      awaySince = performance.now();
      wake();
    },
    /** Is he, or something he wears, at this point of the page? */
    covers: (x, y) => Boolean(clothes && !flat && clothes.covers(x, y)),
    /** The part of the page the visitor is in: a name from MOODS. */
    setMood(name) {
      chapter = name in MOODS ? name : "idle";
      change();
    },
    /** Something that matters more than the place on the page, or null when it is over. */
    setTask(name) {
      over = name in MOODS ? name : null;
      change();
    },
    /** Settled once paintPicture() does not stop the page for long. */
    ready: view?.ready ?? Promise.resolve(),
    /** Can he become the Earth here at all? */
    get hasPlanet() {
      return Boolean(view);
    },
    /** Turns the Earth until this place, in degrees, is in the middle. */
    turnTo(lon, lat) {
      if (planet.held) dropPlanet(false);
      planet.turnTo(lon, lat);
      wake();
    },
    /** Where a point of the unit globe is seen on the stage; height: above the ground, in radii. */
    earthSpot(point, height) {
      const [x, y, z] = planet.turned(point);
      const { radius, ...middle } = view.planet;
      const far = radius * (1 + height);
      const seen = view.toPage({ x: middle.x + x * far, y: middle.y + y * far, z: middle.z + z * far });
      return { x: seen.x, y: seen.y, front: z > 0 || Math.hypot(x, y) * (1 + height) > 1, facing: z };
    },
    onSecret(callback) {
      onSecret = callback;
    },
    /** The page turned down: what is falling just now goes on falling there. */
    fallThrough() {
      if (!flat && !still.matches) clothes?.fallThrough();
    },
    /** This thing, "slot.value", drifts by now. */
    release(name) {
      if (flat) return;
      clothes?.release(name);
      wake();
    },
    /** All his things fall from the sky. */
    rain() {
      if (flat) return;
      clothes?.rain();
      wake();
    },
    /** He, small and from the front. look: clothes by slot; light: another colour than now. */
    drawPortrait(target, look, light = colour) {
      const portrait = createFlat(target, { portrait: true });
      portrait.resize(target.width, target.height);
      portrait.setPieces(pieces(look));
      portrait.setPalette(paletteOf(light));
    },
    /**
     * The same, but as fine as he is on the page and as large as the canvas is; painted over what is there.
     * Without 3D it is made of squares. yaw: where he looks, 0 is straight ahead; without it a little to the side.
     */
    paintPicture(target, look, light = colour, yaw = null) {
      const context = target.getContext("2d");
      const width = Math.round(target.width);
      if (view && !flat) {
        const { things, highest: top } = clothes.modelsOf(look);
        const gaze = yaw === null ? {} : { head: [yaw, 0, 0], body: [yaw * 0.35, 0, 0] };
        view.picture(context, things, { palette: paletteOf(light), pose: { ...STILL, ...gaze, whole: isWhole(look) ? 1 : 0 }, highest: top, ring: model.trimmed(look.suit, look.scarf) });
        return;
      }
      const small = new OffscreenCanvas(100, Math.round((100 * target.height) / width));
      this.drawPortrait(small, look, light);
      context.imageSmoothingEnabled = false;
      context.drawImage(small, 0, 0, target.width, target.height);
    },
    /** How many cubes the picture of a thing is wide and high. */
    sizeOf(slot, value) {
      return iconSize(model.parts[`${slot}.${value}`]);
    },
    /** turn: see paintIcon. */
    drawIcon(target, slot, value, turn) {
      const name = `${slot}.${value}`;
      // One earring, or both would be two dots far apart.
      paintIcon(target, slot === "earrings" ? cubesOf(name, "on one side", ({ x }) => x > 0) : model.parts[name], paletteOf(colour), turn);
    },
  };

  crown.value = BARE;
  paint();
  dress();
  measure();
  if (clothes) prepareClothes();
  return warden;

  /** One thing at a time while the page has nothing else to do. */
  function prepareClothes() {
    const later = window.requestIdleCallback ?? ((work) => setTimeout(work, 60));
    const names = Object.keys(model.parts);
    const next = () => {
      if (!names.length) return;
      clothes.prepare(names.pop());
      later(next);
    };
    view.ready.then(() => later(next));
  }
}
