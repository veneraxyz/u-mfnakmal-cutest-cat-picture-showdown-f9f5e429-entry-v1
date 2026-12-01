// Cutest Cat Picture Showdown — fully procedural entry.
// Every pixel is produced by drawing code in this file: a software canvas
// (own pixel buffer), hand-drawn shapes with supersampling for soft edges,
// gradients, and a minimal hand-written PNG encoder (node:zlib is stdlib).
// No embedded image data, no image files are read.

import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

// ---------- deterministic PRNG (fixed seed) ----------
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function (): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261201);

// ---------- canvas ----------
const OUT_W = 800;
const OUT_H = 800;
const SS = 2; // supersampling factor
const W = OUT_W * SS;
const H = OUT_H * SS;
const buf = new Float32Array(W * H * 3); // r,g,b in 0..255

type RGB = [number, number, number];
const rgb = (hex: number): RGB => [
  (hex >> 16) & 255,
  (hex >> 8) & 255,
  hex & 255,
];
const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

function blendPx(x: number, y: number, c: RGB, alpha: number): void {
  if (x < 0 || y < 0 || x >= W || y >= H || alpha <= 0) return;
  const i = (y * W + x) * 3;
  const a = alpha > 1 ? 1 : alpha;
  buf[i] = buf[i] * (1 - a) + c[0] * a;
  buf[i + 1] = buf[i + 1] * (1 - a) + c[1] * a;
  buf[i + 2] = buf[i + 2] * (1 - a) + c[2] * a;
}

// All shape coordinates below are in OUTPUT pixels; scaled by SS internally.
function fillEllipse(
  cx: number, cy: number, rx: number, ry: number,
  c: RGB, alpha: number, rot: number,
): void {
  const cosR = Math.cos(rot), sinR = Math.sin(rot);
  const ext = Math.max(rx, ry) + 1.5;
  const x0 = Math.floor((cx - ext) * SS), x1 = Math.ceil((cx + ext) * SS);
  const y0 = Math.floor((cy - ext) * SS), y1 = Math.ceil((cy + ext) * SS);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = x / SS + 0.5 / SS - cx;
      const py = y / SS + 0.5 / SS - cy;
      const lx = px * cosR + py * sinR;
      const ly = -px * sinR + py * cosR;
      const d = (lx * lx) / (rx * rx) + (ly * ly) / (ry * ry);
      if (d < 1) {
        // soft edge: fade alpha across the last ~12% of the radius
        const edge = d > 0.78 ? 1 - (d - 0.78) / 0.22 : 1;
        blendPx(x, y, c, alpha * Math.min(1, edge * 1.4));
      }
    }
  }
}

function fillCircle(cx: number, cy: number, r: number, c: RGB, alpha: number): void {
  fillEllipse(cx, cy, r, r, c, alpha, 0);
}

function fillTriangle(
  x1: number, y1: number, x2: number, y2: number, x3: number, y3: number,
  c: RGB, alpha: number,
): void {
  const minX = Math.floor(Math.min(x1, x2, x3) * SS) - 2;
  const maxX = Math.ceil(Math.max(x1, x2, x3) * SS) + 2;
  const minY = Math.floor(Math.min(y1, y2, y3) * SS) - 2;
  const maxY = Math.ceil(Math.max(y1, y2, y3) * SS) + 2;
  const den = (y2 - y3) * (x1 - x3) + (x3 - x2) * (y1 - y3);
  if (den === 0) return;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const px = x / SS, py = y / SS;
      const a = ((y2 - y3) * (px - x3) + (x3 - x2) * (py - y3)) / den;
      const b = ((y3 - y1) * (px - x3) + (x1 - x3) * (py - y3)) / den;
      const g = 1 - a - b;
      if (a >= -0.01 && b >= -0.01 && g >= -0.01) {
        const m = Math.min(a, b, g);
        const edge = m < 0 ? 0.55 : 1; // slight softness on the border ring
        blendPx(x, y, c, alpha * edge);
      }
    }
  }
}

function thickLine(
  x1: number, y1: number, x2: number, y2: number,
  width: number, c: RGB, alpha: number,
): void {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.max(2, Math.ceil(len * 2));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    fillCircle(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, width / 2, c, alpha);
  }
}

function quadCurve(
  x0: number, y0: number, cx: number, cy: number, x1: number, y1: number,
  width: number, c: RGB, alpha: number,
): void {
  const steps = 60;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    const x = mt * mt * x0 + 2 * mt * t * cx + t * t * x1;
    const y = mt * mt * y0 + 2 * mt * t * cy + t * t * y1;
    fillCircle(x, y, width / 2, c, alpha);
  }
}

function heart(cx: number, cy: number, s: number, c: RGB, alpha: number): void {
  fillCircle(cx - s * 0.42, cy - s * 0.18, s * 0.52, c, alpha);
  fillCircle(cx + s * 0.42, cy - s * 0.18, s * 0.52, c, alpha);
  fillTriangle(cx - s * 0.88, cy + s * 0.02, cx + s * 0.88, cy + s * 0.02, cx, cy + s * 0.95, c, alpha);
}

// ---------- PNG encoder (hand-written, zlib from stdlib) ----------
const crcTable: number[] = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c >>> 0;
}
function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = crcTable[(c ^ data[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  const crcData = new Uint8Array(4 + data.length);
  crcData.set(out.subarray(4, 8), 0);
  crcData.set(data, 4);
  dv.setUint32(8 + data.length, crc32(crcData));
  return out;
}
function encodePNG(width: number, height: number, rgba: Uint8Array): Uint8Array {
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width);
  dv.setUint32(4, height);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type RGBA
  const raw = new Uint8Array((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0; // filter: none
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const parts = [sig, chunk("IHDR", ihdr), chunk("IDAT", new Uint8Array(idat)), chunk("IEND", new Uint8Array(0))];
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}

function downsampleToRGBA(): Uint8Array {
  const out = new Uint8Array(OUT_W * OUT_H * 4);
  for (let y = 0; y < OUT_H; y++) {
    for (let x = 0; x < OUT_W; x++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const i = ((y * SS + sy) * W + (x * SS + sx)) * 3;
          r += buf[i]; g += buf[i + 1]; b += buf[i + 2];
        }
      }
      const n = SS * SS;
      const o = (y * OUT_W + x) * 4;
      // tiny 5-level-friendly quantisation keeps gradients smooth yet compressible
      out[o] = Math.round(r / n);
      out[o + 1] = Math.round(g / n);
      out[o + 2] = Math.round(b / n);
      out[o + 3] = 255;
    }
  }
  return out;
}

// ---------- scene: a chubby kitten reaching for a butterfly ----------
const CREAM = rgb(0xfff6e3), WARM = rgb(0xffd9a8), PEACH = rgb(0xf7b98a);
const FUR = rgb(0xf6a856), FUR_DARK = rgb(0xe07f35), FUR_LIGHT = rgb(0xffdfae);
const BELLY = rgb(0xfff0d2), PINK = rgb(0xff9fb2), PINK_DEEP = rgb(0xf76d8c);
const BROWN = rgb(0x4a3220), INK = rgb(0x2b1d16);

function background(): void {
  // warm radial glow: bright cream centre -> peachy-pink edges
  const gx = 400, gy = 350, maxD = 620;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const px = x / SS, py = y / SS;
      const d = Math.min(1, Math.hypot(px - gx, py - gy) / maxD);
      const base = mix(CREAM, PEACH, Math.pow(d, 1.4));
      const warm = mix(base, WARM, Math.max(0, 1 - d * 1.6) * 0.35);
      const i = (y * W + x) * 3;
      buf[i] = warm[0]; buf[i + 1] = warm[1]; buf[i + 2] = warm[2];
    }
  }
  // soft polka sparkles in the background (deterministic)
  for (let k = 0; k < 46; k++) {
    const x = 30 + rand() * 740, y = 30 + rand() * 560;
    const r = 3 + rand() * 7;
    fillCircle(x, y, r, rgb(0xffffff), 0.10 + rand() * 0.10);
  }
  // gentle floor band
  for (let y = 0; y < H; y++) {
    const py = y / SS;
    if (py > 640) {
      const t = (py - 640) / 160;
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 3;
        buf[i] = buf[i] * (1 - t * 0.16) + 214 * t * 0.16;
        buf[i + 1] = buf[i + 1] * (1 - t * 0.16) + 150 * t * 0.16;
        buf[i + 2] = buf[i + 2] * (1 - t * 0.16) + 105 * t * 0.16;
      }
    }
  }
}

function butterfly(bx: number, by: number): void {
  const WING = rgb(0xb388ff), WING2 = rgb(0xff8fab);
  // wings (two-tone, tilted)
  fillEllipse(bx - 20, by - 12, 24, 15, WING, 0.95, -0.6);
  fillEllipse(bx + 20, by - 12, 24, 15, WING, 0.95, 0.6);
  fillEllipse(bx - 16, by + 10, 18, 11, WING2, 0.95, 0.5);
  fillEllipse(bx + 16, by + 10, 18, 11, WING2, 0.95, -0.5);
  fillCircle(bx - 20, by - 12, 5, rgb(0xffffff), 0.65);
  fillCircle(bx + 20, by - 12, 5, rgb(0xffffff), 0.65);
  // body + head + antennae
  fillEllipse(bx, by, 5, 17, BROWN, 1, 0);
  fillCircle(bx, by - 20, 7, BROWN, 1);
  quadCurve(bx - 3, by - 25, bx - 16, by - 40, bx - 22, by - 34, 2.4, BROWN, 0.9);
  quadCurve(bx + 3, by - 25, bx + 16, by - 40, bx + 22, by - 34, 2.4, BROWN, 0.9);
  fillCircle(bx - 22, by - 34, 3, BROWN, 0.9);
  fillCircle(bx + 22, by - 34, 3, BROWN, 0.9);
  // dotted flight trail curving down toward the raised paw
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const x = bx - 130 * t + 26 * Math.sin(t * 5.2);
    const y = by + 118 * t * t + 8 * Math.sin(t * 7.0);
    fillCircle(x, y, 3.2 - t * 1.2, rgb(0xffffff), 0.5 - t * 0.22);
  }
}

function kitten(): void {
  // soft shadow under the kitten
  fillEllipse(398, 688, 205, 34, rgb(0xb96f3e), 0.30, 0);
  fillEllipse(398, 684, 150, 24, rgb(0x9c5527), 0.22, 0);

  // tail curling around the right side, striped tip
  quadCurve(520, 640, 640, 650, 636, 545, 34, FUR, 1);
  quadCurve(520, 640, 640, 650, 636, 545, 20, FUR_LIGHT, 0.5);
  fillCircle(636, 538, 17, FUR_DARK, 0.85);

  // chubby sitting body
  fillEllipse(398, 540, 168, 152, FUR, 1, 0);
  // subtle body stripes (sides)
  fillEllipse(272, 500, 34, 13, FUR_DARK, 0.5, 0.5);
  fillEllipse(266, 548, 36, 13, FUR_DARK, 0.45, 0.25);
  fillEllipse(528, 500, 34, 13, FUR_DARK, 0.5, -0.5);
  fillEllipse(532, 548, 36, 13, FUR_DARK, 0.45, -0.25);
  // soft belly
  fillEllipse(398, 580, 105, 102, BELLY, 0.95, 0);
  fillEllipse(398, 596, 72, 70, rgb(0xfff8e8), 0.7, 0);

  // front-left paw resting on the ground, with toe beans
  fillEllipse(300, 662, 52, 30, FUR, 1, -0.12);
  fillEllipse(292, 668, 16, 10, PINK, 0.85, -0.12);
  fillCircle(268, 656, 6, PINK, 0.8);
  fillCircle(316, 652, 6, PINK, 0.8);

  // raised right arm reaching up toward the butterfly
  thickLine(505, 520, 588, 356, 56, FUR, 1);
  thickLine(512, 514, 592, 362, 16, FUR_LIGHT, 0.28);
  // raised paw (round, at the end of the arm)
  fillCircle(596, 338, 40, FUR, 1);
  fillCircle(596, 338, 30, FUR_LIGHT, 0.35);
  fillEllipse(596, 346, 13, 10, PINK, 0.95, 0);
  fillCircle(574, 322, 6.5, PINK, 0.95);
  fillCircle(596, 314, 6.5, PINK, 0.95);
  fillCircle(618, 322, 6.5, PINK, 0.95);

  // ears (slightly asymmetric for a head-tilt feel)
  fillTriangle(268, 218, 316, 96, 372, 196, FUR, 1);
  fillTriangle(428, 196, 486, 88, 534, 214, FUR, 1);
  fillTriangle(292, 196, 318, 122, 352, 188, PINK, 0.9);
  fillTriangle(452, 186, 484, 116, 512, 192, PINK, 0.9);
  fillTriangle(292, 196, 318, 122, 352, 188, rgb(0xffc3d0), 0.55);
  fillTriangle(452, 186, 484, 116, 512, 192, rgb(0xffc3d0), 0.55);

  // big round head
  fillCircle(400, 308, 152, FUR, 1);
  fillEllipse(400, 356, 128, 96, FUR_LIGHT, 0.38, 0); // soft muzzle glow
  // forehead stripes
  fillEllipse(368, 182, 10, 26, FUR_DARK, 0.55, 0.15);
  fillEllipse(400, 172, 10, 28, FUR_DARK, 0.6, 0);
  fillEllipse(432, 182, 10, 26, FUR_DARK, 0.55, -0.15);
  // cheek stripes
  fillEllipse(268, 330, 26, 9, FUR_DARK, 0.4, 0.35);
  fillEllipse(532, 330, 26, 9, FUR_DARK, 0.4, -0.35);

  // blush cheeks
  fillEllipse(298, 392, 34, 17, PINK, 0.55, -0.1);
  fillEllipse(502, 392, 34, 17, PINK, 0.55, 0.1);

  // big glossy eyes, gazing up-right at the butterfly
  const eye = (ex: number): void => {
    fillEllipse(ex, 322, 27, 37, rgb(0xffffff), 1, 0); // eye white rim (subtle)
    fillEllipse(ex, 322, 25, 35, rgb(0x69a83c), 1, 0); // green iris
    fillEllipse(ex, 322, 19, 29, rgb(0x8fd14f), 1, 0);
    fillEllipse(ex + 3, 324, 10, 20, INK, 1, 0); // pupil, shifted toward butterfly
    fillCircle(ex - 6, 306, 9, rgb(0xffffff), 1); // main sparkle
    fillCircle(ex + 7, 338, 4.5, rgb(0xffffff), 0.9); // secondary sparkle
    fillEllipse(ex, 322, 25, 35, INK, 0.12, 0); // gentle shading
  };
  eye(338);
  eye(462);

  // tiny pink nose + mouth (small "w" smile)
  fillTriangle(386, 372, 414, 372, 400, 388, PINK_DEEP, 1);
  fillEllipse(400, 374, 13, 6, rgb(0xffb3c4), 0.8, 0);
  quadCurve(400, 388, 392, 400, 380, 396, 3.4, BROWN, 0.95);
  quadCurve(400, 388, 408, 400, 420, 396, 3.4, BROWN, 0.95);
  // one tiny fang peeking out (mid-happy expression)
  fillTriangle(414, 398, 424, 398, 419, 410, rgb(0xffffff), 1);

  // whiskers
  const whisker = (x1: number, y1: number, x2: number, y2: number): void =>
    thickLine(x1, y1, x2, y2, 2.6, rgb(0xfffaf0), 0.85);
  whisker(310, 386, 208, 372);
  whisker(310, 400, 214, 402);
  whisker(312, 414, 226, 434);
  whisker(490, 386, 592, 372);
  whisker(490, 400, 586, 402);
  whisker(488, 414, 574, 434);

  // a few soft fur speckles on the head (deterministic)
  for (let k = 0; k < 130; k++) {
    const ang = rand() * Math.PI * 2;
    const rr = Math.sqrt(rand()) * 138;
    const x = 400 + Math.cos(ang) * rr, y = 308 + Math.sin(ang) * rr * 0.92;
    if (Math.hypot(x - 338, y - 322) < 42 || Math.hypot(x - 462, y - 322) < 42) continue;
    fillCircle(x, y, 1.6 + rand() * 1.6, FUR_DARK, 0.05 + rand() * 0.05);
  }
}

function main(): void {
  background();
  butterfly(648, 168);
  kitten();
  // floating hearts — the kitten is smitten
  heart(168, 208, 20, PINK, 0.75);
  heart(120, 300, 13, PINK_DEEP, 0.6);
  heart(676, 330, 14, PINK, 0.65);

  const png = encodePNG(OUT_W, OUT_H, downsampleToRGBA());
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  mkdirSync(outputDir, { recursive: true });
  writeFileSync(join(outputDir, "entry.png"), png);
}

main();
