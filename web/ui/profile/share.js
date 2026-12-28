// Taking the profile along: a file with all of it, a link with the card of the warden, the cards of others.
import { $, button, element, labelled } from "../dom.js";
import { applyI18n, t } from "../i18n/i18n.js";
import { cardOf, readCard, sameCard, writeCard } from "./card.js";
import { sinceText } from "./profile.js";

const BIGGEST = 1_000_000; // bytes of a file
const picture = () => element("canvas", "", { class: "portrait", "aria-hidden": "true", width: 84, height: 84 });
const nameOf = (card) => card.plate || "PixelWarden";

/**
 * onOpen(): the card was opened or closed. onGuest(card or null): whose card is open, so the warden can show it.
 * draw(canvas, outfit, colour): paints a portrait; does nothing until there is a warden.
 */
export function createShare({ store, onOpen, onGuest, draw }) {
  // --- In the profile ---
  const says = element("p", "", { class: "note", role: "status" });
  let message = null; // the key of what it says
  let before = null; // the profile that was here before the last change of files
  const link = element("input", "", { readonly: "", "data-i18n-attr": "aria-label:share.copy" });
  link.hidden = true;
  const say = (key) => {
    message = key;
    render();
  };

  const copy = button("share.copy", async () => {
    link.value = location.href.split("#")[0] + writeCard(cardOf(store.data));
    try {
      await navigator.clipboard.writeText(link.value);
      link.hidden = true;
      say("share.copied");
    } catch {
      // Not allowed here: the link is shown, ready to be copied by hand.
      link.hidden = false;
      say(null);
      link.select();
    }
  });
  const save = button("share.save", () => {
    const address = URL.createObjectURL(new Blob([store.toFile()], { type: "application/json" }));
    element("a", "", { href: address, download: "pixelwarden-profile.json" }).click();
    setTimeout(() => URL.revokeObjectURL(address), 10_000);
  });
  const file = element("input", "", { type: "file", accept: ".json,application/json" });
  file.hidden = true;
  file.addEventListener("change", async () => {
    const [chosen] = file.files;
    file.value = ""; // the same file may be chosen again
    if (!chosen) return;
    const old = store.toFile();
    let good = false;
    try {
      good = chosen.size <= BIGGEST && store.fromFile(await chosen.text());
    } catch {
      // The file cannot be read, for example because it is gone.
    }
    if (good) before = old;
    say(good ? "share.loaded" : "share.bad");
  });
  const load = button("share.load", () => file.click());
  const undo = button("share.undo", () => {
    // They change places, so what was done since is not lost either.
    const old = store.toFile();
    store.fromFile(before);
    before = old;
    say(null);
  }, { class: "quiet" });
  const kept = element("ul", "", { class: "looks" });
  const keptTitle = labelled("card.kept", {}, "h3");
  const buttons = element("div", "", { class: "share-buttons" });
  buttons.append(copy, save, load, file);
  $("share").replaceChildren(
    labelled("share.title", {}, "h3"), buttons, link, says, undo,
    labelled("share.note", { class: "note" }, "p"), keptTitle, kept,
  );

  // --- The card ---
  const dialog = $("card");
  let guest = null;
  const portrait = picture();
  const name = element("h2", "", { id: "card-name" });
  const since = element("p", "", { class: "note" });
  const watches = element("p", "", { class: "note" });
  const words = element("div");
  words.append(labelled("card.title", { class: "note" }, "p"), name, since, watches);
  const head = element("div", "", { class: "dialog-head" });
  head.append(portrait, words, button("profile.close", () => dialog.close(), { class: "quiet" }));
  const keep = button("card.keep", () => store.keepCard(guest));
  const drop = button("card.drop", () => store.dropCard(guest));
  dialog.replaceChildren(head, labelled("card.note", {}, "p"), keep, drop);
  dialog.addEventListener("close", () => {
    guest = null;
    // The address leads to the page again, not to the card.
    if (readCard(location.hash)) history.replaceState(history.state, "", location.pathname + location.search);
    onGuest(null);
    onOpen();
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });

  function open(card) {
    for (const other of document.querySelectorAll("dialog[open]")) if (other !== dialog) other.close();
    guest = card;
    render();
    if (!dialog.open) dialog.showModal();
    onGuest(card);
    onOpen();
  }
  function openLink() {
    const card = readCard(location.hash);
    if (card) open(card);
  }

  function render() {
    says.textContent = message ? t(message) : "";
    undo.hidden = !before;
    const { cards } = store.data;
    keptTitle.hidden = kept.hidden = !cards.length;
    kept.replaceChildren(...cards.map((card) => {
      const item = element("li");
      const canvas = picture();
      const show = element("button", nameOf(card), { type: "button" });
      show.addEventListener("click", () => open(card));
      item.append(canvas, show);
      draw(canvas, card.outfit, card.colour);
      return item;
    }));
    if (guest) {
      name.textContent = nameOf(guest);
      since.textContent = sinceText(guest);
      watches.textContent = t("card.watches", { count: guest.watches });
      const known = cards.some((card) => sameCard(card, guest));
      const focused = [keep, drop].includes(document.activeElement);
      keep.hidden = known;
      drop.hidden = !known;
      if (focused) (known ? drop : keep).focus();
      draw(portrait, guest.outfit, guest.colour);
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
