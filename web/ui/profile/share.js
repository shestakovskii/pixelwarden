// Taking the profile along: his card as a link or a picture, a picture with the whole profile inside, the cards of others.
import { showBeside } from "../beside.js";
import { $, button, element, labelled } from "../dom.js";
import { applyI18n, t } from "../i18n/i18n.js";
import { paintWhenSeen } from "../seen.js";
import { PLACE_LIMIT, cardOf, cleanCard, readCard, sameCard, writeCard } from "./card.js";
import { createCountry } from "./country.js";
import { createCode, createPicture, nameOnCard } from "./picture.js";
import { isPng, pack, unpack } from "./png.js";
import { sinceText } from "./profile.js";

const BIGGEST = 5_000_000; // bytes of a file
const REASONS = { empty: "share.empty", changed: "share.changed" };
const portraitOf = () => element("canvas", "", { class: "portrait", "aria-hidden": "true", width: 84, height: 84 });

function download(content, type, name) {
  const address = URL.createObjectURL(new Blob([content], { type }));
  element("a", "", { href: address, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(address), 10_000);
}

/**
 * onOpen(): the card was opened or closed. onGuest(card or null): whose card is open, so the warden can show it.
 * draw(canvas, outfit, colour): paints a portrait; does nothing until there is a warden.
 * paintFigure(canvas, outfit, colour): the same, but fine; false when there is no warden.
 */
export function createShare({ store, onOpen, onGuest, draw, paintFigure }) {
  // --- In the profile ---
  const says = element("p", "", { class: "note", role: "status" });
  let message = []; // the keys of what it says
  let before = null; // the profile that was here before the last change of files
  const link = element("input", "", { readonly: "", "data-i18n-attr": "aria-label:share.copy" });
  link.hidden = true;
  const say = (...keys) => {
    message = keys;
    render();
  };

  // His card, as others will see it. It is painted only while it is in sight.
  const preview = createPicture(paintFigure);
  let inSight = false;
  new IntersectionObserver((entries) => {
    inSight = entries.at(-1).isIntersecting;
    showPreview();
  }).observe(preview.canvas);
  function showPreview() {
    if (inSight) preview.show(cardOf(store.data));
  }
  // The code of it, large enough to be read from this screen.
  const code = createCode();
  code.canvas.hidden = true;
  const toggle = button("share.code", () => {
    code.canvas.hidden = !code.canvas.hidden;
    render();
    if (!code.canvas.hidden) code.canvas.scrollIntoView({ block: "nearest" });
  });
  const company = element("input", "", { name: "company", maxlength: PLACE_LIMIT, autocomplete: "off" });
  company.addEventListener("input", () => store.update({ company: company.value.trim() }));
  const companyLabel = element("label");
  companyLabel.append(labelled("share.company"), company);
  const country = createCountry((chosen) => store.update({ country: chosen }));
  const fields = element("div", "", { class: "share-fields" });
  fields.append(companyLabel, country.node);

  /** A PNG of the card with the text inside. */
  async function pngOf(kind, text) {
    const { canvas, show } = createPicture(paintFigure, { whole: kind === "profile" });
    await show(cardOf(store.data));
    const blob = await new Promise((done) => canvas.toBlob(done, "image/png"));
    return pack(new Uint8Array(await blob.arrayBuffer()), kind, text);
  }
  const saveCard = button("share.saveCard", async () => {
    try {
      download(await pngOf("card", JSON.stringify(cardOf(store.data))), "image/png", "pixelwarden-card.png");
      say();
    } catch (error) {
      console.warn(`No picture of the card: ${error.message}`);
      say("share.noPicture");
    }
  });

  const copy = button("share.copy", async () => {
    link.value = new URL("./", location.href).href + writeCard(cardOf(store.data));
    try {
      await navigator.clipboard.writeText(link.value);
      link.hidden = true;
      say("share.copied");
    } catch {
      // Not allowed here: the link is shown, ready to be copied by hand.
      link.hidden = false;
      say();
      link.select();
    }
  });
  const save = button("share.save", async () => {
    const text = store.toFile();
    try {
      download(await pngOf("profile", text), "image/png", "pixelwarden-profile.png");
      say();
    } catch (error) {
      // The profile matters more than the picture.
      console.warn(`No picture of the profile: ${error.message}`);
      download(text, "application/json", "pixelwarden-profile.json");
      say("share.noPicture", "share.asText");
    }
  });
  const file = element("input", "", { type: "file", accept: "image/*,.json,application/json" });
  file.hidden = true;
  file.addEventListener("change", async () => {
    const [chosen] = file.files;
    file.value = ""; // the same file may be chosen again
    if (!chosen) return;
    try {
      if (chosen.size > BIGGEST) return say("share.bad");
      const bytes = new Uint8Array(await chosen.arrayBuffer());
      const inPicture = isPng(bytes);
      if (!inPicture && chosen.type.startsWith("image/")) return say("share.empty"); // a messenger made a JPEG of it
      const { kind, text } = inPicture ? await unpack(bytes) : { kind: "profile", text: new TextDecoder().decode(bytes) };
      if (kind === "card") {
        const card = cleanCard(JSON.parse(text));
        if (!card) return say("share.bad");
        say();
        return open(card, true);
      }
      const old = store.toFile();
      if (kind !== "profile" || !store.fromFile(text)) return say("share.bad");
      before = old;
      say("share.loaded", ...(inPicture ? ["share.intact"] : []));
    } catch (error) {
      // Also a file that cannot be read, for example because it is gone.
      say(REASONS[error.code] ?? "share.bad");
    }
  });
  const load = button("share.load", () => file.click());
  const undo = button("share.undo", () => {
    // They change places, so what was done since is not lost either.
    const old = store.toFile();
    store.fromFile(before);
    before = old;
    say();
  }, { class: "quiet" });
  const kept = element("ul", "", { class: "looks" });
  const keptTitle = labelled("card.kept", {}, "h3");
  const forCard = element("div", "", { class: "share-buttons" });
  forCard.append(copy, saveCard, toggle);
  const forAll = element("div", "", { class: "share-buttons" });
  forAll.append(save, load, file);
  $("share").replaceChildren(
    labelled("share.card", {}, "h3"), preview.canvas, fields, forCard, code.canvas, link, says, undo,
    labelled("share.note", { class: "note" }, "p"),
    labelled("share.whole", {}, "h3"), labelled("share.wholeNote", { class: "note" }, "p"), forAll, keptTitle, kept,
  );

  // --- The card ---
  const dialog = $("card");
  let guest = null;
  const portrait = createPicture(paintFigure);
  const name = element("h2", "", { id: "card-name" });
  const since = element("p", "", { class: "note" });
  const words = element("div");
  words.append(labelled("card.title", { class: "note" }, "p"), name, since);
  const head = element("div", "", { class: "dialog-head" });
  head.append(words, button("profile.close", () => dialog.close(), { class: "quiet" }));
  const intact = labelled("share.intact", { class: "note" }, "p");
  const keep = button("card.keep", () => store.keepCard(guest));
  const drop = button("card.drop", () => store.dropCard(guest));
  dialog.replaceChildren(head, portrait.canvas, labelled("card.note", {}, "p"), intact, keep, drop);
  dialog.addEventListener("close", () => {
    guest = null;
    // The address leads to the page again, not to the card.
    if (readCard(location.hash)) history.replaceState(history.state, "", location.pathname + location.search);
    onGuest(null);
    onOpen();
  });

  /** whole: it came in a picture that is not damaged. */
  function open(card, whole = false) {
    guest = card;
    intact.hidden = !whole;
    render();
    showBeside(dialog);
    onGuest(card);
    onOpen();
  }
  function openLink() {
    const card = readCard(location.hash);
    if (card) open(card);
  }

  function render() {
    says.textContent = message.map((key) => t(key)).join(" ");
    undo.hidden = !before;
    if (document.activeElement !== company) company.value = store.data.company;
    country.show(store.data.country);
    showPreview();
    toggle.dataset.i18n = code.canvas.hidden ? "share.code" : "share.codeHide";
    if (!code.canvas.hidden) {
      code.show(cardOf(store.data)).then((shown) => {
        if (shown) return;
        code.canvas.hidden = true;
        say("share.noPicture");
      });
    }
    const { cards } = store.data;
    keptTitle.hidden = kept.hidden = !cards.length;
    kept.replaceChildren(...cards.map((card) => {
      const item = element("li");
      const canvas = portraitOf();
      const show = element("button", nameOnCard(card), { type: "button" });
      show.addEventListener("click", () => open(card));
      item.append(canvas, show);
      paintWhenSeen(canvas, () => draw(canvas, card.outfit, card.colour));
      return item;
    }));
    if (guest) {
      name.textContent = nameOnCard(guest);
      since.textContent = sinceText(guest);
      const known = cards.some((card) => sameCard(card, guest));
      const focused = [keep, drop].includes(document.activeElement);
      keep.hidden = known;
      drop.hidden = !known;
      if (focused) (known ? drop : keep).focus();
      portrait.show(guest);
    }
    applyI18n($("share"));
    applyI18n(dialog);
  }
  store.addEventListener("change", render);
  window.addEventListener("pw:locale", render);
  window.addEventListener("pw:theme", render);
  window.addEventListener("hashchange", openLink);
  render();
  return { openLink, render };
}
