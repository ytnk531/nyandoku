import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const cat = `
  <path d="M14 33 L18 8 L33 28 Z" fill="#1c1c1c" stroke="#6a3d28" stroke-width="2.5" stroke-linejoin="round"/>
  <path d="M18 26 L20.5 15 L28 26 Z" fill="#f4b7c6"/>
  <path d="M50 34 L49 6 L33 28 Z" fill="#1c1c1c" stroke="#6a3d28" stroke-width="2.5" stroke-linejoin="round"/>
  <path d="M46 26 L45 14 L37 26 Z" fill="#f4b7c6"/>
  <circle cx="32" cy="38" r="19" fill="#1c1c1c" stroke="#6a3d28" stroke-width="2.6"/>
  <path d="M32 20 C28 27 19 34 18 45 C17 54 27 58 33 56 C42 59 47 51 45 42 C43 32 38 26 35 19 Z" fill="#fffdf8"/>
  <circle cx="22.5" cy="35.5" r="7" fill="#c6de6b" stroke="#6a3d28" stroke-width="1.7"/>
  <circle cx="41.5" cy="35" r="6.5" fill="#c6de6b" stroke="#6a3d28" stroke-width="1.7"/>
  <circle cx="23" cy="36" r="2.9" fill="#2c241c"/>
  <circle cx="42" cy="35.6" r="2.7" fill="#2c241c"/>
  <circle cx="21" cy="34" r="1.1" fill="#fff"/>
  <circle cx="40" cy="33.6" r="1" fill="#fff"/>
  <ellipse cx="32.4" cy="44.2" rx="2.3" ry="1.6" fill="#f4a3b6"/>
  <path d="M26.5 49.2 Q32.6 52.8 39 48.8" fill="none" stroke="#6a3d28" stroke-width="1.8" stroke-linecap="round"/>
`;

function svg(size: number, background: string, radius: number, scale: number): string {
  const offset = ((1 - scale) / 2) * 64;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="${radius}" fill="${background}"/>
  <g transform="translate(${offset} ${offset}) scale(${scale})">
    ${cat}
  </g>
</svg>`;
}

const here = dirname(fileURLToPath(import.meta.url));
const publicDir = resolve(here, "../public");

const files = [
  { name: "pwa-192.png", size: 192, background: "#fff6ee", radius: 14, scale: 0.78 },
  { name: "pwa-512.png", size: 512, background: "#fff6ee", radius: 14, scale: 0.78 },
  { name: "pwa-maskable-512.png", size: 512, background: "#e07a5f", radius: 0, scale: 0.62 },
];

for (const file of files) {
  const image = svg(file.size, file.background, file.radius, file.scale);
  const target = resolve(publicDir, file.name);
  const png = await sharp(Buffer.from(image)).resize(file.size, file.size).png().toBuffer();
  writeFileSync(target, png);
  console.log(file.name, png.length);
}
