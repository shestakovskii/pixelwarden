import {
  Account,
  Address,
  BASE_FEE,
  Contract,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  contract,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

export const TESTNET = {
  rpcUrl: "https://soroban-testnet.stellar.org",
  horizon: "https://horizon-testnet.stellar.org",
  passphrase: Networks.TESTNET,
  patience: 20_000, // ms a server may be silent
  explorer: "https://stellar.expert/explorer/testnet",
};

/** The network with the real money. This project only looks at it: there is a server to ask, and nothing here signs or sends. */
export const PUBLIC = {
  rpcUrl: "https://mainnet.sorobanrpc.com",
  horizon: "https://horizon.stellar.org",
  patience: 20_000,
  explorer: "https://stellar.expert/explorer/public",
  pace: { most: 40, per: 10_000 }, // it lets one visitor ask 50 times in 10 seconds, and hangs up on whoever asks more
};

/** Error numbers of the Tripwire contract, see contracts/tripwire/src/lib.rs. */
export const TRIPWIRE_ERRORS = {
  1: "NotApproved",
  2: "CodeChanged",
  3: "NotWasmContract",
  4: "UnexpectedCode",
  5: "InvalidAmount",
  6: "TargetFailed",
  7: "Expired",
  8: "OverPaymentLimit",
  9: "OverDayLimit",
  10: "OtherToken",
  11: "NextTooEarly",
  12: "InvalidLimits",
  13: "NoNext",
  14: "AllowanceGrew",
};

export const args = {
  address: (value) => new Address(value).toScVal(),
  bytes: (value) => nativeToScVal(value, { type: "bytes" }),
  i128: (value) => nativeToScVal(value, { type: "i128" }),
  u32: (value) => nativeToScVal(value, { type: "u32" }),
  u64: (value) => nativeToScVal(value, { type: "u64" }),
  symbol: (value) => nativeToScVal(value, { type: "symbol" }),
  list: (...values) => xdr.ScVal.scvVec(values),
  /** The ledger wants the names in the order of the alphabet. */
  map: (parts) => xdr.ScVal.scvMap(Object.keys(parts).sort().map((key) => new xdr.ScMapEntry({ key: args.symbol(key), val: parts[key] }))),
  /** Limits of the Tripwire contract. perPayment, perDay: smallest units; until: seconds; null: no such limit. */
  limits: ({ token, perPayment = null, perDay = null, until = null }) => {
    const optional = (value, type) => (value === null ? xdr.ScVal.scvVoid() : args[type](value));
    return args.map({ token: args.address(token), per_payment: optional(perPayment, "i128"), per_day: optional(perDay, "i128"), until: optional(until, "u64") });
  },
};

export const toHex = (bytes) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

export function fromHex(hex) {
  if (!/^([0-9a-f]{2})+$/i.test(hex)) throw new Error(`Not a hex string: ${hex}`);
  return Uint8Array.from(hex.match(/../g), (pair) => parseInt(pair, 16));
}

/** Why a sent transaction failed, taken from the ledger's diagnostic events. */
export function failureReason(result) {
  const events = result.diagnosticEventsXdr ?? [];
  const codes = events
    .flatMap(({ event }) => event.body.v0.topics)
    .filter((topic) => topic.type === "scvError" && topic.error.type === "sceContract")
    .map((topic) => TRIPWIRE_ERRORS[topic.error.contractCode]);
  // The last one is of the call that was sent. An earlier one may be of a target, which numbers its errors itself.
  return codes.findLast(Boolean) ?? null;
}

/** Turns "Error(Contract, #2)" inside a simulation error into "CodeChanged". */
export function tripwireErrorName(message) {
  const code = /Error\(Contract, #(\d+)\)/.exec(message)?.[1];
  return code ? (TRIPWIRE_ERRORS[code] ?? null) : null;
}

/** Who signs: a Keypair, or a wallet of somebody else: { address, signTransaction(xdr) }, which gives back the signed XDR. */
export const addressOf = (signer) => (signer instanceof Keypair ? signer.publicKey() : signer.address);

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** -32004: the public RPC server is busy. 429/503: rate limit or restart. */
const isBusy = (error) => error?.code === -32004 || [429, 503].includes(error?.response?.status);

/** The same for the faucet. Its answer may also come before the RPC server has seen the payment. */
const isCrowded = (error) =>
  isBusy(error) || [502, 504].includes(error?.response?.status) || /NOT_FOUND/.test(error?.message);
const isSilent = (error) => /timeout of/.test(error?.message);

/** The server said no before it took the call: it is busy, or cannot read it. After any other error nobody knows. */
const isNo = (error) => [-32004, -32600, -32601, -32602].includes(error?.code) || error?.response?.status === 429;

/**
 * Repeats a call while the public RPC server says it is busy. Use it only for
 * calls that are safe to repeat; any other error is thrown at once.
 */
export async function retryBusy(action, { attempts = 6, delay = 1000, again = isBusy } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await action();
    } catch (error) {
      if (!again(error) || attempt === attempts) {
        throw error instanceof Error
          ? error
          : new Error(`Stellar RPC: ${error?.message ?? JSON.stringify(error)}`);
      }
      await wait(delay * attempt);
    }
  }
}

/** One account of the ledger. The library's own getAccountEntry says "Account not found" for a silent or busy server too. */
export async function readAccount(server, address) {
  const accountId = Keypair.fromPublicKey(address).xdrPublicKey();
  try {
    return (await server.getLedgerEntry(xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId })))).val.value;
  } catch (error) {
    throw /failed to find an entry/.test(error.message) ? new Error(`Account not found: ${address}`) : error;
  }
}

/** With which error the contract refuses what is being signed; null: it does not. Any other failure is thrown. */
export const refusalOf = (signing) =>
  signing.then(
    () => null,
    (error) => {
      const name = tripwireErrorName(error.message);
      if (name) return name;
      throw error;
    },
  );

/** It may have been sent, and nobody knows yet what became of it. Whoever tries again without a look may pay twice. */
export class UnsureError extends Error {
  constructor(tx) {
    super(`Transaction ${tx} may have been sent, but the ledger has not answered. It may still go through: look at it before you try again`);
    this.tx = tx;
  }
}

/** Gives turn(): it waits while there were `most` turns within the last `per` ms. */
export function createPace({ most, per }) {
  const turns = [];
  let last = Promise.resolve();
  return () =>
    (last = last.then(async () => {
      if (turns.length === most) await wait(Math.max(0, turns.shift() + per - Date.now()));
      turns.push(Date.now());
    }));
}

export function openServer({ rpcUrl, patience, pace }) {
  const server = new rpc.Server(rpcUrl, { timeout: patience });
  if (pace) {
    const turn = createPace(pace);
    server.httpClient.interceptors.request.use(async (request) => {
      await turn();
      return request;
    });
  }
  // An answer that breaks off comes out of the library as one without data, and then as a TypeError.
  server.httpClient.interceptors.response.use((response) => {
    if (response.data === undefined) throw new Error(`network error: the answer broke off, or a timeout of ${patience} ms`);
    return response;
  });
  return server;
}

export class Testnet {
  constructor({ rpcUrl, passphrase, patience } = TESTNET) {
    this.server = openServer({ rpcUrl, patience });
    this.passphrase = passphrase;
  }

  /** seconds: until when the ledger takes it. Whoever signs in a wallet of their own reads it first. */
  #build(account, operation, seconds = 180) {
    return new TransactionBuilder(account, {
      fee: String(Number(BASE_FEE) * 100),
      networkPassphrase: this.passphrase,
    })
      .addOperation(operation)
      .setTimeout(seconds)
      .build();
  }

  /**
   * Fills a throwaway account from the public faucet, which is often crowded. Asking again is safe: an account that has
   * been filled meanwhile is good enough. A faucet that does not answer at all is asked twice.
   */
  async fund(address, delay = 2000) {
    const { friendbotUrl } = await retryBusy(() => this.server.getNetwork());
    let silences = 0;
    const isThere = () => this.server.getAccount(address).then(() => true, () => false);
    await retryBusy(
      async () => {
        try {
          await this.server.fundAddress(address, friendbotUrl);
        } catch (error) {
          if (!(await isThere())) throw error;
        }
      },
      { attempts: 5, delay, again: (error) => isCrowded(error) || (isSilent(error) && ++silences < 2) },
    );
  }

  /** Simulates and signs, but does not send. Throws if the simulation fails. */
  async sign(signer, operation) {
    const address = addressOf(signer);
    const isOurs = signer instanceof Keypair;
    const { seqNum } = await retryBusy(() => readAccount(this.server, address));
    const tx = this.#build(new Account(address, String(seqNum)), operation, isOurs ? 180 : 600);
    const prepared = await retryBusy(() => this.server.prepareTransaction(tx));
    if (isOurs) {
      prepared.sign(signer);
      return prepared;
    }
    // What a wallet gives back is sent only if it is the transaction that was given to it, now with a signature.
    const signed = TransactionBuilder.fromXDR(await signer.signTransaction(prepared.toXDR()), this.passphrase);
    if (toHex(signed.hash()) !== toHex(prepared.hash())) throw new Error("The wallet gave back another transaction. Nothing was sent.");
    if (!signed.signatures.length) throw new Error("The wallet gave back no signature. Nothing was sent.");
    return signed;
  }

  /**
   * Sends a signed transaction and waits for the ledger to accept or reject it. An answer that got lost on the way back
   * says nothing about the payment. Then the ledger is asked, and if it does not know either: UnsureError.
   */
  async submit(tx, delay = 1000) {
    const hash = toHex(tx.hash());
    let lost = 0;
    // The ledger accepts one signed transaction once, so sending it again is safe.
    const again = (error) => isBusy(error) || (!isNo(error) && lost < 2);
    const send = () =>
      retryBusy(
        () =>
          this.server.sendTransaction(tx).catch((error) => {
            if (!isNo(error)) lost++;
            throw error;
          }),
        { delay, again },
      );
    let refused = null;
    try {
      let sent = await send();
      for (let i = 1; sent.status === "TRY_AGAIN_LATER" && i <= 5; i++) {
        await wait(delay * i);
        sent = await send();
      }
      if (sent.status !== "PENDING" && sent.status !== "DUPLICATE") refused = new Error(`Transaction ${hash} was not accepted: ${sent.status}`);
    } catch (error) {
      refused = error;
    }
    if (refused && !lost) throw refused;
    const result = await retryBusy(() => this.server.pollTransaction(hash, { attempts: 40 }), { delay, attempts: 4, again: (error) => isBusy(error) || !isNo(error) }).catch(() => null);
    if (!result || result.status === "NOT_FOUND") throw new UnsureError(hash);
    return { hash, status: result.status, result };
  }

  /** Signs, sends, and throws unless the transaction succeeds. */
  async send(signer, operation) {
    const outcome = await this.submit(await this.sign(signer, operation));
    if (outcome.status !== "SUCCESS") {
      throw new Error(`Transaction ${outcome.hash} ended with ${outcome.status}`);
    }
    return { hash: outcome.hash, value: outcome.result.returnValue };
  }

  /** Runs a call without sending anything. Needs no account and no key. */
  async read(contractId, method, ...params) {
    const nobody = new Account(contract.NULL_ACCOUNT, "0");
    const tx = this.#build(nobody, new Contract(contractId).call(method, ...params));
    const simulation = await retryBusy(() => this.server.simulateTransaction(tx));
    if (rpc.Api.isSimulationError(simulation)) throw new Error(simulation.error);
    return scValToNative(simulation.result.retval);
  }

  async uploadWasm(signer, wasm) {
    const { hash, value } = await this.send(signer, Operation.uploadContractWasm({ wasm }));
    return { hash, wasmHash: scValToNative(value) };
  }

  async deploy(signer, wasmHash, constructorArgs = []) {
    const { hash, value } = await this.send(
      signer,
      Operation.createCustomContract({
        address: new Address(signer.publicKey()),
        wasmHash,
        constructorArgs,
      }),
    );
    return { hash, contractId: scValToNative(value) };
  }
}
