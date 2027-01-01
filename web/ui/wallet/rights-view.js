// "Who can still take?": rights to take coins that are still open, and a way to close each.
import { XLM } from "../../../src/payer.js";
import { formatAmount } from "../../../src/terms.js";
import { $, button, element } from "../dom.js";
import { applyI18n, getLocale, t } from "../i18n/i18n.js";
import { nameOf } from "./names.js";
import { tell, trouble } from "./words.js";

const EXAMPLE = 400_000_000n; // 40 XLM
const DAY = 17_280; // ledgers, one in about 5 seconds
const worth = ({ amount, decimals, symbol }) => `${formatAmount(amount, decimals)} ${symbol}`;
const STATES = ["Unchanged", "NextAccepted", "Changed", "Unknown", "Account"];

/** openShop: gives a demo shop for the example. onClosed(): a right is gone. */
export function createRightsView({ session, overview, openShop, onClosed }) {
  let note = null; // { words, tx, failed, running }

  async function act(words, work, done) {
    if (session.busy) return;
    note = { words, running: true };
    try {
      const tx = await session.run(work);
      note = { words: done, tx };
      return true;
    } catch (error) {
      note = { words: trouble(error), tx: error.tx, failed: true };
      return false;
    } finally {
      render();
    }
  }

  const close = async ({ token, spender }) => {
    const isClosed = await act(["pay.sending"], async (payer) => {
      const tx = await payer.allow(token, spender, 0n);
      overview.forget({ token, spender });
      return tx;
    }, ["rights.closed"]);
    if (isClosed) onClosed();
  };

  const example = () =>
    act(["trick.preparing"], async (payer) => {
      const shop = await openShop();
      const { sequence } = await session.testnet.server.getLatestLedger();
      const tx = await payer.allow(XLM, shop.address, EXAMPLE, sequence + DAY);
      overview.know({ token: XLM, spender: shop.address });
      return tx;
    }, ["rights.opened"]);

  /** The day by the ledgers that are left. It is near enough: nobody closes one in exactly 5 seconds. */
  function endOf(until) {
    if (until === null) return t("rights.noEnd");
    const at = new Date(Date.now() + ((until - overview.data.ledger) / DAY) * 86_400_000);
    return t("rights.until", { day: at.toLocaleDateString(getLocale(), { day: "numeric", month: "long", year: "numeric" }) });
  }

  function row(right) {
    const { symbol, decimals, spender, amount, until, status } = right;
    const item = element("li");
    const state = element("span", "", { class: `state ${status === "Changed" ? "bad" : ""}` });
    const code = STATES.includes(status) ? `${t(`rights.status.${status}`)} ` : "";
    state.append(element("b", t("rights.may", { amount: worth({ amount, decimals, symbol }) })), element("small", code + endOf(until)));
    const press = button("rights.close", () => close(right));
    press.disabled = session.busy;
    item.append(nameOf(spender), state, press);
    applyI18n(item);
    return item;
  }

  function render() {
    const { data, state } = overview;
    const open = data?.open ?? [];
    const sums = new Map(); // by coin: two coins may have the same name
    for (const { token, amount, ...coin } of open) sums.set(token, { ...coin, amount: (sums.get(token)?.amount ?? 0n) + amount });
    $("rights-list").replaceChildren(...open.map(row));
    $("rights-none").hidden = !data || open.length + data.foreign + data.morePairs > 0; // only if nothing was left out
    $("rights-example").hidden = !data || open.length > 0;
    $("rights-example").disabled = session.busy;
    $("rights-sum").textContent = open.length ? t("rights.sum", { amount: [...sums.values()].map(worth).join(", ") }) : "";
    const day = data && new Date(data.since).toLocaleDateString(getLocale(), { day: "numeric", month: "long" });
    $("rights-scope").textContent = data ? t("rights.scope", { day }) : "";
    $("rights-foreign").textContent = data?.foreign ? t("rights.foreign", { count: data.foreign }) : "";
    $("rights-more").textContent = data?.morePairs ? t("rights.more", { count: data.morePairs }) : "";
    const reading = state && { words: [`dash.${state}`], running: state === "reading", failed: state === "failed" };
    const isOver = state === "failed" && !note?.running && !note?.failed; // what went well is said until something else goes wrong
    const shown = isOver ? reading : (note ?? reading);
    tell($("rights-note"), shown?.words, shown?.tx);
    $("rights-note").classList.toggle("shimmer", Boolean(shown?.running));
    $("rights-note").classList.toggle("error", Boolean(shown?.failed));
  }

  $("rights-example").addEventListener("click", example);
  overview.addEventListener("change", render);
  session.addEventListener("change", () => {
    if (!session.payer) note = null;
    render();
  });
  window.addEventListener("pw:locale", render);
  render();
}
