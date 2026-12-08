// Genera los iconos PNG de la app (sin dependencias) antes de cada build.
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

// Icono: cuadrado negro con el sol amarillo de Sunshine
const BG = [0x0f, 0x0f, 0x0f];
const INK = [0xff, 0xb0, 0x20];
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4);
  c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
};
const segDist = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};
// Geometría en un lienzo de 512 (igual que el SVG: núcleo + anillo de rayitas redondeadas)
const K = 2.6;
const CORE = 30 * K;
const R = 30 * 1.45 * K;
const W = 6 * 1.45 * K;
const PERIOD = (2 * Math.PI * R) / 13; // 13 rayitas iguales, sin costura
const DASH = PERIOD * (4 / 14.5);
const ink = (x, y) => {
  const dx = x - 256, dy = y - 256;
  const r = Math.hypot(dx, dy);
  if (r <= CORE) return true;
  if (Math.abs(r - R) > W) return false;
  let th = Math.atan2(dy, dx);
  if (th < 0) th += 2 * Math.PI;
  const s = th * R;
  const k = Math.floor(s / PERIOD);
  for (const kk of [k - 1, k, k + 1]) {
    const a = kk * PERIOD, b = a + DASH;
    const c = Math.max(a, Math.min(b, s)) / R;
    if (Math.hypot(x - (256 + Math.cos(c) * R), y - (256 + Math.sin(c) * R)) <= W / 2) return true;
  }
  return false;
};

function png(size) {
  const S = 4;
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let hits = 0;
      for (let sy = 0; sy < S; sy++)
        for (let sx = 0; sx < S; sx++) if (ink(((x + (sx + 0.5) / S) * 512) / size, ((y + (sy + 0.5) / S) * 512) / size)) hits++;
      const k = hits / (S * S);
      const o = y * (size * 3 + 1) + 1 + x * 3;
      for (let c = 0; c < 3; c++) raw[o + c] = Math.round(BG[c] * (1 - k) + INK[c] * k);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

mkdirSync('public', { recursive: true });
for (const s of [180, 192, 512]) writeFileSync(`public/sol-${s}.png`, png(s));
console.log('Iconos generados');
