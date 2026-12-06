/**
 * Measure head, eye, and neck anchors from each cat sprite.
 * Writes src/data/cat-anchors.json. Coordinates are fractions of the sprite.
 *
 *   npx tsx scripts/extract-anchors.ts
 *   npx tsx scripts/extract-anchors.ts --overlay=/tmp/anchor-overlay.png
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import sharp, { type OverlayOptions } from "sharp";
import { CATS } from "../src/game/avatars.ts";
import { CAT_SPRITES, type CatSpriteName } from "../src/components/cat-sprites.ts";

const root = resolve(import.meta.dirname, "..");
const SIZE = 128;

export type Anchor = {
  /** Top of the skull, between the ears. Hats sit with their bottom edge here. */
  headTop: { x: number; y: number };
  /** Skull width at that line, as a fraction of the sprite. */
  headWidth: number;
  /** Midpoint between the eyes. Glasses are centered here. */
  eyeCenter: { x: number; y: number };
  /** Distance from the left eye center to the right eye center. */
  eyeSpan: number;
  /** Top of the collar, just under the chin. */
  neck: { x: number; y: number };
  neckWidth: number;
};

type Rgba = { data: Buffer; width: number; height: number };

function spritePath(cat: string, name: CatSpriteName): string {
  return cat === "hachiware"
    ? resolve(root, `public/cats/cat-${name}-${SIZE}.webp`)
    : resolve(root, `public/cats/${cat}/cat-${name}-${SIZE}.webp`);
}

async function load(path: string): Promise<Rgba> {
  const { data, info } = await sharp(path).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

function pixel(image: Rgba, x: number, y: number): [number, number, number, number] {
  const i = (y * image.width + x) * 4;
  return [image.data[i]!, image.data[i + 1]!, image.data[i + 2]!, image.data[i + 3]!];
}

export function measure(image: Rgba): Anchor {
  const { width, height } = image;
  const minX: number[] = Array(height).fill(width);
  const maxX: number[] = Array(height).fill(-1);
  const count: number[] = Array(height).fill(0);
  let top = height;
  let bottom = 0;
  let left = width;
  let right = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const alpha = pixel(image, x, y)[3];
      if (alpha < 40) continue;
      count[y]! += 1;
      if (x < minX[y]!) minX[y] = x;
      if (x > maxX[y]!) maxX[y] = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
      if (x < left) left = x;
      if (x > right) right = x;
    }
  }
  if (bottom <= top) {
    return {
      headTop: { x: 0.5, y: 0.18 },
      headWidth: 0.62,
      eyeCenter: { x: 0.5, y: 0.46 },
      eyeSpan: 0.34,
      neck: { x: 0.5, y: 0.86 },
      neckWidth: 0.46,
    };
  }

  const faceH = bottom - top + 1;
  const midX = (left + right) / 2;
  const eyes = findEyes(image, top, bottom, left, right, midX);
  const eyeX = eyes?.x ?? (left + right) / 2;
  const eyeY = eyes?.y ?? top + faceH * 0.42;
  const eyeSpan = eyes?.span ?? (right - left) * 0.38;

  // The brim sits just above the eyes, so a hat covers the ears and not the face.
  const headY = clampInt(Math.round(eyeY - faceH * 0.12), top + 1, Math.round(eyeY) - 2);
  const headSpan = Math.max(8, maxX[headY]! - minX[headY]! + 1);
  const headX = (minX[headY]! + maxX[headY]!) / 2;

  // Collar width follows the jaw, and the band starts below the mouth.
  const jawY = clampInt(Math.round(top + faceH * 0.7), top + 1, bottom - 1);
  const neckY = clampInt(jawY + Math.round(faceH * 0.08), jawY, bottom - 1);
  const neckSpan = Math.max(8, (maxX[jawY]! - minX[jawY]! + 1) * 0.7);
  const neckX = (minX[jawY]! + maxX[jawY]!) / 2;

  const round = (value: number) => Math.round(value * 1000) / 1000;
  return {
    headTop: { x: round(headX / width), y: round(headY / height) },
    headWidth: round(headSpan / width),
    eyeCenter: { x: round(eyeX / width), y: round(eyeY / height) },
    eyeSpan: round(eyeSpan / width),
    neck: { x: round(neckX / width), y: round(neckY / height) },
    neckWidth: round(neckSpan / width),
  };
}

function findEyes(
  image: Rgba,
  top: number,
  bottom: number,
  left: number,
  right: number,
  midX: number,
): { x: number; y: number; span: number } | null {
  const faceH = bottom - top + 1;
  const y0 = top + Math.round(faceH * 0.26);
  const y1 = top + Math.round(faceH * 0.52);
  const leftXs: number[] = [];
  const leftYs: number[] = [];
  const rightXs: number[] = [];
  const rightYs: number[] = [];
  for (let y = y0; y <= y1; y += 1) {
    for (let x = left; x <= right; x += 1) {
      const [r, g, b, a] = pixel(image, x, y);
      if (!isIris(r, g, b, a)) continue;
      if (x < midX - 3) {
        leftXs.push(x);
        leftYs.push(y);
      } else if (x > midX + 3) {
        rightXs.push(x);
        rightYs.push(y);
      }
    }
  }
  if (leftXs.length < 6 || rightXs.length < 6) return findClosedEyes(image, y0, y1, left, right, midX);
  const lx = median(leftXs);
  const ly = median(leftYs);
  const rx = median(rightXs);
  const ry = median(rightYs);
  const span = rx - lx;
  const faceW = right - left;
  if (span < faceW * 0.22 || span > faceW * 0.62) return findClosedEyes(image, y0, y1, left, right, midX);
  return { x: (lx + rx) / 2, y: (ly + ry) / 2, span };
}

/** Yellow, green, or blue iris. Pink ears and the nose are not eyes. */
function isIris(r: number, g: number, b: number, a: number): boolean {
  if (a < 180) return false;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max - min < 40) return false;
  const luma = 0.3 * r + 0.59 * g + 0.11 * b;
  if (luma < 50 || luma > 230) return false;
  const pink = r > 160 && r > g + 25 && r > b + 25 && g < 170;
  return !pink;
}

/** A closed eye is a short dark stroke on each side, not the whole dark face. */
function findClosedEyes(image: Rgba, y0: number, y1: number, left: number, right: number, midX: number): { x: number; y: number; span: number } | null {
  const leftXs: number[] = [];
  const leftYs: number[] = [];
  const rightXs: number[] = [];
  const rightYs: number[] = [];
  for (let y = y0; y <= y1; y += 1) {
    for (let x = left + 4; x <= right - 4; x += 1) {
      const [r, g, b, a] = pixel(image, x, y);
      if (a < 180) continue;
      const luma = 0.3 * r + 0.59 * g + 0.11 * b;
      if (luma > 70) continue;
      const neighbors = [pixel(image, x - 2, y), pixel(image, x + 2, y)];
      const lighter = neighbors.some((sample) => 0.3 * sample[0] + 0.59 * sample[1] + 0.11 * sample[2] > luma + 40);
      if (!lighter) continue;
      if (x < midX - 3) {
        leftXs.push(x);
        leftYs.push(y);
      } else if (x > midX + 3) {
        rightXs.push(x);
        rightYs.push(y);
      }
    }
  }
  if (leftXs.length < 4 || rightXs.length < 4) return null;
  const lx = median(leftXs);
  const rx = median(rightXs);
  const span = rx - lx;
  const faceW = right - left;
  if (span < faceW * 0.2 || span > faceW * 0.7) return null;
  return { x: (lx + rx) / 2, y: (median(leftYs) + median(rightYs)) / 2, span };
}

function clampInt(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

async function main() {
  const anchors: Record<string, Anchor> = {};
  for (const cat of CATS) {
    for (const name of CAT_SPRITES) {
      const image = await load(spritePath(cat.id, name));
      anchors[`${cat.id}:${name}`] = measure(image);
    }
  }
  const out = resolve(root, "src/data/cat-anchors.json");
  writeFileSync(out, `${JSON.stringify(anchors, null, 2)}\n`);
  console.log(`wrote ${Object.keys(anchors).length} anchors`);

  const overlay = process.argv.find((arg) => arg.startsWith("--overlay="))?.slice("--overlay=".length);
  if (overlay) await drawOverlay(anchors, overlay);
}

async function drawOverlay(anchors: Record<string, Anchor>, dest: string) {
  const cell = 128;
  const cols = CAT_SPRITES.length;
  const rows = CATS.length;
  const composites: OverlayOptions[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const cat = CATS[row]!.id;
      const mood = CAT_SPRITES[col]!;
      const base = await sharp(spritePath(cat, mood)).resize(cell, cell).png().toBuffer();
      const anchor = anchors[`${cat}:${mood}`]!;
      const marks = Buffer.from(
        `<svg width="${cell}" height="${cell}">
          <line x1="${(anchor.headTop.x - anchor.headWidth / 2) * cell}" y1="${anchor.headTop.y * cell}" x2="${(anchor.headTop.x + anchor.headWidth / 2) * cell}" y2="${anchor.headTop.y * cell}" stroke="#e23b4a" stroke-width="2"/>
          <circle cx="${anchor.eyeCenter.x * cell}" cy="${anchor.eyeCenter.y * cell}" r="3" fill="#2f6bff"/>
          <line x1="${(anchor.eyeCenter.x - anchor.eyeSpan / 2) * cell}" y1="${anchor.eyeCenter.y * cell}" x2="${(anchor.eyeCenter.x + anchor.eyeSpan / 2) * cell}" y2="${anchor.eyeCenter.y * cell}" stroke="#2f6bff" stroke-width="1"/>
          <line x1="${(anchor.neck.x - anchor.neckWidth / 2) * cell}" y1="${anchor.neck.y * cell}" x2="${(anchor.neck.x + anchor.neckWidth / 2) * cell}" y2="${anchor.neck.y * cell}" stroke="#1f9d55" stroke-width="2"/>
        </svg>`,
      );
      const marked = await sharp(base).composite([{ input: marks }]).png().toBuffer();
      composites.push({ input: marked, left: col * cell, top: row * cell });
    }
  }
  mkdirSync(dirname(dest), { recursive: true });
  await sharp({
    create: { width: cols * cell, height: rows * cell, channels: 4, background: "#fffaf8" },
  })
    .composite(composites)
    .png()
    .toFile(dest);
  console.log(`overlay ${dest}`);
}

if (process.argv[1]?.endsWith("extract-anchors.ts")) {
  await main();
}
