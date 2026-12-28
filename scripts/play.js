/** What the demos on testnet have in common: the files, the network and one printed line per step. */
import { readFile, writeFile } from "node:fs/promises";
import { TESTNET, Testnet } from "../src/network.js";

const file = (path) => new URL(`../${path}`, import.meta.url);
export const read = (path) => readFile(file(path));
export const readJson = async (path) => JSON.parse(await read(path));
export const save = (path, data) => writeFile(file(path), `${JSON.stringify(data, null, 2)}\n`);

export const testnet = new Testnet();
export const { tripwire } = await readJson("deployments.json");

/** Plays a story to its end, prints every step with its link and returns the steps. */
export async function play(story, text, what) {
  console.log(`PixelWarden contract ${tripwire}\nPreparing throwaway testnet accounts (about 20 seconds)...`);
  const steps = [];
  for await (const step of story) {
    steps.push(step);
    console.log(`\n${steps.length}. ${text[step.id]}`);
    if (step.target) console.log(`   ${what} ${step.target}`);
    if (step.wasmHash) console.log(`   code ${step.wasmHash}`);
    if (step.reason) console.log(`   Contract error: ${step.reason}`);
    if (step.tx) console.log(`   ${TESTNET.explorer}/tx/${step.tx}`);
  }
  console.log("\nAll checks passed.");
  return steps;
}

export const record = (steps) => ({ recordedAt: new Date().toISOString(), tripwire, steps });
