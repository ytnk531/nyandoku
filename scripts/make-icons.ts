import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const here = dirname(fileURLToPath(import.meta.url));
const publicDir = resolve(here, "../public");
const artDir = resolve(here, "../art/cats");
const spriteDir = resolve(publicDir, "cats");

const SPRITES = ["normal", "smile", "sleep", "worried", "blink", "surprised"] as const;
const SPRITE_SIZES = [64, 128] as const;

mkdirSync(spriteDir, { recursive: true });

for (const name of SPRITES) {
  const source = resolve(artDir, `cat-${name}.png`);
  const meta = await sharp(source).metadata();
  if (meta.width !== 256 || meta.height !== 256) {
    throw new Error(`${name} is ${meta.width}x${meta.height}, expected 256x256`);
  }
  for (const size of SPRITE_SIZES) {
    const webp = await sharp(source)
      .resize(size, size, { fit: "fill" })
      .webp({ lossless: true, effort: 6, alphaQuality: 100 })
      .toBuffer();
    const target = resolve(spriteDir, `cat-${name}-${size}.webp`);
    writeFileSync(target, webp);
    console.log(`cats/cat-${name}-${size}.webp`, webp.length);
  }
}

const normal = resolve(artDir, "cat-normal.png");

async function icon(size: number, background: string, radiusRatio: number, scale: number): Promise<Buffer> {
  const catSize = Math.round(size * scale);
  const cat = await sharp(normal).resize(catSize, catSize, { fit: "fill" }).png().toBuffer();
  const offset = Math.round((size - catSize) / 2);
  let image = sharp({
    create: { width: size, height: size, channels: 4, background },
  }).composite([{ input: cat, left: offset, top: offset }]);
  if (radiusRatio > 0) {
    const radius = Math.round(size * radiusRatio);
    const mask = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${radius}" ry="${radius}" fill="#fff"/></svg>`,
    );
    image = sharp(await image.png().toBuffer()).composite([{ input: mask, blend: "dest-in" }]);
  }
  return image.png().toBuffer();
}

const favicon = await icon(64, "#fff6ee", 0.25, 0.9);
writeFileSync(resolve(publicDir, "favicon.png"), favicon);
console.log("favicon.png", favicon.length);

const files = [
  { name: "pwa-192.png", size: 192, background: "#fff6ee", radius: 14 / 64, scale: 0.82 },
  { name: "pwa-512.png", size: 512, background: "#fff6ee", radius: 14 / 64, scale: 0.82 },
  { name: "pwa-maskable-512.png", size: 512, background: "#e07a5f", radius: 0, scale: 0.66 },
];

for (const file of files) {
  const png = await icon(file.size, file.background, file.radius, file.scale);
  writeFileSync(resolve(publicDir, file.name), png);
  console.log(file.name, png.length);
}
