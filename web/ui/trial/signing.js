// A bar that waits for the visitor's press: some wallets open a window for each signature, and browsers allow that only after a press.
import { button, element, labelled, metalButton } from "../dom.js";
import { applyI18n } from "../i18n/i18n.js";
import { WalletError } from "./own-wallet.js";

/** Gives press(open, options), see own-wallet.js. The bar stays while the window is open: whoever has closed it can go on from here. */
export function createSigning() {
  const bar = element("div", "", { id: "signing", role: "alert", hidden: "" });
  document.body.append(bar);
  let cancel = () => {};
  window.addEventListener("pw:locale", () => applyI18n(bar));

  return function press(open, { words = "wallet.sign", isPressed = false } = {}) {
    cancel(); // a question of before that nobody has answered
    return new Promise((resolve, reject) => {
      let isOver = false;
      const end = (settle) => (value) => {
        if (isOver) return; // an answer that comes after "Cancel"
        isOver = true;
        bar.hidden = true;
        settle(value);
      };
      cancel = () => end(reject)(new WalletError("wallet.declined"));
      const go = metalButton("wallet.open", () => open().then(end(resolve), end(reject)), { class: "metal small" });
      bar.replaceChildren(labelled(words, {}, "p"), go, button("wallet.cancel", () => cancel(), { class: "quiet" }));
      applyI18n(bar);
      bar.hidden = false;
      go.focus({ preventScroll: true });
      if (isPressed) go.click();
    });
  };
}
