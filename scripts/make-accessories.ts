/**
 * Draw the vector accessories and record every accessory's pixel size.
 *
 *   npx tsx scripts/make-accessories.ts
 *
 * art/accessories/<id>.svg → public/accessories/<id>.webp (256 px wide, the viewBox kept as is, because
 * accessory-fit.json pins a height inside it). Items without an SVG keep their WebP. Then writes
 * src/data/accessory-art.json from the WebP files, which placement reads for the aspect ratio.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import sharp from "sharp";
import { ACCESSORIES } from "../src/game/accessories.ts";

const root = resolve(import.meta.dirname, "..");
const WIDTH = 256;

const art: Record<string, { pixelWidth: number; pixelHeight: number }> = {};
for (const item of ACCESSORIES) {
  const svg = resolve(root, `art/accessories/${item.id}.svg`);
  const webp = resolve(root, `public/accessories/${item.id}.webp`);
  if (existsSync(svg)) {
    const source = readFileSync(svg);
    const { width = WIDTH } = await sharp(source).metadata();
    await sharp(source, { density: Math.round((72 * WIDTH) / width) })
      .resize({ width: WIDTH })
      .webp({ quality: 90, alphaQuality: 100, effort: 6 })
      .toFile(webp);
  }
  const { width, height } = await sharp(webp).metadata();
  if (!width || !height) throw new Error(`${webp} has no size`);
  art[item.id] = { pixelWidth: width, pixelHeight: height };
}
writeFileSync(resolve(root, "src/data/accessory-art.json"), `${JSON.stringify(art, null, 2)}\n`);
console.log(`wrote ${Object.keys(art).length} accessories`);
