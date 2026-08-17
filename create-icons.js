// Generates simple red PNG icons for the Chrome extension
// Run once with: node create-icons.js

const zlib = require('zlib');
const fs   = require('fs');
const path = require('path');

function crc32(buf) {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) c = (c & 1) ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c;
  }
  let crc = 0xFFFFFFFF;
  for (const byte of buf) crc = table[(crc ^ byte) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function chunk(type, data) {
  const lenBuf  = Buffer.alloc(4); lenBuf.writeUInt32BE(data.length);
  const td      = Buffer.concat([Buffer.from(type), data]);
  const crcBuf  = Buffer.alloc(4); crcBuf.writeUInt32BE(crc32(td));
  return Buffer.concat([lenBuf, td, crcBuf]);
}

function solidPNG(size, r, g, b) {
  // IHDR
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB

  // Raw pixel rows: filter byte (0) + RGB per pixel
  const rowLen = 1 + size * 3;
  const raw    = Buffer.alloc(size * rowLen);
  for (let y = 0; y < size; y++) {
    raw[y * rowLen] = 0; // filter: None
    for (let x = 0; x < size; x++) {
      // Draw a white play triangle in the centre, red background elsewhere
      const cx = size / 2, cy = size / 2;
      const px = x - cx, py = y - cy;
      const inTriangle = px > -size*0.22 && py > -size*0.25 && py < size*0.25 && px < size*0.22 - Math.abs(py);
      raw[y * rowLen + 1 + x*3 + 0] = inTriangle ? 255 : r;
      raw[y * rowLen + 1 + x*3 + 1] = inTriangle ? 255 : g;
      raw[y * rowLen + 1 + x*3 + 2] = inTriangle ? 255 : b;
    }
  }

  const sig = Buffer.from([137,80,78,71,13,10,26,10]);
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const outDir = path.join(__dirname, 'extension', 'icons');
fs.mkdirSync(outDir, { recursive: true });

for (const size of [16, 48, 128]) {
  const file = path.join(outDir, `icon${size}.png`);
  fs.writeFileSync(file, solidPNG(size, 255, 0, 0));
  console.log(`✓ icon${size}.png`);
}
console.log('Icons created in extension/icons/');
