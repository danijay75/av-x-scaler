import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(__dirname, '..');
const BUILD_DIR = path.join(APP_DIR, 'build');
const ASSETS_DIR = path.join(APP_DIR, 'resources', 'assets');

const COLOR_BG = [0x11, 0x12, 0x14];
const COLOR_BORDER = [0x2c, 0x31, 0x3a];
const COLOR_BLUE = [0x4f, 0x7c, 0xac];
const COLOR_LIGHT = [0xec, 0xee, 0xf2];

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function cov(dist, pxSize) {
  return clamp01(0.5 - dist / pxSize);
}

function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  return (
    Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
    Math.min(Math.max(qx, qy), 0) -
    r
  );
}

function distSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const lenSq = vx * vx + vy * vy;
  const t = lenSq > 0 ? clamp01((wx * vx + wy * vy) / lenSq) : 0;
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

function distStepPath(px, py, startX, startY, cornerX, endY, radius) {
  const cx = cornerX - radius;
  const cy = startY + radius;
  const dH = distSegment(px, py, startX, startY, cx, startY);
  const dV = distSegment(px, py, cornerX, cy, cornerX, endY);
  let d = dH < dV ? dH : dV;
  if (px >= cx && py <= cy) {
    const dArc = Math.abs(Math.hypot(px - cx, py - cy) - radius);
    if (dArc < d) d = dArc;
  }
  return d;
}

function blendOver(dstR, dstG, dstB, dstA, srcColor, srcAlpha) {
  if (srcAlpha <= 0) return [dstR, dstG, dstB, dstA];
  const outA = srcAlpha + dstA * (1 - srcAlpha);
  if (outA <= 0) return [0, 0, 0, 0];
  const outR = (srcColor[0] * srcAlpha + dstR * dstA * (1 - srcAlpha)) / outA;
  const outG = (srcColor[1] * srcAlpha + dstG * dstA * (1 - srcAlpha)) / outA;
  const outB = (srcColor[2] * srcAlpha + dstB * dstA * (1 - srcAlpha)) / outA;
  return [outR, outG, outB, outA];
}

/**
 * Rasterise le logo #3 (« Paliers d'Échelle ») dans un canevas RGBA S×S
 * par champ de distance signé (SDF) avec anti-aliasing analytique.
 */
function renderLogoRgba(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const pxSize = 64 / size;
  const halfStroke = 2.1;

  for (let py = 0; py < size; py++) {
    const y = ((py + 0.5) / size) * 64;
    for (let px = 0; px < size; px++) {
      const x = ((px + 0.5) / size) * 64;

      // 1. Fond Studio Graphite + bordure subtile
      const dOuter = sdRoundedBox(x - 32, y - 32, 30, 30, 13);
      const aBg = cov(dOuter, pxSize);
      const aBorder = cov(Math.abs(dOuter) - 0.75, pxSize);

      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;

      [r, g, b, a] = blendOver(r, g, b, a, COLOR_BG, aBg);
      [r, g, b, a] = blendOver(r, g, b, a, COLOR_BORDER, aBorder);

      // 2. Carré source bleu acier (#4F7CAC)
      const dBlue = sdRoundedBox(x - 19, y - 45, 7, 7, 3);
      const aBlue = cov(dBlue, pxSize);
      [r, g, b, a] = blendOver(r, g, b, a, COLOR_BLUE, aBlue);

      // 3. Paliers d'échelle blancs (#ECEEF2)
      const dMid = distStepPath(x, y, 14, 26, 38, 50, 3) - halfStroke;
      const dBig = distStepPath(x, y, 14, 14, 50, 50, 3) - halfStroke;
      const dLight = dMid < dBig ? dMid : dBig;
      const aLight = cov(dLight, pxSize);
      [r, g, b, a] = blendOver(r, g, b, a, COLOR_LIGHT, aLight);

      const idx = (py * size + px) * 4;
      rgba[idx] = Math.round(r);
      rgba[idx + 1] = Math.round(g);
      rgba[idx + 2] = Math.round(b);
      rgba[idx + 3] = Math.round(clamp01(a) * 255);
    }
  }

  return rgba;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(size, rgba) {
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // Filtre PNG None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // Bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 9 });
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Construit un fichier .ico Windows moderne contenant des images PNG embarquées.
 */
function encodeIco(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // Reserved
  header.writeUInt16LE(1, 2); // Type: 1 = ICO
  header.writeUInt16LE(entries.length, 4);

  const dirSize = 16 * entries.length;
  let offset = 6 + dirSize;
  const dirEntries = [];

  for (const { size, png } of entries) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0; // Palette count
    entry[3] = 0; // Reserved
    entry.writeUInt16LE(1, 4); // Color planes
    entry.writeUInt16LE(32, 6); // Bits per pixel
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...entries.map((e) => e.png)]);
}

function main() {
  fs.mkdirSync(BUILD_DIR, { recursive: true });
  fs.mkdirSync(ASSETS_DIR, { recursive: true });

  const pngCache = new Map();
  function getPng(size) {
    if (!pngCache.has(size)) {
      pngCache.set(size, encodePng(size, renderLogoRgba(size)));
    }
    return pngCache.get(size);
  }

  // 1. Icône haute définition 1024×1024 (source electron-builder & icns)
  const png1024 = getPng(1024);
  fs.writeFileSync(path.join(BUILD_DIR, 'icon.png'), png1024);

  // 2. Icône d'exécution 256×256 pour BrowserWindow / Dock
  const png256 = getPng(256);
  fs.writeFileSync(path.join(ASSETS_DIR, 'icon.png'), png256);

  // 3. Icône Windows multi-tailles (.ico)
  const icoSizes = [16, 24, 32, 48, 64, 128, 256];
  const icoBuffer = encodeIco(icoSizes.map((size) => ({ size, png: getPng(size) })));
  fs.writeFileSync(path.join(BUILD_DIR, 'icon.ico'), icoBuffer);
  fs.writeFileSync(path.join(ASSETS_DIR, 'icon.ico'), icoBuffer);

  console.log('[icons] Genere build/icon.png (1024x1024), resources/assets/icon.png (256x256), build/icon.ico et resources/assets/icon.ico.');

  // 4. Icône macOS (.icns) générée nativement via iconutil lorsque exécuté sur Mac
  if (process.platform === 'darwin') {
    const iconsetDir = path.join(BUILD_DIR, 'icon.iconset');
    const icnsPath = path.join(BUILD_DIR, 'icon.icns');
    fs.rmSync(iconsetDir, { recursive: true, force: true });
    fs.mkdirSync(iconsetDir, { recursive: true });

    const macEntries = [
      ['icon_16x16.png', 16],
      ['icon_16x16@2x.png', 32],
      ['icon_32x32.png', 32],
      ['icon_32x32@2x.png', 64],
      ['icon_128x128.png', 128],
      ['icon_128x128@2x.png', 256],
      ['icon_256x256.png', 256],
      ['icon_256x256@2x.png', 512],
      ['icon_512x512.png', 512],
      ['icon_512x512@2x.png', 1024],
    ];

    try {
      for (const [filename, size] of macEntries) {
        fs.writeFileSync(path.join(iconsetDir, filename), getPng(size));
      }
      execFileSync('iconutil', ['-c', 'icns', iconsetDir, '-o', icnsPath], {
        stdio: 'inherit',
      });
      console.log('[icons] Genere build/icon.icns via iconutil.');
    } finally {
      fs.rmSync(iconsetDir, { recursive: true, force: true });
    }
  }
}

main();
