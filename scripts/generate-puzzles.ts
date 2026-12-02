import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalKey } from "../src/game/canonical.ts";
import { QUOTAS, quotaTotal, type Quota } from "../src/game/quotas.ts";
import { ratePuzzle, TIER_RANK, type Tier } from "../src/game/rate.ts";
import { acceptPuzzle, searchPuzzles, type FoundPuzzle } from "../src/game/search.ts";
import type { Difficulty, Puzzle } from "../src/game/types.ts";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const dataDir = resolve(root, "src/data");
const args = process.argv.slice(2);

if (hasFlag("--size")) {
  const request = readRequest(args);
  const started = Date.now();
  const found = searchPuzzles({
    ...request,
    onProgress: ({ found: count, attempts, elapsedMs }) => {
      console.error(`found ${count}/${request.count} seeds=${attempts} ${(elapsedMs / 1000).toFixed(1)}s`);
    },
  });
  if (found.length < request.count) {
    throw new Error(`found ${found.length}/${request.count} for size ${request.size} tier ${request.tier}`);
  }
  console.error(`done ${found.length} in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  console.log(JSON.stringify(found.map((item) => item.puzzle)));
  process.exit(0);
}

const stamp = sourceStamp();
const profilePath = resolve(dataDir, "difficulty-profile.json");
if (process.env.FORCE_PUZZLES !== "1" && existsSync(profilePath) && existsSync(resolve(dataDir, "puzzles-normal.json"))) {
  const existing = JSON.parse(readFileSync(profilePath, "utf8")) as { stamp?: string; total?: number };
  if (existing.stamp === stamp && existing.total === quotaTotal()) {
    console.log("puzzle packs are current");
    process.exit(0);
  }
}

const started = Date.now();
const legacy = JSON.parse(readFileSync(resolve(dataDir, "legacy-puzzles.json"), "utf8")) as Puzzle[];
const seen = new Set<string>();
const legacyMap: Record<string, string> = {};
const buckets = new Map<string, FoundPuzzle[]>();

for (const puzzle of legacy) {
  const key = canonicalKey(puzzle);
  const rating = acceptPuzzle(puzzle, seen);
  if (!rating) {
    console.error(`drop legacy ${puzzle.id}`);
    continue;
  }
  legacyMap[puzzle.id] = key;
  const bucket = bucketKey(puzzle.difficulty, puzzle.size, puzzle.givens.length, rating.tier);
  const list = buckets.get(bucket) ?? [];
  list.push({ puzzle, rating });
  buckets.set(bucket, list);
  console.error(`keep ${puzzle.id} ${rating.tier}`);
}

for (const [index, quota] of QUOTAS.entries()) {
  const key = bucketKey(quota.difficulty, quota.size, quota.givens, quota.tier);
  const have = buckets.get(key) ?? [];
  const need = quota.count - have.length;
  console.error(`quota ${key} have ${have.length} need ${Math.max(0, need)}`);
  if (need <= 0) {
    buckets.set(key, have.slice(0, quota.count));
    continue;
  }
  const found = searchPuzzles({
    size: quota.size,
    tier: quota.tier,
    count: need,
    seed: 80_000 + index * 1_000_003,
    givens: quota.givens,
    difficulty: quota.difficulty,
    seen,
    adjust: quota.tier === "nested" ? 8 : 3,
    maxAttempts: quota.tier === "nested" ? 500_000 : 350_000,
    onProgress: ({ found: count, attempts, elapsedMs }) => {
      console.error(`  ${key} ${count}/${need} seeds=${attempts} ${(elapsedMs / 1000).toFixed(1)}s`);
    },
  });
  if (found.length < need) {
    throw new Error(`short ${key}: ${have.length + found.length}/${quota.count}`);
  }
  buckets.set(key, [...have, ...found]);
}

const quotaKeys = new Set(QUOTAS.map((quota) => bucketKey(quota.difficulty, quota.size, quota.givens, quota.tier)));
for (const [key, list] of buckets) {
  if (!quotaKeys.has(key)) console.error(`orphan ${key} ${list.length}`);
}

const packs: Record<Difficulty, Puzzle[]> = { normal: [], hard: [], ultra: [] };
const profileBands: {
  difficulty: Difficulty;
  size: number;
  givens: number;
  tier: Tier;
  count: number;
  levels: string;
}[] = [];

for (const difficulty of ["normal", "hard", "ultra"] as const) {
  const rows = QUOTAS.filter((quota) => quota.difficulty === difficulty);
  const ordered = rows.flatMap((quota) => buckets.get(bucketKey(quota.difficulty, quota.size, quota.givens, quota.tier)) ?? []);
  ordered.sort((a, b) => {
    if (a.puzzle.size !== b.puzzle.size) return a.puzzle.size - b.puzzle.size;
    const tier = TIER_RANK[a.rating.tier] - TIER_RANK[b.rating.tier];
    if (tier !== 0) return tier;
    if (a.rating.steps !== b.rating.steps) return a.rating.steps - b.rating.steps;
    return canonicalKey(a.puzzle).localeCompare(canonicalKey(b.puzzle));
  });
  let cursor = 1;
  for (const quota of rows) {
    const count = ordered.filter(
      (item) => item.puzzle.size === quota.size && item.puzzle.givens.length === quota.givens && item.rating.tier === quota.tier,
    ).length;
    profileBands.push({
      difficulty,
      size: quota.size,
      givens: quota.givens,
      tier: quota.tier,
      count,
      levels: count === 0 ? "-" : `${cursor}-${cursor + count - 1}`,
    });
    cursor += count;
  }
  packs[difficulty] = ordered.map((item, index) => ({
    ...item.puzzle,
    id: `${difficulty}-${index + 1}`,
    difficulty,
    level: index + 1,
  }));
}

const index = (["normal", "hard", "ultra"] as const).flatMap((difficulty) =>
  packs[difficulty].map((puzzle) => ({
    id: puzzle.id,
    difficulty: puzzle.difficulty,
    level: puzzle.level,
    size: puzzle.size,
    hash: canonicalKey(puzzle),
  })),
);

mkdirSync(dataDir, { recursive: true });
writeFileSync(resolve(dataDir, "puzzles-normal.json"), JSON.stringify(packs.normal));
writeFileSync(resolve(dataDir, "puzzles-hard.json"), JSON.stringify(packs.hard));
writeFileSync(resolve(dataDir, "puzzles-ultra.json"), JSON.stringify(packs.ultra));
writeFileSync(resolve(dataDir, "catalog-index.json"), JSON.stringify(index));
writeFileSync(resolve(dataDir, "legacy-map.json"), JSON.stringify(legacyMap));
const elapsedMs = Date.now() - started;
writeFileSync(
  profilePath,
  `${JSON.stringify(
    {
      stamp,
      generatedAt: new Date().toISOString(),
      elapsedMs,
      total: index.length,
      bands: profileBands,
    },
    null,
    2,
  )}\n`,
);
console.log(`wrote ${index.length} puzzles in ${(elapsedMs / 1000).toFixed(1)}s`);

function bucketKey(difficulty: Difficulty, size: number, givens: number, tier: Tier): string {
  return `${difficulty}:${size}:${givens}:${tier}`;
}

function hasFlag(name: string): boolean {
  return args.includes(name);
}

function readRequest(argv: string[]): {
  size: number;
  tier: Exclude<Tier, "unsolved">;
  count: number;
  seed: number;
  givens: number;
  difficulty: Difficulty;
} {
  const size = numberFlag(argv, "--size");
  const tier = stringFlag(argv, "--tier") as Exclude<Tier, "unsolved">;
  const count = numberFlag(argv, "--count") ?? 1;
  const seed = numberFlag(argv, "--seed") ?? 1;
  const givens = numberFlag(argv, "--givens") ?? 1;
  const difficulty = (stringFlag(argv, "--difficulty") ??
    (tier === "singles" ? "normal" : tier === "nested" ? "ultra" : "hard")) as Difficulty;
  if (!size || !tier || !["singles", "lock", "contra", "nested"].includes(tier)) {
    throw new Error("usage: npm run generate -- --size 9 --tier lock --count 50 --seed 123");
  }
  return { size, tier, count, seed, givens, difficulty };
}

function numberFlag(argv: string[], name: string): number | undefined {
  const index = argv.indexOf(name);
  if (index < 0) return undefined;
  const value = Number(argv[index + 1]);
  if (!Number.isFinite(value)) throw new Error(`${name} needs a number`);
  return value;
}

function stringFlag(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(name);
  if (index < 0) return undefined;
  return argv[index + 1];
}

function sourceStamp(): string {
  const files = [
    "src/game/canonical.ts",
    "src/game/quotas.ts",
    "src/game/rate.ts",
    "src/game/search.ts",
    "src/game/generate.ts",
    "src/game/deduce.ts",
    "src/game/solver.ts",
    "src/game/rng.ts",
    "src/data/legacy-puzzles.json",
    "scripts/generate-puzzles.ts",
  ];
  const hash = createHash("sha256");
  for (const file of files) hash.update(readFileSync(resolve(root, file)));
  hash.update(JSON.stringify(QUOTAS));
  return hash.digest("hex");
}
