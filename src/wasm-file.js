import { toHex } from "./network.js";

/** Far above what the network accepts for a contract, far below what would freeze a page. */
export const LARGEST_WASM = 1024 * 1024;

const MAGIC = [0x00, 0x61, 0x73, 0x6d]; // "\0asm", the start of every Wasm file

/**
 * The same fingerprint that Stellar keeps for a contract's code: SHA-256 of the file.
 * Throws an Error whose `code` is "large" or "notWasm" when the file cannot be a contract.
 */
export async function fingerprint(file) {
  const refuse = (code) => Object.assign(new Error(`This is not contract code: ${code}`), { code });
  if (file.size > LARGEST_WASM) throw refuse("large");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length < 8 || MAGIC.some((value, i) => bytes[i] !== value)) throw refuse("notWasm");
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
}
