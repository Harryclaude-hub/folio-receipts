// Erzeugt die App-Icons (PNG) und das SVG-Icon aus einer Zeichnung: gruener Grund, Kassenbon mit Zackenrand.
// Aufruf: node werkzeuge/icons.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ziel = join(dirname(fileURLToPath(import.meta.url)), '..', 'icons');
mkdirSync(ziel, { recursive: true });

const GRUEN = [0x23, 0x2a, 0x5c];
const PAPIER = [0xfb, 0xf3, 0xe0];

// Bon in Einheiten von 512
const BON = [[154, 102], [358, 102], [358, 404], [324, 378], [290, 404], [256, 378], [222, 404], [188, 378], [154, 404]];
const ZEILEN = [[186, 160, 326, 174], [186, 204, 326, 218], [186, 248, 270, 262], [186, 312, 326, 334]];

function imPolygon(x, y, poly) {
  let innen = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]; const [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) innen = !innen;
  }
  return innen;
}
function imRundRechteck(x, y, x0, y0, x1, y1, r) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

function farbeAn(x, y, maskable) {
  // x, y in 0..512. Maskable: Inhalt auf 78 Prozent verkleinert, Grund vollflaechig.
  if (!maskable && !imRundRechteck(x, y, 0, 0, 512, 512, 112)) return null;
  let px = x; let py = y;
  if (maskable) { px = (x - 256) / 0.78 + 256; py = (y - 256) / 0.78 + 256; }
  if (imPolygon(px, py, BON)) {
    for (const [a, b, c, d] of ZEILEN) if (imRundRechteck(px, py, a, b, c, d, 7)) return GRUEN;
    return PAPIER;
  }
  return GRUEN;
}

function crc(buf) {
  let c; const t = [];
  for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  let r = 0xffffffff;
  for (const b of buf) r = t[(r ^ b) & 0xff] ^ (r >>> 8);
  return (r ^ 0xffffffff) >>> 0;
}
function chunk(typ, daten) {
  const l = Buffer.alloc(4); l.writeUInt32BE(daten.length);
  const td = Buffer.concat([Buffer.from(typ), daten]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([l, td, c]);
}

function png(groesse, maskable) {
  const roh = Buffer.alloc((groesse * 4 + 1) * groesse);
  const SS = 4; // 4 x 4 Unterabtastung gegen Treppenkanten
  for (let y = 0; y < groesse; y++) {
    roh[y * (groesse * 4 + 1)] = 0;
    for (let x = 0; x < groesse; x++) {
      let r = 0; let g = 0; let b = 0; let a = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const f = farbeAn(((x + (sx + 0.5) / SS) * 512) / groesse, ((y + (sy + 0.5) / SS) * 512) / groesse, maskable);
        if (f) { r += f[0]; g += f[1]; b += f[2]; a += 1; }
      }
      const o = y * (groesse * 4 + 1) + 1 + x * 4;
      const n = SS * SS;
      roh[o] = a ? Math.round(r / a) : 0; roh[o + 1] = a ? Math.round(g / a) : 0; roh[o + 2] = a ? Math.round(b / a) : 0;
      roh[o + 3] = Math.round((a / n) * 255);
    }
  }
  const kopf = Buffer.alloc(13);
  kopf.writeUInt32BE(groesse, 0); kopf.writeUInt32BE(groesse, 4); kopf[8] = 8; kopf[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', kopf), chunk('IDAT', deflateSync(roh, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

writeFileSync(join(ziel, 'icon-192.png'), png(192, false));
writeFileSync(join(ziel, 'icon-512.png'), png(512, false));
writeFileSync(join(ziel, 'icon-512-maskable.png'), png(512, true));
writeFileSync(join(ziel, 'apple-touch-icon.png'), png(180, true)); // iOS rundet selbst ab, daher vollflaechig

const hex = (c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="${hex(GRUEN)}"/><path d="M${BON.map((p) => p.join(' ')).join('L')}Z" fill="${hex(PAPIER)}"/>${ZEILEN.map(([a, b, c, d]) => `<rect x="${a}" y="${b}" width="${c - a}" height="${d - b}" rx="7" fill="${hex(GRUEN)}"/>`).join('')}</svg>\n`;
writeFileSync(join(ziel, 'icon.svg'), svg);
console.log('Icons geschrieben nach', ziel);
