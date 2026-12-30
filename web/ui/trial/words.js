// Amounts and failures of the page "Free trial" as words.
import { formatAmount } from "../../../src/terms.js";
import { UnsureError } from "../../../src/network.js";
import { failure } from "../failure.js";
import { t } from "../i18n/i18n.js";
import { explorerLink } from "../run-view.js";
import { WalletError } from "./own-wallet.js";

export const DECIMALS = 7;
/** An amount as the payer wrote it, without the name of the coin. */
export const plain = (units) => formatAmount(units, DECIMALS);
export const xlm = (units) => `${plain(units)} XLM`;

/** The arguments of t() for what stopped a wallet, a trick or a payment. */
export const trouble = (error) => (error instanceof WalletError ? [error.key] : error instanceof UnsureError ? ["trial.unsure"] : failure("trial.failed", error));

/** Such words in a node, and after them the transaction, if there is one that somebody should look at. */
export function tell(node, words, tx = null) {
  node.textContent = words ? t(...words) : "";
  if (tx) node.append(" ", explorerLink(t("story.transaction"), `tx/${tx}`));
}
