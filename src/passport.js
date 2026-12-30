import { retryBusy, toHex } from "./network.js";

const EXECUTABLE = {
  wasm: "contractExecutableWasm",
  reference: "contractExecutableExternalRef",
  asset: "contractExecutableStellarAsset",
};

/**
 * Which code a contract runs right now.
 * `kind` is "wasm", "reference" (CAP-85: the hash lives in another contract)
 * or "asset" (built into the network, has no replaceable Wasm).
 */
export async function readCode(server, contractId) {
  const { executable } = await retryBusy(() => server.getContractInstance(contractId));
  switch (executable.type) {
    case EXECUTABLE.wasm:
      return { kind: "wasm", wasmHash: toHex(executable.wasmHash.value) };
    case EXECUTABLE.reference:
      return {
        kind: "reference",
        wasmHash: toHex(
          await retryBusy(() => server.getExternalRefWasmHash(executable.externalRef)),
        ),
      };
    case EXECUTABLE.asset:
      return { kind: "asset", wasmHash: null };
    default:
      throw new Error(`Unknown executable type: ${executable.type}`);
  }
}

/** Key/value pairs the author stored in the Wasm `contractmetav0` section. */
export async function readMeta(wasm) {
  const module = await WebAssembly.compile(wasm);
  const meta = {};
  for (const section of WebAssembly.Module.customSections(module, "contractmetav0")) {
    Object.assign(meta, parseMeta(section));
  }
  return meta;
}

/** The section is a run of XDR entries: int32 version (0), string key, string value. */
function parseMeta(buffer) {
  const view = new DataView(buffer);
  const text = new TextDecoder();
  const meta = {};
  let offset = 0;
  const readString = () => {
    const length = view.getUint32(offset);
    const start = offset + 4;
    const value = text.decode(new Uint8Array(buffer, start, length));
    offset = start + Math.ceil(length / 4) * 4;
    return value;
  };
  while (offset < view.byteLength) {
    const version = view.getInt32(offset);
    if (version !== 0) throw new Error(`Unknown contract meta version: ${version}`);
    offset += 4;
    const key = readString();
    meta[key] = readString();
  }
  return meta;
}

/** SEP-55 stores the repository as "github:owner/name". */
export function parseSourceRepo(value) {
  const match = /^github:([\w-]{1,39})\/([\w.-]{1,100})$/.exec(value ?? "");
  // "." and ".." are no names: in a URL they would lead to another place.
  return match && !/^\.{1,2}$/.test(match[2]) ? `${match[1]}/${match[2]}` : null;
}

/**
 * Asks GitHub whether `repo` published a build attestation for this exact Wasm.
 * This checks that the attestation exists. It does not verify its signature.
 * Returns true, false, or null when GitHub could not answer (for example, rate limit).
 */
export async function hasAttestation(repo, wasmHash, fetcher = fetch) {
  const url = `https://api.github.com/repos/${repo}/attestations/sha256:${wasmHash}`;
  try {
    const response = await fetcher(url, { headers: { accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(10_000) });
    if (response.status === 404) return false;
    if (!response.ok) return null;
    return (await response.json()).attestations.length > 0;
  } catch {
    return null;
  }
}

/** Everything the passport page shows about one contract, and the Wasm itself for whoever looks further. */
export async function readPassport(server, contractId) {
  const code = await readCode(server, contractId);
  if (!code.wasmHash) return { contractId, ...code, wasm: null, repo: null, attested: null };
  const wasm = await retryBusy(() => server.getContractWasmByHash(code.wasmHash, "hex"));
  const meta = await readMeta(wasm).catch(() => ({})); // whoever writes nonsense there has named no source
  const repo = parseSourceRepo(meta.source_repo);
  return {
    contractId,
    ...code,
    wasm,
    repo,
    attested: repo ? await hasAttestation(repo, code.wasmHash) : false,
  };
}
