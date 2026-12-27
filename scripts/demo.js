/** Plays the whole story on Stellar testnet with throwaway accounts: npm run demo */
import { readFile, writeFile } from "node:fs/promises";
import { TESTNET, Testnet } from "../src/network.js";
import { STORY_TEXT, playStory } from "../src/story.js";

const file = (path) => new URL(`../${path}`, import.meta.url);
const { tripwire } = JSON.parse(await readFile(file("deployments.json"), "utf8"));
const steps = [];

console.log(`Tripwire ${tripwire}\nPreparing throwaway testnet accounts (about 20 seconds)...`);
const story = playStory(new Testnet(), {
  tripwire,
  reviewedWasm: await readFile(file("wasm/demo_till.wasm")),
  replacementWasm: await readFile(file("wasm/demo_till_swapped.wasm")),
});
for await (const step of story) {
  steps.push(step);
  console.log(`\n${steps.length}. ${STORY_TEXT[step.id]}`);
  if (step.target) console.log(`   shop ${step.target}`);
  if (step.wasmHash) console.log(`   code ${step.wasmHash}`);
  if (step.reason) console.log(`   Tripwire error: ${step.reason}`);
  if (step.tx) console.log(`   ${TESTNET.explorer}/tx/${step.tx}`);
}
console.log("\nAll checks passed.");

if (process.argv.includes("--save")) {
  const run = { recordedAt: new Date().toISOString(), tripwire, steps };
  await writeFile(file("web/recorded-run.json"), `${JSON.stringify(run, null, 2)}\n`);
}
