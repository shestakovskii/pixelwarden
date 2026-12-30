// The test wallet of `npm run pay` and `npm run agent`. Its key lies in one file, .env, which Git ignores.
import { appendFile, chmod, readFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import { Keypair } from "@stellar/stellar-sdk";

const NAME = "PIXELWARDEN_TEST_KEY";

/** null: there is none yet. A key that cannot be read is an error, and the error does not repeat it. */
export async function readWallet(path) {
  const text = await readFile(path, "utf8").catch((error) => {
    if (error.code === "ENOENT") return "";
    throw error;
  });
  const secret = parseEnv(text)[NAME];
  if (!secret) return null;
  try {
    return Keypair.fromSecret(secret);
  } catch {
    throw new Error(`${NAME} in .env is not a secret key of Stellar`);
  }
}

/** A new one with play money. It is kept only once the faucet has filled it. */
export async function makeWallet(testnet, path) {
  const keys = Keypair.random();
  await testnet.fund(keys.publicKey());
  const other = await readWallet(path); // made meanwhile by the same command in another window: one wallet is enough
  if (other) return other;
  await appendFile(path, `\n# A throwaway key for Stellar testnet, made by PixelWarden. Never send real money to it.\n${NAME}=${keys.secret()}\n`, { mode: 0o600 });
  await chmod(path, 0o600); // the file may have been there before, open to others
  return keys;
}
