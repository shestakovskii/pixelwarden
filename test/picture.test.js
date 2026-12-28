import assert from "node:assert/strict";
import { test } from "node:test";
import { deflateSync } from "node:zlib";
import { pack, unpack } from "../web/ui/profile/png.js";

/** One black point, as a PNG. The checksums of its chunks are not looked at here, so they are 0. */
function point() {
  const chunk = (name, content) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(content.length);
    return Buffer.concat([length, Buffer.from(name, "latin1"), content, Buffer.alloc(4)]);
  };
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const head = Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0]);
  return new Uint8Array(Buffer.concat([signature, chunk("IHDR", head), chunk("IDAT", deflateSync(Buffer.alloc(2))), chunk("IEND", Buffer.alloc(0))]));
}
const refused = (code) => (error) => error.code === code;

test("a picture gives back what was put into it, in any language", async () => {
  const text = JSON.stringify({ plate: "Zoë & Łukasz 守", company: "\u0000 x" });
  const packed = await pack(point(), "profile", text);
  assert.deepEqual(await unpack(packed), { kind: "profile", text });
  // Exactly what the format asks for: length, "tEXt", keyword, zero, text, CRC-32 (checked with another implementation).
  const at = Buffer.from(packed).indexOf("tEXtpixelwarden\0");
  const length = Buffer.from(packed).readUInt32BE(at - 4);
  const { crc32 } = await import("node:zlib");
  assert.equal(Buffer.from(packed).readUInt32BE(at + 4 + length), crc32(Buffer.from(packed).subarray(at, at + 4 + length)));
});

test("every changed byte of the picture or of the data is noticed", async () => {
  const packed = await pack(point(), "card", '{"plate":"Ana"}');
  const crcAt = Buffer.from(packed).indexOf("tEXtpixelwarden\0") + 4 + Buffer.from(packed).readUInt32BE(Buffer.from(packed).indexOf("tEXtpixelwarden\0") - 4);
  for (let i = 0; i < packed.length; i++) {
    if (i >= crcAt && i < crcAt + 4) continue; // the checksum of the chunk itself says nothing about the content
    const other = packed.slice();
    other[i] ^= 1;
    await assert.rejects(unpack(other), (error) => ["changed", "empty", "notPng"].includes(error.code), `byte ${i}`);
  }
});

test("a cut, a foreign and an empty picture are told apart", async () => {
  const packed = await pack(point(), "card", "{}");
  for (const length of [9, 40, packed.length - 1, packed.length - 12]) await assert.rejects(unpack(packed.subarray(0, length)), refused("changed"));
  await assert.rejects(unpack(point()), refused("empty"));
  await assert.rejects(unpack(new TextEncoder().encode('{"pixelwarden":1}')), refused("notPng"));
  await assert.rejects(unpack(new Uint8Array()), refused("notPng"));
  const long = packed.slice();
  long.set([0xff, 0xff, 0xff, 0xff], 8); // a chunk that says it is longer than the file
  await assert.rejects(unpack(long), refused("changed"));
});
