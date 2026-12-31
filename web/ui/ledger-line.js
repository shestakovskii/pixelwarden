// The number of the newest ledger of testnet, while somebody sees it.
import { inWindow } from "./dom.js";
import { getLocale, t } from "./i18n/i18n.js";

const EVERY = 5000; // ms: about as often as the network closes one

/** server: has getLatestLedger(). */
export function createLedgerLine(node, server) {
  let number = null;
  let failed = false;
  let timer = 0;

  function render() {
    node.dataset.state = failed ? "off" : number ? "live" : "";
    node.textContent = failed ? t("ledger.silent") : number ? t("ledger.live", { number: number.toLocaleString(getLocale()) }) : "";
  }

  let asking = false;
  async function ask() {
    if (asking) return;
    asking = true;
    if (!document.hidden && inWindow(node)) {
      const next = await server.getLatestLedger().then(({ sequence }) => sequence, () => null);
      failed = next === null;
      if (next && next > (number ?? 0)) number = next; // one of several servers may be a little behind
      render();
    }
    asking = false;
    clearTimeout(timer);
    if (!document.hidden) timer = setTimeout(ask, EVERY);
  }
  /** Nobody asks while the page is hidden. Whoever comes back does not wait for the next turn. */
  document.addEventListener("visibilitychange", () => {
    clearTimeout(timer);
    if (!document.hidden) ask();
  });
  window.addEventListener("pw:locale", render);
  render();
  if (!document.hidden) ask();
}
