// What a contract can be asked for, read from its code, and what another version of the code makes different.
import { contract } from "@stellar/stellar-sdk";
import { canReplaceItself } from "./history.js";

/** "i128", "bytes_n<32>", "option<Limits>": a type as the author of the contract would write it, more or less. */
function typeName(type) {
  if (typeof type !== "object") return String(type);
  const [[kind, inner]] = Object.entries(type);
  return kind === "udt" ? inner.name : `${kind}<${Object.values(inner).flat().map(typeName).join(", ")}>`;
}

/**
 * Every function by its name: "deposit" -> "deposit(from: address, amount: i128): i128". Which there are, the code itself says.
 * What they take is only a description by its author: "drain(?)" is one that the description leaves out.
 */
export async function readFunctions(wasm) {
  const exported = WebAssembly.Module.exports(await WebAssembly.compile(wasm)).filter(({ kind }) => kind === "function");
  const functions = new Map(exported.map(({ name }) => [name, `${name}(?)`]));
  let described = [];
  try {
    described = contract.Spec.fromWasm(wasm).funcs();
  } catch {
    // Code without a description, or with one that nobody can read.
  }
  for (const entry of described) {
    const { name, inputs, outputs } = JSON.parse(JSON.stringify(entry, (_, value) => (typeof value === "bigint" ? String(value) : value)));
    if (!functions.has(name)) continue;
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
