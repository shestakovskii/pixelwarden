// The button "Wallet" in the header of both pages: whoever has registered one sees whose it is.
import { short } from "../dom.js";
import { t } from "../i18n/i18n.js";

/** wallet(): { address, balance } or null. The balance is a text, and may be missing. Gives render(). */
export function createChip(node, wallet) {
  function render() {
    const { address, balance } = wallet() ?? {};
    node.classList.toggle("is-mine", Boolean(address));
    const words = node.querySelector("span") ?? node; // beside it lies the metal
    words.textContent = address ? [`${short(address).slice(0, 4)}…${address.slice(-4)}`, balance].filter(Boolean).join(" · ") : t("nav.wallet");
    if (address) node.setAttribute("aria-label", `${t("nav.wallet")} ${words.textContent}`);
    else node.removeAttribute("aria-label");
  }
  window.addEventListener("pw:locale", render);
  render();
  return render;
}

/** The practice wallet that was registered in this browser. Only the address is read, and nobody is asked about it. */
export function registeredHere(storage) {
  try {
    const address = storage?.getItem("pixelwarden.wallet.address");
    return /^G[A-Z2-7]{55}$/.test(address) ? { address } : null;
  } catch {
    return null;
  }
}
