import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const artRoot = process.env.NYANDOKU_ART ?? "/cursor/stores/bc-ef7ea409-5995-5347-beda-21f0718f7d9e";
const cats = ["chatora", "mike", "kuro", "siamese", "sabatora", "blue"] as const;
const sprites = ["normal", "smile", "sleep", "worried", "blink", "surprised"] as const;
const sizes = [64, 128] as const;
/** These blink drawings are unusable. The sleep face is used, with the floating zzz removed. */
const blinkFromSleep = new Set(["sabatora", "siamese"]);

mkdirSync(resolve(root, "public/accessories"), { recursive: true });

for (const id of cats) {
  const dir = resolve(root, "public/cats", id);
  mkdirSync(dir, { recursive: true });
  for (const name of sprites) {
    const source = resolve(artRoot, "cat-avatars", id, `cat-${name}.png`);
    const png = name === "blink" && blinkFromSleep.has(id) ? await sleepWithoutMarks(resolve(artRoot, "cat-avatars", id, "cat-sleep.png")) : readFileSync(source);
    const meta = await sharp(png).metadata();
    if (meta.width !== 256 || meta.height !== 256) throw new Error(`${id}/${name} is ${meta.width}x${meta.height}`);
    for (const size of sizes) {
      const webp = await sharp(png).resize(size, size, { fit: "fill" }).webp({ lossless: true, effort: 6, alphaQuality: 100 }).toBuffer();
      const target = resolve(dir, `cat-${name}-${size}.webp`);
      writeFileSync(target, webp);
      console.log(`${id}/cat-${name}-${size}.webp`, webp.length);
    }
  }
}

const placement = JSON.parse(readFileSync(resolve(artRoot, "cat-accessories/placement.json"), "utf8")) as Record<string, [number, number, number]>;
const art: Record<string, { cx: number; cy: number; width: number; pixelWidth: number; pixelHeight: number }> = {};
for (const [id, box] of Object.entries(placement)) {
  const source = resolve(artRoot, "cat-accessories", `${id}.png`);
  const image = sharp(source);
  const meta = await image.metadata();
  if (!meta.width || !meta.height) throw new Error(`${id} has no size`);
  const webp = await image.webp({ lossless: true, effort: 6, alphaQuality: 100 }).toBuffer();
  writeFileSync(resolve(root, "public/accessories", `${id}.webp`), webp);
  art[id] = { cx: box[0], cy: box[1], width: box[2], pixelWidth: meta.width, pixelHeight: meta.height };
  console.log(`accessories/${id}.webp`, webp.length, `${meta.width}x${meta.height}`);
}
writeFileSync(resolve(root, "src/data/accessory-art.json"), `${JSON.stringify(art, null, 2)}\n`);

if (process.env.NYANDOKU_ART_PREVIEW) {
  for (const id of ["sabatora", "siamese"]) {
    const png = await sleepWithoutMarks(resolve(artRoot, "cat-avatars", id, "cat-sleep.png"));
    writeFileSync(resolve("/tmp", `${id}-blink.png`), png);
  }
}

/** Drop small shapes that sit above the face (the zzz). The face is the largest shape. */
async function sleepWithoutMarks(path: string): Promise<Buffer> {
  const { data, info } = await sharp(path).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const width = info.width;
  const height = info.height;
  const pixels = new Uint8Array(data);
  const seen = new Uint8Array(width * height);
  const components: { count: number; maxY: number; cells: number[] }[] = [];
  const stack: number[] = [];
  for (let index = 0; index < width * height; index += 1) {
    if (seen[index] || (pixels[index * 4 + 3] ?? 0) < 24) continue;
    stack.push(index);
    seen[index] = 1;
    const cells: number[] = [];
    let maxY = 0;
    while (stack.length > 0) {
      const current = stack.pop() ?? 0;
      cells.push(current);
      const x = current % width;
      const y = Math.floor(current / width);
      if (y > maxY) maxY = y;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const next = ny * width + nx;
          if (seen[next] || (pixels[next * 4 + 3] ?? 0) < 24) continue;
          seen[next] = 1;
          stack.push(next);
        }
      }
    }
    components.push({ count: cells.length, maxY, cells });
  }
  components.sort((a, b) => b.count - a.count);
  const face = components[0];
  if (!face || width === undefined || height === undefined) return sharp(path).png().toBuffer();
  const faceCells = new Set(face.cells);
  const clear = (cell: number) => {
    pixels[cell * 4] = 0;
    pixels[cell * 4 + 1] = 0;
    pixels[cell * 4 + 2] = 0;
    pixels[cell * 4 + 3] = 0;
  };
  for (const component of components.slice(1)) {
    if (component.maxY >= height * 0.46 || component.count * 12 >= face.count) continue;
    for (const cell of component.cells) {
      const x = cell % width;
      const y = Math.floor(cell / width);
      for (let dy = -3; dy <= 3; dy += 1) {
        for (let dx = -3; dx <= 3; dx += 1) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const next = ny * width + nx;
          if (!faceCells.has(next)) clear(next);
        }
      }
    }
  }
  return sharp(pixels, { raw: { width, height, channels: 4 } }).png().toBuffer();
}
