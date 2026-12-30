// Amounts and failures of the page "Free trial" as words.
import { formatAmount } from "../../../src/terms.js";
import { failure } from "../failure.js";
import { WalletError } from "./own-wallet.js";

export const DECIMALS = 7;
/** An amount as the payer wrote it, without the name of the coin. */
export const plain = (units) => formatAmount(units, DECIMALS);
export const xlm = (units) => `${plain(units)} XLM`;

/** The arguments of t() for what stopped a wallet, a trick or a payment. */
export const trouble = (error) => (error instanceof WalletError ? [error.key] : failure("trial.failed", error));
