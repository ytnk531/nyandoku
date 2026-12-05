import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import sharp from "sharp";
import { paintFor } from "../../src/game/palette.ts";
import type { Puzzle } from "../../src/game/types.ts";

export async function renderBoard(puzzle: Puzzle, file: string): Promise<void> {
  const paints = paintFor(puzzle);
  const cell = 36;
  const gap = 4;
  const pad = 10;
  const size = puzzle.size;
  const width = pad * 2 + size * cell + (size - 1) * gap;
  const cats = new Set(puzzle.solution.map((col, row) => row * size + col));
  const rects: string[] = [];
  for (let index = 0; index < puzzle.regions.length; index += 1) {
    const row = Math.floor(index / size);
    const col = index % size;
    const x = pad + col * (cell + gap);
    const y = pad + row * (cell + gap);
    const color = paints[puzzle.regions[index]!]?.color ?? "#cccccc";
    rects.push(`<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="8" fill="${color}"/>`);
    if (cats.has(index)) {
      rects.push(`<circle cx="${x + cell / 2}" cy="${y + cell / 2}" r="7" fill="#3d302c"/>`);
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${width}" viewBox="0 0 ${width} ${width}"><rect width="100%" height="100%" fill="#f7f2ef"/>${rects.join("")}</svg>`;
  mkdirSync(dirname(file), { recursive: true });
  await sharp(Buffer.from(svg)).png().toFile(file);
}
