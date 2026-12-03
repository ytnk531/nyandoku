import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { renderCalmIcon } from "../src/components/cat-art.ts";

const here = dirname(fileURLToPath(import.meta.url));
const publicDir = resolve(here, "../public");

writeFileSync(resolve(publicDir, "favicon.svg"), renderCalmIcon(64, "#fff6ee", 16, 0.9).replace(/^<\?xml[^>]*>\n/, ""));

const files = [
  { name: "pwa-192.png", size: 192, background: "#fff6ee", radius: 14, scale: 0.82 },
  { name: "pwa-512.png", size: 512, background: "#fff6ee", radius: 14, scale: 0.82 },
  { name: "pwa-maskable-512.png", size: 512, background: "#e07a5f", radius: 0, scale: 0.66 },
];

for (const file of files) {
  const image = renderCalmIcon(file.size, file.background, file.radius, file.scale);
  const target = resolve(publicDir, file.name);
  const png = await sharp(Buffer.from(image)).resize(file.size, file.size).png().toBuffer();
  writeFileSync(target, png);
  console.log(file.name, png.length);
}
