import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const __dirname = dirname(fileURLToPath(import.meta.url));
const iconsDir = resolve(__dirname, '..', 'public', 'icons');

mkdirSync(iconsDir, { recursive: true });

// CRC32 table for PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBytes, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBytes, data, crc]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const compressed = deflateSync(raw, { level: 9 });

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

function mix(a, b, t) {
  return a + (b - a) * t;
}

// Blend src (r,g,b,a 0..1) over dst (r,g,b,a 0..1)
function blendOver(dst, src) {
  const sa = src[3];
  if (sa <= 0) return dst;
  const da = dst[3];
  const outA = sa + da * (1 - sa);
  if (outA <= 0) return [0, 0, 0, 0];
  return [
    (src[0] * sa + dst[0] * da * (1 - sa)) / outA,
    (src[1] * sa + dst[1] * da * (1 - sa)) / outA,
    (src[2] * sa + dst[2] * da * (1 - sa)) / outA,
    outA,
  ];
}

// Distance from point (px, py) to line segment (ax, ay)-(bx, by)
function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq === 0 ? 0 : clamp(((px - ax) * dx + (py - ay) * dy) / lenSq);
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return Math.hypot(px - cx, py - cy);
}

// Evaluate icon pixel at normalized coordinates u, v in [-1, 1]
function sampleIcon(u, v, size) {
  let color = [0, 0, 0, 0];

  // 1. Tomato body: slightly wider rounded silhouette shifted slightly down to leave room for leaf
  const cx = 0;
  const cy = 0.12;
  const rx = 0.80;
  const ry = 0.75;
  const dx = (u - cx) / rx;
  const dy = (v - cy) / ry;

  // Subtle top indent where stem joins
  const topIndent = v < cy ? Math.exp(-((u * 4.2) ** 2)) * 0.08 : 0;
  const bodyDist = Math.hypot(dx, dy + topIndent);

  if (bodyDist <= 1.0) {
    // Rich warm coral-crimson radial/diagonal gradient
    const gradT = clamp((u * 0.38 + (v - 0.1) * 0.62 + 0.72) / 1.44);
    let r = mix(247, 206, gradT) / 255;
    let g = mix(92, 42, gradT) / 255;
    let b = mix(86, 51, gradT) / 255;

    // Soft top-left specular highlight
    const hlDist = Math.hypot((u + 0.34) / 0.34, (v + 0.18) / 0.24);
    if (hlDist < 1.0) {
      const hl = (1 - hlDist) * (1 - hlDist) * 0.22;
      r = clamp(r + hl);
      g = clamp(g + hl * 0.9);
      b = clamp(b + hl * 0.9);
    }

    // Subtle bottom rim darkening for crisp depth
    if (bodyDist > 0.86) {
      const rim = (bodyDist - 0.86) / 0.14;
      r *= 1 - rim * 0.12;
      g *= 1 - rim * 0.15;
      b *= 1 - rim * 0.12;
    }

    color = blendOver(color, [r, g, b, 1]);
  }

  // 2. Crisp emerald leaf & stem at top
  // Stem
  const stemD = distToSegment(u, v, 0.0, -0.58, 0.04, -0.86);
  const stemR = size <= 16 ? 0.085 : 0.062;
  if (stemD <= stemR) {
    color = blendOver(color, [21 / 255, 128 / 255, 61 / 255, 1]);
  }

  // Right leaf (tilted ellipse)
  {
    const lx = u - 0.20;
    const ly = v + 0.64;
    const cos = Math.cos(-0.38);
    const sin = Math.sin(-0.38);
    const rxL = lx * cos - ly * sin;
    const ryL = lx * sin + ly * cos;
    const leafD = Math.hypot(rxL / 0.24, ryL / 0.11);
    if (leafD <= 1.0) {
      const t = clamp((rxL + 0.24) / 0.48);
      color = blendOver(color, [
        mix(34, 22, t) / 255,
        mix(197, 163, t) / 255,
        mix(94, 74, t) / 255,
        1,
      ]);
    }
  }

  // Left leaf (smaller balanced leaf)
  {
    const lx = u + 0.17;
    const ly = v + 0.63;
    const cos = Math.cos(0.42);
    const sin = Math.sin(0.42);
    const rxL = lx * cos - ly * sin;
    const ryL = lx * sin + ly * cos;
    const leafD = Math.hypot(rxL / 0.20, ryL / 0.095);
    if (leafD <= 1.0) {
      color = blendOver(color, [34 / 255, 197 / 255, 94 / 255, 1]);
    }
  }

  // 3. Minimal crisp white timer dial inside the tomato
  const dialCy = 0.16;
  const distFromDial = Math.hypot(u, v - dialCy);
  const ringRadius = 0.43;
  const ringWidth = size <= 16 ? 0.085 : size <= 32 ? 0.068 : 0.056;

  // Faint background ring track
  if (Math.abs(distFromDial - ringRadius) <= ringWidth * 0.5) {
    // Angle from 12 o'clock clockwise in [0, 2*PI)
    let angle = Math.atan2(u, -(v - dialCy));
    if (angle < 0) angle += Math.PI * 2;
    // Active 25-min arc (5/12 of clock = ~150 deg, or show crisp 270 deg progress arc)
    const activeArc = angle <= Math.PI * 1.45;
    color = blendOver(color, [1, 1, 1, activeArc ? 0.96 : 0.30]);
  }

  // Clock hands (12 o'clock + 4 o'clock)
  const handWidth = size <= 16 ? 0.068 : 0.050;
  const h1 = distToSegment(u, v, 0, dialCy, 0, dialCy - 0.24);
  const h2 = distToSegment(u, v, 0, dialCy, 0.18, dialCy + 0.10);
  if (h1 <= handWidth || h2 <= handWidth) {
    color = blendOver(color, [1, 1, 1, 0.98]);
  }

  // Center pivot dot
  if (distFromDial <= handWidth * 1.25) {
    color = blendOver(color, [1, 1, 1, 1]);
  }

  return color;
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const samples = size <= 32 ? 6 : 4;
  const invSamples = 1 / (samples * samples);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;

      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const px = x + (sx + 0.5) / samples;
          const py = y + (sy + 0.5) / samples;
          const u = (px / size) * 2 - 1;
          const v = (py / size) * 2 - 1;
          const c = sampleIcon(u, v, size);
          // Premultiply for accurate supersampled anti-aliasing
          r += c[0] * c[3];
          g += c[1] * c[3];
          b += c[2] * c[3];
          a += c[3];
        }
      }

      const outA = a * invSamples;
      const idx = (y * size + x) * 4;
      if (outA > 0) {
        rgba[idx] = Math.round(clamp((r * invSamples) / outA) * 255);
        rgba[idx + 1] = Math.round(clamp((g * invSamples) / outA) * 255);
        rgba[idx + 2] = Math.round(clamp((b * invSamples) / outA) * 255);
        rgba[idx + 3] = Math.round(clamp(outA) * 255);
      } else {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
      }
    }
  }

  return encodePng(size, size, rgba);
}

for (const size of [16, 32, 48, 128]) {
  const png = renderIcon(size);
  const outPath = resolve(iconsDir, `icon${size}.png`);
  writeFileSync(outPath, png);
  console.log(`Generated ${outPath} (${png.length} bytes)`);
}
