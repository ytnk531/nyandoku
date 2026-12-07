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
  /** Top of the skull, between the ears (from the outline, not the eyes, so closed eyes don't move hats). */
  headTop: { x: number; y: number };
  /** Head width an eighth of the sprite below that line, across the ear bases. */
  headWidth: number;
  /** Midpoint between the eyes. Glasses are centered here. */
  eyeCenter: { x: number; y: number };
  /** Distance from the left eye center to the right eye center. */
  eyeSpan: number;
  /** Bottom of the chin, in the middle. Collars hug the jaw from here, so they never reach the mouth. */
  neck: { x: number; y: number };
  /** Jaw width a tenth of the sprite above the chin. */
  neckWidth: number;
};

export type Rgba = { data: Buffer; width: number; height: number };

export function spritePath(cat: string, name: CatSpriteName): string {
  return cat === "hachiware"
    ? resolve(root, `public/cats/cat-${name}-${SIZE}.webp`)
    : resolve(root, `public/cats/${cat}/cat-${name}-${SIZE}.webp`);
}

export async function load(path: string): Promise<Rgba> {
  const { data, info } = await sharp(path).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

export function pixel(image: Rgba, x: number, y: number): [number, number, number, number] {
  const i = (y * image.width + x) * 4;
  return [image.data[i]!, image.data[i + 1]!, image.data[i + 2]!, image.data[i + 3]!];
}

/** Eyes are null when they could not be found (a closed eye on black fur): main() then borrows the open-eyed sprite's. */
export function measure(image: Rgba): Anchor & { eyesFound: boolean } {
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
      eyesFound: false,
    };
  }

  const faceH = bottom - top + 1;
  const midX = (left + right) / 2;
  const eyes = findEyes(image, top, bottom, left, right, midX);
  const eyeX = eyes?.x ?? (left + right) / 2;
  const eyeY = eyes?.y ?? top + faceH * 0.42;
  const eyeSpan = eyes?.span ?? (right - left) * 0.38;

  // First solid run in the middle column: the forehead between the ears. A sleep bubble above is too short to count.
  const centerX = Math.round(midX);
  let headY = top;
  for (let y = top; y < bottom - 10; y += 1) {
    let solid = 0;
    for (let k = 0; k < 10; k += 1) if (pixel(image, centerX, y + k)[3] >= 40) solid += 1;
    if (solid === 10) {
      headY = y;
      break;
    }
  }
  const earY = clampInt(Math.round(headY + height / 8), top + 1, bottom - 1);
  const headSpan = Math.max(8, maxX[earY]! - minX[earY]! + 1);
  const headX = (minX[earY]! + maxX[earY]!) / 2;

  // The sprites are heads without a body: a collar goes under the chin, never across the mouth.
  const chinX = Math.round(midX);
  let chinY = bottom;
  for (let y = bottom; y > top; y -= 1) {
    if (pixel(image, chinX, y)[3] >= 40) {
      chinY = y;
      break;
    }
  }
  const jawY = clampInt(Math.round(chinY - height * 0.1), top + 1, chinY - 1);
  const neckSpan = Math.max(8, maxX[jawY]! - minX[jawY]! + 1);
  const neckX = (minX[jawY]! + maxX[jawY]!) / 2;
  const neckY = chinY + 1;

  const round = (value: number) => Math.round(value * 1000) / 1000;
  return {
    headTop: { x: round(headX / width), y: round(headY / height) },
    headWidth: round(headSpan / width),
    eyeCenter: { x: round(eyeX / width), y: round(eyeY / height) },
    eyeSpan: round(eyeSpan / width),
    neck: { x: round(neckX / width), y: round(neckY / height) },
    neckWidth: round(neckSpan / width),
    eyesFound: eyes != null,
  };
}

/**
 * Open eyes only. Each eye has a white catchlight with dark pupil on all four sides, which fur and whiskers
 * never do; the colored iris pixels around it give the center. Closed eyes are not searched: main() uses the
 * open-eyed sprite of the same cat, since every expression is drawn on the same head.
 */
function findEyes(image: Rgba, top: number, bottom: number, left: number, right: number, midX: number): { x: number; y: number; span: number } | null {
  const faceH = bottom - top + 1;
  const y0 = top + Math.round(faceH * 0.36);
  const y1 = top + Math.round(faceH * 0.72);
  const eyes: { x: number; y: number }[] = [];
  for (const side of [-1, 1]) {
    const seeds: { x: number; y: number }[] = [];
    for (let y = y0; y <= y1; y += 1) {
      for (let x = left + 6; x <= right - 6; x += 1) {
        if (Math.sign(x - midX) !== side || Math.abs(x - midX) < 4) continue;
        if (luma(image, x, y) < 215) continue;
        const dark = (dx: number, dy: number) => [1, 2, 3, 4, 5].some((k) => luma(image, x + dx * k, y + dy * k) < 50);
        if (dark(-1, 0) && dark(1, 0) && dark(0, -1) && dark(0, 1)) seeds.push({ x, y });
      }
    }
    if (seeds.length === 0) return null;
    let center = { x: mean(seeds.map((p) => p.x)), y: mean(seeds.map((p) => p.y)) };
    // The catchlight sits off-center; two passes over the iris ring find the middle of the eye.
    for (const radius of [13, 11]) {
      const ring = irisAround(image, center, radius);
      if (ring.length < 20) return null;
      center = { x: mean(ring.map((p) => p.x)), y: mean(ring.map((p) => p.y)) };
    }
    eyes.push(center);
  }
  const [l, r] = eyes as [{ x: number; y: number }, { x: number; y: number }];
  const span = r.x - l.x;
  const faceW = right - left;
  if (span < faceW * 0.22 || span > faceW * 0.62) return null;
  return { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2, span };
}

function irisAround(image: Rgba, center: { x: number; y: number }, radius: number): { x: number; y: number }[] {
  const found: { x: number; y: number }[] = [];
  for (let y = Math.round(center.y - radius); y <= center.y + radius; y += 1) {
    for (let x = Math.round(center.x - radius); x <= center.x + radius; x += 1) {
      if ((x - center.x) ** 2 + (y - center.y) ** 2 > radius * radius) continue;
      if (x < 0 || y < 0 || x >= image.width || y >= image.height) continue;
      const [r, g, b, a] = pixel(image, x, y);
      if (isIris(r, g, b, a)) found.push({ x, y });
    }
  }
  return found;
}

/** Yellow, green, or blue iris. Gray fur, pink ears, and the nose are not eyes. */
function isIris(r: number, g: number, b: number, a: number): boolean {
  if (a < 180) return false;
  if (Math.max(r, g, b) - Math.min(r, g, b) < 60) return false;
  const value = 0.3 * r + 0.59 * g + 0.11 * b;
  if (value < 60 || value > 230) return false;
  const pink = r > 160 && r > g + 25 && r > b + 25 && g < 170;
  return !pink;
}

function luma(image: Rgba, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= image.width || y >= image.height) return 255;
  const [r, g, b, a] = pixel(image, x, y);
  // Outside the cat counts as light, so the dark outline next to it never looks like a pupil.
  if (a < 128) return 255;
  return 0.3 * r + 0.59 * g + 0.11 * b;
}

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function clampInt(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

async function main() {
  const anchors: Record<string, Anchor> = {};
  for (const cat of CATS) {
    // Every expression of a cat is drawn on the same head, so an eye that can't be found uses the open-eyed one's place.
    // Glasses stay put when the cat blinks, sleeps, or smiles with its eyes shut.
    const open = measure(await load(spritePath(cat.id, "normal")));
    if (!open.eyesFound) throw new Error(`${cat.id}: no open eyes in the normal sprite`);
    for (const name of CAT_SPRITES) {
      const { eyesFound: _found, ...found } = measure(await load(spritePath(cat.id, name)));
      found.eyeCenter = open.eyeCenter;
      found.eyeSpan = open.eyeSpan;
      anchors[`${cat.id}:${name}`] = found;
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
