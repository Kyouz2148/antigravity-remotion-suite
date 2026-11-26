import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ICONS_DIR = path.resolve(__dirname, "../src-tauri/icons");
fs.mkdirSync(ICONS_DIR, { recursive: true });

// Standard CRC32 table for valid PNG chunks
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

/**
 * Draw a clean rounded-square dark icon (#0D0E11) with glowing cyan play triangle (#38BDF8).
 */
function renderPng(size) {
  const raw = Buffer.alloc(size * (1 + size * 4));
  const cornerR = size * 0.22;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0; // filter None
    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;

      // Signed distance to rounded box
      const cx = Math.abs(x + 0.5 - size / 2) - (size / 2 - cornerR);
      const cy = Math.abs(y + 0.5 - size / 2) - (size / 2 - cornerR);
      const dist = Math.hypot(Math.max(cx, 0), Math.max(cy, 0)) + Math.min(Math.max(cx, cy), 0) - cornerR;

      if (dist > 0.5) {
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
        continue;
      }

      // Play triangle inside center
      const nx = (x + 0.5) / size;
      const ny = (y + 0.5) / size;
      const triLeft = 0.36;
      const triRight = 0.72;
      const inTriX = nx >= triLeft && nx <= triRight;
      const progress = (nx - triLeft) / (triRight - triLeft);
      const halfSpan = 0.24 * (1 - progress);
      const inTri = inTriX && Math.abs(ny - 0.5) <= halfSpan;

      // Subtle border
      const isBorder = dist > -Math.max(1.5, size * 0.035);

      if (inTri) {
        raw[px] = 56;
        raw[px + 1] = 189;
        raw[px + 2] = 248;
        raw[px + 3] = 255;
      } else if (isBorder) {
        raw[px] = 56;
        raw[px + 1] = 189;
        raw[px + 2] = 248;
        raw[px + 3] = 190;
      } else {
        raw[px] = 13;
        raw[px + 1] = 14;
        raw[px + 2] = 17;
        raw[px + 3] = 255;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function buildIcoFromPng(png256) {
  const header = Buffer.alloc(6 + 16);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = ICO
  header.writeUInt16LE(1, 4); // count = 1

  header[6] = 0; // width 256 -> 0
  header[7] = 0; // height 256 -> 0
  header[8] = 0; // color palette
  header[9] = 0; // reserved
  header.writeUInt16LE(1, 10); // planes
  header.writeUInt16LE(32, 12); // bpp
  header.writeUInt32LE(png256.length, 14);
  header.writeUInt32LE(22, 18); // offset

  return Buffer.concat([header, png256]);
}

const png32 = renderPng(32);
const png128 = renderPng(128);
const png256 = renderPng(256);

fs.writeFileSync(path.join(ICONS_DIR, "32x32.png"), png32);
fs.writeFileSync(path.join(ICONS_DIR, "128x128.png"), png128);
fs.writeFileSync(path.join(ICONS_DIR, "128x128@2x.png"), png256);
fs.writeFileSync(path.join(ICONS_DIR, "icon.ico"), buildIcoFromPng(png256));
console.log("Generated Tauri icons in", ICONS_DIR);
