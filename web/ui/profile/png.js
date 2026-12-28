// A picture that carries data: one tEXt chunk of the PNG with what it is, a checksum of everything in the file and the data.
// The checksum tells damage and editing. It is no signature: whoever wants to can make a picture of their own.
import { toHex } from "../../../src/network.js";

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const KEYWORD = "pixelwarden";
const FRAME = 12; // bytes of a chunk around its content: length, name, checksum

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
const crc32 = (bytes) => (bytes.reduce((crc, byte) => TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;

const latin = (bytes) => bytes.reduce((text, byte) => text + String.fromCharCode(byte), "");
const bytesOf = (text) => Uint8Array.from(text, (sign) => sign.charCodeAt(0));
function join(...parts) {
  const all = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

export const isPng = (bytes) => SIGNATURE.every((value, i) => bytes[i] === value);
const refuse = (code) => Object.assign(new Error(`This picture cannot be used: ${code}`), { code });

/** The chunks of a PNG: { name, start, end } of each. A file that was cut off is refused. */
function chunksOf(bytes) {
  if (!isPng(bytes)) throw refuse("notPng");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks = [];
  for (let start = SIGNATURE.length; start < bytes.length; ) {
    const end = start + FRAME <= bytes.length ? start + FRAME + view.getUint32(start) : Infinity;
    if (end > bytes.length) throw refuse("changed");
    chunks.push({ name: latin(bytes.subarray(start + 4, start + 8)), start, end });
    start = end;
  }
  if (chunks.at(-1)?.name !== "IEND") throw refuse("changed");
  return chunks;
}

/** Of the picture without the chunk, of what it is and of the data. */
const checksum = async (picture, kind, data) =>
  toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", join(picture, bytesOf(`\0${kind}\0`), data))));

/** The PNG with the text inside. kind: a word that says what the text is. */
export async function pack(png, kind, text) {
  const { start } = chunksOf(png).at(-1);
  const data = new TextEncoder().encode(text);
  const content = bytesOf(`tEXt${KEYWORD}\0${kind} ${await checksum(png, kind, data)} ${btoa(latin(data))}`);
  const chunk = new Uint8Array(content.length + 8);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, content.length - 4);
  chunk.set(content, 4);
  view.setUint32(content.length + 4, crc32(content));
  return join(png.subarray(0, start), chunk, png.subarray(start));
}

/** { kind, text } of such a picture. Otherwise an Error whose code is "notPng", "empty" (no data inside) or "changed". */
export async function unpack(bytes) {
  const start = `${KEYWORD}\0`;
  const ours = chunksOf(bytes).filter(({ name, start: from }) => name === "tEXt" && latin(bytes.subarray(from + 8, from + 8 + start.length)) === start);
  if (!ours.length) throw refuse("empty");
  const [{ start: from, end }] = ours;
  const [kind, sum, packed] = latin(bytes.subarray(from + 8 + start.length, end - 4)).split(" ");
  let data;
  try {
    data = bytesOf(atob(packed));
  } catch {
    throw refuse("changed");
  }
  if (sum !== (await checksum(join(bytes.subarray(0, from), bytes.subarray(end)), kind, data))) throw refuse("changed");
  return { kind, text: new TextDecoder().decode(data) };
}
