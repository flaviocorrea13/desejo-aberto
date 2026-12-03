/**
 * Gera os ícones PNG do PWA sem dependências externas.
 * Uso: node scripts/generate-icons.mjs
 */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

function encodePng(width, height, pixels) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8 bits por canal
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const BG = [11, 10, 14];
const RING = [224, 68, 107];
const RING_DARK = [201, 44, 85];

function mix(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function makeIcon(size, { maskable = false } = {}) {
  const SS = 3;
  const cx = 0.5;
  const cy = maskable ? 0.5 : 0.47;
  const radius = maskable ? 0.19 : 0.235;
  const halfThickness = maskable ? 0.028 : 0.035;
  const keyCircle = maskable ? 0.037 : 0.046;
  const keyY = maskable ? 0.425 : 0.395;

  const pixels = Buffer.alloc(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let acc = [0, 0, 0];
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const u = (x + (sx + 0.5) / SS) / size;
          const v = (y + (sy + 0.5) / SS) / size;

          // vinheta sutil
          const dx = u - 0.5;
          const dy = v - 0.5;
          const vignette = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) * 1.1);
          let color = mix(BG, [42, 20, 32], 0.35 * vignette);

          const dist = Math.hypot(u - cx, v - cy);
          const ringAlpha = 1 - smoothstep(halfThickness, halfThickness + 0.006, Math.abs(dist - radius));
          if (ringAlpha > 0) {
            const shade = mix(RING_DARK, RING, Math.min(1, Math.max(0, (cx - u) + 0.6)));
            color = mix(color, shade, ringAlpha);
          }

          const keyDist = Math.hypot(u - cx, v - keyY);
          const keyAlpha = 1 - smoothstep(keyCircle, keyCircle + 0.005, keyDist);
          if (keyAlpha > 0) color = mix(color, RING, keyAlpha);

          const stem =
            Math.abs(u - cx) < (maskable ? 0.011 : 0.014) &&
            v > keyY &&
            v < keyY + (maskable ? 0.085 : 0.105);
          if (stem) color = mix(color, RING, 1);

          acc = [acc[0] + color[0], acc[1] + color[1], acc[2] + color[2]];
        }
      }

      const n = SS * SS;
      const index = (y * size + x) * 4;
      pixels[index] = Math.round(acc[0] / n);
      pixels[index + 1] = Math.round(acc[1] / n);
      pixels[index + 2] = Math.round(acc[2] / n);
      pixels[index + 3] = 255;
    }
  }

  return encodePng(size, size, pixels);
}

mkdirSync(OUT, { recursive: true });

const targets = [
  ['icon-192.png', 192, {}],
  ['icon-512.png', 512, {}],
  ['maskable-512.png', 512, { maskable: true }],
  ['apple-touch-icon.png', 180, {}],
];

for (const [name, size, options] of targets) {
  writeFileSync(join(OUT, name), makeIcon(size, options));
  console.log(`gerado ${name} (${size}x${size})`);
}
