/** The payer's own rules on testnet: limits, a guarded deposit, the next version accepted early: npm run demo:rules */
import { RULES_TEXT, playRules } from "../src/rules.js";
import { play, read, record, save, testnet, tripwire } from "./play.js";

const options = {
  tripwire,
  vaultWasm: await read("wasm/demo_vault.wasm"),
  nextWasm: await read("wasm/demo_till_swapped.wasm"),
};
const steps = await play(playRules(testnet, options), RULES_TEXT, "vault");
if (process.argv.includes("--save")) await save("web/recorded-rules.json", record(steps));
