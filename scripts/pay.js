/**
 * Pays a testnet contract through PixelWarden, with a test wallet whose key lies in .env.
 *
 *   npm run pay -- <contract> <XLM>                    looks at the code, then pays if it is approved
 *   npm run pay -- <contract> <XLM> --approve <hash>   approves exactly this code first
 *   npm run pay -- <contract> --per-payment 5 --per-day 20     sets limits; --no-limits removes them
 *
 * Ends with 0 when all is done, 2 when PixelWarden refused, 1 when something is wrong.
 */
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { TESTNET } from "../src/network.js";
import { WRONG, readOptions, runPay, xlm } from "../src/pay-command.js";
import { Payer, isContract } from "../src/payer.js";
import { makeWallet, readWallet } from "../src/wallet-file.js";
import { readJson, testnet, tripwire } from "./play.js";

const USAGE = "Usage: npm run pay -- <contract> [<XLM>] [--approve <hash>] [--per-payment <XLM>] [--per-day <XLM>] [--no-limits]";
const ENV = fileURLToPath(new URL("../.env", import.meta.url));

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { approve: { type: "string" }, "per-payment": { type: "string" }, "per-day": { type: "string" }, "no-limits": { type: "boolean" } },
  });
  const [contract, amount, ...rest] = positionals;
  if (!isContract(contract ?? "") || rest.length) throw new Error(`${USAGE}\nThe address of a contract starts with C.`);
  const options = readOptions({ contract, amount, approve: values.approve, perPayment: values["per-payment"], perDay: values["per-day"], noLimits: values["no-limits"] });

  let wallet = await readWallet(ENV);
  if (!wallet) {
    console.log("Making a test wallet, about 10 seconds. Its key goes into .env and nowhere else.");
    wallet = await makeWallet(testnet, ENV);
  }
  const payer = new Payer(testnet, tripwire, wallet);
  console.log(`Testnet   play money only\nWallet    ${payer.address}, ${xlm(await payer.balance())}`);
  const words = await readJson("web/ui/i18n/locales/en.json");
  process.exitCode = await runPay({ payer, words, say: console.log, link: (tx) => `${TESTNET.explorer}/tx/${tx}` }, options);
} catch (error) {
  console.error(error.message);
  process.exitCode = WRONG;
}
