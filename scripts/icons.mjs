// Иконки сайта: три точки Solarized (как в логотипе в шапке) на тёмном фоне.
// Из одной геометрии получаются favicon.svg, favicon.ico (16/32/48) и apple-touch-icon.png (180).
// Растеризация и кодирование PNG/ICO — на чистом Node, без внешних зависимостей.

import { deflateSync, crc32 } from 'node:zlib';

const VIEW = 32;
const BG = '#002b36'; // base03
const DOTS = [
  { cx: 6.5, color: '#b58900' },  // yellow
  { cx: 16, color: '#cb4b16' },   // orange
  { cx: 25.5, color: '#d33682' }, // magenta
];
const DOT_R = 3.8;
const DOT_CY = 16;

export function faviconSvg() {
  const dots = DOTS.map((d) => `<circle cx="${d.cx}" cy="${DOT_CY}" r="${DOT_R}" fill="${d.color}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VIEW} ${VIEW}"><rect width="${VIEW}" height="${VIEW}" rx="7" fill="${BG}"/>${dots}</svg>\n`;
}

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

function insideRoundRect(x, y, size, r) {
  if (r <= 0) return x >= 0 && y >= 0 && x <= size && y <= size;
  const cx = Math.min(Math.max(x, r), size - r);
  const cy = Math.min(Math.max(y, r), size - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

// RGBA-растр size×size; rounded=false — квадрат без скруглений (iOS скругляет сам).
function rasterize(size, { rounded = true } = {}) {
  const SS = 4; // суперсэмплинг 4×4 для сглаживания
  const k = VIEW / size;
  const bg = hex(BG);
  const dots = DOTS.map((d) => ({ ...d, rgb: hex(d.color) }));
  const px = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let pxl = 0; pxl < size; pxl++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = (pxl + (sx + 0.5) / SS) * k;
          const y = (py + (sy + 0.5) / SS) * k;
          if (!insideRoundRect(x, y, VIEW, rounded ? 7 : 0)) continue;
          let c = bg;
          for (const d of dots) {
            if ((x - d.cx) ** 2 + (y - DOT_CY) ** 2 <= DOT_R * DOT_R) { c = d.rgb; break; }
          }
          r += c[0]; g += c[1]; b += c[2]; a += 1;
        }
      }
      const i = (py * size + pxl) * 4;
      if (a) {
        px[i] = Math.round(r / a); px[i + 1] = Math.round(g / a); px[i + 2] = Math.round(b / a);
        px[i + 3] = Math.round((a / (SS * SS)) * 255);
      }
    }
  }
  return px;
}

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
  return Buffer.concat([len, td, crc]);
}

function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8 бит, RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // фильтр None
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export function pngIcon(size, opts) {
  return encodePng(size, rasterize(size, opts));
}

// ICO с PNG-изображениями внутри (поддерживается всеми современными браузерами).
export function icoIcon(sizes = [16, 32, 48]) {
  const images = sizes.map((s) => pngIcon(s));
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(sizes.length, 4);
  let offset = 6 + 16 * sizes.length;
  const entries = sizes.map((s, i) => {
    const e = Buffer.alloc(16);
    e[0] = s >= 256 ? 0 : s; e[1] = s >= 256 ? 0 : s;
    e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
    e.writeUInt32LE(images[i].length, 8); e.writeUInt32LE(offset, 12);
    offset += images[i].length;
    return e;
  });
  return Buffer.concat([header, ...entries, ...images]);
}
