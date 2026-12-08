// Draws the app icon (no image tools needed): logo A "Rising line" (8 Dec 2026) — a mint progress
// line rising to the right on plain black, ending in a mint dot. The original icon, now in mint.
// Adrian went back to it the same day: he didn't like the glow of logo F "Glass glow".
// Run: node scripts/make-icons.mjs  →  public/icons/*.png and public/icons/icon.svg
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const MINT = [0x34, 0xe5, 0xa8];
const BLACK = [0x11, 0x11, 0x11];

// Shapes in a 0..100 square. Everything stays inside the central circle of radius 40, so the
// same image is safe as an Android "maskable" icon and with iPhone's rounded corners.
const LINE = [[22, 70], [38, 57], [52, 63], [76, 34]];
const LINE_W = 7;   // stroke width, round caps and joins
const DOT = { x: 76, y: 34, r: 6.5 };

const distToSegment = (px, py, [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};

function colourAt(x, y) {
  if (Math.hypot(x - DOT.x, y - DOT.y) <= DOT.r) return MINT;
  for (let i = 0; i < LINE.length - 1; i++) {
    if (distToSegment(x, y, LINE[i], LINE[i + 1]) <= LINE_W / 2) return MINT;
  }
  return BLACK;
}

function render(size, ss = 4) {
  const px = Buffer.alloc(size * size * 3);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const acc = [0, 0, 0];
      for (let b = 0; b < ss; b++) for (let a = 0; a < ss; a++) {
        const c = colourAt(((i + (a + 0.5) / ss) / size) * 100, ((j + (b + 0.5) / ss) / size) * 100);
        acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2];
      }
      const o = (j * size + i) * 3;
      for (let k = 0; k < 3; k++) px[o + k] = Math.round(acc[k] / (ss * ss));
    }
  }
  return png(size, px);
}

// Minimal PNG writer (8-bit RGB, no alpha: iPhone icons must be opaque).
const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
const crc32 = (buf) => {
  let c = -1;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
function png(size, rgb) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) rgb.copy(raw, y * (size * 3 + 1) + 1, y * size * 3, (y + 1) * size * 3);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit, RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
<rect width="100" height="100" rx="22" fill="#111111"/>
<polyline points="${LINE.map((p) => p.join(',')).join(' ')}" fill="none" stroke="#34E5A8" stroke-width="${LINE_W}" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="${DOT.x}" cy="${DOT.y}" r="${DOT.r}" fill="#34E5A8"/>
</svg>
`;

const out = new URL('../public/icons/', import.meta.url);
mkdirSync(out, { recursive: true });
for (const size of [180, 192, 512]) writeFileSync(new URL(`icon-${size}.png`, out), render(size));
writeFileSync(new URL('icon.svg', out), svg); // browser-tab icon (rounded corners)
console.log('icons written to public/icons/');
