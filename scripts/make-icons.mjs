// Draws the app icon (no image tools needed): orange background, black weight plate with an
// orange rim line and an orange up-arrow cut out of it ("weight + progressive overload").
// Run: node scripts/make-icons.mjs  →  public/icons/*.png and public/icons/icon.svg
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const ORANGE = [0xf0, 0x5a, 0x1a];
const BLACK = [0x11, 0x11, 0x11];

// Shapes in a 0..1 square. The plate stays inside the central 80% circle, so the same
// image is safe as an Android "maskable" icon and on iPhone's rounded corners.
const C = 0.5;
const PLATE_R = 0.34;
const RIM_R = 0.29, RIM_W = 0.018;
const HEAD = [[0.5, 0.29], [0.645, 0.47], [0.355, 0.47]]; // arrow head (triangle)
const SHAFT = { x0: 0.45, x1: 0.55, y0: 0.465, y1: 0.7 };  // arrow shaft

const inTriangle = (x, y, [[ax, ay], [bx, by], [cx, cy]]) => {
  const s = (px, py, qx, qy, rx, ry) => (px - rx) * (qy - ry) - (qx - rx) * (py - ry);
  const d1 = s(x, y, ax, ay, bx, by), d2 = s(x, y, bx, by, cx, cy), d3 = s(x, y, cx, cy, ax, ay);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
};

function colourAt(x, y) {
  const r = Math.hypot(x - C, y - C);
  if (r > PLATE_R) return ORANGE;
  if (Math.abs(r - RIM_R) < RIM_W / 2) return ORANGE;
  if (inTriangle(x, y, HEAD)) return ORANGE;
  if (x >= SHAFT.x0 && x <= SHAFT.x1 && y >= SHAFT.y0 && y <= SHAFT.y1) return ORANGE;
  return BLACK;
}

function render(size, ss = 4) {
  const px = Buffer.alloc(size * size * 3);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const acc = [0, 0, 0];
      for (let b = 0; b < ss; b++) for (let a = 0; a < ss; a++) {
        const c = colourAt((i + (a + 0.5) / ss) / size, (j + (b + 0.5) / ss) / size);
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

const svg = (n = 100) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}">
<rect width="${n}" height="${n}" rx="${n * 0.22}" fill="#F05A1A"/>
<circle cx="${C * n}" cy="${C * n}" r="${PLATE_R * n}" fill="#111111"/>
<circle cx="${C * n}" cy="${C * n}" r="${RIM_R * n}" fill="none" stroke="#F05A1A" stroke-width="${RIM_W * n}"/>
<polygon points="${HEAD.map(([x, y]) => `${x * n},${y * n}`).join(' ')}" fill="#F05A1A"/>
<rect x="${SHAFT.x0 * n}" y="${SHAFT.y0 * n}" width="${(SHAFT.x1 - SHAFT.x0) * n}" height="${(SHAFT.y1 - SHAFT.y0) * n}" fill="#F05A1A"/>
</svg>
`;

const out = new URL('../public/icons/', import.meta.url);
mkdirSync(out, { recursive: true });
for (const size of [180, 192, 512]) writeFileSync(new URL(`icon-${size}.png`, out), render(size));
writeFileSync(new URL('icon.svg', out), svg()); // browser-tab icon (rounded corners)
console.log('icons written to public/icons/');
