// What a contract can be asked for, read from its code, and what another version of the code makes different.
import { contract } from "@stellar/stellar-sdk";
import { canReplaceItself } from "./history.js";

/** "i128", "bytes_n<32>", "option<Limits>": a type as the author of the contract would write it, more or less. */
function typeName(type) {
  if (typeof type !== "object") return String(type);
  const [[kind, inner]] = Object.entries(type);
  return kind === "udt" ? inner.name : `${kind}<${Object.values(inner).flat().map(typeName).join(", ")}>`;
}

/** Every function by its name: "deposit" -> "deposit(from: address, amount: i128): i128". */
export async function readFunctions(wasm) {
  const spec = await contract.Spec.fromWasm(wasm);
  const functions = new Map();
  for (const entry of spec.funcs()) {
    const { name, inputs, outputs } = JSON.parse(JSON.stringify(entry, (_, value) => (typeof value === "bigint" ? String(value) : value)));
    const takes = inputs.map((input) => `${input.name}: ${typeName(input.type)}`).join(", ");
    functions.set(name, `${name}(${takes})${outputs.length ? `: ${outputs.map(typeName).join(", ")}` : ""}`);
  }
  return functions;
}

/**
 * What is different in the newer code, as far as its functions say. { added, removed: [text], changed: [[before, after]],
 * replaceable: [before, after] }. Nothing of it means: the same functions, and the difference is inside them.
 */
export async function compareCode(older, newer) {
  const [before, after, ...replaceable] = await Promise.all([readFunctions(older), readFunctions(newer), canReplaceItself(older), canReplaceItself(newer)]);
  return {
    added: [...after].filter(([name]) => !before.has(name)).map(([, text]) => text),
    removed: [...before].filter(([name]) => !after.has(name)).map(([, text]) => text),
    changed: [...before].filter(([name, text]) => after.has(name) && after.get(name) !== text).map(([name, text]) => [text, after.get(name)]),
    replaceable,
  };
}
