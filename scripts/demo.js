/** Plays the whole story on Stellar testnet with throwaway accounts: npm run demo */
import { STORY_TEXT, playStory } from "../src/story.js";
import { play, read, readJson, record, save, testnet, tripwire } from "./play.js";

const options = {
  tripwire,
  reviewedWasm: await read("wasm/demo_till.wasm"),
  replacementWasm: await read("wasm/demo_till_swapped.wasm"),
};
const steps = await play(playStory(testnet, options), STORY_TEXT, "shop");

/** Refreshes the data the page shows before anyone presses a button. */
async function saveForPage() {
  const example = ({ target, payer }) => ({ contractId: target, owner: payer });
  let swapped;
  for await (const step of playStory(testnet, options)) {
    if (step.id === "ready") swapped = example(step);
    // Stop here, so that this shop stays swapped and not approved again.
    if (step.id === "plain") break;
  }
  await save("web/recorded-run.json", record(steps));
  await save("web/examples.json", { ...(await readJson("web/examples.json")), swapped, reapproved: example(steps[0]) });
}

if (process.argv.includes("--save")) await saveForPage();
