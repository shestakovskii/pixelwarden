// The wallet as a card: it is there while the visitor registers one and changes with every word that is written.
// Its colour and its pattern are only a look and stay in this browser; the ledger knows nothing of them.
import { startTilt } from "../tilt.js";
import { parseAmount } from "../../../src/terms.js";
import { $, element } from "../dom.js";
import { t } from "../i18n/i18n.js";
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
  const presses = [
    ...choices($("face-colours"), Object.keys(COLOURS), "wardrobe.colour", (colour) => choose({ colour }), swatch),
    ...choices($("face-scenes"), BACKDROPS.filter((name) => isOpen(store.data.deeds, "backdrop", name)), "wardrobe.backdrop", (scene) => choose({ scene }), sign),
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
