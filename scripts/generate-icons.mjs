import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const assetsDir = path.resolve(__dirname, '../assets');
fs.mkdirSync(assetsDir, { recursive: true });

// Pure Node PNG encoder (RGBA8) so icon generation requires zero native addons
function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp(v, lo = 0, hi = 1) {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

// Render an Apple macOS-style squircle PureDisk icon at arbitrary size
function renderIconRgba(size) {
  const buf = Buffer.alloc(size * size * 4);
  const half = size / 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x + 0.5 - half) / half; // -1..1
      const ny = (y + 0.5 - half) / half;

      // Superellipse squircle mask (Apple HIG exponent ~4.8)
      const p = 4.8;
      const squircleDist = Math.pow(Math.pow(Math.abs(nx), p) + Math.pow(Math.abs(ny), p), 1 / p);
      const outerR = 0.88;
      const aa = 2.2 / size;
      const maskAlpha = 1 - smoothstep(outerR - aa, outerR + aa, squircleDist);

      if (maskAlpha <= 0.001) continue;

      // Base Apple gradient: deep midnight slate -> crisp sapphire-indigo sheen
      const tGrad = clamp((ny + 1) * 0.5);
      let r = 20 + (34 - 20) * tGrad;
      let g = 24 + (38 - 24) * tGrad;
      let b = 36 + (54 - 36) * tGrad;

      // Subtle top-left studio light
      const lightDist = Math.hypot(nx + 0.35, ny + 0.45);
      const glow = Math.exp(-lightDist * lightDist * 2.2) * 32;
      r += glow * 0.65;
      g += glow * 0.85;
      b += glow * 1.15;

      // Outer precision aluminum rim highlight
      const rim = smoothstep(outerR - 0.055, outerR - 0.015, squircleDist) * (1 - smoothstep(outerR - 0.01, outerR + aa, squircleDist));
      const rimLight = clamp(0.45 - ny * 0.35, 0.15, 0.8);
      r = r * (1 - rim * 0.55) + 235 * rimLight * rim;
      g = g * (1 - rim * 0.55) + 242 * rimLight * rim;
      b = b * (1 - rim * 0.55) + 255 * rimLight * rim;

      // Concentric Apple-style Storage Ring (tri-zone semantic arc)
      const dist = Math.hypot(nx, ny);
      const angle = Math.atan2(ny, nx); // -PI..PI
      const normAngle = (angle + Math.PI * 2.5) % (Math.PI * 2); // 0 at top clockwise

      const ringOuter = 0.56;
      const ringInner = 0.36;
      const ringMask =
        smoothstep(ringInner - aa, ringInner + aa, dist) *
        (1 - smoothstep(ringOuter - aa, ringOuter + aa, dist));

      if (ringMask > 0.001) {
        // Track base
        let rr = 66, rg = 76, rb = 96;
        // 3 clean segments with tiny gaps: Blue (Storage), Emerald (Safe), Amber (Caution)
        if (normAngle < Math.PI * 1.05) {
          // Apple System Blue (#0A84FF -> #5AC8FA)
          const st = normAngle / (Math.PI * 1.05);
          rr = 10 + 80 * st;
          rg = 132 + 68 * st;
          rb = 255;
        } else if (normAngle > Math.PI * 1.12 && normAngle < Math.PI * 1.62) {
          // Apple System Green (#30D158)
          rr = 48;
          rg = 209;
          rb = 88;
        } else if (normAngle > Math.PI * 1.69 && normAngle < Math.PI * 1.93) {
          // Apple System Amber (#FFD60A / #FF9F0A)
          rr = 255;
          rg = 179;
          rb = 20;
        }
        r = r * (1 - ringMask) + rr * ringMask;
        g = g * (1 - ringMask) + rg * ringMask;
        b = b * (1 - ringMask) + rb * ringMask;
      }

      // Inner metallic precision center disk
      const hubMask = 1 - smoothstep(0.21 - aa, 0.21 + aa, dist);
      if (hubMask > 0.001) {
        const hubShade = 225 - ny * 45;
        r = r * (1 - hubMask) + hubShade * hubMask;
        g = g * (1 - hubMask) + (hubShade + 4) * hubMask;
        b = b * (1 - hubMask) + (hubShade + 10) * hubMask;
      }

      // Inner dark spindle dot
      const dotMask = 1 - smoothstep(0.085 - aa, 0.085 + aa, dist);
      if (dotMask > 0.001) {
        r = r * (1 - dotMask) + 26 * dotMask;
        g = g * (1 - dotMask) + 30 * dotMask;
        b = b * (1 - dotMask) + 42 * dotMask;
      }

      const idx = (y * size + x) * 4;
      buf[idx] = Math.round(clamp(r, 0, 255));
      buf[idx + 1] = Math.round(clamp(g, 0, 255));
      buf[idx + 2] = Math.round(clamp(b, 0, 255));
      buf[idx + 3] = Math.round(clamp(maskAlpha * 255, 0, 255));
    }
  }
  return buf;
}

function buildIco(pngEntries) {
  const count = pngEntries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // ICO
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;

  for (const { size, data } of pngEntries) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += data.length;
  }

  return Buffer.concat([header, ...dirEntries, ...pngEntries.map((e) => e.data)]);
}

const icon512 = encodePng(512, 512, renderIconRgba(512));
fs.writeFileSync(path.join(assetsDir, 'icon.png'), icon512);

const icoSizes = [16, 24, 32, 48, 64, 128, 256];
const icoEntries = icoSizes.map((size) => ({
  size,
  data: encodePng(size, size, renderIconRgba(size)),
}));
fs.writeFileSync(path.join(assetsDir, 'icon.ico'), buildIco(icoEntries));

console.log('[PureDisk] Generated assets/icon.png (512x512) and assets/icon.ico (multi-size).');
