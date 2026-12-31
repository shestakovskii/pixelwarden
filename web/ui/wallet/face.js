// The wallet as a card: it is there while the visitor registers one and changes with every word that is written.
// Its colour and its pattern are only a look and stay in this browser; the ledger knows nothing of them.
import { startTilt } from "../tilt.js";
import { parseAmount } from "../../../src/terms.js";
import { $, element, pixels } from "../dom.js";
import { t } from "../i18n/i18n.js";
import { LEFT, RIGHT } from "../profile/fitting.js";
import { drawSign, loadScenery, paintBackdrop } from "../profile/scenery.js";
import { BACKDROPS, COLOURS, isOpen } from "../profile/things.js";
import { DECIMALS, about, plain } from "./words.js";

const KEY = "pixelwarden.wallet.face";
const CELL = [9, 14]; // px of a letter of the pattern
const SIGN = 36; // px of the small picture of a pattern

function saved(storage) {
  try {
    const { colour, scene } = JSON.parse(storage?.getItem(KEY)) ?? {};
    return { colour: Object.hasOwn(COLOURS, colour ?? "") ? colour : null, scene: BACKDROPS.includes(scene) ? scene : null };
  } catch {
    return { colour: null, scene: null };
  }
}

/** store: whose light and background the card has until another one is chosen. */
export function createFace({ session, store, storage }) {
  const card = $("face");
  startTilt(card);
  const canvas = card.querySelector(":scope > canvas");
  const who = $("register");
  const limits = $("register-limits");
  let own = saved(storage);
  const look = () => ({ colour: own.colour ?? store.data.colour, scene: own.scene && isOpen(store.data.deeds, "backdrop", own.scene) ? own.scene : store.data.backdrop });

  function choose(part) {
    own = { ...own, ...part };
    try {
      storage?.setItem(KEY, JSON.stringify(own));
    } catch {
      // The storage is full or blocked: it lasts until the page is closed.
    }
    render();
    paint();
  }
  function choices(box, names, title, onPick, fill) {
    return names.map((name) => {
      const press = element("button", "", { type: "button" });
      press.append(fill(name));
      press.addEventListener("click", () => onPick(name));
      box.append(press);
      return { name, press, title };
    });
  }
  const swatch = (name) => {
    const node = element("i", "", { "aria-hidden": "true" });
    node.style.background = `linear-gradient(135deg, ${COLOURS[name][0]} 50%, ${COLOURS[name][1]} 0)`;
    return node;
  };
  const sign = () => element("canvas", "", { class: "sign", "aria-hidden": "true", width: SIGN, height: SIGN });
  /** The same as one row of the fitting room: back, the picture, its name, on. Which of them is seen, see choices.js. */
  function row(box, names, part, title, fill, key) {
    const picture = element("span", "", { class: "face-fit-picture" });
    const [name, place] = [element("b", "", { "aria-live": "polite" }), element("small")];
    const words = element("span", "", { class: "face-fit-words" });
    words.append(name, place);
    const arrow = (dir, path) => {
      const press = element("button", "", { type: "button", class: "fit-arrow" });
      press.append(pixels(path));
      press.addEventListener("click", () => choose({ [part]: names[(names.indexOf(look()[part]) + dir + names.length) % names.length] }));
      return press;
    };
    const arrows = [arrow(-1, LEFT), arrow(1, RIGHT)];
    const node = element("div", "", { class: "face-fit", role: "group", "aria-labelledby": box.getAttribute("aria-labelledby") });
    node.append(arrows[0], picture, words, arrows[1]);
    box.after(node);
    return () => {
      const now = look()[part];
      name.textContent = t(`${title}.${now}`);
      place.textContent = t("wardrobe.parts", { done: names.indexOf(now) + 1, of: names.length });
      arrows.forEach((press, i) => press.setAttribute("aria-label", `${t(i ? "wardrobe.next" : "wardrobe.previous")}: ${t(key)}`));
      picture.replaceChildren(fill(now));
      const canvas = picture.querySelector("canvas");
      if (canvas) drawSign(canvas, now);
    };
  }
  const scenes = BACKDROPS.filter((name) => isOpen(store.data.deeds, "backdrop", name));
  const rows = [
    row($("face-colours"), Object.keys(COLOURS), "colour", "wardrobe.colour", swatch, "face.colour"),
    row($("face-scenes"), scenes, "scene", "wardrobe.backdrop", sign, "face.pattern"),
  ];
  const presses = [
    ...choices($("face-colours"), Object.keys(COLOURS), "wardrobe.colour", (colour) => choose({ colour }), swatch),
    ...choices($("face-scenes"), scenes, "wardrobe.backdrop", (scene) => choose({ scene }), sign),
  ];

  /** What is being written counts already; what is no amount is simply not shown. */
  function limitsNow() {
    if (session.card && limits.hidden) return session.card;
    const amount = (name) => parseAmount(limits.elements[name].value.trim(), DECIMALS) || null;
    return { perPayment: amount("perPayment"), perDay: amount("perDay") };
  }
  function render() {
    const { payer, balance } = session;
    const { colour, scene } = look();
    const [light, deep] = COLOURS[colour];
    card.style.setProperty("--card", light);
    card.style.setProperty("--card-deep", deep);
    $("face-name").textContent = session.card?.name || who.elements.name.value.trim() || t("wallet.name.usual");
    $("face-address").textContent = payer ? `${payer.address.slice(0, 4)} ···· ···· ${payer.address.slice(-4)}` : "G··· ···· ···· ····";
    $("face-balance").textContent = balance ? about(balance) : "0 XLM";
    const { perPayment, perDay } = limitsNow();
    const words = [perPayment && t("dash.once", { once: plain(perPayment) }), perDay && t("dash.day", { day: plain(perDay) })].filter(Boolean);
    $("face-limits").textContent = payer ? words.join(", ") || t("dash.noLimits") : t("dash.play");
    for (const write of rows) write();
    for (const { name, press, title } of presses) {
      press.setAttribute("aria-pressed", String(name === (title.endsWith("colour") ? colour : scene)));
      press.title = t(`${title}.${name}`);
      press.setAttribute("aria-label", press.title);
      const picture = press.querySelector(".sign"); // the metal of a button is a canvas too
      if (!picture) continue;
      picture.getContext("2d").clearRect(0, 0, SIGN, SIGN);
      drawSign(picture, name);
    }
  }
  function paint() {
    const { clientWidth: width, clientHeight: height } = card;
    if (!width) return;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    [canvas.width, canvas.height] = [Math.round(width * ratio), Math.round(height * ratio)];
    const { colour, scene } = look();
    // The words stand at the left, so the pattern is clear at the right.
    paintBackdrop(canvas.getContext("2d"), scene, { cell: CELL.map((size) => size * ratio), colours: [COLOURS[colour][0], "#ffffff"], strength: (at) => 0.25 + 0.65 * at });
  }

  for (const form of [who, limits]) form.addEventListener("input", render);
  session.addEventListener("change", render);
  window.addEventListener("pw:locale", render);
  window.addEventListener("pw:theme", render);
  store.addEventListener("change", () => (render(), paint()));
  new ResizeObserver(paint).observe(card);
  render();
  Promise.all([loadScenery(), document.fonts.load('700 12px "JetBrains Mono Variable"')]).then(paint);
}
