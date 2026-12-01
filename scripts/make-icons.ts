import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const cat = `
  <ellipse cx="16" cy="22" rx="8" ry="10" fill="#fffdf8" stroke="#3a2a24" stroke-width="2.4"/>
  <ellipse cx="48" cy="22" rx="8" ry="10" fill="#fffdf8" stroke="#3a2a24" stroke-width="2.4"/>
  <path d="M12 24 Q16 16 20 24" fill="#f4b4c4"/>
  <path d="M44 24 Q48 16 52 24" fill="#f4b4c4"/>
  <ellipse cx="32" cy="36" rx="18" ry="15" fill="#fffdf8" stroke="#3a2a24" stroke-width="2.4"/>
  <ellipse cx="24" cy="40" rx="3" ry="1.8" fill="#f4b4c4"/>
  <ellipse cx="40" cy="40" rx="3" ry="1.8" fill="#f4b4c4"/>
  <ellipse cx="25" cy="35" rx="2" ry="2.6" fill="#3a2a24"/>
  <ellipse cx="39" cy="35" rx="2" ry="2.6" fill="#3a2a24"/>
  <path d="M32 38.5 l-2 2.8 h4 z" fill="#e07a5f"/>
  <path d="M25 44 q7 4 14 0" fill="none" stroke="#3a2a24" stroke-width="1.8" stroke-linecap="round"/>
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
