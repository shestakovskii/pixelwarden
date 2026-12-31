// Amounts and failures of the page "Wallet" as words.
import { formatAmount } from "../../../src/terms.js";
import { UnsureError } from "../../../src/network.js";
import { element } from "../dom.js";
import { failure } from "../failure.js";
import { getLocale, t } from "../i18n/i18n.js";
import { explorerLink } from "../run-view.js";
import { WalletError } from "./own-wallet.js";

export const DECIMALS = 7;
/** An amount as the payer wrote it, without the name of the coin. */
export const plain = (units) => formatAmount(units, DECIMALS);
export const xlm = (units) => `${plain(units)} XLM`;
/** A balance to look at: whole coins, rounded down. Less than 100 is shown as it is. */
export const about = (units) => (units < 1_000_000_000n ? xlm(units) : `${(units / 10_000_000n).toLocaleString(getLocale())} XLM`);

/** The arguments of t() for what stopped a wallet, a trick or a payment. */
export const trouble = (error) => (error instanceof WalletError ? [error.key] : error instanceof UnsureError ? ["wallet.unsure"] : failure("wallet.failed", error));

/** Into a node that is read aloud with every change: it stays as it is when it says the same already. */
export function say(node, ...parts) {
  const next = element("p");
  next.append(...parts);
  if (next.innerHTML !== node.innerHTML) node.replaceChildren(...next.childNodes);
}

/** Such words in a node, and after them the transaction, if there is one that somebody should look at. */
export function tell(node, words, tx = null) {
  say(node, words ? t(...words) : "", ...(tx ? [" ", explorerLink(t("story.transaction"), `tx/${tx}`)] : []));
}
