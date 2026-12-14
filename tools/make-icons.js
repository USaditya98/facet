// Draws the app icons with no dependencies: node tools/make-icons.js
const zlib = require('zlib'), fs = require('fs'), path = require('path');
const crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xEDB88320 : 0); } return ~c >>> 0; };
const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(d.length); c.writeUInt32BE(crc(b)); return Buffer.concat([l, b, c]); };
const [INK, RED, YEL, GRN, BLU] = ['#1B2236', '#F0503C', '#FFB31A', '#14A06F', '#2F7BEF'].map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
function colour(x, y, k) {
  x = (x - .5) / k; y = (y - .5) / k;
  const g = .165, r = .135;
  { const a = x + g, b = y + g + .005, h = b + r; if (b < r * .95 && h > 0 && Math.abs(a) < h * .58) return RED; }
  if (Math.hypot(x - g, y + g) < r) return YEL;
  if (Math.max(Math.abs(x + g), Math.abs(y - g)) < r * .9) return GRN;
  if (Math.abs(x - g) + Math.abs(y - g) < r * 1.18) return BLU;
  return INK;
}
function png(size, k, file) {
  const raw = Buffer.alloc(size * (size * 3 + 1)), N = 4;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const s = [0, 0, 0];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) colour((x + (i + .5) / N) / size, (y + (j + .5) / N) / size, k).forEach((v, q) => s[q] += v);
    s.forEach((v, q) => raw[y * (size * 3 + 1) + 1 + x * 3 + q] = v / N / N);
  }
  const h = Buffer.alloc(13); h.writeUInt32BE(size, 0); h.writeUInt32BE(size, 4); h[8] = 8; h[9] = 2;
  fs.writeFileSync(path.join(__dirname, '../icons', file), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', h), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
png(192, 1.15, 'icon-192.png'); png(512, 1.15, 'icon-512.png'); png(180, 1.1, 'apple-touch-icon.png'); png(512, .88, 'maskable-512.png');
