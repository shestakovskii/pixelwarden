/** Plays the whole story on Stellar testnet with throwaway accounts: npm run demo */
import { readFile, writeFile } from "node:fs/promises";
import { TESTNET, Testnet } from "../src/network.js";
import { STORY_TEXT, playStory } from "../src/story.js";

const file = (path) => new URL(`../${path}`, import.meta.url);
const { tripwire } = JSON.parse(await readFile(file("deployments.json"), "utf8"));
const testnet = new Testnet();
const options = {
  tripwire,
  reviewedWasm: await readFile(file("wasm/demo_till.wasm")),
  replacementWasm: await readFile(file("wasm/demo_till_swapped.wasm")),
};

console.log(`PixelWarden contract ${tripwire}\nPreparing throwaway testnet accounts (about 20 seconds)...`);
const steps = [];
for await (const step of playStory(testnet, options)) {
  steps.push(step);
  console.log(`\n${steps.length}. ${STORY_TEXT[step.id]}`);
  if (step.target) console.log(`   shop ${step.target}`);
  if (step.wasmHash) console.log(`   code ${step.wasmHash}`);
  if (step.reason) console.log(`   Contract error: ${step.reason}`);
  if (step.tx) console.log(`   ${TESTNET.explorer}/tx/${step.tx}`);
}
console.log("\nAll checks passed.");

/** Refreshes the data the page shows before anyone presses a button. */
async function saveForPage() {
  const example = ({ target, payer }) => ({ contractId: target, owner: payer });
  let swapped;
  for await (const step of playStory(testnet, options)) {
    if (step.id === "ready") swapped = example(step);
    // Stop here, so that this shop stays swapped and not approved again.
    if (step.id === "refusedEarly") break;
  }
  const save = (path, data) => writeFile(file(path), `${JSON.stringify(data, null, 2)}\n`);
  await save("web/recorded-run.json", { recordedAt: new Date().toISOString(), tripwire, steps });
  await save("web/examples.json", { swapped, reapproved: example(steps[0]) });
}

if (process.argv.includes("--save")) await saveForPage();
