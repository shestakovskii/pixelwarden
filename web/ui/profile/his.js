// His profile on both pages, index.html and wallet.html: its windows, how he looks, and the messages about things that were won.
import { readCode } from "../../../src/passport.js";
import { $ } from "../dom.js";
import { t } from "../i18n/i18n.js";
import { notify, settleNotices } from "../notices.js";
import { STUDIO_KEY } from "../page.js";
import { inStudio } from "../choices.js";
import { tintPage } from "../tint.js";
import { createProfile } from "./profile.js";
import { drawSign } from "./scenery.js";
import { createShare } from "./share.js";
import { KEY } from "./store.js";
import { rarityOf } from "./things.js";
import { createWardrobe } from "./wardrobe.js";
import { createWelcome } from "./welcome.js";

/**
 * server: where the watched contracts are read. tools: see createTools.
 * onDress(look): he or the page looks different now; look has the plate, the backdrop and the clothes, his own or those of
 * the card that is open. onDialog(): a window was opened or closed, or the profile shows another tab.
 */
export function createHis({ store, server, tools, onDress, onDialog }) {
  let warden = null;
  let guest = null; // the card of another warden that is open now: ours shows how that one looks
  const root = document.documentElement;

  function dress() {
    const look = guest ?? store.data;
    const locked = store.data.locked || Boolean(guest);
    warden?.setOutfit(look.outfit);
    warden?.setColour(look.colour);
    warden?.setLocked(locked);
    warden?.setOutlined(store.data.outline);
    root.toggleAttribute("data-locked", locked);
    tintPage(look.colour);
    onDress(look);
  }

  /** The windows stand where the words are, so the words step back. He stays in sight, unless a window needs the whole page. */
  function told() {
    root.classList.toggle("is-profile", Boolean(document.querySelector("dialog[open]")));
    settleNotices();
    onDialog();
  }

  // First of all who listen: he changes, then the profile and the wardrobe draw him as he is.
  store.addEventListener("change", dress);
  const read = (id) => readCode(server, id);
  const profile = createProfile({ store, readCode: read, tools, onOpen: told });
  const welcome = createWelcome({ store, readCode: read, openProfile: profile.open, onOpen: told });
  const share = createShare({
    store,
    onOpen: told,
    onGuest: (card) => {
      guest = card;
      dress();
    },
    draw: (canvas, outfit, colour) => warden?.drawPortrait(canvas, outfit, colour),
    paintFigure: (canvas, outfit, colour) => (warden ? warden.paintPicture(canvas, outfit, colour) : false),
  });
  $("profile-open").addEventListener("click", () => {
    if ($("profile").open) $("profile").close();
    else if (store.started) profile.open();
    else welcome.open();
  });

  // --- What was won, and what he has on ---
  const drawAny = (canvas, slot, value, turn) => (slot === "backdrop" ? drawSign(canvas, value) : warden.drawIcon(canvas, slot, value, turn));
  /** For a message about a thing. Without the warden there is nobody to draw clothes. */
  function pictureOf(name) {
    const [slot, value] = name.split(".");
    return (warden || slot === "backdrop") && { rarity: rarityOf(name), turns: slot !== "backdrop", draw: (canvas, turn) => drawAny(canvas, slot, value, turn) };
  }
  function offer(key, name) {
    const [slot, value] = name.split(".");
    if (slot === "backdrop") {
      const show = { label: "wardrobe.show", run: () => store.update({ backdrop: value }) };
      notify("ok", () => t("wardrobe.wonBackdrop", { thing: t(`wardrobe.${name}`) }), show, pictureOf(name));
      return;
    }
    const wear = { label: "wardrobe.wear", run: () => store.wear(slot, value) };
    notify("ok", () => t(key, { thing: t(`wardrobe.${name}`) }), store.data.locked ? null : wear, pictureOf(name));
  }
  let lastWorn = () => {};
  /** He has something new on. Only the newest of these messages stays. */
  function tellWorn(name) {
    lastWorn();
    const words = () => t("wardrobe.worn", { thing: `${t(`wardrobe.${name}`)}, ${t(`wardrobe.rarity.${rarityOf(name)}`)}` });
    lastWorn = notify("ok", words, null, pictureOf(name));
  }
  store.addEventListener("won", ({ detail }) => detail.forEach((name) => offer("wardrobe.won", name)));
  window.addEventListener("storage", ({ key }) => {
    if (key === (inStudio ? STUDIO_KEY : KEY) || key === null) store.reload();
  });

  return {
    profile, share, told, dress, offer, tellWorn, drawAny,
    /** The profile has the whole page now, without him. */
    get isFull() {
      return profile.isFull;
    },
    /** He is loaded last. headings: the keys of those that can wear something, none on the page Wallet. */
    setWarden(created, headings = []) {
      warden = created;
      dress();
      createWardrobe({ store, warden: created, portrait: profile.portrait, entrance: profile.wardrobeTab, headings });
      welcome.setWarden(created);
      share.render(); // now the kept cards can be drawn
    },
  };
}
