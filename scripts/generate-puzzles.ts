import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalKey } from "../src/game/canonical.ts";
import { SINGLETON_CAP, singletonCount } from "../src/game/generate.ts";
import { FUN_MIN, scorePuzzle, type Scores } from "../src/game/evaluate.ts";
import { arrangeLevels } from "../src/game/order.ts";
import { QUOTAS, quotaTotal, type Quota } from "../src/game/quotas.ts";
import type { Tier } from "../src/game/rate.ts";
import { searchPuzzles } from "../src/game/search.ts";
import type { Difficulty, Puzzle } from "../src/game/types.ts";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const dataDir = resolve(root, "src/data");
const args = process.argv.slice(2);

if (hasFlag("--only")) {
  const index = numberFlag(args, "--only");
  const part = numberFlag(args, "--part") ?? 0;
  const parts = numberFlag(args, "--parts") ?? 1;
  if (index === undefined || !QUOTAS[index] || parts < 1 || part < 0 || part >= parts) {
    throw new Error("usage: --only <quota index> [--part n --parts n]");
  }
  const quota = QUOTAS[index]!;
  const extra = quota.count % parts;
  const count = Math.floor(quota.count / parts) + (part < extra ? 1 : 0);
  const seedStart = 90_000_000 + index * 1_000_003 + part * 900_000;
  const kept = fillQuota({ ...quota, count }, index, [], new Set(), seedStart);
  console.log(JSON.stringify(kept.map((item) => item.puzzle)));
  process.exit(0);
}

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
  const existing = JSON.parse(readFileSync(profilePath, "utf8")) as { stamp?: string; total?: number; pack?: string };
  if (existing.pack === "fifty" && existing.total === 150) {
    console.log("puzzle packs are current");
    process.exit(0);
  }
  if (existing.stamp === stamp && existing.total === quotaTotal()) {
    console.log("puzzle packs are current");
    process.exit(0);
  }
}

const started = Date.now();
const previousProfile = existsSync(profilePath)
  ? (JSON.parse(readFileSync(profilePath, "utf8")) as { elapsedMs?: number; catalogElapsedMs?: number })
  : {};
const legacy = JSON.parse(readFileSync(resolve(dataDir, "legacy-puzzles.json"), "utf8")) as Puzzle[];
const seen = new Set<string>();
const buckets = new Map<string, Kept[]>();
const quotaKeys = new Set(QUOTAS.map((quota) => bucketKey(quota.difficulty, quota.size, quota.givens, quota.tier)));

const rebuild = process.env.REBUILD_PUZZLES === "1";
for (const difficulty of ["normal", "hard", "ultra"] as const) {
  const packPath = resolve(dataDir, `puzzles-${difficulty}.json`);
  if (rebuild || !existsSync(packPath)) continue;
  const pack = JSON.parse(readFileSync(packPath, "utf8")) as Puzzle[];
  for (const puzzle of pack) {
    const key = canonicalKey(puzzle);
    seen.add(key);
    const scores = scorePuzzle(puzzle);
    const singles = singletonCount(puzzle.regions);
    if (scores.tier === "unsolved" || scores.fun < FUN_MIN[scores.tier] || singles > SINGLETON_CAP) {
      console.error(`drop ${puzzle.id} fun ${scores.fun} ${scores.tier} singles ${singles}`);
      continue;
    }
    const bucket = bucketKey(puzzle.difficulty, puzzle.size, puzzle.givens.length, scores.tier);
    if (!quotaKeys.has(bucket)) {
      console.error(`orphan ${bucket}`);
      continue;
    }
    const list = buckets.get(bucket) ?? [];
    list.push({ puzzle, scores, key });
    buckets.set(bucket, list);
  }
}

if (rebuild) {
  await fillParallel(buckets, seen);
} else {
  for (const [index, quota] of QUOTAS.entries()) {
    const key = bucketKey(quota.difficulty, quota.size, quota.givens, quota.tier);
    const have = buckets.get(key) ?? [];
    have.sort((a, b) => b.scores.fun - a.scores.fun || a.key.localeCompare(b.key));
    const kept = have.slice(0, quota.count);
    console.error(`quota ${key} keep ${kept.length}/${quota.count}`);
    buckets.set(key, fillQuota(quota, index, kept, seen));
  }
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
  const pool = rows.flatMap((quota) => buckets.get(bucketKey(quota.difficulty, quota.size, quota.givens, quota.tier)) ?? []);
  const ordered = arrangeLevels(pool);
  packs[difficulty] = ordered.map((item, index) => ({
    ...item.puzzle,
    id: `${difficulty}-${index + 1}`,
    difficulty,
    level: index + 1,
  }));
  for (const quota of rows) {
    const levels = ordered.flatMap((item, index) =>
      item.puzzle.size === quota.size && item.puzzle.givens.length === quota.givens && item.scores.tier === quota.tier
        ? [index + 1]
        : [],
    );
    profileBands.push({
      difficulty,
      size: quota.size,
      givens: quota.givens,
      tier: quota.tier,
      count: levels.length,
      levels: compressLevels(levels),
    });
  }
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
const keptHashes = new Set(index.map((entry) => entry.hash));
const legacyMap: Record<string, string> = {};
for (const puzzle of legacy) {
  const key = canonicalKey(puzzle);
  if (keptHashes.has(key)) legacyMap[puzzle.id] = key;
}
writeFileSync(resolve(dataDir, "legacy-map.json"), JSON.stringify(legacyMap));
const elapsedMs = Date.now() - started;
writeFileSync(
  profilePath,
  `${JSON.stringify(
    {
      stamp,
      generatedAt: new Date().toISOString(),
      elapsedMs,
      catalogElapsedMs: previousProfile.catalogElapsedMs ?? previousProfile.elapsedMs ?? null,
      total: index.length,
      funMin: FUN_MIN,
      bands: profileBands,
    },
    null,
    2,
  )}\n`,
);
console.log(`wrote ${index.length} puzzles in ${(elapsedMs / 1000).toFixed(1)}s`);

type Kept = { puzzle: Puzzle; scores: Scores; key: string };

function fillQuota(quota: Quota, index: number, kept: Kept[], seen: Set<string>, seedStart?: number): Kept[] {
  const key = bucketKey(quota.difficulty, quota.size, quota.givens, quota.tier);
  const accepted = [...kept];
  let seed = seedStart ?? 90_000_000 + index * 1_000_003;
  let round = 0;
  while (accepted.length < quota.count) {
    round += 1;
    if (round > 48) throw new Error(`giving up ${key} at ${accepted.length}/${quota.count}`);
    const need = quota.count - accepted.length;
    const batch = Math.min(quota.tier === "nested" ? 6 : 36, Math.max(4, need * 2));
    const found = searchPuzzles({
      size: quota.size,
      tier: quota.tier,
      count: batch,
      seed,
      givens: quota.givens,
      difficulty: quota.difficulty,
      seen,
      adjust: quota.tier === "nested" ? 8 : 3,
      maxAttempts: quota.tier === "nested" ? 800_000 : 400_000,
      onProgress: ({ found: count, attempts, elapsedMs }) => {
        console.error(`  ${key} batch ${count}/${batch} seeds=${attempts} ${(elapsedMs / 1000).toFixed(1)}s`);
      },
    });
    if (found.length === 0) throw new Error(`no puzzles for ${key} at seed ${seed}`);
    let added = 0;
    for (const item of found) {
      const scores = scorePuzzle(item.puzzle);
      if (scores.tier !== quota.tier || scores.fun < FUN_MIN[quota.tier] || singletonCount(item.puzzle.regions) > SINGLETON_CAP) continue;
      accepted.push({ puzzle: item.puzzle, scores, key: canonicalKey(item.puzzle) });
      added += 1;
      if (accepted.length >= quota.count) break;
    }
    console.error(`  ${key} ${accepted.length}/${quota.count} (kept ${added}/${found.length} this batch)`);
    seed += quota.tier === "nested" ? 300_000 : 80_000;
  }
  return accepted.slice(0, quota.count);
}

async function fillParallel(buckets: Map<string, Kept[]>, seen: Set<string>) {
  const jobs: { index: number; part: number; parts: number }[] = [];
  for (const [index, quota] of QUOTAS.entries()) {
    const parts = Math.max(1, Math.ceil(quota.count / (quota.tier === "nested" ? 8 : 24)));
    for (let part = 0; part < parts; part += 1) jobs.push({ index, part, parts });
  }
  console.error(`rebuild ${jobs.length} parts on 3 workers`);
  let cursor = 0;
  async function next(): Promise<void> {
    const current = cursor;
    cursor += 1;
    if (current >= jobs.length) return;
    const job = jobs[current]!;
    const quota = QUOTAS[job.index]!;
    const key = bucketKey(quota.difficulty, quota.size, quota.givens, quota.tier);
    console.error(`start ${key} part ${job.part + 1}/${job.parts}`);
    const puzzles = await runOnly(job.index, job.part, job.parts);
    const list = buckets.get(key) ?? [];
    for (const puzzle of puzzles) {
      const id = canonicalKey(puzzle);
      if (seen.has(id)) continue;
      const scores = scorePuzzle(puzzle);
      if (scores.tier !== quota.tier || scores.fun < FUN_MIN[quota.tier] || singletonCount(puzzle.regions) > SINGLETON_CAP) continue;
      seen.add(id);
      list.push({ puzzle, scores, key: id });
    }
    buckets.set(key, list);
    console.error(`done ${key} part ${job.part + 1}/${job.parts} now ${list.length}`);
    await next();
  }
  await Promise.all(Array.from({ length: Math.min(3, jobs.length) }, () => next()));
  for (const [index, quota] of QUOTAS.entries()) {
    const key = bucketKey(quota.difficulty, quota.size, quota.givens, quota.tier);
    const have = buckets.get(key) ?? [];
    if (have.length >= quota.count) {
      have.sort((a, b) => b.scores.fun - a.scores.fun || a.key.localeCompare(b.key));
      buckets.set(key, have.slice(0, quota.count));
      continue;
    }
    console.error(`quota ${key} short ${have.length}/${quota.count}`);
    buckets.set(key, fillQuota(quota, index, have, seen));
  }
}

function runOnly(index: number, part: number, parts: number): Promise<Puzzle[]> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      "npx",
      ["tsx", "scripts/generate-puzzles.ts", "--only", String(index), "--part", String(part), "--parts", String(parts)],
      { cwd: root, stdio: ["ignore", "pipe", "inherit"] },
    );
    const chunks: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`quota ${index} part ${part} exited ${code}`));
        return;
      }
      resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")) as Puzzle[]);
    });
  });
}

function compressLevels(levels: number[]): string {
  if (levels.length === 0) return "-";
  const sorted = [...levels].sort((a, b) => a - b);
  const parts: string[] = [];
  let start = sorted[0]!;
  let prev = sorted[0]!;
  for (const level of sorted.slice(1)) {
    if (level === prev + 1) {
      prev = level;
      continue;
    }
    parts.push(start === prev ? `${start}` : `${start}-${prev}`);
    start = prev = level;
  }
  parts.push(start === prev ? `${start}` : `${start}-${prev}`);
  return parts.join(",");
}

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
    "src/game/polish.ts",
    "src/game/deduce.ts",
    "src/game/evaluate.ts",
    "src/game/order.ts",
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
