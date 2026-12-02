import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { BANDS, bandCount, interleave, type Band, type Slot } from "../src/game/bands.ts";
import { tracePuzzle } from "../src/game/deduce.ts";
import { attemptPuzzle, type GenerateSpec } from "../src/game/generate.ts";
import type { Puzzle } from "../src/game/types.ts";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const puzzlePath = resolve(root, "src/data/puzzles.json");
const profilePath = resolve(root, "src/data/difficulty-profile.json");

const stamp = sourceStamp();
if (process.env.FORCE_PUZZLES !== "1" && existsSync(puzzlePath) && existsSync(profilePath)) {
  const existing = JSON.parse(readFileSync(profilePath, "utf8")) as { stamp?: string };
  if (existing.stamp === stamp) {
    console.log("puzzles.json is current");
    process.exit(0);
  }
}

const puzzles: Puzzle[] = [];
const profileBands: {
  difficulty: Band["difficulty"];
  size: number;
  givens: number;
  levels: string;
  count: number;
  singles: number;
  lock: number;
  contra: number;
  attempts: number;
}[] = [];

const levelCursor: Record<string, number> = { normal: 1, hard: 1, ultra: 1 };

for (const band of BANDS) {
  const spec: GenerateSpec = {
    difficulty: band.difficulty,
    size: band.size,
    givens: band.givens,
    style: "skew",
    minRegion: 1,
    maxRegion: band.size * band.size,
  };
  const total = bandCount(band);
  const slots: Array<Slot | "singles"> =
    band.difficulty === "normal" ? Array.from({ length: total }, () => "singles") : interleave(band.lock, band.contra);
  const pools: Record<Slot, Puzzle[]> = { lock: [], contra: [] };
  const found: Puzzle[] = [];
  let seed = band.seed;
  let attempts = 0;
  const started = Date.now();
  let singles = 0;
  let locks = 0;
  let contras = 0;

  for (const slot of slots) {
    let puzzle = slot === "singles" ? null : (pools[slot].pop() ?? null);
    while (!puzzle) {
      attempts += 1;
      if (attempts > 400_000) {
        throw new Error(`gave up on ${band.difficulty} ${band.size}×${band.size} after ${attempts} seeds (${found.length}/${total})`);
      }
      const attempt = attemptPuzzle(spec, seed, found.length + 1);
      seed += 1;
      if (!attempt.puzzle) {
        if (attempts % 2500 === 0) {
          console.log(
            `wait ${band.difficulty} ${band.size} ${found.length}/${total} seeds=${attempts} ${(Date.now() - started) / 1000}s`,
          );
        }
        continue;
      }
      if (slot === "singles") {
        puzzle = attempt.puzzle;
        break;
      }
      const kind: Slot = tracePuzzle(attempt.puzzle, { locks: true, contradiction: false }).solved ? "lock" : "contra";
      if (kind === slot) {
        puzzle = attempt.puzzle;
        break;
      }
      pools[kind].push(attempt.puzzle);
    }
    found.push(puzzle);
    if (slot === "singles") singles += 1;
    else if (slot === "lock") locks += 1;
    else contras += 1;
    console.log(
      `ok ${band.difficulty} ${band.size} ${found.length}/${total} ${slot} seeds=${attempts} ${((Date.now() - started) / 1000).toFixed(1)}s`,
    );
  }

  const startLevel = levelCursor[band.difficulty] ?? 1;
  found.forEach((puzzle, index) => {
    const level = startLevel + index;
    puzzles.push({
      ...puzzle,
      id: `${band.difficulty}-${level}`,
      level,
    });
  });
  levelCursor[band.difficulty] = startLevel + found.length;
  profileBands.push({
    difficulty: band.difficulty,
    size: band.size,
    givens: band.givens,
    levels: `${startLevel}-${startLevel + found.length - 1}`,
    count: found.length,
    singles,
    lock: band.difficulty === "normal" ? found.length : locks,
    contra: contras,
    attempts,
  });
  console.log(`band ${band.difficulty} ${band.size} done in ${((Date.now() - started) / 1000).toFixed(1)}s`);
}

mkdirSync(dirname(puzzlePath), { recursive: true });
writeFileSync(puzzlePath, JSON.stringify(puzzles));
writeFileSync(
  profilePath,
  JSON.stringify(
    {
      stamp,
      generatedAt: new Date().toISOString(),
      total: puzzles.length,
      bands: profileBands,
    },
    null,
    2,
  ),
);
console.log(`wrote ${puzzles.length} puzzles`);

function sourceStamp(): string {
  const files = [
    "src/game/bands.ts",
    "src/game/generate.ts",
    "src/game/deduce.ts",
    "src/game/solver.ts",
    "src/game/rng.ts",
    "scripts/generate-puzzles.ts",
  ];
  const hash = createHash("sha256");
  for (const file of files) hash.update(readFileSync(resolve(root, file)));
  hash.update(JSON.stringify(BANDS));
  return hash.digest("hex");
}
