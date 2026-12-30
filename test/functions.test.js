import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { compareCode, readFunctions } from "../src/functions.js";

const wasm = (name) => readFile(new URL(`../wasm/${name}.wasm`, import.meta.url));

test("functions are read from real code, with their types", async () => {
  const functions = await readFunctions(await wasm("tripwire"));
  assert.equal(functions.size, 9);
  assert.equal(functions.get("approve"), "approve(owner: address, target: address, reviewed_hash: bytes_n<32>): result<void, Error>");
  assert.equal(functions.get("set_limits"), "set_limits(owner: address, target: address, limits: option<Limits>): result<void, Error>");
});

/** The same code with an exported function under another name of the same length. What it says about itself stays. */
const renamed = (bytes, from, to) => {
  const at = bytes.lastIndexOf(Buffer.concat([Buffer.from([from.length]), Buffer.from(from)]), exportsEnd(bytes));
  const copy = Buffer.from(bytes);
  copy.write(to, at + 1);
  return copy;
};
/** Where the section of exports (number 7) ends. */
function exportsEnd(bytes) {
  for (let at = 8; ; ) {
    const id = bytes[at++];
    let size = 0;
    for (let shift = 0, more = true; more; shift += 7) {
      more = bytes[at] > 127;
      size |= (bytes[at++] & 127) << shift;
    }
    at += size;
    if (id === 7) return at;
  }
}

test("a function that the code has but does not describe is not hidden, and one it only claims to have is gone", async () => {
  const vault = await wasm("demo_vault");
  const { added, removed } = await compareCode(vault, renamed(vault, "deposit", "drained"));
  assert.deepEqual(added, ["drained(?)"]);
  assert.deepEqual(removed.map((text) => text.split("(")[0]), ["deposit"]);
});

test("the swap of the demo shop: a door for the owner is new, and nobody can swap it back", async () => {
  const { added, removed, changed, replaceable } = await compareCode(await wasm("demo_till"), await wasm("demo_till_swapped"));
  assert.deepEqual(added.map((text) => text.split("(")[0]), ["sweep"]);
  assert.deepEqual(removed.map((text) => text.split("(")[0]).sort(), ["__constructor", "upgrade"]);
  assert.deepEqual(changed, []);
  assert.deepEqual(replaceable, [true, false]);
});

test("the same code has no difference, and a function that takes something else is told as before and after", async () => {
  const vault = await wasm("demo_vault");
  assert.deepEqual(await compareCode(vault, vault), { added: [], removed: [], changed: [], replaceable: [true, true] });
  const { changed } = await compareCode(await wasm("demo_till"), vault);
  assert.deepEqual(changed.map(([before, after]) => [before.split("(")[0], after.split("(")[0]]), [["__constructor", "__constructor"]]);
});

test("code without a description still has its functions", async () => {
  const vault = await wasm("demo_vault");
  const bare = Buffer.from(vault);
  bare.write("contractspecvX", bare.indexOf("contractspecv0"));
  const functions = await readFunctions(bare);
  assert.deepEqual([...functions.keys()].sort(), [...(await readFunctions(vault)).keys()].sort());
  for (const [name, text] of functions) assert.equal(text, `${name}(?)`);
});
