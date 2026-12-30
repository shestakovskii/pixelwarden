// The visitor's own wallet. It signs, this page never sees its key. Each gives what payer.js needs as a signer:
// { address, signTransaction(xdr) }. What comes back is compared with what was sent in src/network.js.
import { StrKey } from "@stellar/stellar-sdk";
import { TESTNET } from "../../../src/network.js";

/** key: the text of the page that says what went wrong. */
export class WalletError extends Error {
  constructor(key) {
    super(key);
    this.key = key;
  }
}

const REFUSED = -4; // both wallets give this number when the visitor says no
/** What went wrong: an error with a number, or, from Albedo, an answer with such an error in it. */
const complain = (failed) => {
  const { code, message } = failed?.error ?? failed ?? {};
  return code === REFUSED ? new WalletError("wallet.declined") : new Error(message ?? "the wallet did not say why");
};

/** What the wallet calls its address becomes part of links and of what is signed. */
function accountOf(address) {
  if (!StrKey.isValidEd25519PublicKey(address)) throw new Error("the wallet gave no address of an account");
  return address;
}

/** The library is loaded by the press that asks for it. The one of Varial comes as an old module: its functions may be under "default". */
const LIBRARIES = {
  varial: async () => {
    const library = await import("@stellar/varial-sdk");
    return library.requestAccess ? library : library.default;
  },
  albedo: async () => (await import("@albedo-link/intent")).default,
};

const CONNECT = {
  /** An extension of the browser. It answers with an error as a field, it does not throw. */
  async varial(library) {
    const ask = async (name, ...params) => {
      const answer = await library[name](...params);
      if (answer.error) throw complain(answer.error);
      return answer;
    };
    if (!(await library.isConnected()).isConnected) throw new WalletError("wallet.missing");
    const address = accountOf((await ask("requestAccess")).address);
    const onTestnet = async () => {
      if ((await ask("getNetworkDetails")).networkPassphrase !== TESTNET.passphrase) throw new WalletError("wallet.network");
    };
    await onTestnet();
    return {
      address,
      async signTransaction(xdr) {
        await onTestnet(); // it may have been switched meanwhile
        const { signedTxXdr, signerAddress } = await ask("signTransaction", xdr, { networkPassphrase: TESTNET.passphrase, address });
        if (signerAddress && signerAddress !== address) throw new WalletError("wallet.otherAccount");
        return signedTxXdr;
      },
    };
  },

  /**
   * A page of its own, in a small window. A browser opens one only after a press, so every signature is asked for by press().
   * It does not tell when that window is closed, so the visitor needs a way out while it is open: press() has one.
   */
  async albedo(library, press) {
    const ask = (name, params) => library[name](params).catch((error) => Promise.reject(complain(error)));
    const token = crypto.randomUUID();
    const pubkey = accountOf((await press(() => ask("publicKey", { token }), { words: "wallet.choose", isPressed: true })).pubkey);
    return {
      address: pubkey,
      signTransaction: (xdr) =>
        press(async () => {
          const answer = await ask("tx", { xdr, pubkey, network: "testnet", submit: false });
          if (answer.pubkey && answer.pubkey !== pubkey) throw new WalletError("wallet.otherAccount");
          return answer.signed_envelope_xdr;
        }),
    };
  },
};

export const WALLETS = { varial: "Varial", albedo: "Albedo" };

/**
 * press(open, { words, isPressed }): shows a button, calls open() when it is pressed and gives what that gives.
 * isPressed: the visitor has just pressed something else for it, so open() is called at once.
 * libraries: only the tests have others.
 */
export async function connect(name, { press, libraries = LIBRARIES }) {
  return CONNECT[name](await libraries[name](), press);
}
